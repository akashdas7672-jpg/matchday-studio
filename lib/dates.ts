/**
 * Real calendar-date validation for YYYY-MM-DD strings. `Date.parse` accepts
 * impossible days such as 2026-02-30 and silently rolls them forward, so it
 * must not be used to decide whether a date is valid.
 */

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  const table = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return table[month - 1] ?? 0;
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidIsoDate(value: string): boolean {
  const m = ISO.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || year > 2200) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > daysInMonth(year, month)) return false;
  return true;
}

/** Midday UTC Date for a valid ISO day, or null. Never rolls invalid dates forward. */
export function parseIsoDate(value: string): Date | null {
  if (!isValidIsoDate(value)) return null;
  return new Date(`${value}T12:00:00Z`);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD from parts, or null if the day does not exist. */
export function isoFromParts(year: number, month: number, day: number): string | null {
  const iso = `${year}-${pad(month)}-${pad(day)}`;
  return isValidIsoDate(iso) ? iso : null;
}

/** Calendar arithmetic on a valid ISO day (timezone-safe). */
export function addDays(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(iso: string): number {
  return parseIsoDate(iso)?.getUTCDay() ?? 0;
}

/** Today on the user's own calendar (not UTC), as YYYY-MM-DD. */
export function localIsoToday(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
