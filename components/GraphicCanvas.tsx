"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ensureFonts } from "@/lib/graphics/fonts";
import type { BuildProgress, Region } from "@/lib/graphics/common";

interface Props {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  width: number;
  height: number;
  label: string;
  /** Stable key describing the inputs; the canvas redraws when it changes. */
  drawKey: string;
  /** Draws the graphic. `build` is only passed while the build animation runs. */
  draw: (ctx: CanvasRenderingContext2D, build?: BuildProgress) => Region[];
  /** Called after each full draw with the editable regions and the font state. */
  onRendered?: (regions: Region[], fontsSettled: boolean, fontsLoaded: boolean) => void;
  /** Change this to play the build animation once (score, then scorers, then next game). */
  buildNonce?: number;
}

/** When each layer starts and finishes, in ms. The whole build takes 600ms. */
const TIMELINE: Record<keyof BuildProgress, [number, number]> = {
  score: [0, 280],
  scorers: [180, 440],
  next: [340, 600],
};
const BUILD_MS = 600;
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

export function buildAt(ms: number): BuildProgress {
  const at = ([a, b]: [number, number]) => easeOut(Math.max(0, Math.min(1, (ms - a) / (b - a))));
  return { score: at(TIMELINE.score), scorers: at(TIMELINE.scorers), next: at(TIMELINE.next) };
}

/**
 * A real <canvas> at export resolution, scaled down with CSS for preview.
 * Downloads read straight from this element, so preview and PNG match: the
 * build animation only ever runs before the final, full draw.
 */
export default function GraphicCanvas({ canvasRef, width, height, label, drawKey, draw, onRendered, buildNonce = 0 }: Props) {
  const [fonts, setFonts] = useState<{ settled: boolean; loaded: boolean }>({ settled: false, loaded: false });
  const latest = useRef({ draw, onRendered, fonts });
  latest.current = { draw, onRendered, fonts };
  const animating = useRef(false);
  const played = useRef(0);

  useEffect(() => {
    let cancelled = false;
    ensureFonts().then((loaded) => {
      if (!cancelled) setFonts({ settled: true, loaded });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const drawFull = () => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { draw: d, onRendered: done, fonts: f } = latest.current;
    const regions = d(ctx); // draw first: an optional call would skip evaluating its arguments
    done?.(regions, f.settled, f.loaded);
  };

  // Build animation. Declared before the normal draw so the first frame isn't overwritten.
  useEffect(() => {
    if (!buildNonce || played.current === buildNonce) return;
    played.current = buildNonce;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    animating.current = true;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const ms = now - start;
      if (ms >= BUILD_MS) {
        animating.current = false;
        drawFull();
        return;
      }
      latest.current.draw(ctx, buildAt(ms));
      frame = requestAnimationFrame(tick);
    };
    latest.current.draw(ctx, buildAt(0));
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      if (animating.current) {
        // Interrupted (unmount, or React re-running effects): finish the graphic, and let a re-run play it again.
        animating.current = false;
        played.current = 0;
        drawFull();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildNonce, canvasRef]);

  useEffect(() => {
    if (animating.current) return; // the animation ends with a full draw
    drawFull();
    // drawKey captures every input; draw/onRendered are read from a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawKey, fonts, canvasRef]);

  return <canvas ref={canvasRef} width={width} height={height} role="img" aria-label={label} />;
}
