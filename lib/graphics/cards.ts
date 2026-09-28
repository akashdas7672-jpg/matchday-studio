import type { Outcome } from "../sport/types";
import { OUTCOME_LETTER } from "../sport/types";
import { type Ctx, type Region, type Theme, drawTracked, hexWithAlpha, layer, piece, roundRect, tagStack, type BuildProgress, type AnimPiece } from "./common";
import { drawSponsorMarks, hasMarks, type SponsorMarks } from "./sponsors";
import { BODY, DISPLAY, PALETTE, fitName, fitParagraph, fitSingleLine, fontString, inkOn, luminance } from "./text";

/**
 * Season graphics, 1080 × 1350 like the feed post: player of the match, a
 * leader card (top scorer, top run-scorer, top wicket-taker), season in
 * numbers and milestones. Every word arrives already written (from the
 * catalog) and every number from the season's confirmed results; these
 * functions only lay them out. Deterministic, like the result graphics,
 * with the same build layers so a preview can play the build.
 */

export const CARD_W = 1080;
export const CARD_H = 1350;
const W = CARD_W;
const H = CARD_H;
const MARGIN = 72;
const STRIP_H = 100;

export interface CardFrame {
  colours: { primary: string; accent: string } | null;
  /** Big label at the top, e.g. PLAYER OF THE MATCH. */
  kicker: string;
  /** Tracked line under it, e.g. RIVERSIDE ATHLETIC · SAT 5 SEP 2026. */
  subline: string;
  /** The sponsor strip: the main line, and partners/logos. Null: no strip. */
  strip: { text: string; marks: SponsorMarks | null } | null;
  fictional: boolean;
  /** SEASON CATCH-UP · POSTED NOW, or null. */
  tag: string | null;
  /** The fan-made demo line, or null/omitted. */
  notice?: string | null;
  build?: BuildProgress | null;
  pieces?: AnimPiece[];
}

export type PotmCard = CardFrame & { card: "potm"; name: string; line: string; match: string; sponsoredBy: string | null };
export type LeaderCard = CardFrame & { card: "leader"; name: string; value: number; unit: string; detail: string };
export type NumbersCard = CardFrame & { card: "numbers"; team: string; numbers: Array<{ label: string; value: string }>; formLabel: string; form: Outcome[] };
export type MilestonesCard = CardFrame & { card: "milestones"; items: Array<{ date: string; text: string }>; empty: string };
export type Card = PotmCard | LeaderCard | NumbersCard | MilestonesCard;

const HOUSE = { primary: "#14213D", accent: "#F26B38" };

export function cardTheme(colours: CardFrame["colours"]): Theme {
  const { primary, accent } = colours ?? HOUSE;
  const contrast = Math.abs(luminance(primary) - luminance(accent));
  return { primary, accent, ink: inkOn(primary), paper: PALETTE.paper, navy: PALETTE.navy, green: PALETTE.green, chip: accent, chipInk: inkOn(accent), accentOnPrimary: contrast < 0.12 ? inkOn(primary) : accent };
}

function frame(ctx: Ctx, c: Card, t: Theme, regions: Region[]) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = t.primary;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = t.accentOnPrimary;
  ctx.fillRect(0, 0, W, 14);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const k = fitSingleLine(ctx, c.kicker, { family: DISPLAY, weight: 900, maxWidth: W - MARGIN * 2, maxSize: 76, minSize: 44 });
  ctx.font = fontString(900, k.size, DISPLAY);
  ctx.fillStyle = t.accentOnPrimary;
  ctx.fillText(k.text, MARGIN, 150);
  ctx.fillStyle = t.ink;
  ctx.font = fontString(600, 24, BODY);
  const sub = fitSingleLine(ctx, c.subline.toUpperCase(), { family: BODY, weight: 600, maxWidth: W - MARGIN * 2, maxSize: 24, minSize: 16 });
  ctx.font = fontString(600, sub.size, BODY);
  drawTracked(ctx, sub.text, MARGIN, 200, 3, "left");
  ctx.fillStyle = hexWithAlpha(t.ink, 0.35);
  ctx.fillRect(MARGIN, 232, W - MARGIN * 2, 2);
  regions.push({ field: "kicker", label: "Heading", x: MARGIN, y: 80, w: W - MARGIN * 2, h: 160 });
}

