import type { Outcome } from "../sport/types";
import { cardTheme } from "./cards";
import { type AnimPiece, type BuildProgress, type Ctx, type Layout, type Region, type Theme, drawTracked, hexWithAlpha, layer, piece, roundRect, tagStack } from "./common";
import { drawSponsorMarks, hasMarks, type SponsorMarks } from "./sponsors";
import { BODY, DISPLAY, PALETTE, fitName, fitSingleLine, fontString, inkOn } from "./text";

/**
 * Cricket result graphics: feed (1080×1350) and story (1080×1920), in the
 * Classic and Scoreline families. The same rules as the football result:
 * every word arrives written (from the catalog), every number comes from
 * the confirmed scorecard, the same inputs always give the same pixels, and
 * the parts build in the same order (result word, totals, performers).
 *
 * Totals are drawn the UK way, 187/6. A result with no totals (a washout,
 * a conceded match) never comes here: it's a caption only.
 */

export const CRICKET_W = 1080;
export const CRICKET_FEED_H = 1350;
export const CRICKET_STORY_H = 1920;

export interface CricketRow {
  team: string;
  ours: boolean;
  /** This side won: its total gets the accent. */
  won: boolean;
  /** "187/6", "143 all out", "212/4 dec". */
  total: string;
  /** "38.2 OV", or null if not recorded. */
  overs: string | null;
}

export interface CricketResult {
  colours: { primary: string; accent: string } | null;
  /** RESULT */
  kicker: string;
  /** SAT 2 MAY 2026 · HOME */
  dateLine: string;
  clubName: string;
  /** WON, LOST, TIED, DRAWN, NO RESULT */
  word: string;
  outcome: Outcome;
  /** BY 5 WICKETS, or "" */
  margin: string;
  /** DLS, or null */
  dls: string | null;
  /** Innings in batting order. */
  rows: CricketRow[];
  /** Our best performances, already chosen: "SAM PATEL" / "64*". */
  performers: Array<{ name: string; figure: string }>;
  venue: string;
  /** The sponsor strip's main line, and partners/logos. Null: the plain strip. */
  strip: { text: string; marks: SponsorMarks | null };
  /** Words for the plain strip (GRASSROOTS CRICKET). */
  plainStrip: string;
  fictional: boolean;
  tag: string | null;
  /** The fan-made demo line, or null/omitted. */
  notice?: string | null;
}

export interface CricketSpec {
  result: CricketResult;
  format: "feed" | "story";
  layout: Layout;
  build?: BuildProgress | null;
  pieces?: AnimPiece[];
}

const W = CRICKET_W;

interface Frame {
  H: number;
  margin: number;
  top: number;
  stripH: number;
  /** The lowest y content may reach (above tags and the venue). */
  floor: number;
  scale: number;
}

function frameFor(spec: CricketSpec): Frame {
  const story = spec.format === "story";
  const H = story ? CRICKET_STORY_H : CRICKET_FEED_H;
  const stripH = story ? 140 : 100;
  const r = spec.result;
  const tags = (r.notice ? 46 : 0) + (r.fictional ? 52 : 0) + (r.tag ? 52 : 0);
  // Stories keep content inside the platform-safe area (as the football story does).
  const bottom = story ? Math.min(1620, H - stripH) : H - stripH;
  return { H, margin: story ? 72 : 80, top: story ? 270 : 0, stripH, floor: bottom - tags - (r.venue.trim() ? 70 : 24), scale: story ? 1.2 : 1 };
}

function theme(r: CricketResult): Theme {
  const t = cardTheme(r.colours);
  const chip = r.outcome === "win" ? PALETTE.green : r.outcome === "loss" ? PALETTE.paper : t.accent;
  return { ...t, chip, chipInk: inkOn(chip) };
}

/** Draw a cricket result. Returns the regions (for an editor's hit areas). */
export function drawCricketResult(ctx: Ctx, spec: CricketSpec): Region[] {
  const r = spec.result;
  const t = theme(r);
  const f = frameFor(spec);
  const regions: Region[] = [];
  ctx.save();
  ctx.clearRect(0, 0, W, f.H);
  ctx.fillStyle = t.primary;
  ctx.fillRect(0, 0, W, f.H);
  ctx.textBaseline = "alphabetic";
  if (spec.layout === "scoreline") drawScoreline(ctx, spec, t, f, regions);
  else drawClassic(ctx, spec, t, f, regions);
  drawBottom(ctx, spec, t, f, regions);
  ctx.restore();
  return regions;
}

/* ---------------- Classic: the result word leads, the innings under it ---------------- */

