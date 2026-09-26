import type { Flag } from "../../ledger/schema";
import { flag, tidySides, type CricketDraft, type ReadContext, type Unread } from "../../season/draft";
import type { Side } from "../types";
import { CricketDataSchema, OVERS_RE, type Batting, type Bowling, type CricketData, type Innings } from "./model";

/**
 * Play-Cricket (ECB) API v2 responses, as documented at
 * https://play-cricket.ecb.co.uk/hc/en-us/sections/360000978518 (read
 * 26 Sep 2026), turned into drafts for the review step. Only documented
 * fields are used. Values arrive as strings, dates as dd/mm/yyyy, and a
 * missing value as "". Nothing missing is guessed: it stays blank and is
 * flagged. Play-Cricket gives no margin for a DLS result and no hat-tricks,
 * so neither is worked out.
 *
 * Documented and used:
 *  - result_summary.json (site_id, season, team_id): one call per season,
 *    each match's result, totals and last_updated.
 *  - match_detail.json (match_id): the scorecard, fetched only for matches
 *    whose last_updated changed (the documented incremental pattern).
 *  - sites/{site_id}/teams.json: the club's teams, to pick one.
 *
 * Result descriptions, as match_detail's match_result_types lists them:
 * "X - Won", "Tied", "Cancelled" (no play), "Abandoned" (possibly after
 * some play), "X - Conceded" (X conceded), "Match In Progress".
 */

export interface PcInnings {
  team_batting_id: string;
  innings_number: number | string;
  runs: string;
  wickets: string;
  overs: string;
  declared?: boolean | string;
  revised_target_runs?: string;
  revised_target_overs?: string;
  bat?: PcBat[];
  bowl?: PcBowl[];
}

export interface PcBat {
  position?: string;
  batsman_name: string;
  batsman_id?: string;
  how_out: string;
  runs: string;
  fours?: string;
  sixes?: string;
  balls?: string;
}

export interface PcBowl {
  bowler_name: string;
  bowler_id?: string;
  overs: string;
  maidens: string;
  runs: string;
  wickets: string;
  wides?: string;
  no_balls?: string;
}

/** A result_summary.json entry (the fields this app reads). */
export interface PcSummary {
  id: number | string;
  last_updated: string;
  match_date: string;
  competition_name?: string;
  competition_type?: string;
  ground_name?: string;
  home_club_name: string;
  home_team_name: string;
  home_team_id: string;
  away_club_name: string;
  away_team_name: string;
  away_team_id: string;
  batted_first?: string;
  no_of_overs?: string;
  result: string;
  result_description: string;
  result_applied_to?: string;
  innings?: PcInnings[];
}

/** A match_detail.json entry: the summary fields plus the scorecard. */
export interface PcDetail extends PcSummary {
  no_of_players?: string;
  innings: PcInnings[];
}

export interface PcTeam {
  id: string;
  team_name: string;
  other_team_name?: string;
  nickname?: string;
  status?: string;
}

const num = (s: string | undefined | null): number | null => (s === undefined || s === null || String(s).trim() === "" || Number.isNaN(Number(s)) ? null : Number(s));

