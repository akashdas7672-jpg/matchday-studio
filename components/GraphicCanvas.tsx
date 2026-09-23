"use client";

import { useEffect, useState, type RefObject } from "react";
import { ensureFonts } from "@/lib/graphics/fonts";
import type { Region } from "@/lib/graphics/common";

interface Props {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  width: number;
  height: number;
  label: string;
  /** Stable key describing the inputs; the canvas redraws when it changes. */
  drawKey: string;
  draw: (ctx: CanvasRenderingContext2D) => Region[];
  /** Called after each draw with the editable regions and the font state. */
  onRendered?: (regions: Region[], fontsSettled: boolean, fontsLoaded: boolean) => void;
}

/**
 * A real <canvas> at export resolution, scaled down with CSS for preview.
 * Downloads read straight from this element, so preview and PNG match.
 */
export default function GraphicCanvas({ canvasRef, width, height, label, drawKey, draw, onRendered }: Props) {
  const [fonts, setFonts] = useState<{ settled: boolean; loaded: boolean }>({ settled: false, loaded: false });

  useEffect(() => {
    let cancelled = false;
    ensureFonts().then((loaded) => {
      if (!cancelled) setFonts({ settled: true, loaded });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const regions = draw(ctx);
    onRendered?.(regions, fonts.settled, fonts.loaded);
    // drawKey captures every input; draw/onRendered are recreated each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawKey, fonts, canvasRef]);

  return <canvas ref={canvasRef} width={width} height={height} role="img" aria-label={label} />;
}
