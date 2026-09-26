import type { Ctx } from "./common";
import { drawTracked } from "./common";
import { t } from "../i18n";
import { BODY, fitSingleLine, fontString } from "./text";

/**
 * Sponsors on the strip beyond the single text line: the main sponsor's logo
 * and partner sponsors (from deals that cover the match). Only used when
 * there is something extra to show; a graphic with one text sponsor and no
 * logo never comes here, so it renders exactly as before.
 */

export interface SponsorLogo {
  image: CanvasImageSource;
  width: number;
  height: number;
}

export interface PartnerMark {
  name: string;
  logo: SponsorLogo | null;
}

export interface SponsorMarks {
  /** Logo of the sponsor named in the strip's text, if it has one. */
  primaryLogo: SponsorLogo | null;
  partners: PartnerMark[];
  /** The label over the right-hand group; by default PARTNER or PARTNERS. A "powered by" sponsor sets POWERED BY. */
  label?: string;
}

export function hasMarks(m: SponsorMarks | null | undefined): m is SponsorMarks {
  return Boolean(m && (m.primaryLogo || m.partners.length > 0));
}

interface Strip {
  /** The strip's own text line (sponsorLine), possibly empty. */
  text: string;
  ink: string;
  y: number;
  h: number;
  W: number;
  margin: number;
  maxSize: number;
  minSize: number;
}

const GAP = 16;
const DOT = " · ";

/** Logo size inside a box, keeping its shape and never wider than maxW. */
function logoSize(logo: SponsorLogo, h: number, maxW: number): { w: number; h: number } {
  const ratio = logo.width > 0 && logo.height > 0 ? logo.width / logo.height : 3;
  const w = Math.min(maxW, h * ratio);
  return { w, h: w / ratio };
}

/** Partner marks laid out in one line: [logo] name · [logo] name. Returns the width used. */
function partnerLine(ctx: Ctx, partners: PartnerMark[], logoH: number, maxW: number, draw: { x: number; cy: number } | null): { width: number; size: number; names: boolean } {
  for (const names of [true, false]) {
    for (let size = 24; size >= 14; size -= 2) {
      ctx.font = fontString(600, size, BODY);
      const dotW = ctx.measureText(DOT).width;
      const widths = partners.map((p) => {
        const lw = p.logo ? logoSize(p.logo, logoH, logoH * 3).w : 0;
        const showName = names || !p.logo;
        const nw = showName ? ctx.measureText(p.name).width : 0;
        return lw + (lw && nw ? 8 : 0) + nw;
      });
      const width = widths.reduce((a, b) => a + b, 0) + dotW * (partners.length - 1);
      if (width > maxW && !(names === false && size === 14)) continue;
      if (draw) {
        let x = draw.x;
        partners.forEach((p, i) => {
          if (i > 0) {
            ctx.fillText(DOT, x, draw.cy);
            x += dotW;
          }
          if (p.logo) {
            const s = logoSize(p.logo, logoH, logoH * 3);
            ctx.drawImage(p.logo.image, x, draw.cy - s.h / 2, s.w, s.h);
            x += s.w + (names || !p.logo ? 8 : 0);
          }
          if (names || !p.logo) {
            ctx.fillText(p.name, x, draw.cy);
            x += ctx.measureText(p.name).width;
          }
        });
      }
      return { width: Math.min(width, maxW), size, names };
    }
  }
  return { width: maxW, size: 14, names: false };
}

export function drawSponsorMarks(ctx: Ctx, marks: SponsorMarks, s: Strip) {
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = s.ink;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const cy = s.y + s.h / 2 + 1;
  const inner = s.W - s.margin * 2;
  const hasPrimary = Boolean(s.text || marks.primaryLogo);

  // Partners: a small tracked label over one line of marks, right-aligned (or centred when alone).
  let primaryRight = s.W - s.margin;
  if (marks.partners.length) {
    const label = marks.label ?? (marks.partners.length === 1 ? t("graphic.partner") : t("graphic.partners"));
    const zoneMax = hasPrimary ? inner * 0.44 : inner;
    const logoH = s.h * 0.34;
    const measured = partnerLine(ctx, marks.partners, logoH, zoneMax, null);
    ctx.font = fontString(700, 13, BODY);
    const labelW = [...label].reduce((a, c) => a + ctx.measureText(c).width, 0) + 3 * (label.length - 1);
    const zoneW = Math.max(measured.width, labelW);
    const left = hasPrimary ? s.W - s.margin - zoneW : s.W / 2 - zoneW / 2;
    drawTracked(ctx, label, left, s.y + s.h * 0.3, 3, "left");
    ctx.font = fontString(600, measured.size, BODY);
    partnerLine(ctx, marks.partners, logoH, zoneMax, { x: left, cy: s.y + s.h * 0.64 });
    if (hasPrimary) {
      const divX = left - 28;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(divX, s.y + s.h * 0.2, 2, s.h * 0.6);
      ctx.globalAlpha = 1;
      primaryRight = divX - 28;
    }
  }

  // Main sponsor: logo then its line, centred in the space left of the partners.
  if (hasPrimary) {
    const zoneL = s.margin;
    const zoneW = primaryRight - zoneL;
    const logo = marks.primaryLogo ? logoSize(marks.primaryLogo, s.h * 0.56, zoneW * 0.35) : null;
    const textMax = zoneW - (logo ? logo.w + (s.text ? GAP : 0) : 0);
    const fit = s.text ? fitSingleLine(ctx, s.text, { family: BODY, weight: 600, maxWidth: textMax, maxSize: s.maxSize, minSize: s.minSize }) : null;
    const total = (logo ? logo.w : 0) + (logo && fit ? GAP : 0) + (fit ? fit.width : 0);
    let x = zoneL + (zoneW - total) / 2;
    if (logo && marks.primaryLogo) {
      ctx.drawImage(marks.primaryLogo.image, x, cy - logo.h / 2, logo.w, logo.h);
      x += logo.w + (fit ? GAP : 0);
    }
    if (fit) {
      ctx.font = fontString(600, fit.size, BODY);
      ctx.fillText(fit.text, x, cy);
    }
  }
  ctx.restore();
}

/** A short signature of the sponsors drawn, so a canvas redraws when a partner or a decoded logo changes. */
export function marksKey(s: { feed?: SponsorMarks | null; story?: SponsorMarks | null } | null | undefined): string {
  if (!s) return "";
  const one = (m: SponsorMarks | null | undefined) => (m ? `${m.primaryLogo ? `L${m.primaryLogo.width}x${m.primaryLogo.height}` : ""}[${m.partners.map((p) => `${p.name}${p.logo ? `:L${p.logo.width}x${p.logo.height}` : ""}`).join(",")}]` : "-");
  return `${one(s.feed)}/${one(s.story)}`;
}
