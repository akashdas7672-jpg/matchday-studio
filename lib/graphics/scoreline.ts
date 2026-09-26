import { RESULT_WORD, friendlyTime, resultKind, shortDate, sponsorLine } from "../format";
import { drawSponsorMarks, hasMarks, type SponsorMarks } from "./sponsors";
import type { Brief } from "../schemas";
import {
  type AnimPiece,
  type GraphicSpec,
  type Region,
  type Theme,
  drawCover,
  drawTracked,
  fictionalTag,
  packTag,
  hexWithAlpha,
  layer,
  piece,
  roundRect,
  themeFor,
} from "./common";
import { BODY, DISPLAY, fitName, fitParagraph, fitSingleLine, fontString, inkOn, type NameFit } from "./text";

/**
 * "Scoreline" composition family: a scoreboard. The result word leads, then
 * one row per team with the score in a block (the winner's block in the club
 * accent), then the first match moment and the next fixture. Same facts,
 * same fitting rules and the same determinism as the classic layouts: one
 * brief always gives the same pixels.
 */

const W = 1080;
const RESULT_H = 1350;
const STORY_H = 1920;

interface Rows {
  top: number;
  rowH: number;
  gap: number;
  margin: number;
}

function fixtureText(brief: Brief): string {
  const nf = brief.nextFixture;
  return `${nf.homeAway === "home" ? "v" : "at"} ${nf.opponent} · ${shortDate(nf.date)}${nf.time ? ` · ${friendlyTime(nf.time)}` : ""}`.toUpperCase();
}

/** Header line, giant result word and the venue set against it. */
function drawHead(ctx: CanvasRenderingContext2D, spec: GraphicSpec, t: Theme, H: number, margin: number, headY: number, wordY: number, wordSize: number, regions: Region[]) {
  const { brief } = spec;
  const contentW = W - margin * 2;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.ink;
  ctx.font = fontString(600, 24, BODY);
  drawTracked(ctx, `FULL TIME · ${shortDate(brief.matchDate)} · ${brief.homeAway}`, margin, headY, 3, "left");
  regions.push({ field: "matchDate", label: "Edit match date", x: margin, y: headY - 32, w: contentW, h: 44 });

  const word = RESULT_WORD[resultKind(brief.clubScore, brief.opponentScore)];
  ctx.font = fontString(900, wordSize, DISPLAY);
  const wordW = ctx.measureText(word).width;
  layer(ctx, spec.build, "word", () => {
    ctx.font = fontString(900, wordSize, DISPLAY);
    ctx.fillStyle = t.accentOnPrimary;
    ctx.textAlign = "left";
    ctx.fillText(word, margin - wordSize * 0.03, wordY);
  });
  piece(spec, { layer: "word", kind: "slam", origin: "left", x: margin - wordSize * 0.03 - 10, y: wordY - wordSize * 0.82, w: wordW + 20, h: wordSize * 0.92 }, W, H);

  const venue = fitSingleLine(ctx, brief.venue, { family: BODY, weight: 500, maxWidth: Math.max(160, contentW - wordW - 48), maxSize: 26, minSize: 18 });
  ctx.font = fontString(500, venue.size, BODY);
  ctx.fillStyle = t.ink;
  ctx.textAlign = "right";
  ctx.fillText(venue.text, W - margin, wordY - 6);
  ctx.textAlign = "left";
  regions.push({ field: "venue", label: "Edit venue", x: W - margin - venue.width - 8, y: wordY - 40, w: venue.width + 8, h: 44 });
}

function drawNameLeft(ctx: CanvasRenderingContext2D, fit: NameFit, x: number, top: number, h: number) {
  ctx.font = fontString(900, fit.size, DISPLAY);
  const lineH = fit.size * 0.92;
  const cap = fit.size * 0.7;
  const blockH = cap + lineH * (fit.lines.length - 1);
  const first = top + (h - blockH) / 2 + cap;
  ctx.textAlign = "left";
  fit.lines.forEach((line, i) => ctx.fillText(line, x, first + i * lineH));
}