function strip(ctx: Ctx, c: Card, t: Theme) {
  const y = H - STRIP_H;
  if (c.strip) {
    ctx.fillStyle = t.paper;
    ctx.fillRect(0, y, W, STRIP_H);
    if (hasMarks(c.strip.marks)) drawSponsorMarks(ctx, c.strip.marks, { text: c.strip.text, ink: t.navy, y, h: STRIP_H, W, margin: MARGIN, maxSize: 32, minSize: 20 });
    else if (c.strip.text) {
      const s = fitSingleLine(ctx, c.strip.text, { family: BODY, weight: 600, maxWidth: W - MARGIN * 2, maxSize: 32, minSize: 20 });
      ctx.font = fontString(600, s.size, BODY);
      ctx.fillStyle = t.navy;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.text, W / 2, y + STRIP_H / 2);
      ctx.textBaseline = "alphabetic";
    }
  }
  tagStack(ctx, t, { notice: c.notice, fictional: c.fictional, pack: c.tag }, W / 2, y - 64, -1, W - MARGIN * 2);
}

function nameBlock(ctx: Ctx, name: string, t: Theme, top: number, maxSize: number): number {
  const fit = fitName(ctx, name.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: W - MARGIN * 2, maxSize, singleMin: 80, twoLineMax: Math.round(maxSize * 0.72), minSize: 48 });
  ctx.font = fontString(900, fit.size, DISPLAY);
  ctx.fillStyle = t.ink;
  ctx.textAlign = "left";
  const lineH = fit.size * 0.92;
  fit.lines.forEach((line, i) => ctx.fillText(line, MARGIN, top + fit.size * 0.8 + i * lineH));
  return top + fit.size * 0.8 + (fit.lines.length - 1) * lineH;
}

function drawPotm(ctx: Ctx, c: PotmCard, t: Theme, regions: Region[]) {
  if (c.sponsoredBy) {
    ctx.fillStyle = t.ink;
    const s = fitSingleLine(ctx, c.sponsoredBy.toUpperCase(), { family: BODY, weight: 700, maxWidth: W - MARGIN * 2, maxSize: 26, minSize: 18 });
    ctx.font = fontString(700, s.size, BODY);
    drawTracked(ctx, s.text, MARGIN, 280, 3, "left");
  }
  let bottom = 0;
  piece(c, { layer: "word", kind: "slam", origin: "left", x: MARGIN - 8, y: 330, w: W - MARGIN * 2 + 16, h: 330 }, W, H);
  layer(ctx, c.build, "word", () => {
    bottom = nameBlock(ctx, c.name, t, 360, 170);
  });
  if (!bottom) bottom = 360 + 170 * 0.8;
  regions.push({ field: "name", label: "Player", x: MARGIN, y: 330, w: W - MARGIN * 2, h: bottom - 300 });
  const lineTop = Math.max(bottom + 70, 720);
  piece(c, { layer: "scorers", kind: "slide", x: MARGIN - 8, y: lineTop - 70, w: W - MARGIN * 2 + 16, h: 100 }, W, H);
  layer(ctx, c.build, "scorers", () => {
    const l = fitSingleLine(ctx, c.line.toUpperCase(), { family: DISPLAY, weight: 800, maxWidth: W - MARGIN * 2, maxSize: 84, minSize: 40 });
    ctx.font = fontString(800, l.size, DISPLAY);
    ctx.fillStyle = t.accentOnPrimary;
    ctx.textAlign = "left";
    ctx.fillText(l.text, MARGIN, lineTop);
  });
  const matchTop = lineTop + 80;
  piece(c, { layer: "next", kind: "wipe", x: MARGIN, y: matchTop, w: W - MARGIN * 2, h: 96 }, W, H);
  layer(ctx, c.build, "next", () => {
    ctx.fillStyle = hexWithAlpha(t.ink, 0.1);
    roundRect(ctx, MARGIN, matchTop, W - MARGIN * 2, 96, 8);
    ctx.fill();
    ctx.fillStyle = t.accentOnPrimary;
    ctx.fillRect(MARGIN, matchTop, 10, 96);
    const m = fitSingleLine(ctx, c.match.toUpperCase(), { family: DISPLAY, weight: 800, maxWidth: W - MARGIN * 2 - 64, maxSize: 44, minSize: 24 });
    ctx.font = fontString(800, m.size, DISPLAY);
    ctx.fillStyle = t.ink;
    ctx.textBaseline = "middle";
    ctx.fillText(m.text, MARGIN + 36, matchTop + 50);
    ctx.textBaseline = "alphabetic";
  });
}

