import { RESULT_WORD, friendlyTime, resultKind, shortDate, sponsorLine } from "../format";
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
import { scorePieces } from "./result";
import { drawScorelineStory } from "./scoreline";
import { BODY, DISPLAY, fitName, fitParagraph, fitSingleLine, fontString, inkOn, type NameFit } from "./text";

export const STORY_W = 1080;
export const STORY_H = 1920;

/** Platform-safe area for stories: keep critical content inside. */
const SAFE_TOP = 250;
const SAFE_BOTTOM = 1620;

/**
 * 1080×1920 story graphic composed for the vertical ratio: the score stack
 * up top, the three match notes as cards, the next fixture, then the sponsor
 * strip. With a photo, the crop is top-anchored and fades into the club
 * colour before the score. Returns the editable regions.
 */
export function drawStoryGraphic(ctx: CanvasRenderingContext2D, spec: GraphicSpec): Region[] {
  if (spec.layout === "scoreline") return drawScorelineStory(ctx, spec);
  const { brief, photo } = spec;
  const t = themeFor(brief);
  const W = STORY_W;
  const H = STORY_H;
  const margin = 72;
  const contentW = W - margin * 2;
  const regions: Region[] = [];

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = t.primary;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  let y = SAFE_TOP + 20;

  if (photo) {
    const photoH = 720;
    drawCover(ctx, photo, 0, 0, W, photoH, 0.15);
    const scrim = ctx.createLinearGradient(0, 0, 0, 360);
    scrim.addColorStop(0, hexWithAlpha(t.primary, 0.8));
    scrim.addColorStop(1, hexWithAlpha(t.primary, 0));
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, 360);
    const fade = ctx.createLinearGradient(0, photoH - 300, 0, photoH);
    fade.addColorStop(0, hexWithAlpha(t.primary, 0));
    fade.addColorStop(1, hexWithAlpha(t.primary, 1));
    ctx.fillStyle = fade;
    ctx.fillRect(0, photoH - 300, W, 300);
    regions.push({ field: "photo", label: "Change photo", x: 0, y: 300, w: W, h: 260 });
  } else {
    ctx.fillStyle = t.accentOnPrimary;
    ctx.fillRect(0, 0, W, 18);
  }

  // Header label.
  ctx.fillStyle = t.ink;
  ctx.font = fontString(600, 26, BODY);
  drawTracked(ctx, `FULL TIME · ${shortDate(brief.matchDate)} · ${brief.homeAway}`, W / 2, y, 4);
  regions.push({ field: "matchDate", label: "Edit match date", x: margin, y: y - 30, w: contentW, h: 44 });

  // Club / score / opponent stack. With a photo the stack starts lower.
  y = photo ? 700 : 400;
  const club = fitName(ctx, brief.clubName.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: 96, singleMin: 56, twoLineMax: 64, minSize: 36 });
  ctx.fillStyle = t.ink;
  drawNameBlock(ctx, club, W / 2, y);
  regions.push({ field: "clubName", label: "Edit club name", x: margin, y: y - club.height, w: contentW, h: club.height + 12 });

  const score = fitSingleLine(ctx, `${brief.clubScore}  ${brief.opponentScore}`, { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: photo ? 300 : 360, minSize: 160 });
  const scoreY = y + (photo ? 165 : 190);
  layer(ctx, spec.build, "score", () => {
    ctx.font = fontString(900, score.size, DISPLAY);
    ctx.textBaseline = "middle";
    ctx.fillText(score.text, W / 2, scoreY);
    const gapW = ctx.measureText("  ").width;
    ctx.fillStyle = t.accentOnPrimary;
    const barW = Math.max(12, gapW * 0.3);
    const barH = score.size * 0.34;
    roundRect(ctx, W / 2 - barW / 2, scoreY - barH / 2, barW, barH, 4);
    ctx.fill();
    ctx.textBaseline = "alphabetic";
  });
  regions.push({ field: "clubScore", label: "Edit score", x: W / 2 - score.width / 2 - 20, y: scoreY - score.size * 0.42, w: score.width + 40, h: score.size * 0.84 });

  const oppY = scoreY + (photo ? 165 : 190) + 10;
  const opp = fitName(ctx, brief.opponent.toUpperCase(), { family: DISPLAY, weight: 900, maxWidth: contentW, maxSize: 96, singleMin: 56, twoLineMax: 64, minSize: 36 });
  ctx.fillStyle = t.ink;
  drawNameBlock(ctx, opp, W / 2, oppY, true);
  regions.push({ field: "opponent", label: "Edit opponent", x: margin, y: oppY - opp.size, w: contentW, h: opp.height + 12 });

  // Result chip.
  const word = RESULT_WORD[resultKind(brief.clubScore, brief.opponentScore)];
  ctx.font = fontString(800, 38, DISPLAY);
  const chipW = ctx.measureText(word).width + 56;
  const chipH = 56;
  const chipY = oppY + 34 + (opp.lines.length > 1 ? opp.height - opp.size : 0);
  scorePieces(spec, W / 2, scoreY, score.size, score.width, W, H);
  piece(spec, { layer: "word", kind: "slam", origin: "center", x: W / 2 - chipW / 2 - 8, y: chipY - 8, w: chipW + 16, h: chipH + 16 }, W, H);
  layer(ctx, spec.build, "word", () => {
    ctx.fillStyle = t.chip;
    roundRect(ctx, W / 2 - chipW / 2, chipY, chipW, chipH, 6);
    ctx.fill();
    ctx.fillStyle = t.chipInk;
    ctx.textBaseline = "middle";
    ctx.fillText(word, W / 2, chipY + chipH / 2 + 2);
    ctx.textBaseline = "alphabetic";
  });

  // Notes as cards. Positions are fixed before drawing so a hidden build layer never moves what follows.
  // A pack export skips empty notes (a junior team's graphic, or a result with no scorers).
  const notes = spec.pack ? brief.notes.filter((n) => n.trim()) : brief.notes;
  y = chipY + chipH + 70;
  if (notes.length) {
  const notesHeadY = y;
  y += 26;
  const cardH = photo ? 108 : 118;
  const cardGap = 14;
  const cardsTop = y;
  layer(ctx, spec.build, "scorers", () => {
    ctx.fillStyle = t.accentOnPrimary;
    ctx.font = fontString(800, 38, DISPLAY);
    ctx.textAlign = "left";
    ctx.fillText("HOW IT HAPPENED", margin, notesHeadY);
    notes.forEach((note, i) => {
      const cy = cardsTop + i * (cardH + cardGap);
      ctx.fillStyle = t.paper;
      roundRect(ctx, margin, cy, contentW, cardH, 6);
      ctx.fill();
      ctx.fillStyle = t.accentOnPrimary === t.ink ? t.navy : t.accent;
      roundRect(ctx, margin + 16, cy + 16, 40, cardH - 32, 4);
      ctx.fill();
      ctx.font = fontString(900, 36, DISPLAY);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = t.accentOnPrimary === t.ink ? t.paper : inkOn(t.accent);
      ctx.fillText(String(i + 1), margin + 36, cy + cardH / 2 + 2);
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      const para = fitParagraph(ctx, note, { family: BODY, weight: 500, maxWidth: contentW - 100, maxLines: 3, maxSize: 28, minSize: 19 });
      ctx.font = fontString(500, para.size, BODY);
      ctx.fillStyle = t.navy;
      const lineH = para.size * 1.25;
      const blockH = lineH * para.lines.length;
      let ty = cy + (cardH - blockH) / 2 + para.size * 0.85;
      for (const line of para.lines) {
        ctx.fillText(line, margin + 78, ty);
        ty += lineH;
      }
    });
  });
  notes.forEach((_, i) => regions.push({ field: `notes.${i}`, label: `Edit note ${i + 1}`, x: margin, y: cardsTop + i * (cardH + cardGap), w: contentW, h: cardH }));
  piece(spec, { layer: "scorers", kind: "slide", x: margin - 6, y: notesHeadY - 36, w: contentW + 12, h: 48 }, W, H);
  notes.forEach((_, i) => piece(spec, { layer: "scorers", kind: "slide", x: margin - 6, y: cardsTop + i * (cardH + cardGap) - 4, w: contentW + 12, h: cardH + 8 }, W, H));
  y = cardsTop + notes.length * (cardH + cardGap);
  }

  // Next fixture.
  y += 22;
  if (!spec.pack?.omitNext) {
  const nf = brief.nextFixture;
  const fixture = `${nf.homeAway === "home" ? "v" : "at"} ${nf.opponent} · ${shortDate(nf.date)}${nf.time ? ` · ${friendlyTime(nf.time).toUpperCase()}` : ""}`;
  layer(ctx, spec.build, "next", () => {
    ctx.fillStyle = t.accentOnPrimary;
    ctx.font = fontString(800, 38, DISPLAY);
    ctx.textAlign = "left";
    ctx.fillText("NEXT UP", margin, y + 26);
    const fx = fitSingleLine(ctx, fixture.toUpperCase(), { family: DISPLAY, weight: 800, maxWidth: contentW, maxSize: 54, minSize: 28 });
    ctx.font = fontString(800, fx.size, DISPLAY);
    ctx.fillStyle = t.ink;
    ctx.fillText(fx.text, margin, y + 84);
    const venue = fitSingleLine(ctx, nf.venue, { family: BODY, weight: 500, maxWidth: contentW, maxSize: 28, minSize: 18 });
    ctx.font = fontString(500, venue.size, BODY);
    ctx.fillText(venue.text, margin, y + 124);
  });
  regions.push({ field: "nextFixture.opponent", label: "Edit next fixture", x: margin, y: y, w: contentW, h: 140 });
  piece(spec, { layer: "next", kind: "wipe", x: margin - 6, y: y - 12, w: contentW + 12, h: 154 }, W, H);
  }

  // Sponsor strip inside the bottom safe area.
  const stripH = 80;
  const stripY = Math.min(SAFE_BOTTOM - stripH, Math.max(y + 160, 1500));
  const stripText = sponsorLine(brief);
  const marks = spec.sponsors?.story;
  if (hasMarks(marks)) {
    ctx.fillStyle = t.paper;
    ctx.fillRect(0, stripY, W, stripH);
    drawSponsorMarks(ctx, marks, { text: stripText, ink: t.navy, y: stripY, h: stripH, W, margin, maxSize: 30, minSize: 18 });
  } else if (stripText) {
    ctx.fillStyle = t.paper;
    ctx.fillRect(0, stripY, W, stripH);
    const s = fitSingleLine(ctx, stripText, { family: BODY, weight: 600, maxWidth: contentW, maxSize: 30, minSize: 18 });
    ctx.font = fontString(600, s.size, BODY);
    ctx.fillStyle = t.navy;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.text, W / 2, stripY + stripH / 2 + 1);
    ctx.textBaseline = "alphabetic";
  }
  regions.push({ field: "sponsorWording", label: "Edit sponsor", x: 0, y: stripY, w: W, h: stripH });

  if (spec.fictional) fictionalTag(ctx, t, W / 2, Math.min(H - 120, stripY + stripH + 40));
  if (spec.pack?.tag) packTag(ctx, t, spec.pack.tag, W / 2, Math.min(H - 120, stripY + stripH + 40) + (spec.fictional ? 52 : 0));
  ctx.restore();
  return regions;
}

function drawNameBlock(ctx: CanvasRenderingContext2D, fit: NameFit, cx: number, baseline: number, growDown = false) {
  ctx.font = fontString(900, fit.size, DISPLAY);
  const lineH = fit.size * 0.92;
  const startY = growDown ? baseline : baseline - lineH * (fit.lines.length - 1);
  fit.lines.forEach((line, i) => ctx.fillText(line, cx, startY + i * lineH));
}
