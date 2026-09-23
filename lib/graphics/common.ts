import type { Brief } from "../schemas";
import { resultKind } from "../format";
import { PALETTE, inkOn, luminance } from "./text";

export type Ctx = CanvasRenderingContext2D;

/** Two composition families, both drawn from the same facts. */
export type Layout = "classic" | "scoreline";

/** The parts of a graphic that "build" in after Make my post, in order. */
export type BuildLayer = "score" | "scorers" | "next";
export type BuildProgress = Record<BuildLayer, number>;

export interface GraphicSpec {
  brief: Brief;
  /** Permissioned adult-player photo, already decoded. Never leaves the browser. */
  photo?: CanvasImageSource | null;
  /** Burn a small "fictional example" tag into the graphic. */
  fictional: boolean;
  /** Composition family. Defaults to classic. */
  layout?: Layout;
  /**
   * Preview-only build animation: 0 hides a layer, 1 draws it normally.
   * Omitted (always, for exports) means every layer is drawn in full.
   */
  build?: BuildProgress | null;
}

/**
 * Draw one build layer. At full progress (and whenever no build is running)
 * this is exactly `draw()`, so exported pixels never depend on the animation.
 * Part-way through, the layer fades in and rises into place.
 */
export function layer(ctx: Ctx, build: BuildProgress | null | undefined, key: BuildLayer, draw: () => void) {
  const p = build ? Math.max(0, Math.min(1, build[key])) : 1;
  if (p >= 1) return draw();
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha = p;
  ctx.translate(0, Math.round((1 - p) * 36));
  draw();
  ctx.restore();
}

/** An editable area of the artwork, in canvas pixels, mapped to an inspector field. */
export interface Region {
  field: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Theme {
  primary: string;
  accent: string;
  ink: string; // text colour on primary
  paper: string;
  navy: string;
  green: string;
  chip: string;
  chipInk: string;
  /** Accent colour, or ink if the accent is too close to the background to read. */
  accentOnPrimary: string;
}

export function themeFor(brief: Brief): Theme {
  const primary = brief.colours.primary;
  const accent = brief.colours.accent;
  const kind = resultKind(brief.clubScore, brief.opponentScore);
  const chip = kind === "win" ? PALETTE.green : kind === "draw" ? accent : PALETTE.paper;
  const contrast = Math.abs(luminance(primary) - luminance(accent));
  return {
    primary,
    accent,
    ink: inkOn(primary),
    paper: PALETTE.paper,
    navy: PALETTE.navy,
    green: PALETTE.green,
    chip,
    chipInk: inkOn(chip),
    accentOnPrimary: contrast < 0.12 ? inkOn(primary) : accent,
  };
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * Draw an image with `object-fit: cover` semantics into a rect. `anchorY`
 * chooses the crop: 0 keeps the top of the photo (heads), 0.5 centres it.
 */
export function drawCover(
  ctx: Ctx,
  img: CanvasImageSource,
  x: number,
  y: number,
  w: number,
  h: number,
  anchorY = 0.25,
) {
  const iw = "naturalWidth" in img ? img.naturalWidth : (img as { width: number }).width;
  const ih = "naturalHeight" in img ? img.naturalHeight : (img as { height: number }).height;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) * anchorY, dw, dh);
  ctx.restore();
}

/** Letter-spaced uppercase label (canvas letterSpacing support is patchy). */
export function drawTracked(
  ctx: Ctx,
  text: string,
  cx: number,
  y: number,
  tracking: number,
  align: "center" | "left" | "right" = "center",
): number {
  const chars = [...text.toUpperCase()];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
  let x = align === "center" ? cx - total / 2 : align === "right" ? cx - total : cx;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = "left";
  chars.forEach((c, i) => {
    ctx.fillText(c, x, y);
    x += widths[i] + tracking;
  });
  ctx.textAlign = prevAlign;
  return total;
}

export function fictionalTag(ctx: Ctx, theme: Theme, cx: number, y: number) {
  ctx.save();
  ctx.font = `600 22px "Instrument Sans", Arial, sans-serif`;
  const label = "FICTIONAL EXAMPLE · NOT A REAL RESULT";
  const w = ctx.measureText(label).width + 40;
  ctx.fillStyle = theme.paper;
  roundRect(ctx, cx - w / 2, y, w, 40, 4);
  ctx.fill();
  ctx.fillStyle = theme.navy;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, cx, y + 21);
  ctx.restore();
}
