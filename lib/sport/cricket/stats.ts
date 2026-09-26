import type { CricketMatch } from "../../ledger/schema";
import { normaliseName } from "../../season/draft";
import type { Outcome } from "../types";
import { ballsToOvers, cricketOutcome, oversToBalls } from "./model";

/**
 * A cricket season, worked out from confirmed results only. Deterministic,
 * and honest about gaps: an average needs a dismissal (a batter never out
 * has no average, not an infinite one), a strike rate only uses innings
 * where balls faced were recorded, an economy only spells with overs and
 * runs. Anything not recorded is left out of the sum, and the gap is
 * counted so it can be shown.
 */

export interface CricketRecord {
  /** Every confirmed result, washouts included. */
  matches: number;
  won: number;
  lost: number;
  tied: number;
  drawn: number;
  noResult: number;
  abandoned: number;
  /** Of won/lost, how many were conceded. */
  conceded: number;
  dls: number;
}

export interface BattingRow {
  name: string;
  innings: number;
  notOuts: number;
  runs: number;
  /** Runs ÷ dismissals; null when never out. */
  average: number | null;
  /** Runs per 100 balls, over innings with balls faced recorded; null if none. */
  strikeRate: number | null;
  /** Innings without balls faced, left out of the strike rate. */
  noBalls: number;
  highest: number;
  highestNotOut: boolean;
  fifties: number;
  hundreds: number;
  fours: number;
  sixes: number;
}

export interface BowlingRow {
  name: string;
  balls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  /** Runs ÷ wickets; null with no wickets. */
  average: number | null;
  /** Runs per six-ball over, over spells with overs and runs recorded. */
  economy: number | null;
  best: { wickets: number; runs: number } | null;
  fiveFors: number;
  hatTricks: number;
}

export type CricketMilestone =
  | { kind: "fifty" | "hundred"; name: string; runs: number; notOut: boolean; balls: number | null; matchId: string; date: string; opponent: string }
  | { kind: "five_for"; name: string; wickets: number; runs: number | null; matchId: string; date: string; opponent: string }
  | { kind: "hat_trick"; name: string; matchId: string; date: string; opponent: string };

export interface CricketStreak {
  kind: "wins" | "unbeaten";
  count: number;
  from: string;
  to: string;
}

export interface CricketSeason {
  matches: CricketMatch[];
  record: CricketRecord;
  form: Outcome[];
  batting: BattingRow[];
  bowling: BowlingRow[];
  milestones: CricketMilestone[];
  streaks: { longestWins: CricketStreak | null; longestUnbeaten: CricketStreak | null };
  /** Matches with a result but no scorecard for our side. */
  noScorecard: number;
}

const byDate = (a: CricketMatch, b: CricketMatch) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
const opponentOf = (m: CricketMatch) => (m.ourSide === "home" ? m.away : m.home);
/** Two decimal places, as scorebooks print them. */
export const round2 = (n: number) => Math.round(n * 100) / 100;