/** Two scoreboard rows: name on the left, score block on the right. */
function drawRows(ctx: CanvasRenderingContext2D, spec: GraphicSpec, t: Theme, H: number, rows: Rows, regions: Region[]) {
  const { brief } = spec;
  const { top, rowH, gap, margin } = rows;
  const contentW = W - margin * 2;
  const block = rowH;
  const kind = resultKind(brief.clubScore, brief.opponentScore);
  const teams = [
    { name: brief.clubName, score: brief.clubScore, won: kind === "win", nameField: "clubName", scoreField: "clubScore" },
    { name: brief.opponent, score: brief.opponentScore, won: kind === "loss", nameField: "opponent", scoreField: "opponentScore" },
  ];
  teams.forEach((team, i) => {
    const y = top + i * (rowH + gap);
    ctx.fillStyle = hexWithAlpha(t.ink, 0.08);
    roundRect(ctx, margin, y, contentW, rowH, 8);
    ctx.fill();
    const nameW = contentW - block - 56;
    const fit = fitName(ctx, team.name.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: nameW, maxSize: 92, singleMin: 56, twoLineMax: 66, minSize: 36 });
    ctx.fillStyle = t.ink;
    drawNameLeft(ctx, fit, margin + 28, y, rowH);
    regions.push({ field: team.nameField, label: i === 0 ? "Edit club name" : "Edit opponent", x: margin, y, w: contentW - block, h: rowH });

    const bx = W - margin - block;
    const fill = team.won ? t.accentOnPrimary : hexWithAlpha(t.ink, 0.14);
    const digitInk = team.won ? inkOn(t.accentOnPrimary) : t.ink;
    layer(ctx, spec.build, "score", () => {
      ctx.fillStyle = fill;
      roundRect(ctx, bx, y, block, block, 8);
      ctx.fill();
      const digits = fitSingleLine(ctx, String(team.score), { family: DISPLAY, weight: 900, maxWidth: block - 36, maxSize: Math.round(block * 0.9), minSize: 80 });
      ctx.font = fontString(900, digits.size, DISPLAY);
      ctx.fillStyle = digitInk;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(digits.text, bx + block / 2, y + block / 2 + digits.size * 0.04);
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
    });
    regions.push({ field: team.scoreField, label: "Edit score", x: bx, y, w: block, h: block });
    piece(spec, { layer: "score", kind: "flip", x: bx, y, w: block, h: block }, W, H);
  });
}

type PieceRect = Pick<AnimPiece, "x" | "y" | "w" | "h">;

/**
 * A short accent rule and a wrapped line of text: one match moment. With
 * `onItem`, reports the rule and each list item ("Scorers:", "Sam (2),",
 * "Priya.") as separate rectangles so they can arrive one by one.
 */
function drawMoment(ctx: CanvasRenderingContext2D, t: Theme, text: string, x: number, top: number, maxWidth: number, maxLines: number, size: [number, number], marker?: string, onItem?: (r: PieceRect) => void): number {
  const para = fitParagraph(ctx, text, { family: BODY, weight: 500, maxWidth, maxLines, maxSize: size[0], minSize: size[1] });
  const lineH = para.size * 1.3;
  if (onItem && !marker) {
    onItem({ x: x - 32, y: top, w: 16, h: lineH * para.lines.length });
    ctx.font = fontString(500, para.size, BODY);
    para.lines.forEach((line, li) => {
      const baseline = top + para.size * 0.95 + li * lineH;
      // Items end after ": " or ", " so a label and each name arrive separately.
      const cuts = [0, ...[...line.matchAll(/(?::|,) /g)].map((m) => (m.index ?? 0) + m[0].length), line.length].filter((c, i, a) => a.indexOf(c) === i);
      for (let k = 0; k < cuts.length - 1; k++) {
        const from = x + ctx.measureText(line.slice(0, cuts[k])).width;
        const to = k === cuts.length - 2 ? x + ctx.measureText(line).width + para.size * 0.3 : x + ctx.measureText(line.slice(0, cuts[k + 1])).width;
        onItem({ x: from, y: baseline - para.size * 1.05, w: to - from, h: para.size * 1.4 });
      }
    });
  }
  if (marker) {
    ctx.font = fontString(900, 44, DISPLAY);
    ctx.fillStyle = t.accentOnPrimary;
    ctx.textAlign = "left";
    ctx.fillText(marker, x - 56, top + para.size * 0.95);
  } else {
    ctx.fillStyle = t.accentOnPrimary;
    ctx.fillRect(x - 28, top + 4, 8, lineH * para.lines.length - 12);
  }
  ctx.font = fontString(500, para.size, BODY);
  ctx.fillStyle = t.ink;
  ctx.textAlign = "left";
  para.lines.forEach((line, i) => ctx.fillText(line, x, top + para.size * 0.95 + i * lineH));
  return lineH * para.lines.length;
}

/** Height a moment will take, without drawing it (so layout never depends on the build animation). */
function momentHeight(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number, size: [number, number]): number {
  const para = fitParagraph(ctx, text, { family: BODY, weight: 500, maxWidth, maxLines, maxSize: size[0], minSize: size[1] });
  return para.size * 1.3 * para.lines.length;
}

