import type { Brief } from "../schemas";
import { resultKind } from "../format";
import type { SponsorMarks } from "./sponsors";
import { BODY, PALETTE, fitSingleLine, fontString, inkOn, luminance } from "./text";

export type Ctx = CanvasRenderingContext2D;

/** Two composition families, both drawn from the same facts. */
export type Layout = "classic" | "scoreline";

/** The parts of a graphic that "build" in after Make my post, in order. */
export type BuildLayer = "score" | "word" | "scorers" | "next";
export type BuildProgress = Record<BuildLayer, number>;

/** How a piece of a build layer arrives (see the Motion section of DESIGN.md). */
export type PieceKind = "flip" | "slam" | "slide" | "wipe";

/** A rectangle (canvas px) of one build layer that animates as a unit. */
export interface AnimPiece {
  layer: BuildLayer;
  kind: PieceKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where a slam scales from. */
  origin?: "left" | "center";
}

export interface GraphicSpec {
  brief: Brief;
  /** Permissioned adult-player photo, already decoded. Never leaves the browser. */
  photo?: CanvasImageSource | null;
  /** Burn a small "fictional example" tag into the graphic. */
  fictional: boolean;
  /** Composition family. Defaults to classic. */
  layout?: Layout;
  /**
   * Preview-only: a layer at 0 is not drawn (the build's base image).
   * Omitted (always, for exports) means every layer is drawn.
   */
  build?: BuildProgress | null;
  /** Preview-only collector: the renderer reports where each build piece is. Never affects drawing. */
  pieces?: AnimPiece[];
  /**
   * Sponsors from the season's deals beyond the strip's text line (partners,
   * logos), per graphic. Omitted or empty: the strip is exactly the text line.
   */
  sponsors?: { feed?: SponsorMarks | null; story?: SponsorMarks | null } | null;
  /**
   * Pack exports only (lib/season/pack.ts): leave out the next game (a
   * catch-up can't know it), skip empty notes, and burn in a tag such as
   * SEASON CATCH-UP · POSTED NOW. Omitted: the graphic draws as always.
   */
  pack?: { omitNext: boolean; tag: string | null } | null;
  /**
   * A line burned into the graphic above the strip, e.g. the fan-made demo
   * notice. Omitted or null: nothing is drawn, exactly as before.
   */
  notice?: string | null;
}

/**
 * Set on a multiplexing context (lib/graphics/layers.ts) so each build layer
 * can be painted onto its own canvas in a single pass.
 */
export const LAYER_HOOK = Symbol.for("matchday.buildLayer");

/**
 * Draw one build layer. Without a build this is exactly `draw()`, so exported
 * pixels never depend on the animation.
 */
export function layer(ctx: Ctx, build: BuildProgress | null | undefined, key: BuildLayer, draw: () => void) {
  if (build && !(build[key] > 0)) return;
  const hook = (ctx as unknown as Record<symbol, unknown>)[LAYER_HOOK];
  if (typeof hook === "function") hook(key);
  draw();
  if (typeof hook === "function") hook(null);
}

/** Report a build piece, clamped to the canvas. A no-op unless a collector is present. */
export function piece(spec: Pick<GraphicSpec, "pieces">, p: AnimPiece, W: number, H: number) {
  if (!spec.pieces) return;
  const x = Math.max(0, Math.floor(p.x));
  const y = Math.max(0, Math.floor(p.y));
  const w = Math.min(W, Math.ceil(p.x + p.w)) - x;
  const h = Math.min(H, Math.ceil(p.y + p.h)) - y;
  if (w > 0 && h > 0) spec.pieces.push({ ...p, x, y, w, h });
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

/** A second tag above the strip for pack exports ("SEASON CATCH-UP · POSTED NOW"), styled like the fictional tag. */
export function packTag(ctx: Ctx, theme: Theme, label: string, cx: number, y: number) {
  ctx.save();
  ctx.font = `700 22px "Instrument Sans", Arial, sans-serif`;
  const w = ctx.measureText(label).width + 40;
  ctx.fillStyle = theme.accentOnPrimary;
  roundRect(ctx, cx - w / 2, y, w, 40, 4);
  ctx.fill();
  ctx.fillStyle = inkOn(theme.accentOnPrimary);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, cx, y + 21);
  ctx.restore();
}

/** A notice (the fan-made demo line): small, mixed case, fitted to the width, styled like the fictional tag. */
export function noticeTag(ctx: Ctx, theme: Theme, label: string, cx: number, y: number, maxW: number) {
  ctx.save();
  const fit = fitSingleLine(ctx, label, { family: BODY, weight: 600, maxWidth: maxW - 32, maxSize: 18, minSize: 12 });
  ctx.font = fontString(600, fit.size, BODY);
  const w = fit.width + 32;
  ctx.fillStyle = theme.paper;
  roundRect(ctx, cx - w / 2, y, w, 36, 4);
  ctx.fill();
  ctx.fillStyle = theme.navy;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(fit.text, cx, y + 19);
  ctx.restore();
}

/**
 * The tags by the strip, stacked from `y` (up or down): a notice if there is
 * one, then the fictional tag, then the pack tag. With no notice this draws
 * exactly what the renderers drew before notices existed.
 */
export function tagStack(ctx: Ctx, theme: Theme, tags: { notice?: string | null; fictional: boolean; pack?: string | null }, cx: number, y: number, dir: 1 | -1, maxW: number) {
  let at = y;
  if (tags.notice) {
    noticeTag(ctx, theme, tags.notice, cx, at, maxW);
    at += dir * 46;
  }
  if (tags.fictional) {
    fictionalTag(ctx, theme, cx, at);
    at += dir * 52;
  }
  if (tags.pack) packTag(ctx, theme, tags.pack, cx, at);
}