export function cricketSeason(all: CricketMatch[]): CricketSeason {
  const matches = all.filter((m) => m.ourSide !== null && m.reviewed).sort(byDate);
  const record: CricketRecord = { matches: 0, won: 0, lost: 0, tied: 0, drawn: 0, noResult: 0, abandoned: 0, conceded: 0, dls: 0 };
  const outcomes: Array<{ m: CricketMatch; o: Outcome }> = [];
  const bat = new Map<string, BattingRow & { srRuns: number; srBalls: number }>();
  const bowl = new Map<string, BowlingRow & { ecoRuns: number; ecoBalls: number }>();
  const milestones: CricketMilestone[] = [];
  let noScorecard = 0;

  for (const m of matches) {
    const d = m.cricket;
    const side = m.ourSide!;
    const o = cricketOutcome(d, side);
    record.matches++;
    if (o === "win") record.won++;
    else if (o === "loss") record.lost++;
    else if (o === "tie") record.tied++;
    else if (o === "draw") record.drawn++;
    else if (o === "no_result") record.noResult++;
    else if (o === "abandoned") record.abandoned++;
    if (d.result === "conceded") record.conceded++;
    if (d.dls) record.dls++;
    outcomes.push({ m, o });
    const opponent = opponentOf(m);

    const ours = d.batting.filter((b) => b.side === side);
    const spells = d.bowling.filter((b) => b.side === side);
    if (d.result !== "abandoned" && d.result !== "conceded" && !ours.length && !spells.length) noScorecard++;

    for (const b of ours) {
      if (b.runs === null) continue;
      const key = normaliseName(b.name);
      const r = bat.get(key) ?? { name: b.name, innings: 0, notOuts: 0, runs: 0, average: null, strikeRate: null, noBalls: 0, highest: 0, highestNotOut: false, fifties: 0, hundreds: 0, fours: 0, sixes: 0, srRuns: 0, srBalls: 0 };
      r.innings++;
      if (b.notOut) r.notOuts++;
      r.runs += b.runs;
      if (b.balls !== null && b.balls > 0) {
        r.srRuns += b.runs;
        r.srBalls += b.balls;
      } else r.noBalls++;
      if (b.runs > r.highest || (b.runs === r.highest && b.notOut)) {
        r.highest = b.runs;
        r.highestNotOut = b.notOut;
      }
      r.fours += b.fours ?? 0;
      r.sixes += b.sixes ?? 0;
      if (b.runs >= 100) {
        r.hundreds++;
        milestones.push({ kind: "hundred", name: b.name, runs: b.runs, notOut: b.notOut, balls: b.balls, matchId: m.id, date: m.date, opponent });
      } else if (b.runs >= 50) {
        r.fifties++;
        milestones.push({ kind: "fifty", name: b.name, runs: b.runs, notOut: b.notOut, balls: b.balls, matchId: m.id, date: m.date, opponent });
      }
      bat.set(key, r);
    }

    for (const b of spells) {
      const key = normaliseName(b.name);
      const r = bowl.get(key) ?? { name: b.name, balls: 0, overs: "0", maidens: 0, runs: 0, wickets: 0, average: null, economy: null, best: null, fiveFors: 0, hatTricks: 0, ecoRuns: 0, ecoBalls: 0 };
      const balls = oversToBalls(b.overs);
      if (balls !== null) r.balls += balls;
      r.maidens += b.maidens ?? 0;
      r.runs += b.runs ?? 0;
      r.wickets += b.wickets ?? 0;
      if (balls !== null && balls > 0 && b.runs !== null) {
        r.ecoRuns += b.runs;
        r.ecoBalls += balls;
      }
      if (b.wickets !== null) {
        const better = !r.best || b.wickets > r.best.wickets || (b.wickets === r.best.wickets && (b.runs ?? Infinity) < r.best.runs);
        if (better && b.runs !== null) r.best = { wickets: b.wickets, runs: b.runs };
      }
      if ((b.wickets ?? 0) >= 5) {
        r.fiveFors++;
        milestones.push({ kind: "five_for", name: b.name, wickets: b.wickets!, runs: b.runs, matchId: m.id, date: m.date, opponent });
      }
      if (b.hatTrick) {
        r.hatTricks++;
        milestones.push({ kind: "hat_trick", name: b.name, matchId: m.id, date: m.date, opponent });
      }
      bowl.set(key, r);
    }
  }

  const batting: BattingRow[] = [...bat.values()]
    .map(({ srRuns, srBalls, ...r }) => {
      const outs = r.innings - r.notOuts;
      return { ...r, average: outs > 0 ? round2(r.runs / outs) : null, strikeRate: srBalls > 0 ? round2((srRuns / srBalls) * 100) : null };
    })
    .sort((a, b) => b.runs - a.runs || (b.average ?? -1) - (a.average ?? -1) || a.name.localeCompare(b.name));
  const bowling: BowlingRow[] = [...bowl.values()]
    .map(({ ecoRuns, ecoBalls, ...r }) => ({ ...r, overs: ballsToOvers(r.balls), average: r.wickets > 0 ? round2(r.runs / r.wickets) : null, economy: ecoBalls > 0 ? round2(ecoRuns / (ecoBalls / 6)) : null }))
    .sort((a, b) => b.wickets - a.wickets || (a.average ?? Infinity) - (b.average ?? Infinity) || a.name.localeCompare(b.name));

  const order = { hundred: 0, fifty: 0, five_for: 1, hat_trick: 2 } as const;
  milestones.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]);
  return { matches, record, form: outcomes.slice(-5).map((x) => x.o), batting, bowling, milestones, streaks: streaks(outcomes), noScorecard };
}

/**
 * Streaks count results with a winner or a finish: a washout or a no result
 * neither extends nor breaks a run (nothing was decided), a tie or a draw
 * keeps a side unbeaten.
 */
function streaks(outcomes: Array<{ m: CricketMatch; o: Outcome }>): CricketSeason["streaks"] {
  const decided = outcomes.filter((x) => x.o !== "abandoned" && x.o !== "no_result");
  const longest = (kind: CricketStreak["kind"], ok: (o: Outcome) => boolean): CricketStreak | null => {
    let best: CricketStreak | null = null;
    let run: CricketStreak | null = null;
    for (const { m, o } of decided) {
      if (ok(o)) {
        run = run ? { kind, count: run.count + 1, from: run.from, to: m.date } : { kind, count: 1, from: m.date, to: m.date };
        if (!best || run.count > best.count) best = run;
      } else run = null;
    }
    return best && best.count >= 3 ? best : null;
  };
  return { longestWins: longest("wins", (o) => o === "win"), longestUnbeaten: longest("unbeaten", (o) => o === "win" || o === "tie" || o === "draw") };
}
