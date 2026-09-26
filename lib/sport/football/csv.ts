import { readDate } from "../../season/dates";
import { flag, ourSideOf, tidySides, type FootballDraft, type ReadContext, type ReadResult } from "../../season/draft";
import type { Side } from "../types";
import { FootballDataSchema, type FootballGoal } from "./model";
import { readScorers } from "./read";

/**
 * The CSV a league secretary can fill in for every club at once: one row
 * per match, any order of columns, header names as in the template.
 * Because it holds every club's results, a league table can be worked out
 * from it once someone confirms it's complete.
 */

export const CSV_COLUMNS = ["date", "competition", "home_team", "home_score", "away_score", "away_team", "status", "awarded_to", "home_scorers", "away_scorers", "notes"] as const;
const REQUIRED = ["date", "home_team", "away_team"] as const;
export const EXAMPLE_MARK = "EXAMPLE - delete this row";

/** RFC 4180: commas, double quotes ("" inside quotes), line breaks inside quotes. A byte-order mark is ignored. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const STATUS: Record<string, { status: "played" | "postponed" | "abandoned" | "awarded"; walkover?: boolean; to?: Side }> = {
  "": { status: "played" },
  played: { status: "played" },
  ft: { status: "played" },
  postponed: { status: "postponed" },
  "p-p": { status: "postponed" },
  abandoned: { status: "abandoned" },
  "a-a": { status: "abandoned" },
  awarded: { status: "awarded" },
  walkover: { status: "awarded", walkover: true },
  "w/o": { status: "awarded", walkover: true },
  "h w/o": { status: "awarded", walkover: true, to: "home" },
  "a w/o": { status: "awarded", walkover: true, to: "away" },
};

export interface CsvRead extends ReadResult<FootballDraft> {
  /** Every team named, per competition, for league tables. */
  competitions: Array<{ name: string; teams: string[] }>;
  /** The file isn't in the template's shape at all. */
  problem: string | null;
}

export function readFootballCsv(text: string, ctx: ReadContext): CsvRead {
  const rows = parseCsv(text);
  if (!rows.length) return { drafts: [], unread: [], competitions: [], problem: "The file is empty." };
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"));
  const missing = REQUIRED.filter((c) => !header.includes(c));
  if (missing.length) return { drafts: [], unread: [], competitions: [], problem: `The first row must be the column names from the template. Missing: ${missing.join(", ")}.` };
  const col = (r: string[], name: (typeof CSV_COLUMNS)[number]) => (header.includes(name) ? (r[header.indexOf(name)] ?? "").trim() : "");
  const drafts: FootballDraft[] = [];
  const unread: CsvRead["unread"] = [];
  const comps = new Map<string, Set<string>>();

  rows.slice(1).forEach((r, i) => {
    const rowNo = i + 2;
    const notes = col(r, "notes");
    if (notes.includes(EXAMPLE_MARK)) return;
    const home = col(r, "home_team");
    const away = col(r, "away_team");
    if (!home || !away) return unread.push({ line: rowNo, text: r.join(","), reason: "It needs both teams." });
    const flags = [];
    const d = readDate(col(r, "date"), ctx.seasonLabel);
    if (!d.date) return unread.push({ line: rowNo, text: r.join(","), reason: `“${col(r, "date")}” isn't a date (use 2026-08-22 or 22/08/2026).` });
    for (const n of d.notes) flags.push(flag("date", "check", n));
    const st = STATUS[col(r, "status").toLowerCase().replace(/\s+/g, " ")];
    if (!st) return unread.push({ line: rowNo, text: r.join(","), reason: `Status “${col(r, "status")}” isn't one of: played, postponed, abandoned, awarded, walkover.` });
    const score = (v: string) => (v === "" ? null : /^\d{1,2}$/.test(v) ? Number(v) : NaN);
    const hg = score(col(r, "home_score"));
    const ag = score(col(r, "away_score"));
    if (Number.isNaN(hg) || Number.isNaN(ag)) return unread.push({ line: rowNo, text: r.join(","), reason: "Scores must be whole numbers." });
    if (st.status === "played" && (hg === null || ag === null)) return unread.push({ line: rowNo, text: r.join(","), reason: "A played match needs both scores (or a status like postponed)." });
    const to = col(r, "awarded_to").toLowerCase();
    const awardedTo: Side | null = st.to ?? (to === "home" || to === home.toLowerCase() ? "home" : to === "away" || to === away.toLowerCase() ? "away" : null);
    if (st.status === "awarded" && !awardedTo) flags.push(flag("awardedTo", "missing", "Say who the match was awarded to (home or away)."));
    const goals: FootballGoal[] = [];
    for (const [side, cell] of [["home", col(r, "home_scorers")], ["away", col(r, "away_scorers")]] as const) {
      if (!cell) continue;
      const s = readScorers(cell.replace(/;/g, ","));
      goals.push(...s.goals.map((g) => ({ ...g, side })));
      for (const n of s.notes) flags.push(flag("goals", "check", n));
    }
    const data = FootballDataSchema.safeParse({ status: st.status, homeGoals: st.status === "postponed" ? null : hg, awayGoals: st.status === "postponed" ? null : ag, awardedTo: st.status === "awarded" ? awardedTo : null, walkover: Boolean(st.walkover), goals });
    if (!data.success) return unread.push({ line: rowNo, text: r.join(","), reason: data.error.issues[0]?.message ?? "This row doesn't add up." });
    const who = ourSideOf(home, away, ctx);
    const competition = col(r, "competition") || null;
    if (competition) comps.set(competition, new Set([...(comps.get(competition) ?? []), home, away]));
    drafts.push(tidySides({ sport: "football", date: d.date, home, away, ourSide: who.side, venue: "", competition, playerOfMatch: null, flags: [...flags, ...who.flags], football: data.data, source: { kind: "csv", ref: `row ${rowNo}: ${r.join(",")}`.slice(0, 2000) } }, ctx));
  });
  return { drafts, unread, competitions: [...comps.entries()].map(([name, teams]) => ({ name, teams: [...teams].sort() })), problem: null };
}

/** The template a league secretary fills in: the header and two example rows, which the importer skips. */
export function csvTemplate(): string {
  return [
    CSV_COLUMNS.join(","),
    `2026-08-08,Division One,Riverside Athletic,2,0,Westmoor Wanderers,played,,"Okafor; Elsworth (pen)",,${EXAMPLE_MARK}`,
    `2026-09-12,Division One,Oakfield Town,,,Riverside Athletic,postponed,,,,${EXAMPLE_MARK}`,
  ].join("\r\n") + "\r\n";
}
