/**
 * Deterministic text fitting for canvas graphics. Works against any object
 * with a `font` property and `measureText`, so it is unit-testable without a
 * browser. All sizes are in canvas pixels.
 */

export interface Measurer {
  font: string;
  measureText(text: string): { width: number };
}

/** Artwork headline face: heavy condensed sports type with robust fallbacks. */
export const DISPLAY = `"Barlow Condensed", "Arial Narrow", Impact, "Helvetica Neue", Arial, sans-serif`;
/** Artwork body face for long text. */
export const BODY = `"Instrument Sans", "Helvetica Neue", Helvetica, Arial, sans-serif`;

export function fontString(weight: number, size: number, family: string): string {
  return `${weight} ${Math.round(size)}px ${family}`;
}

export function measure(m: Measurer, text: string, font: string): number {
  m.font = font;
  return m.measureText(text).width;
}

export interface FitOptions {
  family: string;
  weight: number;
  maxWidth: number;
  maxSize: number;
  minSize: number;
}

export interface FitResult {
  size: number;
  text: string;
  width: number;
  truncated: boolean;
}

/** Shrink a single line until it fits; ellipsize at minSize if it still overflows. */
export function fitSingleLine(m: Measurer, raw: string, opts: FitOptions): FitResult {
  const text = raw.trim();
  let size = opts.maxSize;
  while (size > opts.minSize) {
    const w = measure(m, text, fontString(opts.weight, size, opts.family));
    if (w <= opts.maxWidth) return { size, text, width: w, truncated: false };
    size -= size > 60 ? 4 : 2;
  }
  size = opts.minSize;
  const font = fontString(opts.weight, size, opts.family);
  let w = measure(m, text, font);
  if (w <= opts.maxWidth) return { size, text, width: w, truncated: false };
  let cut = text;
  while (cut.length > 1) {
    cut = cut.slice(0, -1).trimEnd();
    w = measure(m, `${cut}…`, font);
    if (w <= opts.maxWidth) return { size, text: `${cut}…`, width: w, truncated: true };
  }
  return { size, text: "…", width: measure(m, "…", font), truncated: true };
}

/** Greedy word wrap. Words longer than the line are broken by character. */
export function wrapText(m: Measurer, text: string, font: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  const push = () => {
    if (current) lines.push(current);
    current = "";
  };
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(m, candidate, font) <= maxWidth) {
      current = candidate;
      continue;
    }
    push();
    if (measure(m, word, font) <= maxWidth) {
      current = word;
      continue;
    }
    // Break an over-long word by characters.
    let chunk = "";
    for (const ch of word) {
      if (measure(m, chunk + ch, font) <= maxWidth) {
        chunk += ch;
      } else {
        if (chunk) lines.push(chunk);
        chunk = ch;
      }
    }
    current = chunk;
  }
  push();
  return lines;
}

export interface ParagraphOptions extends FitOptions {
  maxLines: number;
}

export interface ParagraphResult {
  size: number;
  lines: string[];
  truncated: boolean;
}

/** Shrink a paragraph until it fits within maxLines; ellipsize the last line if needed. */
export function fitParagraph(m: Measurer, text: string, opts: ParagraphOptions): ParagraphResult {
  let size = opts.maxSize;
  while (size >= opts.minSize) {
    const lines = wrapText(m, text, fontString(opts.weight, size, opts.family), opts.maxWidth);
    if (lines.length <= opts.maxLines) return { size, lines, truncated: false };
    size -= 2;
  }
  size = opts.minSize;
  const font = fontString(opts.weight, size, opts.family);
  const lines = wrapText(m, text, font, opts.maxWidth).slice(0, opts.maxLines);
  let last = lines[lines.length - 1] ?? "";
  while (last.length > 1 && measure(m, `${last}…`, font) > opts.maxWidth) {
    last = last.slice(0, -1).trimEnd();
  }
  lines[lines.length - 1] = `${last}…`;
  return { size, lines, truncated: true };
}

/** Relative luminance (sRGB) of a #rrggbb colour. */
export function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Fixed neutrals used inside artwork for legibility. Club colours supply everything else. */
export const PALETTE = {
  navy: "#111827",
  paper: "#FFFFFF",
  green: "#1B7F4C",
};

/** Readable ink colour on a given background. */
export function inkOn(bgHex: string): string {
  return luminance(bgHex) > 0.4 ? PALETTE.navy : PALETTE.paper;
}

export interface NameFit {
  size: number;
  lines: string[];
  /** Total block height in px (lines × line height). */
  height: number;
  widest: number;
}

/**
 * Fit a club or opponent name: one line where it stays legible, otherwise
 * two lines at a still-large size. Only ellipsizes as a last resort.
 */
export function fitName(
  m: Measurer,
  raw: string,
  opts: { family: string; weight: number; maxWidth: number; maxSize: number; singleMin: number; twoLineMax: number; minSize: number },
): NameFit {
  const one = fitSingleLine(m, raw, { family: opts.family, weight: opts.weight, maxWidth: opts.maxWidth, maxSize: opts.maxSize, minSize: opts.singleMin });
  if (!one.truncated && one.size >= opts.singleMin) {
    return { size: one.size, lines: [one.text], height: one.size, widest: one.width };
  }
  const para = fitParagraph(m, raw, { family: opts.family, weight: opts.weight, maxWidth: opts.maxWidth, maxLines: 2, maxSize: opts.twoLineMax, minSize: opts.minSize });
  const font = fontString(opts.weight, para.size, opts.family);
  const widest = Math.max(...para.lines.map((l) => measure(m, l, font)));
  const lineH = para.size * 0.92;
  return { size: para.size, lines: para.lines, height: lineH * para.lines.length, widest };
}