function drawClassic(ctx: Ctx, spec: CricketSpec, t: Theme, f: Frame, regions: Region[]) {
  const r = spec.result;
  const { margin, scale } = f;
  const contentW = W - margin * 2;
  ctx.fillStyle = t.accentOnPrimary;
  ctx.fillRect(0, 0, 26, f.H - f.stripH);

  // Header: kicker, date and home/away, a rule.
  const headY = f.top + 138;
  ctx.fillStyle = t.accentOnPrimary;
  ctx.font = fontString(900, 68, DISPLAY);
  ctx.textAlign = "left";
  ctx.fillText(r.kicker, margin, headY);
  ctx.fillStyle = t.ink;
  const date = fitSingleLine(ctx, r.dateLine.toUpperCase(), { family: BODY, weight: 600, maxWidth: contentW * 0.6, maxSize: 24, minSize: 16 });
  ctx.font = fontString(600, date.size, BODY);
  drawTracked(ctx, date.text, W - margin, headY - 8, 3, "right");
  ctx.fillStyle = hexWithAlpha(t.ink, 0.35);
  ctx.fillRect(margin, headY + 32, contentW, 2);
  regions.push({ field: "matchDate", label: "Match date", x: W / 2, y: headY - 42, w: W / 2 - margin, h: 50 });

  // Club name.
  let y = headY + 72;
  const club = fitName(ctx, r.clubName.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: Math.round(96 * scale), singleMin: 60, twoLineMax: Math.round(70 * scale), minSize: 40 });
  ctx.font = fontString(900, club.size, DISPLAY);
  ctx.fillStyle = t.ink;
  ctx.textAlign = "center";
  const lineH = club.size * 0.92;
  club.lines.forEach((line, i) => ctx.fillText(line, W / 2, y + club.size * 0.78 + i * lineH));
  regions.push({ field: "clubName", label: "Club name", x: margin, y, w: contentW, h: club.height + 10 });
  y += club.size * 0.78 + lineH * (club.lines.length - 1) + 24;

  // The result word, huge, with the margin under it.
  const word = fitSingleLine(ctx, r.word, { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: Math.round(240 * scale), minSize: 120 });
  const wordBase = y + word.size * 0.8;
  layer(ctx, spec.build, "word", () => {
    ctx.font = fontString(900, word.size, DISPLAY);
    ctx.fillStyle = t.accentOnPrimary;
    ctx.textAlign = "center";
    ctx.fillText(word.text, W / 2, wordBase);
  });
  piece(spec, { layer: "word", kind: "slam", origin: "center", x: W / 2 - word.width / 2 - 12, y: wordBase - word.size * 0.8, w: word.width + 24, h: word.size * 0.86 }, W, f.H);
  y = wordBase + 16;
  const marginText = [r.margin, r.dls ?? ""].filter(Boolean).join(" · ");
  if (marginText) {
    const size = Math.round(32 * scale);
    layer(ctx, spec.build, "word", () => {
      ctx.fillStyle = t.ink;
      ctx.font = fontString(700, size, BODY);
      drawTracked(ctx, marginText, W / 2, y + size, 4);
    });
    y += size + 36;
  } else y += 20;

  // The innings, in batting order: team, then total and overs.
  const rowH = Math.round(112 * scale);
  for (const row of r.rows) {
    ctx.fillStyle = hexWithAlpha(t.ink, row.ours ? 0.12 : 0.06);
    roundRect(ctx, margin, y, contentW, rowH, 8);
    ctx.fill();
    const totalSize = Math.round(84 * scale);
    ctx.font = fontString(900, totalSize, DISPLAY);
    const totalW = ctx.measureText(row.total).width;
    const name = fitSingleLine(ctx, row.team.toUpperCase(), { family: DISPLAY, weight: 800, maxWidth: contentW - totalW - 90, maxSize: Math.round(50 * scale), minSize: 28 });
    ctx.font = fontString(800, name.size, DISPLAY);
    ctx.fillStyle = t.ink;
    ctx.textAlign = "left";
    ctx.fillText(name.text, margin + 26, y + rowH / 2 + name.size * 0.34 - (row.overs ? 12 * scale : 0));
    if (row.overs) {
      ctx.font = fontString(600, Math.round(22 * scale), BODY);
      ctx.fillStyle = hexWithAlpha(t.ink, 0.8);
      drawTracked(ctx, row.overs, margin + 26, y + rowH / 2 + 30 * scale, 2, "left");
    }
    const rowTop = y;
    layer(ctx, spec.build, "score", () => {
      ctx.font = fontString(900, totalSize, DISPLAY);
      ctx.fillStyle = row.won ? t.accentOnPrimary : t.ink;
      ctx.textAlign = "right";
      ctx.fillText(row.total, W - margin - 26, rowTop + rowH / 2 + totalSize * 0.34);
    });
    piece(spec, { layer: "score", kind: "flip", x: W - margin - 26 - totalW - 12, y: rowTop + 6, w: totalW + 24, h: rowH - 12 }, W, f.H);
    regions.push({ field: "total", label: `${row.team} total`, x: margin, y, w: contentW, h: rowH });
    y += rowH + 12;
  }

  // Our best performances, as many as fit.
  drawPerformers(ctx, spec, t, f, y + 18 * scale, regions);
}

