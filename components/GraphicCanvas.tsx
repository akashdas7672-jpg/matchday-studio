"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ensureFonts } from "@/lib/graphics/fonts";
import type { AnimPiece, BuildProgress, Region } from "@/lib/graphics/common";
import { renderLayers } from "@/lib/graphics/layers";
import { playBuild, type BuildHandle } from "@/lib/buildReveal";
import { BUILD, DUR, reducedMotion } from "@/lib/motion";

/** Run work when the main thread is idle (with a deadline), so it never lands on a frame in flight. */
function whenIdle(fn: () => void, timeout: number): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 0);
  return () => window.clearTimeout(id);
}

export interface DrawExtras {
  build?: BuildProgress;
  pieces?: AnimPiece[];
}

interface Props {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  width: number;
  height: number;
  label: string;
  /** Stable key describing the inputs; the canvas redraws when it changes. */
  drawKey: string;
  /** Draws the graphic. `extras` is only passed for the build animation. */
  draw: (ctx: CanvasRenderingContext2D, extras?: DrawExtras) => Region[];
  /** Called after each full draw with the editable regions and the font state. */
  onRendered?: (regions: Region[], fontsSettled: boolean, fontsLoaded: boolean) => void;
  /** Change this to play the build (DESIGN.md, Motion, moment 1). */
  buildNonce?: number;
  /** Start the build this many ms late (while the frame morphs in). */
  buildDelay?: number;
  /** A hidden canvas during a build: its first draw waits for idle time instead of competing with the reveal. */
  deferNonce?: number;
}

/**
 * A real <canvas> at export resolution, scaled down with CSS for preview.
 * Downloads read straight from this element, so preview and PNG match: the
 * build plays in overlays and always ends with the full, normal draw.
 */
export default function GraphicCanvas({ canvasRef, width, height, label, drawKey, draw, onRendered, buildNonce = 0, buildDelay = 0, deferNonce = 0 }: Props) {
  const [fonts, setFonts] = useState<{ settled: boolean; loaded: boolean }>({ settled: false, loaded: false });
  const latest = useRef({ draw, onRendered, fonts, drawKey });
  latest.current = { draw, onRendered, fonts, drawKey };
  const deferred = useRef(0);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const animating = useRef(false);
  const build = useRef<{ handle: BuildHandle; key: string } | null>(null);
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

  /** Everything a full draw depends on. */
  const frameKey = () => `${latest.current.drawKey}|${latest.current.fonts.loaded}`;

  /** The key of what the real canvas currently shows. */
  const drawnKey = useRef("");
  const drawFull = () => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { draw: d, onRendered: done, fonts: f } = latest.current;
    const regions = d(ctx); // draw first: an optional call would skip evaluating its arguments
    drawnKey.current = frameKey();
    done?.(regions, f.settled, f.loaded);
  };

  // The build. Declared before the normal draw so the stand-in is up before that draw is deferred.
  useEffect(() => {
    if (!buildNonce || played.current === buildNonce) return;
    played.current = buildNonce;
    const host = overlayRef.current;
    if (!host || reducedMotion()) return;
    animating.current = true;
    const images = renderLayers((ctx, pieces) => void latest.current.draw(ctx, { pieces }), width, height);
    const key = frameKey();
    let handle: BuildHandle | null = playBuild({
      host,
      ...images,
      width,
      height,
      delay: buildDelay,
      onDone: () => {
        animating.current = false;
        handle = null;
        build.current = null;
        // Normally the export draw already happened underneath, in idle time.
        if (drawnKey.current !== frameKey()) drawFull();
      },
    });
    build.current = { handle, key };
    return () => {
      build.current = null;
      if (!handle) return;
      // Interrupted (unmount, or React re-running effects): let a re-run play it again.
      handle.cancel();
      animating.current = false;
      played.current = 0;
      if (drawnKey.current !== frameKey()) drawFull();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildNonce, canvasRef]);

  useEffect(() => {
    // During a build the real canvas is covered by the stand-in: draw it when the main thread is idle.
    // If the details (or style) change mid-build, the pieces are out of date: skip to the final frame.
    if (animating.current && build.current && build.current.key !== frameKey()) build.current.handle.skip();
    else if (animating.current) return whenIdle(drawFull, buildDelay + BUILD.total - DUR.base);
    if (deferNonce && deferred.current !== deferNonce) {
      return whenIdle(() => {
        deferred.current = deferNonce;
        drawFull();
      }, BUILD.total + DUR.hero);
    }
    drawFull();
    // drawKey captures every input; draw/onRendered are read from a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawKey, fonts, canvasRef]);

  return (
    <>
      <canvas ref={canvasRef} width={width} height={height} role="img" aria-label={label} />
      <div ref={overlayRef} className="build" hidden aria-hidden="true" title="Click to skip" />
    </>
  );
}
