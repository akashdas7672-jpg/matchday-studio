import { RESULT_WORD, resultKind, shortDate, sponsorLine } from "../format";
import { drawSponsorMarks, hasMarks } from "./sponsors";
import {
  type GraphicSpec,
  type Region,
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
import { drawScorelineResult } from "./scoreline";
import { BODY, DISPLAY, fitName, fitSingleLine, fontString, type NameFit } from "./text";

export { hexWithAlpha };
export const RESULT_W = 1080;
export const RESULT_H = 1350;

/**
 * 1080×1350 result graphic. Deterministic: the same brief always produces
 * the same pixels. Two compositions: typography-led without a photo, and a
 * deliberate top-anchored photo crop with a solid score block when a
 * permissioned photo is supplied. Returns the editable regions.
 */
export function drawResultGraphic(ctx: CanvasRenderingContext2D, spec: GraphicSpec): Region[] {
  if (spec.layout === "scoreline") return drawScorelineResult(ctx, spec);
  const { brief, photo } = spec;
  const t = themeFor(brief);
  const W = RESULT_W;
  const H = RESULT_H;
  const margin = 80;
  const contentW = W - margin * 2;
  const regions: Region[] = [];
  const kind = resultKind(brief.clubScore, brief.opponentScore);

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = t.primary;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";

  const stripH = 100;
  const stripY = H - stripH;

  if (photo) {
    // Photo composition: top-anchored crop, then a solid score block.
    const photoH = 700;
    drawCover(ctx, photo, 0, 0, W, photoH, 0.15);
    const scrim = ctx.createLinearGradient(0, 0, 0, 260);
    scrim.addColorStop(0, hexWithAlpha(t.primary, 0.75));
    scrim.addColorStop(1, hexWithAlpha(t.primary, 0));
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, 260);
    const fade = ctx.createLinearGradient(0, photoH - 260, 0, photoH);
    fade.addColorStop(0, hexWithAlpha(t.primary, 0));
    fade.addColorStop(1, hexWithAlpha(t.primary, 1));
    ctx.fillStyle = fade;
    ctx.fillRect(0, photoH - 260, W, 260);
    regions.push({ field: "photo", label: "Change photo", x: 0, y: 0, w: W, h: photoH - 200 });

    // Header over the photo.
    ctx.fillStyle = t.accentOnPrimary;
    ctx.font = fontString(900, 60, DISPLAY);
    ctx.textAlign = "left";
    ctx.fillText("FULL TIME", margin, 130);
    ctx.fillStyle = t.ink;
    ctx.font = fontString(600, 24, BODY);
    drawTracked(ctx, `${shortDate(brief.matchDate)} · ${brief.homeAway}`, W - margin, 124, 3, "right");
    regions.push({ field: "matchDate", label: "Edit match date", x: W / 2, y: 90, w: W / 2 - margin, h: 50 });

    // Score block.
    const club = fitName(ctx, brief.clubName.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: 78, singleMin: 52, twoLineMax: 56, minSize: 34 });
    ctx.fillStyle = t.ink;
    ctx.textAlign = "center";
    drawNameBlock(ctx, club, W / 2, 800);
    regions.push({ field: "clubName", label: "Edit club name", x: margin, y: 800 - club.height, w: contentW, h: club.height + 12 });

    const score = fitSingleLine(ctx, `${brief.clubScore}  ${brief.opponentScore}`, { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: 300, minSize: 160 });
    const scoreY = 955;
    layer(ctx, spec.build, "score", () => {
      ctx.font = fontString(900, score.size, DISPLAY);
      ctx.textBaseline = "middle";
      ctx.fillText(score.text, W / 2, scoreY);
      drawScoreBar(ctx, t.accentOnPrimary, W / 2, scoreY, score.size, ctx.measureText("  ").width);
      ctx.textBaseline = "alphabetic";
    });
    regions.push({ field: "clubScore", label: "Edit score", x: W / 2 - score.width / 2 - 20, y: scoreY - score.size * 0.42, w: score.width + 40, h: score.size * 0.84 });

    const opp = fitName(ctx, brief.opponent.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: 78, singleMin: 52, twoLineMax: 56, minSize: 34 });
    ctx.fillStyle = t.ink;
    drawNameBlock(ctx, opp, W / 2, 1140 - (opp.lines.length > 1 ? 0 : 0), true);
    regions.push({ field: "opponent", label: "Edit opponent", x: margin, y: 1140 - opp.size, w: contentW, h: opp.height + 12 });

    layer(ctx, spec.build, "word", () => drawChip(ctx, t.chip, t.chipInk, RESULT_WORD[kind], W / 2, 1168, 40, 58, spec));
    scorePieces(spec, W / 2, scoreY, score.size, score.width, W, H);
    ctx.fillStyle = t.ink;
    const venue = fitSingleLine(ctx, brief.venue, { family: BODY, weight: 500, maxWidth: contentW, maxSize: 26, minSize: 18 });
    ctx.font = fontString(500, venue.size, BODY);
    ctx.textAlign = "right";
    ctx.fillText(venue.text, W - margin, 1215);
    ctx.textAlign = "center";
    regions.push({ field: "venue", label: "Edit venue", x: margin, y: 1190, w: contentW, h: 36 });
  } else {
    // Typography-led composition: everything hangs off the score.
    ctx.fillStyle = t.accentOnPrimary;
    ctx.fillRect(0, 0, 26, H - stripH);

    ctx.fillStyle = t.accentOnPrimary;
    ctx.font = fontString(900, 68, DISPLAY);
    ctx.textAlign = "left";
    ctx.fillText("FULL TIME", margin, 138);
    ctx.fillStyle = t.ink;
    ctx.font = fontString(600, 24, BODY);
    drawTracked(ctx, `${shortDate(brief.matchDate)} · ${brief.homeAway}`, W - margin, 130, 3, "right");
    ctx.fillStyle = hexWithAlpha(t.ink, 0.35);
    ctx.fillRect(margin, 170, contentW, 2);
    regions.push({ field: "matchDate", label: "Edit match date", x: W / 2, y: 96, w: W / 2 - margin, h: 50 });

    const club = fitName(ctx, brief.clubName.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: 116, singleMin: 64, twoLineMax: 76, minSize: 40 });
    ctx.fillStyle = t.ink;
    ctx.textAlign = "center";
    drawNameBlock(ctx, club, W / 2, 340);
    regions.push({ field: "clubName", label: "Edit club name", x: margin, y: 340 - club.height, w: contentW, h: club.height + 14 });

    const score = fitSingleLine(ctx, `${brief.clubScore}  ${brief.opponentScore}`, { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: 560, minSize: 220 });
    const scoreY = 640;
    layer(ctx, spec.build, "score", () => {
      ctx.font = fontString(900, score.size, DISPLAY);
      ctx.textBaseline = "middle";
      ctx.fillText(score.text, W / 2, scoreY);
      drawScoreBar(ctx, t.accentOnPrimary, W / 2, scoreY, score.size, ctx.measureText("  ").width);
      ctx.textBaseline = "alphabetic";
    });
    regions.push({ field: "clubScore", label: "Edit score", x: W / 2 - score.width / 2 - 20, y: scoreY - score.size * 0.42, w: score.width + 40, h: score.size * 0.84 });

    const opp = fitName(ctx, brief.opponent.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: 116, singleMin: 64, twoLineMax: 76, minSize: 40 });
    ctx.fillStyle = t.ink;
    drawNameBlock(ctx, opp, W / 2, 960, true);
    const oppBottom = 960 + (opp.lines.length > 1 ? opp.height - opp.size : 0);
    regions.push({ field: "opponent", label: "Edit opponent", x: margin, y: 960 - opp.size, w: contentW, h: opp.height + 14 });

    const chipY = Math.max(1000, oppBottom + 30);
    layer(ctx, spec.build, "word", () => drawChip(ctx, t.chip, t.chipInk, RESULT_WORD[kind], W / 2, chipY, 44, 64, spec));
    scorePieces(spec, W / 2, scoreY, score.size, score.width, W, H);

    // Venue sits a fixed distance below the chip so wrapped names never collide with it.
    const venueY = chipY + 64 + 46;
    const venue = fitSingleLine(ctx, brief.venue, { family: BODY, weight: 500, maxWidth: contentW, maxSize: 30, minSize: 20 });
    ctx.font = fontString(500, venue.size, BODY);
    ctx.fillStyle = t.ink;
    ctx.fillText(venue.text, W / 2, venueY);
    regions.push({ field: "venue", label: "Edit venue", x: margin, y: venueY - 30, w: contentW, h: 44 });
  }

  // Sponsor strip: fixed white for legibility whatever the club colours.
  ctx.fillStyle = t.paper;
  ctx.fillRect(0, stripY, W, stripH);
  const stripText = sponsorLine(brief);
  ctx.fillStyle = t.navy;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const marks = spec.sponsors?.feed;
  if (hasMarks(marks)) {
    drawSponsorMarks(ctx, marks, { text: stripText, ink: t.navy, y: stripY, h: stripH, W, margin, maxSize: 32, minSize: 20 });
  } else if (stripText) {
    const s = fitSingleLine(ctx, stripText, { family: BODY, weight: 600, maxWidth: contentW, maxSize: 32, minSize: 20 });
    ctx.font = fontString(600, s.size, BODY);
    ctx.fillText(s.text, W / 2, stripY + stripH / 2);
  } else {
    ctx.font = fontString(600, 22, BODY);
    drawTracked(ctx, "GRASSROOTS FOOTBALL", W / 2, stripY + stripH / 2 + 1, 4);
  }
  ctx.textBaseline = "alphabetic";
  regions.push({ field: "sponsorWording", label: "Edit sponsor", x: 0, y: stripY, w: W, h: stripH });

  if (spec.fictional) fictionalTag(ctx, t, W / 2, stripY - 56);
  if (spec.pack?.tag) packTag(ctx, t, spec.pack.tag, W / 2, stripY - 56 - (spec.fictional ? 52 : 0));
  ctx.restore();
  return regions;
}