/** The next fixture as a tinted bar with a NEXT label. */
function drawNext(ctx: CanvasRenderingContext2D, spec: GraphicSpec, t: Theme, margin: number, top: number, h: number) {
  const contentW = W - margin * 2;
  const nf = spec.brief.nextFixture;
  ctx.fillStyle = hexWithAlpha(t.ink, 0.08);
  roundRect(ctx, margin, top, contentW, h, 8);
  ctx.fill();
  ctx.fillStyle = t.accentOnPrimary;
  ctx.fillRect(margin, top, 10, h);
  ctx.font = fontString(800, 36, DISPLAY);
  ctx.fillStyle = t.accentOnPrimary;
  ctx.textAlign = "left";
  ctx.fillText("NEXT", margin + 36, top + h / 2 - 8);
  const labelW = ctx.measureText("NEXT").width;
  const textX = margin + 36 + labelW + 28;
  const fx = fitSingleLine(ctx, fixtureText(spec.brief), { family: DISPLAY, weight: 800, maxWidth: W - margin - 28 - textX, maxSize: 48, minSize: 26 });
  ctx.font = fontString(800, fx.size, DISPLAY);
  ctx.fillStyle = t.ink;
  ctx.fillText(fx.text, textX, top + h / 2 - 8);
  const venue = fitSingleLine(ctx, nf.venue, { family: BODY, weight: 500, maxWidth: W - margin - 28 - textX, maxSize: 24, minSize: 18 });
  ctx.font = fontString(500, venue.size, BODY);
  ctx.fillText(venue.text, textX, top + h / 2 + 30);
}

function drawSponsorStrip(ctx: CanvasRenderingContext2D, t: Theme, brief: Brief, stripY: number, stripH: number, margin: number, fallback: boolean, marks: SponsorMarks | null | undefined) {
  const text = sponsorLine(brief);
  if (!text && !fallback && !hasMarks(marks)) return;
  ctx.fillStyle = t.paper;
  ctx.fillRect(0, stripY, W, stripH);
  ctx.fillStyle = t.navy;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (hasMarks(marks)) {
    drawSponsorMarks(ctx, marks, { text, ink: t.navy, y: stripY, h: stripH, W, margin, maxSize: 30, minSize: 18 });
  } else if (text) {
    const s = fitSingleLine(ctx, text, { family: BODY, weight: 600, maxWidth: W - margin * 2, maxSize: 30, minSize: 18 });
    ctx.font = fontString(600, s.size, BODY);
    ctx.fillText(s.text, W / 2, stripY + stripH / 2 + 1);
  } else {
    ctx.font = fontString(600, 22, BODY);
    drawTracked(ctx, "GRASSROOTS FOOTBALL", W / 2, stripY + stripH / 2 + 1, 4);
  }
  ctx.textBaseline = "alphabetic";
}

/** Photo band behind the header, fading into the club colour. */
function drawPhotoBand(ctx: CanvasRenderingContext2D, spec: GraphicSpec, t: Theme, h: number, regions: Region[], regionY: number) {
  if (!spec.photo) return;
  drawCover(ctx, spec.photo, 0, 0, W, h, 0.2);
  ctx.fillStyle = hexWithAlpha(t.primary, 0.45);
  ctx.fillRect(0, 0, W, h);
  const fade = ctx.createLinearGradient(0, h * 0.35, 0, h);
  fade.addColorStop(0, hexWithAlpha(t.primary, 0));
  fade.addColorStop(1, hexWithAlpha(t.primary, 1));
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, h);
  regions.push({ field: "photo", label: "Change photo", x: 0, y: regionY, w: W, h: 60 });
}