/* ---------------- Scoreline: a scoreboard ---------------- */

function drawScoreline(ctx: Ctx, spec: CricketSpec, t: Theme, f: Frame, regions: Region[]) {
  const r = spec.result;
  const { margin, scale } = f;
  const contentW = W - margin * 2;
  ctx.fillStyle = t.accentOnPrimary;
  ctx.fillRect(0, 0, W, 14);

  // Header line, then the result word big on the left with the margin beside it.
  const headY = f.top + 110;
  ctx.fillStyle = t.ink;
  const head = fitSingleLine(ctx, `${r.kicker} · ${r.dateLine}`.toUpperCase(), { family: BODY, weight: 600, maxWidth: contentW, maxSize: 24, minSize: 16 });
  ctx.font = fontString(600, head.size, BODY);
  drawTracked(ctx, head.text, margin, headY, 3, "left");
  regions.push({ field: "matchDate", label: "Match date", x: margin, y: headY - 32, w: contentW, h: 44 });

  const word = fitSingleLine(ctx, r.word, { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: Math.round(220 * scale), minSize: 110 });
  const wordBase = headY + 40 + word.size * 0.8;
  layer(ctx, spec.build, "word", () => {
    ctx.font = fontString(900, word.size, DISPLAY);
    ctx.fillStyle = t.accentOnPrimary;
    ctx.textAlign = "left";
    ctx.fillText(word.text, margin - word.size * 0.03, wordBase);
  });
  piece(spec, { layer: "word", kind: "slam", origin: "left", x: margin - 10, y: wordBase - word.size * 0.82, w: word.width + 20, h: word.size * 0.92 }, W, f.H);
  let y = wordBase + 20;
  const marginText = [r.margin, r.dls ?? ""].filter(Boolean).join(" · ");
  if (marginText) {
    const size = Math.round(30 * scale);
    layer(ctx, spec.build, "word", () => {
      ctx.fillStyle = t.ink;
      ctx.font = fontString(700, size, BODY);
      drawTracked(ctx, marginText, margin, y + size, 4, "left");
    });
    y += size + 34;
  } else y += 14;

  // One row per innings: team on the left, total in a block on the right (the winner's in the accent).
  const rowH = Math.round(150 * scale);
  const blockW = Math.round(360 * scale);
  for (const row of r.rows) {
    ctx.fillStyle = hexWithAlpha(t.ink, 0.08);
    roundRect(ctx, margin, y, contentW, rowH, 8);
    ctx.fill();
    const nameW = contentW - blockW - 48;
    const fit = fitName(ctx, row.team.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: nameW, maxSize: Math.round(64 * scale), singleMin: 44, twoLineMax: Math.round(50 * scale), minSize: 30 });
    ctx.font = fontString(900, fit.size, DISPLAY);
    ctx.fillStyle = t.ink;
    ctx.textAlign = "left";
    const lh = fit.size * 0.92;
    const blockH = fit.size * 0.7 + lh * (fit.lines.length - 1);
    fit.lines.forEach((line, i) => ctx.fillText(line, margin + 26, y + (rowH - blockH) / 2 + fit.size * 0.7 + i * lh));
    const bx = W - margin - blockW;
    const rowTop = y;
    layer(ctx, spec.build, "score", () => {
      const fill = row.won ? t.accentOnPrimary : hexWithAlpha(t.ink, 0.14);
      const ink = row.won ? inkOn(t.accentOnPrimary) : t.ink;
      ctx.fillStyle = fill;
      roundRect(ctx, bx, rowTop, blockW, rowH, 8);
      ctx.fill();
      const total = fitSingleLine(ctx, row.total, { family: DISPLAY, weight: 900, maxWidth: blockW - 36, maxSize: Math.round(96 * scale), minSize: 44 });
      ctx.font = fontString(900, total.size, DISPLAY);
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      ctx.fillText(total.text, bx + blockW / 2, rowTop + rowH / 2 + total.size * (row.overs ? 0.22 : 0.34));
      if (row.overs) {
        ctx.font = fontString(600, Math.round(20 * scale), BODY);
        drawTracked(ctx, row.overs, bx + blockW / 2, rowTop + rowH - 18 * scale, 2);
      }
    });
    piece(spec, { layer: "score", kind: "flip", x: bx, y: rowTop, w: blockW, h: rowH }, W, f.H);
    regions.push({ field: "total", label: `${row.team} total`, x: margin, y, w: contentW, h: rowH });
    y += rowH + 14;
  }

  drawPerformers(ctx, spec, t, f, y + 22 * scale, regions);
}

