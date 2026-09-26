import type { Clock } from "../ledger/actions";
import type { Ledger } from "../ledger/schema";
import { confirmDrafts, ensureCompetition, updateClub, upsertPlayer } from "../season/actions";
import type { ReadContext } from "../season/draft";
import { readFootballPaste } from "../sport/football/read";

/**
 * FICTIONAL. Riverside Athletic's 2026/27 league season so far, as a club
 * admin would paste it: six league matches, one postponed, one with an own
 * goal. It goes through the real reader and the real review step. The
 * dates match the example season's sponsor posts, so some of these results
 * were already posted and some are catch-ups.
 */
export const DEMO_FOOTBALL_PASTE = `Results 2026/27, Riverside Athletic (fictional example)
Sat 8 Aug: Riverside Athletic 2-0 Westmoor Wanderers (Okafor, Elsworth pen; assists: Lee)
Sat 15 Aug: St Anne's 1-0 Riverside Athletic
Sat 22 Aug: Riverside Athletic 4-2 Millford Albion. Goals: Patel 3 (1 pen), own goal
Sat 29 Aug: Castleview 2-1 Riverside Athletic (Lee)
Sat 5 Sep: Riverside Athletic 2-1 Harbourside Rovers (Okafor, Elsworth)
Sat 12 Sep: Oakfield Town v Riverside Athletic - postponed (waterlogged pitch)`;

export const DEMO_LEAGUE_DIVISION = "Riverside & District League Division One";

const POTM: Record<string, string> = { "2026-08-08": "Elsworth", "2026-08-15": "Hughes", "2026-08-22": "Patel", "2026-08-29": "Lee", "2026-09-05": "Okafor" };
const VENUES: Record<string, string> = { "2026-08-08": "Meadow Lane Recreation Ground", "2026-08-15": "St Anne's Park", "2026-08-22": "Meadow Lane Recreation Ground", "2026-08-29": "Castleview Road", "2026-09-05": "Meadow Lane Recreation Ground", "2026-09-12": "Oakfield Park" };

export function addDemoFootball(l: Ledger, ids: { clubId: string; teamId: string; leagueId: string }, reviewer: string, clock: Clock): Ledger {
  const must = <T,>(r: { ok: true; ledger: Ledger; value: T } | { ok: false; error: string }) => {
    if (!r.ok) throw new Error(`Example season (football): ${r.error}`);
    return r;
  };
  let next = must(updateClub(l, ids.clubId, { customer: true, colours: { primary: "#14213D", accent: "#F26B38" }, aliases: ["Riverside"] })).ledger;
  const comp = must(ensureCompetition(next, { sport: "football", name: DEMO_LEAGUE_DIVISION, kind: "league", season: "2026/27", leagueId: ids.leagueId }, clock));
  next = { ...comp.ledger, competitions: comp.ledger.competitions.map((c) => (c.id === comp.value.id ? { ...c, teams: ["Castleview", "Harbourside Rovers", "Millford Albion", "Oakfield Town", "Riverside Athletic", "St Anne's", "Westmoor Wanderers"] } : c)) };
  const ctx: ReadContext = { clubName: "Riverside Athletic", teamName: "First Team", aliases: ["Riverside"], seasonLabel: "2026/27", today: "2026-09-20" };
  const read = readFootballPaste(DEMO_FOOTBALL_PASTE, ctx);
  if (read.unread.length) throw new Error(`Example season (football): couldn't read ${read.unread.map((u) => u.text).join(" | ")}`);
  // The admin adds who was player of the match and the grounds, then confirms.
  const drafts = read.drafts.map((d) => ({ ...d, playerOfMatch: POTM[d.date!] ?? null, venue: VENUES[d.date!] ?? "", flags: d.flags.filter((f) => f.level !== "check" || !/No year given/.test(f.message)) }));
  next = must(confirmDrafts(next, drafts, { teamId: ids.teamId, competitionId: comp.value.id, reviewer }, clock)).ledger;
  // Lee joined this season: his goal at Castleview is his first for the club.
  next = must(upsertPlayer(next, { teamId: ids.teamId, name: "Lee", goalsBefore: 0 }, clock)).ledger;
  return next;
}