function drawLeader(ctx: Ctx, c: LeaderCard, t: Theme, regions: Region[]) {
  let bottom = 0;
  piece(c, { layer: "word", kind: "slam", origin: "left", x: MARGIN - 8, y: 270, w: W - MARGIN * 2 + 16, h: 300 }, W, H);
  layer(ctx, c.build, "word", () => {
    bottom = nameBlock(ctx, c.name, t, 290, 150);
  });
  if (!bottom) bottom = 290 + 150 * 0.8;
  regions.push({ field: "name", label: "Player", x: MARGIN, y: 270, w: W - MARGIN * 2, h: bottom - 250 });
  const numberY = Math.max(bottom + 330, 900);
  const value = String(c.value);
  ctx.font = fontString(900, 380, DISPLAY);
  const vw = ctx.measureText(value).width;
  piece(c, { layer: "score", kind: "flip", x: MARGIN, y: numberY - 330, w: vw + 20, h: 360 }, W, H);
  layer(ctx, c.build, "score", () => {
    ctx.font = fontString(900, 380, DISPLAY);
    ctx.fillStyle = t.accentOnPrimary;
    ctx.textAlign = "left";
    ctx.fillText(value, MARGIN - 8, numberY);
    ctx.font = fontString(900, 72, DISPLAY);
    ctx.fillStyle = t.ink;
    ctx.fillText(c.unit.toUpperCase(), MARGIN + vw + 24, numberY - 12);
  });
  piece(c, { layer: "scorers", kind: "slide", x: MARGIN, y: numberY + 20, w: W - MARGIN * 2, h: 60 }, W, H);
  layer(ctx, c.build, "scorers", () => {
    ctx.fillStyle = t.ink;
    const d = fitSingleLine(ctx, c.detail.toUpperCase(), { family: BODY, weight: 600, maxWidth: W - MARGIN * 2, maxSize: 28, minSize: 18 });
    ctx.font = fontString(600, d.size, BODY);
    drawTracked(ctx, d.text, MARGIN, numberY + 64, 3, "left");
  });
}

function drawNumbers(ctx: Ctx, c: NumbersCard, t: Theme, regions: Region[]) {
  const team = fitSingleLine(ctx, c.team.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: W - MARGIN * 2, maxSize: 96, minSize: 48 });
  ctx.font = fontString(900, team.size, DISPLAY);
  ctx.fillStyle = t.ink;
  ctx.textAlign = "left";
  ctx.fillText(team.text, MARGIN, 330);
  regions.push({ field: "team", label: "Team", x: MARGIN, y: 250, w: W - MARGIN * 2, h: 100 });
  const rows: Array<typeof c.numbers> = [];
  for (let i = 0; i < c.numbers.length; i += 4) rows.push(c.numbers.slice(i, i + 4));
  const gridTop = 400;
  const rowH = 210;
  rows.forEach((row, r) => {
    const cellW = (W - MARGIN * 2) / row.length;
    row.forEach((n, i) => {
      const x = MARGIN + i * cellW;
      const y = gridTop + r * rowH;
      piece(c, { layer: "score", kind: "flip", x, y, w: cellW - 16, h: rowH - 20 }, W, H);
      layer(ctx, c.build, "score", () => {
        ctx.fillStyle = hexWithAlpha(t.ink, 0.08);
        roundRect(ctx, x, y, cellW - 16, rowH - 20, 8);
        ctx.fill();
        const v = fitSingleLine(ctx, n.value, { family: DISPLAY, weight: 900, maxWidth: cellW - 48, maxSize: 124, minSize: 48 });
        ctx.font = fontString(900, v.size, DISPLAY);
        ctx.fillStyle = r === 0 && i === 1 ? t.accentOnPrimary : t.ink;
        ctx.textAlign = "left";
        ctx.fillText(v.text, x + 24, y + 128);
        const l = fitSingleLine(ctx, n.label, { family: BODY, weight: 700, maxWidth: cellW - 48, maxSize: 22, minSize: 14 });
        ctx.font = fontString(700, l.size, BODY);
        ctx.fillStyle = t.ink;
        drawTracked(ctx, l.text, x + 24, y + 168, 2, "left");
      });
    });
  });
  if (c.form.length) {
    const top = gridTop + rows.length * rowH + 20;
    piece(c, { layer: "scorers", kind: "slide", x: MARGIN, y: top - 10, w: W - MARGIN * 2, h: 110 }, W, H);
    layer(ctx, c.build, "scorers", () => {
      ctx.font = fontString(800, 44, DISPLAY);
      ctx.fillStyle = t.accentOnPrimary;
      ctx.textAlign = "left";
      ctx.fillText(c.formLabel, MARGIN, top + 62);
      const labelW = ctx.measureText(c.formLabel).width;
      c.form.forEach((o, i) => {
        const x = MARGIN + labelW + 36 + i * 96;
        const fill = o === "win" ? t.green : o === "loss" ? t.paper : t.accent;
        ctx.fillStyle = fill;
        roundRect(ctx, x, top, 80, 80, 6);
        ctx.fill();
        ctx.fillStyle = inkOn(fill);
        ctx.font = fontString(900, 52, DISPLAY);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(OUTCOME_LETTER[o], x + 40, top + 43);
        ctx.textBaseline = "alphabetic";
        ctx.textAlign = "left";
      });
    });
  }
}

