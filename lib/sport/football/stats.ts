import type { FootballMatch, Player } from "../../ledger/schema";
import { normaliseName } from "../../season/draft";
import type { Outcome } from "../types";
import { footballCounts, footballOutcome, footballScore } from "./model";

/**
 * A football season, worked out from confirmed results only. Deterministic:
 * the same results always give the same numbers. Own goals count for the
 * team, never for a player; a goal with no scorer counts for the team only.
 */

export interface FootballRecord {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  postponed: number;
  abandoned: number;
  awarded: number;
}

export interface ScorerRow {
  name: string;
  goals: number;
  penalties: number;
  /** Matches they scored in. */
  matches: number;
}

export interface Streak {
  kind: "unbeaten" | "wins";
  count: number;
  from: string;
  to: string;
}

export type FootballMilestone =
  | { kind: "hat_trick"; name: string; goals: number; matchId: string; date: string; opponent: string }
  | { kind: "goal_number"; name: string; number: number; matchId: string; date: string; opponent: string }
  | { kind: "first_for_club"; name: string; matchId: string; date: string; opponent: string };

export interface FootballSeason {
  matches: FootballMatch[];
  record: FootballRecord;
  /** The last five results that count, oldest first. */
  form: Outcome[];
  scorers: ScorerRow[];
  assists: Array<{ name: string; assists: number }>;
  ownGoalsFor: number;
  unknownScorers: number;
  streaks: { longestUnbeaten: Streak | null; longestWins: Streak | null; current: Streak | null };
  milestones: FootballMilestone[];
}

/** Season goal numbers worth marking. */
export const GOAL_MILESTONES = [10, 20, 30, 40, 50];

const byDate = (a: FootballMatch, b: FootballMatch) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
const opponentOf = (m: FootballMatch) => (m.ourSide === "home" ? m.away : m.home);

export function footballSeason(all: FootballMatch[], players: Player[] = []): FootballSeason {
  const matches = all.filter((m) => m.ourSide !== null && m.reviewed).sort(byDate);
  const record: FootballRecord = { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, cleanSheets: 0, postponed: 0, abandoned: 0, awarded: 0 };
  const outcomes: Array<{ m: FootballMatch; o: Outcome }> = [];
  const tally = new Map<string, ScorerRow>();
  const assists = new Map<string, { name: string; assists: number }>();
  const milestones: FootballMilestone[] = [];
  const firstsDone = new Set<string>();
  let ownGoalsFor = 0;
  let unknownScorers = 0;
  const goalsBefore = new Map(players.flatMap((p) => [p.name, ...p.aliases].map((n) => [normaliseName(n), p.goalsBefore] as const)));

  for (const m of matches) {
    const d = m.football;
    const side = m.ourSide!;
    if (d.status === "postponed") record.postponed++;
    if (d.status === "abandoned") record.abandoned++;
    if (d.status === "awarded") record.awarded++;
    if (!footballCounts(d)) continue;
    const o = footballOutcome(d, side);
    outcomes.push({ m, o });
    record.played++;
    if (o === "win") record.won++;
    else if (o === "loss") record.lost++;
    else record.drawn++;
    // An awarded result carries points but no goals (FA Standard Code of Rules, Rule 20(E): "without the awarding of goals").
    const s = d.status === "played" ? footballScore(d, side) : null;
    if (s) {
      record.goalsFor += s.for;
      record.goalsAgainst += s.against;
      if (d.status === "played" && s.against === 0) record.cleanSheets++;
    }
    // Goals and assists: played matches only; an awarded result has no scorers.
    if (d.status !== "played") continue;
    const inMatch = new Map<string, number>();
    for (const g of d.goals.filter((x) => x.side === side)) {
      if (g.ownGoal) {
        ownGoalsFor++;
        continue;
      }
      if (!g.scorer) {
        unknownScorers++;
        continue;
      }
      const key = normaliseName(g.scorer);
      const row = tally.get(key) ?? { name: g.scorer, goals: 0, penalties: 0, matches: 0 };
      row.goals++;
      if (g.penalty) row.penalties++;
      tally.set(key, row);
      inMatch.set(key, (inMatch.get(key) ?? 0) + 1);
      if (GOAL_MILESTONES.includes(row.goals)) milestones.push({ kind: "goal_number", name: row.name, number: row.goals, matchId: m.id, date: m.date, opponent: opponentOf(m) });
      if (goalsBefore.get(key) === 0 && !firstsDone.has(key)) {
        firstsDone.add(key);
        milestones.push({ kind: "first_for_club", name: row.name, matchId: m.id, date: m.date, opponent: opponentOf(m) });
      }
      if (g.assist) {
        const a = normaliseName(g.assist);
        const ar = assists.get(a) ?? { name: g.assist, assists: 0 };
        ar.assists++;
        assists.set(a, ar);
      }
    }
    for (const [key, n] of inMatch) {
      tally.get(key)!.matches++;
      if (n >= 3) milestones.push({ kind: "hat_trick", name: tally.get(key)!.name, goals: n, matchId: m.id, date: m.date, opponent: opponentOf(m) });
    }
  }

  const rank = <T extends { name: string }>(rows: T[], by: (r: T) => number) => rows.sort((a, b) => by(b) - by(a) || a.name.localeCompare(b.name));
  // Milestones in the order they happened: a hat-trick before the 10th goal it brought up.
  const order = { first_for_club: 0, hat_trick: 1, goal_number: 2 } as const;
  milestones.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]);
  return {
    matches,
    record,
    form: outcomes.slice(-5).map((x) => x.o),
    scorers: rank([...tally.values()], (r) => r.goals),
    assists: rank([...assists.values()], (r) => r.assists),
    ownGoalsFor,
    unknownScorers,
    streaks: streaks(outcomes),
    milestones,
  };
}

function streaks(outcomes: Array<{ m: FootballMatch; o: Outcome }>): FootballSeason["streaks"] {
  const longest = (kind: Streak["kind"], ok: (o: Outcome) => boolean): Streak | null => {
    let best: Streak | null = null;
    let run: Streak | null = null;
    for (const { m, o } of outcomes) {
      if (ok(o)) {
        const next: Streak = run === null ? { kind, count: 1, from: m.date, to: m.date } : { kind, count: run.count + 1, from: run.from, to: m.date };
        run = next;
        if (best === null || next.count > best.count) best = next;
      } else run = null;
    }
    return best !== null && best.count >= 3 ? best : null;
  };
  const unbeaten = (o: Outcome) => o === "win" || o === "draw";
  let current: Streak | null = null;
  for (const { m, o } of [...outcomes].reverse()) {
    const kind: Streak["kind"] | null = o === "win" && (!current || current.kind === "wins") ? "wins" : unbeaten(o) && (!current || current.kind === "unbeaten" || current.kind === "wins") ? "unbeaten" : null;
    if (!kind) break;
    current = current ? { kind: current.kind === "wins" && kind === "unbeaten" ? "unbeaten" : current.kind, count: current.count + 1, from: m.date, to: current.to } : { kind, count: 1, from: m.date, to: m.date };
  }
  return { longestUnbeaten: longest("unbeaten", unbeaten), longestWins: longest("wins", (o) => o === "win"), current: current && current.count >= 2 ? current : null };
}