export function drawScorelineResult(ctx: CanvasRenderingContext2D, spec: GraphicSpec): Region[] {
  const { brief } = spec;
  const t = themeFor(brief);
  const margin = 72;
  const contentW = W - margin * 2;
  const stripH = 100;
  const stripY = RESULT_H - stripH;
  const regions: Region[] = [];

  ctx.save();
  ctx.clearRect(0, 0, W, RESULT_H);
  ctx.fillStyle = t.primary;
  ctx.fillRect(0, 0, W, RESULT_H);
  if (spec.photo) drawPhotoBand(ctx, spec, t, 360, regions, 130);
  else {
    ctx.fillStyle = t.accentOnPrimary;
    ctx.fillRect(0, 0, W, 14);
  }

  drawHead(ctx, spec, t, RESULT_H, margin, 96, 300, 200, regions);
  drawRows(ctx, spec, t, RESULT_H, { top: 340, rowH: 216, gap: 16, margin }, regions);

  // First moment (after "Make my post" this is the scorers line).
  const momentTop = 830;
  const onItem = spec.pieces ? (r: PieceRect) => piece(spec, { layer: "scorers", kind: "slide", ...r }, W, RESULT_H) : undefined;
  // A pack export has no moment when there's nothing to say (a junior team, or no scorers given), and no next game.
  if (!spec.pack || brief.notes[0].trim()) {
    layer(ctx, spec.build, "scorers", () => drawMoment(ctx, t, brief.notes[0], margin + 28, momentTop, contentW - 28, 2, [32, 22], undefined, onItem));
    regions.push({ field: "notes.0", label: "Edit note 1", x: margin, y: momentTop - 8, w: contentW, h: 100 });
  }

  const nextTop = 960;
  if (!spec.pack?.omitNext) {
    layer(ctx, spec.build, "next", () => drawNext(ctx, spec, t, margin, nextTop, 128));
    regions.push({ field: "nextFixture.opponent", label: "Edit next fixture", x: margin, y: nextTop, w: contentW, h: 128 });
    piece(spec, { layer: "next", kind: "wipe", x: margin, y: nextTop, w: contentW, h: 128 }, W, RESULT_H);
  }

  drawSponsorStrip(ctx, t, brief, stripY, stripH, margin, true, spec.sponsors?.feed);
  regions.push({ field: "sponsorWording", label: "Edit sponsor", x: 0, y: stripY, w: W, h: stripH });
  if (spec.fictional) fictionalTag(ctx, t, W / 2, stripY - 64);
  if (spec.pack?.tag) packTag(ctx, t, spec.pack.tag, W / 2, stripY - 64 - (spec.fictional ? 52 : 0));
  ctx.restore();
  return regions;
}

export function drawScorelineStory(ctx: CanvasRenderingContext2D, spec: GraphicSpec): Region[] {
  const { brief } = spec;
  const t = themeFor(brief);
  const margin = 72;
  const contentW = W - margin * 2;
  const regions: Region[] = [];

  ctx.save();
  ctx.clearRect(0, 0, W, STORY_H);
  ctx.fillStyle = t.primary;
  ctx.fillRect(0, 0, W, STORY_H);
  if (spec.photo) drawPhotoBand(ctx, spec, t, 560, regions, 140);
  else {
    ctx.fillStyle = t.accentOnPrimary;
    ctx.fillRect(0, 0, W, 18);
  }

  // Everything critical sits inside the story safe area (250–1620).
  drawHead(ctx, spec, t, STORY_H, margin, 300, 500, 220, regions);
  drawRows(ctx, spec, t, STORY_H, { top: 540, rowH: 224, gap: 16, margin }, regions);

  // All three moments, numbered. Heights are measured first so a hidden layer never shifts the rest.
  // A pack export skips empty moments.
  const notes = spec.pack ? brief.notes.filter((n) => n.trim()) : brief.notes;
  const x = margin + 56;
  const maxWidth = contentW - 56;
  let y = 1060;
  const tops = notes.map((note) => {
    const top = y;
    y += momentHeight(ctx, note, maxWidth, 2, [34, 22]) + 22;
    return top;
  });
  layer(ctx, spec.build, "scorers", () => {
    notes.forEach((note, i) => drawMoment(ctx, t, note, x, tops[i], maxWidth, 2, [34, 22], String(i + 1)));
  });
  notes.forEach((_, i) => regions.push({ field: `notes.${i}`, label: `Edit note ${i + 1}`, x: margin, y: tops[i] - 6, w: contentW, h: (tops[i + 1] ?? y) - tops[i] }));
  notes.forEach((_, i) => piece(spec, { layer: "scorers", kind: "slide", x: x - 62, y: tops[i] - 6, w: W - margin - x + 70, h: (tops[i + 1] ?? y) - tops[i] - 22 + 16 }, W, STORY_H));

  const nextTop = Math.max(y + 8, 1380);
  if (!spec.pack?.omitNext) {
    layer(ctx, spec.build, "next", () => drawNext(ctx, spec, t, margin, nextTop, 124));
    regions.push({ field: "nextFixture.opponent", label: "Edit next fixture", x: margin, y: nextTop, w: contentW, h: 124 });
    piece(spec, { layer: "next", kind: "wipe", x: margin, y: nextTop, w: contentW, h: 124 }, W, STORY_H);
  }

  const stripH = 80;
  const stripY = 1540;
  drawSponsorStrip(ctx, t, brief, stripY, stripH, margin, false, spec.sponsors?.story);
  regions.push({ field: "sponsorWording", label: "Edit sponsor", x: 0, y: stripY, w: W, h: stripH });
  if (spec.fictional) fictionalTag(ctx, t, W / 2, stripY + stripH + 40);
  if (spec.pack?.tag) packTag(ctx, t, spec.pack.tag, W / 2, stripY + stripH + 40 + (spec.fictional ? 52 : 0));
  ctx.restore();
  return regions;
}
