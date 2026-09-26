import type { Flag, MatchSource } from "../ledger/schema";
import type { CricketData } from "../sport/cricket/model";
import type { FootballData } from "../sport/football/model";
import type { Side } from "../sport/types";

/**
 * A result as read, before anyone has checked it. Readers (one sentence,
 * pasted lines, a CSV, a results provider) all produce drafts; only the
 * review step turns a draft into a result in the season. Anything a reader
 * wasn't sure of, or couldn't find, is a flag: never a guess.
 */

export interface DraftBase {
  date: string | null;
  home: string;
  away: string;
  /** Which side is our team; null when neither side is (a league file) or it isn't clear (flagged). */
  ourSide: Side | null;
  venue: string;
  /** A competition named in the source ("Cup", "Friendly", a CSV column), if any. */
  competition: string | null;
  playerOfMatch: string | null;
  flags: Flag[];
  source: Omit<MatchSource, "importedAt">;
}

export type FootballDraft = DraftBase & { sport: "football"; football: FootballData };
export type CricketDraft = DraftBase & { sport: "cricket"; cricket: CricketData };
export type MatchDraft = FootballDraft | CricketDraft;

export interface ReadContext {
  /** Our club and team, and other names the results use for them. */
  clubName: string;
  teamName: string;
  aliases: string[];
  /** The season being read, to put a year on dates like "8 Aug". */
  seasonLabel: string;
  today: string;
}

export interface Unread {
  line: number;
  text: string;
  reason: string;
}

export interface ReadResult<D extends MatchDraft = MatchDraft> {
  drafts: D[];
  unread: Unread[];
}

export const flag = (field: string, level: Flag["level"], message: string): Flag => ({ field, level, message });

/* ---------------- Names ---------------- */

export function normaliseName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\b(fc|afc|cfc|cc|f\.c\.|a\.f\.c\.)\b/g, "")
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type NameMatch = "exact" | "alias" | "partial" | null;

/**
 * Is this name our club or team? Exact (the club or team name, with or
 * without FC/CC), an alias the club gave, or a partial match ("Riverside"
 * for Riverside Athletic), which the review step asks someone to check.
 */
export function matchesUs(name: string, ctx: Pick<ReadContext, "clubName" | "teamName" | "aliases">): NameMatch {
  const n = normaliseName(name);
  if (!n) return null;
  const club = normaliseName(ctx.clubName);
  const team = normaliseName(ctx.teamName);
  if (n === club || n === team || n === `${club} ${team}`) return "exact";
  if (ctx.aliases.some((a) => normaliseName(a) === n)) return "alias";
  const words = club.split(" ");
  if (club && (club.startsWith(`${n} `) || n.startsWith(`${club} `) || (words.length > 1 && n === words[0]))) return "partial";
  return null;
}

/** Which side we are, with a flag when it rests on a partial name. */
export function ourSideOf(home: string, away: string, ctx: ReadContext): { side: Side | null; flags: Flag[] } {
  const h = matchesUs(home, ctx);
  const a = matchesUs(away, ctx);
  if (h && a) return { side: null, flags: [flag("ourSide", "missing", `Both “${home}” and “${away}” look like ${ctx.clubName}. Say which side you were.`)] };
  const side: Side | null = h ? "home" : a ? "away" : null;
  const kind = h ?? a;
  const flags = kind === "partial" ? [flag("ourSide", "check", `Read “${side === "home" ? home : away}” as ${ctx.clubName}.`)] : [];
  return { side, flags };
}

/** How a draft's team names are stored: our side gets our club's full name. */
export function tidySides<T extends DraftBase>(d: T, ctx: ReadContext): T {
  if (d.ourSide === "home") return { ...d, home: ctx.clubName };
  if (d.ourSide === "away") return { ...d, away: ctx.clubName };
  return d;
}