/* ---------------- Shared parts ---------------- */

/** Performers: name on the left, the figure on the right, a line each. Only as many as fit above the floor. */
function drawPerformers(ctx: Ctx, spec: CricketSpec, t: Theme, f: Frame, top: number, regions: Region[]) {
  const r = spec.result;
  const { margin, scale } = f;
  const contentW = W - margin * 2;
  const rowH = Math.round(58 * scale);
  const fits = Math.max(0, Math.floor((f.floor - top) / rowH));
  const shown = r.performers.slice(0, fits);
  shown.forEach((p, i) => {
    const y = top + i * rowH;
    const figSize = Math.round(46 * scale);
    ctx.font = fontString(900, figSize, DISPLAY);
    const figW = ctx.measureText(p.figure).width;
    const name = fitSingleLine(ctx, p.name.toUpperCase(), { family: BODY, weight: 700, maxWidth: contentW - figW - 60, maxSize: Math.round(30 * scale), minSize: 18 });
    layer(ctx, spec.build, "scorers", () => {
      ctx.fillStyle = t.accentOnPrimary;
      ctx.fillRect(margin, y + rowH / 2 - 14, 6, 28);
      ctx.font = fontString(700, name.size, BODY);
      ctx.fillStyle = t.ink;
      ctx.textAlign = "left";
      ctx.fillText(name.text, margin + 24, y + rowH / 2 + name.size * 0.36);
      ctx.font = fontString(900, figSize, DISPLAY);
      ctx.textAlign = "right";
      ctx.fillText(p.figure, W - margin, y + rowH / 2 + figSize * 0.36);
    });
    piece(spec, { layer: "scorers", kind: "slide", x: margin, y, w: contentW, h: rowH }, W, f.H);
    regions.push({ field: "performers", label: "Performances", x: margin, y, w: contentW, h: rowH });
  });
}

/** Venue, tags and the sponsor strip: the same on every cricket graphic. */
function drawBottom(ctx: Ctx, spec: CricketSpec, t: Theme, f: Frame, regions: Region[]) {
  const r = spec.result;
  const { margin } = f;
  const contentW = W - margin * 2;
  const stripY = f.H - f.stripH;
  const tagBase = spec.format === "story" ? Math.min(1620, stripY) : stripY;
  if (r.venue.trim()) {
    const venue = fitSingleLine(ctx, r.venue, { family: BODY, weight: 500, maxWidth: contentW, maxSize: 26, minSize: 18 });
    ctx.font = fontString(500, venue.size, BODY);
    ctx.fillStyle = t.ink;
    ctx.textAlign = "center";
    ctx.fillText(venue.text, W / 2, f.floor + 46);
    regions.push({ field: "venue", label: "Venue", x: margin, y: f.floor + 14, w: contentW, h: 44 });
  }

  ctx.fillStyle = t.paper;
  ctx.fillRect(0, stripY, W, f.stripH);
  ctx.fillStyle = t.navy;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const size = spec.format === "story" ? 36 : 32;
  if (hasMarks(r.strip.marks)) drawSponsorMarks(ctx, r.strip.marks, { text: r.strip.text, ink: t.navy, y: stripY, h: f.stripH, W, margin, maxSize: size, minSize: 20 });
  else if (r.strip.text) {
    const s = fitSingleLine(ctx, r.strip.text, { family: BODY, weight: 600, maxWidth: contentW, maxSize: size, minSize: 20 });
    ctx.font = fontString(600, s.size, BODY);
    ctx.fillText(s.text, W / 2, stripY + f.stripH / 2);
  } else {
    ctx.font = fontString(600, 22, BODY);
    drawTracked(ctx, r.plainStrip, W / 2, stripY + f.stripH / 2 + 1, 4);
  }
  ctx.textBaseline = "alphabetic";
  regions.push({ field: "sponsorWording", label: "Sponsor", x: 0, y: stripY, w: W, h: f.stripH });

  tagStack(ctx, t, { notice: r.notice, fictional: r.fictional, pack: r.tag }, W / 2, tagBase - 56, -1, contentW);
}
