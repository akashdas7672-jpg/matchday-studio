// Ported from Sponsor Proof (akashdas-dasnogood/sponsor-proof-with-git@d6f5cf3, lib/dates.ts). Logic unchanged.
/**
 * Calendar-date helpers. Dates are handled as plain YYYY-MM-DD strings so that
 * no timezone conversion can shift a delivery into a different day.
 */
export type ISODate = string;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Returns the normalised date string, or null when the input is not a real calendar date. */
export function parseISODate(input: string): ISODate | null {
  const s = input.trim();
  const m = ISO_DATE_RE.exec(s);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || year > 2200) return null;
  if (month < 1 || month > 12) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return null;
  return s;
}

export function isISODate(input: string): boolean {
  return parseISODate(input) !== null;
}

/** Lexical comparison is chronological for valid YYYY-MM-DD strings. */
export function compareDates(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isOnOrBefore(a: ISODate, b: ISODate): boolean {
  return compareDates(a, b) <= 0;
}

export function isWithin(date: ISODate, start: ISODate, end: ISODate): boolean {
  return compareDates(date, start) >= 0 && compareDates(date, end) <= 0;
}

export function formatDate(date: ISODate): string {
  const m = ISO_DATE_RE.exec(date);
  if (!m) return date;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** Today's date in the local calendar, as YYYY-MM-DD. */
export function todayISO(now: Date = new Date()): ISODate {
  const y = now.getFullYear();
  const mo = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}
