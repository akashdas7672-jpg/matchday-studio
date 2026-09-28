import { isoFromParts, weekdayOf } from "../dates";

/**
 * Dates as clubs write them in results lists: "Sat 8 Aug", "8th August
 * 2026", "15/08/2026", "29.08.26", "2026-08-22", "[05/09/2026, 17:12]".
 * Day-first (UK). A date with no year takes the year the season was in
 * that month; the reader says so, unless a weekday on the line confirms it.
 * A weekday that doesn't match the date is flagged, not corrected.
 */

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAY = "(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)";
const WEEKDAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const WEEKDAY_WORDS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface ReadDate {
  date: string | null;
  /** The text that was the date, to take out of the line before reading the rest. */
  raw: string | null;
  notes: string[];
}

/** The year a month falls in, for a season label ("2026/27", or "2026"). */
export function yearForMonth(seasonLabel: string, month: number): { year: number; sure: boolean } {
  const start = Number(seasonLabel.slice(0, 4));
  if (!/\//.test(seasonLabel)) return { year: start, sure: true };
  if (month >= 8) return { year: start, sure: true };
  if (month <= 5) return { year: start + 1, sure: true };
  return { year: start, sure: false };
}

export function readDate(text: string, seasonLabel: string): ReadDate {
  const notes: string[] = [];
  let m: RegExpExecArray | null;
  let y: number | null = null;
  let mo: number | null = null;
  let d: number | null = null;
  let raw: string | null = null;
  let weekday: number | null = null;

  if ((m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text))) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    raw = m[0];
  } else if ((m = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{2}|\d{4})\b/.exec(text) ?? /\b(\d{1,2})-(\d{1,2})-(\d{4})\b/.exec(text) ?? (new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}`, "i").test(text) ? null : /\b(\d{1,2})\/(\d{1,2})\b/.exec(text)))) {
    // With a year: slashes, dots or hyphens. Without one, only a slash ("9/1"), and only if no month is named:
    // a score like 2-1 or overs like 38.2 are never read as dates.
    [d, mo] = [Number(m[1]), Number(m[2])];
    y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : null;
    raw = m[0];
  } else if ((m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\.?(?:,?\\s+(\\d{4}))?\\b`, "i").exec(text))) {
    [d, mo] = [Number(m[1]), MONTHS[m[2].toLowerCase().slice(0, 3)]];
    y = m[3] ? Number(m[3]) : null;
    raw = m[0];
  } else if ((m = new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, "i").exec(text))) {
    [mo, d] = [MONTHS[m[1].toLowerCase().slice(0, 3)], Number(m[2])];
    y = m[3] ? Number(m[3]) : null;
    raw = m[0];
  }
  if (raw) {
    const before = text.slice(0, text.indexOf(raw));
    const w = new RegExp(`\\b${WEEKDAY}\\b\\.?,?\\s*$`, "i").exec(before);
    if (w) {
      weekday = WEEKDAY_INDEX[w[1].toLowerCase().slice(0, 3)];
      raw = `${w[0]}${raw}`;
    }
  }
  if (d === null || mo === null) return { date: null, raw: null, notes };
  if (y === null) {
    const guess = yearForMonth(seasonLabel, mo);
    y = guess.year;
    // A weekday that matches the season's year confirms it ("Fri 21 Aug" is 2026 in 2026/27): nothing to check.
    const confirmed = guess.sure && weekday !== null && isoFromParts(y, mo, d) !== null && weekdayOf(isoFromParts(y, mo, d)!) === weekday;
    if (!confirmed) notes.push(guess.sure ? `No year given: read as ${y}, the season's year for that month.` : `No year given, and the month is between seasons: read as ${y}.`);
  }
  const date = isoFromParts(y, mo, d);
  if (!date) return { date: null, raw, notes: [`“${raw}” isn't a real date.`] };
  if (weekday !== null && weekdayOf(date) !== weekday) notes.push(`The line says ${WEEKDAY_WORDS[weekday]}, but ${date} is a ${WEEKDAY_WORDS[weekdayOf(date)]}.`);
  return { date, raw, notes };
}
