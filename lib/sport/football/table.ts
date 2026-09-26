import type { Competition, FootballMatch } from "../../ledger/schema";
import { normaliseName } from "../../season/draft";

/**
 * A league table, only from complete results. One club's own results can't
 * make a table (every other club's games are missing), so a table is only
 * worked out when someone confirmed the competition's results are complete
 * (a league secretary's file), other clubs' matches are in it, and every
 * listed team has results. Points come from the competition's rules; the
 * defaults are the FA Standard Code of Rules (3 for a win, 1 for a draw).
 */

export interface TableRow {
  team: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  /** Level with another team on every tie-break the rules give: the league decides (head-to-head or a play-off). */
  level?: boolean;
}

export type TableResult = { ok: true; rows: TableRow[] } | { ok: false; reason: string };

export function footballTable(c: Extract<Competition, { sport: "football" }>, all: FootballMatch[]): TableResult {
  if (c.kind !== "league") return { ok: false, reason: `${c.name} isn't a league, so it has no table.` };
  if (!c.complete) return { ok: false, reason: `No table for ${c.name}: a table needs every club's results, and nobody has confirmed these are complete.` };
  const matches = all.filter((m) => m.competitionId === c.id && m.reviewed);
  if (!matches.some((m) => m.ourSide === null)) return { ok: false, reason: `No table for ${c.name}: only one club's results are here, and a table needs every club's.` };
  const rows = new Map<string, TableRow>();
  const row = (name: string) => {
    const key = normaliseName(name);
    if (!rows.has(key)) rows.set(key, { team: name, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0 });
    return rows.get(key)!;
  };
  for (const t of c.teams) row(t);
  for (const m of matches) {
    const d = m.football;
    if (d.status !== "played" && d.status !== "awarded") continue;
    const h = row(m.home);
    const a = row(m.away);
    h.played++;
    a.played++;
    // Awarded results give points, not goals (FA Standard Code of Rules, Rule 20(E)).
    if (d.status === "played" && d.homeGoals !== null && d.awayGoals !== null) {
      h.goalsFor += d.homeGoals;
      h.goalsAgainst += d.awayGoals;
      a.goalsFor += d.awayGoals;
      a.goalsAgainst += d.homeGoals;
    }
    const homeWon = d.status === "awarded" ? d.awardedTo === "home" : d.homeGoals! > d.awayGoals!;
    const awayWon = d.status === "awarded" ? d.awardedTo === "away" : d.awayGoals! > d.homeGoals!;
    if (homeWon) {
      h.won++;
      a.lost++;
    } else if (awayWon) {
      a.won++;
      h.lost++;
    } else {
      h.drawn++;
      a.drawn++;
    }
  }
  const missing = c.teams.filter((t) => row(t).played === 0);
  if (missing.length) return { ok: false, reason: `No table for ${c.name}: ${missing.join(", ")} ${missing.length === 1 ? "has" : "have"} no results yet, so the results can't be complete.` };
  const out = [...rows.values()].map((r) => ({ ...r, goalDifference: r.goalsFor - r.goalsAgainst, points: r.won * c.points.win + r.drawn * c.points.draw + r.lost * c.points.loss }));
  // FA Standard Code (adult), Rule 22: points, then goal difference, then goals scored, then most wins; anything
  // still level is for the league (head-to-head or a play-off), so those rows are marked level. The youth code
  // doesn't use goal difference: teams level on points share the position until the league decides.
  const key = (r: TableRow) => (c.youth ? [r.points] : [r.points, r.goalDifference, r.goalsFor, r.won]);
  out.sort((x, y) => {
    const [a, b] = [key(x), key(y)];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i];
    return x.team.localeCompare(y.team);
  });
  const ranked = out.map((r, i) => ({ ...r, level: out.some((o, j) => j !== i && key(o).every((v, k) => v === key(r)[k])) }));
  return { ok: true, rows: ranked };
}