function drawMilestones(ctx: Ctx, c: MilestonesCard, t: Theme, regions: Region[]) {
  const items = c.items.slice(0, 6);
  if (!items.length) {
    ctx.font = fontString(600, 36, BODY);
    ctx.fillStyle = t.ink;
    ctx.textAlign = "left";
    ctx.fillText(c.empty, MARGIN, 340);
    return;
  }
  const top = 280;
  const itemH = 138;
  items.forEach((m, i) => {
    const y = top + i * (itemH + 12);
    piece(c, { layer: "scorers", kind: "slide", x: MARGIN - 6, y: y - 4, w: W - MARGIN * 2 + 12, h: itemH + 8 }, W, H);
    layer(ctx, c.build, "scorers", () => {
      ctx.fillStyle = t.paper;
      roundRect(ctx, MARGIN, y, W - MARGIN * 2, itemH, 8);
      ctx.fill();
      ctx.fillStyle = t.accentOnPrimary === t.ink ? t.navy : t.accent;
      roundRect(ctx, MARGIN + 16, y + 16, 150, itemH - 32, 6);
      ctx.fill();
      ctx.fillStyle = t.accentOnPrimary === t.ink ? t.paper : inkOn(t.accent);
      const d = fitSingleLine(ctx, m.date.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: 130, maxSize: 40, minSize: 22 });
      ctx.font = fontString(900, d.size, DISPLAY);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(d.text, MARGIN + 91, y + itemH / 2 + 2);
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      const para = fitParagraph(ctx, m.text, { family: BODY, weight: 600, maxWidth: W - MARGIN * 2 - 220, maxLines: 3, maxSize: 30, minSize: 18 });
      ctx.font = fontString(600, para.size, BODY);
      ctx.fillStyle = t.navy;
      const lineH = para.size * 1.25;
      let ty = y + (itemH - lineH * para.lines.length) / 2 + para.size * 0.85;
      for (const line of para.lines) {
        ctx.fillText(line, MARGIN + 196, ty);
        ty += lineH;
      }
    });
    regions.push({ field: `milestone.${i}`, label: "Milestone", x: MARGIN, y, w: W - MARGIN * 2, h: itemH });
  });
}

export function drawCard(ctx: Ctx, c: Card): Region[] {
  const t = cardTheme(c.colours);
  const regions: Region[] = [];
  ctx.save();
  frame(ctx, c, t, regions);
  if (c.card === "potm") drawPotm(ctx, c, t, regions);
  else if (c.card === "leader") drawLeader(ctx, c, t, regions);
  else if (c.card === "numbers") drawNumbers(ctx, c, t, regions);
  else drawMilestones(ctx, c, t, regions);
  strip(ctx, c, t);
  ctx.restore();
  return regions;
}
