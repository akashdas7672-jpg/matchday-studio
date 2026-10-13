import { addDays, weekdayOf } from "../dates";
import type { Sport } from "./types";

/**
 * When each sport's season runs, and when a team's weekly pack is due.
 * UK football runs August to May (crossing the new year); UK cricket runs
 * April to September. A team picks the weekday its pack runs; by default
 * Monday, so the weekend's matches are in.
 */

interface Window {
  start: [month: number, day: number];
  end: [month: number, day: number];
}

export const SEASON_WINDOWS: Record<Sport, Window> = {
  football: { start: [8, 1], end: [5, 31] },
  cricket: { start: [4, 1], end: [9, 30] },
};

export const DEFAULT_WEEKLY_DAY: Record<Sport, number> = { football: 1, cricket: 1 };
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const pad = (n: number) => String(n).padStart(2, "0");
const md = ([m, d]: [number, number]) => `${pad(m)}-${pad(d)}`;
const crossesYear = (w: Window) => md(w.start) > md(w.end);

/** The season a date belongs to (or the next one, out of season): "2026/27" for football, "2026" for cricket. */
export function seasonLabel(sport: Sport, date: string): string {
  const w = SEASON_WINDOWS[sport];
  const y = Number(date.slice(0, 4));
  if (!crossesYear(w)) return String(date.slice(5) > md(w.end) ? y + 1 : y);
  const startYear = date.slice(5) >= md(w.start) ? y : date.slice(5) <= md(w.end) ? y - 1 : y;
  return `${startYear}/${pad((startYear + 1) % 100)}`;
}

/**
 * The season a screen opens on: the one in progress if it has any results,
 * otherwise (between seasons, or before the first result) the latest
 * season that has results. Off-season, a cricket club sees its finished
 * season rather than an empty next one.
 */
export function seasonToShow(sport: Sport, today: string, matchDates: string[]): string {
  const now = seasonLabel(sport, today);
  const r = seasonRange(sport, now);
  if (matchDates.some((d) => d >= r.from && d <= r.to)) return now;
  const latest = matchDates.filter((d) => d <= today).sort().at(-1);
  return latest ? seasonLabel(sport, latest) : now;
}

/** First and last day of a season, from its label. */
export function seasonRange(sport: Sport, label: string): { from: string; to: string } {
  const w = SEASON_WINDOWS[sport];
  const startYear = Number(label.slice(0, 4));
  const endYear = crossesYear(w) ? startYear + 1 : startYear;
  return { from: `${startYear}-${md(w.start)}`, to: `${endYear}-${md(w.end)}` };
}

export function inSeason(sport: Sport, date: string): boolean {
  const r = seasonRange(sport, seasonLabel(sport, date));
  return date >= r.from && date <= r.to;
}

/** The next day (today included) the weekly pack runs: the team's weekday, inside the season. */
export function nextRun(sport: Sport, weeklyDay: number | null, today: string): string {
  const day = weeklyDay ?? DEFAULT_WEEKLY_DAY[sport];
  let d = today;
  if (!inSeason(sport, d)) d = seasonRange(sport, seasonLabel(sport, d)).from;
  // The first run is a week into the season, so there's a week of results to put in it.
  const earliest = addDays(seasonRange(sport, seasonLabel(sport, d)).from, 1);
  if (d < earliest) d = earliest;
  while (weekdayOf(d) !== day) d = addDays(d, 1);
  return inSeason(sport, d) ? d : nextRun(sport, day, addDays(seasonRange(sport, seasonLabel(sport, d)).to, 1));
}

/** The week a weekly pack covers: the seven days before the run day. */
export function weekBefore(runDate: string): { from: string; to: string } {
  return { from: addDays(runDate, -7), to: addDays(runDate, -1) };
}

/** "This season so far": from the season's first day to today. */
export function seasonSoFar(sport: Sport, today: string): { from: string; to: string; label: string } {
  const label = seasonLabel(sport, today);
  const r = seasonRange(sport, label);
  return { from: r.from, to: today < r.to ? today : r.to, label };
}

/**
 * Is a season over? Once its window has closed, yes. In the window's last
 * month, a season whose last result is two weeks old is treated as over too
 * (UK league cricket ends in early September); the club can still choose.
 */
export function seasonFinished(sport: Sport, label: string, lastMatch: string | null, today: string): boolean {
  const r = seasonRange(sport, label);
  if (today > r.to) return true;
  if (today < r.from || !lastMatch) return false;
  const lastMonth = r.to.slice(0, 7);
  return today.slice(0, 7) === lastMonth && addDays(lastMatch, 14) <= today;
}
