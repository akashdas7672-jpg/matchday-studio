// Ported from Sponsor Proof (akashdas-dasnogood/sponsor-proof-with-git@d6f5cf3, lib/decimal.ts). Logic unchanged.
/**
 * Exact quantity arithmetic. Quantities are limited to three decimal places and
 * are summed as scaled integers so that 0.1 + 0.2 is exactly 0.3.
 */
export const QUANTITY_SCALE = 1000;
export const QUANTITY_PATTERN = /^-?\d{1,12}(\.\d{1,3})?$/;

export type QuantityParse = { ok: true; value: number } | { ok: false; error: string };

export function parseQuantity(raw: string): QuantityParse {
  const s = raw.trim();
  if (s === "") return { ok: false, error: "is required" };
  if (!QUANTITY_PATTERN.test(s)) {
    return { ok: false, error: "must be a plain number with at most 3 decimal places (no commas or symbols)" };
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return { ok: false, error: "is not a finite number" };
  return { ok: true, value: n };
}

export function parseInteger(raw: string): QuantityParse {
  const s = raw.trim();
  if (s === "") return { ok: false, error: "is required" };
  if (!/^-?\d{1,15}$/.test(s)) return { ok: false, error: "must be a whole number (no commas, decimals or symbols)" };
  const n = Number(s);
  if (!Number.isSafeInteger(n)) return { ok: false, error: "is too large" };
  return { ok: true, value: n };
}

export function scale(n: number): number {
  return Math.round(n * QUANTITY_SCALE);
}

export function unscale(i: number): number {
  return i / QUANTITY_SCALE;
}

/** Sum using integer arithmetic so no floating-point drift accumulates. */
export function sumExact(values: number[]): number {
  return unscale(values.reduce((acc, v) => acc + scale(v), 0));
}

export function compareQuantity(a: number, b: number): number {
  return scale(a) - scale(b);
}

export interface Fulfillment {
  /** Percentage of the promise covered by verified delivery, capped at 100, one decimal place. */
  pct: number;
  /** Uncapped percentage, one decimal place. */
  rawPct: number;
  /** Verified quantity above the promise (0 when not overdelivered). */
  overdelivery: number;
}

export function fulfillment(verified: number, promised: number): Fulfillment {
  const sv = scale(verified);
  const sp = scale(promised);
  if (sp <= 0) return { pct: 0, rawPct: 0, overdelivery: 0 };
  const rawPct = Math.round((sv * 1000) / sp) / 10;
  return {
    pct: Math.min(100, rawPct),
    rawPct,
    overdelivery: sv > sp ? unscale(sv - sp) : 0,
  };
}

/** Render a quantity without floating-point noise (e.g. 0.30000000000000004 -> "0.3"). */
export function formatQuantity(n: number): string {
  const v = unscale(scale(n));
  return Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/\.?0+$/, "");
}

export function formatInteger(n: number): string {
  return new Intl.NumberFormat("en-GB").format(n);
}