/**
 * Draw a fitted name block. `baseline` is the baseline of the first line;
 * with `growDown` the extra lines hang below it, otherwise they stack above.
 */
function drawNameBlock(ctx: CanvasRenderingContext2D, fit: NameFit, cx: number, baseline: number, growDown = false) {
  ctx.font = fontString(900, fit.size, DISPLAY);
  const lineH = fit.size * 0.92;
  const startY = growDown ? baseline : baseline - lineH * (fit.lines.length - 1);
  fit.lines.forEach((line, i) => ctx.fillText(line, cx, startY + i * lineH));
}

function drawScoreBar(ctx: CanvasRenderingContext2D, colour: string, cx: number, cy: number, size: number, gapW: number) {
  ctx.fillStyle = colour;
  const barW = Math.max(14, gapW * 0.3);
  const barH = size * 0.34;
  roundRect(ctx, cx - barW / 2, cy - barH / 2, barW, barH, 4);
  ctx.fill();
}

/** The score's two halves flip like scoreboard tiles. */
export function scorePieces(spec: GraphicSpec, cx: number, cy: number, size: number, width: number, W: number, H: number) {
  const half = width / 2 + 24;
  const top = cy - size * 0.56;
  piece(spec, { layer: "score", kind: "flip", x: cx - half, y: top, w: half, h: size * 1.12 }, W, H);
  piece(spec, { layer: "score", kind: "flip", x: cx, y: top, w: half, h: size * 1.12 }, W, H);
}

function drawChip(ctx: CanvasRenderingContext2D, fill: string, ink: string, word: string, cx: number, y: number, fontSize: number, h: number, spec?: GraphicSpec) {
  ctx.font = fontString(800, fontSize, DISPLAY);
  const w = ctx.measureText(word).width + 64;
  if (spec) piece(spec, { layer: "word", kind: "slam", origin: "center", x: cx - w / 2 - 8, y: y - 8, w: w + 16, h: h + 16 }, RESULT_W, RESULT_H);
  ctx.fillStyle = fill;
  roundRect(ctx, cx - w / 2, y, w, h, 6);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(word, cx, y + h / 2 + 2);
  ctx.textBaseline = "alphabetic";
}