/** "05/09/2026" -> "2026-09-05". */
export function pcDate(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** The club name, plus the team if it isn't the first team: "Oakfield CC", "Oakfield CC 2nd XI". */
function teamLabel(club: string, team: string): string {
  return /^(1st|first)\s*xi$/i.test(team.trim()) || !team.trim() ? club.trim() : `${club.trim()} ${team.trim()}`;
}

export function mapPlayCricket(summary: PcSummary, detail: PcDetail | null, ourTeamId: string, ctx: ReadContext): CricketDraft | Unread["reason"] {
  const flags: Flag[] = [];
  const date = pcDate(summary.match_date);
  if (!date) flags.push(flag("date", "missing", `Play-Cricket's date “${summary.match_date}” couldn't be read.`));
  const sideOf = (teamId: string | undefined): Side | null => (teamId === summary.home_team_id ? "home" : teamId === summary.away_team_id ? "away" : null);
  const ours = sideOf(ourTeamId);
  if (!ours) flags.push(flag("ourSide", "missing", "This match isn't the chosen team's."));
  const home = teamLabel(summary.home_club_name, summary.home_team_name);
  const away = teamLabel(summary.away_club_name, summary.away_team_name);
  const desc = `${summary.result_description ?? ""}`.trim();
  const code = `${summary.result ?? ""}`.trim();
  if (!desc && !code) return "No result on Play-Cricket yet.";
  if (/in progress/i.test(desc)) return "Still in progress on Play-Cricket: add it once the result is in.";

  const source = detail?.innings?.length ? detail.innings : summary.innings ?? [];
  const innings: Innings[] = [];
  const batting: Batting[] = [];
  const bowling: Bowling[] = [];
  let dls = false;
  for (const inn of [...source].sort((a, b) => Number(a.innings_number) - Number(b.innings_number))) {
    const side = sideOf(inn.team_batting_id);
    if (!side) {
      flags.push(flag("innings", "check", "An innings on Play-Cricket belongs to neither team: left out."));
      continue;
    }
    const overs = `${inn.overs ?? ""}`.trim();
    innings.push({ side, runs: num(inn.runs), wickets: num(inn.wickets), overs: OVERS_RE.test(overs) ? overs : null, declared: inn.declared === true || inn.declared === "true" || inn.declared === "1" });
    if (num(inn.revised_target_runs) !== null) dls = true;
    for (const b of inn.bat ?? []) {
      const runs = num(b.runs);
      const howOut = `${b.how_out ?? ""}`.trim();
      if (runs === null && !howOut) continue; // did not bat
      batting.push({ side, name: b.batsman_name.trim(), runs, balls: num(b.balls), fours: num(b.fours), sixes: num(b.sixes), notOut: /^(no|not out)$/i.test(howOut), howOut: howOut || null });
    }
    const fielding: Side = side === "home" ? "away" : "home";
    for (const w of inn.bowl ?? []) {
      const o = `${w.overs ?? ""}`.trim();
      bowling.push({ side: fielding, name: w.bowler_name.trim(), overs: OVERS_RE.test(o) ? o : null, maidens: num(w.maidens), runs: num(w.runs), wickets: num(w.wickets), hatTrick: false });
    }
  }
  if (!detail) flags.push(flag("batting", "check", "No scorecard fetched from Play-Cricket: only the totals."));

  // The result, from its description ("Riverside CC - 1st XI - Won", "Tied", "Abandoned", "X - Conceded").
  let result: CricketData["result"];
  let winner: Side | null = null;
  const named = (text: string): Side | null => {
    const t = text.toLowerCase();
    const h = summary.home_club_name.toLowerCase();
    const a = summary.away_club_name.toLowerCase();
    return t.includes(h) && !t.includes(a) ? "home" : t.includes(a) && !t.includes(h) ? "away" : null;
  };
  if (/\bwon\b|\bwin\b/i.test(desc) || code === "W") {
    result = "win";
    winner = sideOf(summary.result_applied_to) ?? named(desc);
    if (!winner) return `Play-Cricket says “${desc || code}” but not who won.`;
  } else if (/\bconceded\b/i.test(desc)) {
    result = "conceded";
    const conceder = named(desc);
    if (!conceder) return `Play-Cricket says “${desc}” but not who conceded.`;
    winner = conceder === "home" ? "away" : "home";
    flags.push(flag("result", "check", `Read “${desc}” as ${conceder === "home" ? home : away} conceding.`));
  } else if (/\btie|tied\b/i.test(desc)) result = "tie";
  else if (/\bdraw|drawn\b/i.test(desc)) result = "draw";
  else if (/\bno result\b|\bincomplete\b/i.test(desc)) result = "no_result";
  else if (/\babandoned\b|\bcancelled\b/i.test(desc)) {
    const played = innings.some((i) => i.runs !== null);
    result = played ? "no_result" : "abandoned";
    if (played) flags.push(flag("result", "check", `Play-Cricket says “${desc}” after some play: recorded as no result.`));
    if (/cancelled/i.test(desc)) flags.push(flag("result", "check", "Play-Cricket says cancelled: recorded as abandoned without a ball bowled."));
    if (!played) innings.length = 0;
  } else return `Play-Cricket's result “${desc || code}” isn't one this app knows yet: add it by hand.`;

  // Margin: from the totals, never for a DLS result (Play-Cricket doesn't give the revised margin).
  let marginType: CricketData["marginType"] = null;
  let margin: number | null = null;
  if (result === "win" && winner) {
    const w = innings.filter((i) => i.side === winner);
    const l = innings.filter((i) => i.side !== winner);
    const winnerBattedSecond = innings.length >= 2 && innings[innings.length - 1].side === winner;
    if (dls) flags.push(flag("margin", "check", "A DLS result: Play-Cricket doesn't give the margin, so it's left blank. Add it if you know it."));
    else if (innings.length === 2 && w[0]?.runs != null && l[0]?.runs != null) {
      if (winnerBattedSecond) {
        const players = num(detail?.no_of_players);
        const wk = w[0].wickets;
        if (wk !== null) {
          marginType = "wickets";
          margin = (players ? players - 1 : 10) - wk;
          if (!players) flags.push(flag("margin", "check", `By ${margin} wickets, assuming eleven a side.`));
        }
      } else {
        marginType = "runs";
        margin = (w[0].runs ?? 0) - (l[0].runs ?? 0);
      }
      if (margin !== null && margin < 0) {
        flags.push(flag("margin", "check", "The totals don't match who Play-Cricket says won: margin left blank."));
        marginType = null;
        margin = null;
      }
    } else flags.push(flag("margin", "check", "Not enough totals on Play-Cricket to work out the margin."));
  }
  if ((result === "win" || result === "tie" || result === "draw") && innings.every((i) => i.runs === null)) flags.push(flag("innings", "missing", "Play-Cricket has no totals for this match."));

  const data = CricketDataSchema.safeParse({ result, winner: result === "win" || result === "conceded" ? winner : null, marginType, margin, dls, oversLimit: num(summary.no_of_overs), innings, batting, bowling });
  if (!data.success) return `Play-Cricket's data for this match doesn't add up: ${data.error.issues[0]?.message ?? "check it on Play-Cricket"}`;
  return tidySides<CricketDraft>(
    {
      sport: "cricket",
      date,
      home,
      away,
      ourSide: ours,
      venue: `${summary.ground_name ?? ""}`.trim(),
      competition: summary.competition_name?.trim() || null,
      playerOfMatch: null,
      flags,
      cricket: data.data,
      source: { kind: "play-cricket", ref: `Play-Cricket match ${summary.id}, last updated ${summary.last_updated}` },
    },
    ctx,
  );
}
