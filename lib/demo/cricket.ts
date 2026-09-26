import { confirmDeliverables, setUpClub, startDeal, type Clock, type Result } from "../ledger/actions";
import { sha256Hex } from "../ledger/hash";
import type { Ledger } from "../ledger/schema";
import { addTeam, confirmDrafts, ensureCompetition, updateClub } from "../season/actions";
import type { CricketDraft, ReadContext } from "../season/draft";
import { mapPlayCricket, type PcBat, type PcBowl, type PcDetail, type PcInnings, type PcSummary, type PcTeam } from "../sport/cricket/playCricket";

/**
 * FICTIONAL. Riverside CC 1st XI's full 2026 league season: eighteen
 * Saturdays from 25 April to 5 September, ten wins (one on DLS), five
 * defeats, a tie, a washout and a no result. Every club, ground, person and
 * sponsor is invented.
 *
 * It exists as Play-Cricket-shaped data (the documented result_summary and
 * match_detail fields, strings and dd/mm/yyyy dates included) so the
 * example goes through the real mapper and the real review step, and the
 * mock Play-Cricket server in the tests serves exactly this. Scorecards are
 * generated from a fixed seed and add up: batting plus extras makes the
 * total, the bowlers' overs make the innings, their wickets never exceed it.
 */

export const DEMO_CRICKET_CLUB = "Riverside CC";
export const DEMO_CRICKET_TEAM = "1st XI";
export const DEMO_CRICKET_LEAGUE = "Riverside & District Cricket League";
export const DEMO_CRICKET_DIVISION = "Riverside & District Cricket League Division One";
export const DEMO_PC_SITE_ID = "90210";
export const DEMO_PC_TEAM_ID = "902101";
const OVERS = 45;
const HOME_GROUND = "Riverside Recreation Ground";

const US = ["Sam Patel", "Tom Ellis", "Josh Okoro", "Aisha Khan", "Ben Carter", "Liam Doyle", "Harry Nwosu", "Priya Shah", "Dan Price", "Mo Rahman", "Ollie Grant"];
/** Who bowls for us, in the order they usually come on. */
const US_BOWLERS = ["Priya Shah", "Harry Nwosu", "Mo Rahman", "Ollie Grant", "Dan Price", "Liam Doyle"];

const OPPONENTS: Record<string, { id: string; ground: string; players: string[] }> = {
  "Harbourside CC": { id: "91001", ground: "Harbourside Park", players: ["J Barnes", "R Holt", "K Mistry", "D Fenwick", "A Lowe", "S Quinn", "M Akhtar", "T Varley", "C Rudd", "N Bell", "P Sowerby"] },
  "Eastfield CC": { id: "91002", ground: "Eastfield Road", players: ["G Marsh", "H Iqbal", "W Dunn", "E Pryce", "L Tait", "F Moss", "B Kaur", "O Rowe", "Z Hale", "V Cobb", "I Nash"] },
  "Oakfield CC": { id: "91003", ground: "Oakfield Park", players: ["M Lacey", "A Dar", "J Pike", "R Beattie", "S Hume", "T Ojo", "C Ward", "D Sykes", "K Lamb", "P Frost", "E Venn"] },
  "Castleview CC": { id: "91004", ground: "Castleview Meadow", players: ["N Rhodes", "L Chaudry", "B Tyler", "H Gough", "R Pemberton", "M Oduya", "S Crane", "J Wilde", "T Hirst", "A Kemp", "F Ure"] },
  "Millford CC": { id: "91005", ground: "Millford Green", players: ["C Ashby", "D Malik", "E Stott", "G Rae", "I Booth", "J Kirk", "K Ellery", "L Sharma", "M Dent", "N Orr", "O Pratt"] },
  "Westmoor CC": { id: "91006", ground: "Westmoor Lane", players: ["P Garside", "Q Rahim", "R Tolley", "S Voss", "T Weir", "U Bashir", "V Lyle", "W Amos", "X Duffy", "Y Cole", "Z Finch"] },
  "Bramley Park CC": { id: "91007", ground: "Bramley Park", players: ["A Hext", "B Imran", "C Joyce", "D Keane", "E Lord", "F Mehta", "G Nye", "H Oakes", "I Penn", "J Rix", "K Stroud"] },
  "Northgate CC": { id: "91008", ground: "Northgate Fields", players: ["L Tovey", "M Umar", "N Vine", "O Wragg", "P Yates", "Q Zaidi", "R Abbott", "S Brough", "T Carr", "U Dale", "V Eke"] },
  "Kingsmere CC": { id: "91009", ground: "Kingsmere Common", players: ["W Fry", "X Gale", "Y Hussain", "Z Irwin", "A Jolly", "B Khan", "C Lyons", "D Mace", "E Noon", "F Odell", "G Parr"] },
};

interface Side {
  runs: number;
  wickets: number;
  overs: string;
  /** Our standout performances: runs (not out) and balls; bowling wickets/runs/overs. */
  bat?: Array<{ name: string; runs: number; balls: number; notOut?: boolean }>;
  bowl?: Array<{ name: string; wickets: number; runs: number; overs: string }>;
  revisedTarget?: { runs: number; overs: number };
}

interface Fixture {
  date: string;
  opponent: keyof typeof OPPONENTS;
  home: boolean;
  /** Innings in batting order; "us" or "them" bats. */
  first: "us" | "them";
  us?: Side;
  them?: Side;
  /** W/L/T/A as Play-Cricket describes it. */
  result: "won" | "lost" | "tied" | "abandoned";
  potm?: string;
}

/** The season, match by match. Wickets in our bowling are ours; theirs are generated. */
const FIXTURES: Fixture[] = [
  { date: "2026-04-25", opponent: "Harbourside CC", home: true, first: "us", result: "won", us: { runs: 212, wickets: 7, overs: "45", bat: [{ name: "Sam Patel", runs: 64, balls: 71 }] }, them: { runs: 189, wickets: 10, overs: "43.1", bowl: [{ name: "Priya Shah", wickets: 3, runs: 31, overs: "9" }] }, potm: "Sam Patel" },
  { date: "2026-05-02", opponent: "Eastfield CC", home: false, first: "them", result: "won", them: { runs: 156, wickets: 10, overs: "41.2", bowl: [{ name: "Harry Nwosu", wickets: 4, runs: 27, overs: "8.2" }] }, us: { runs: 157, wickets: 6, overs: "38.2", bat: [{ name: "Josh Okoro", runs: 58, balls: 66, notOut: true }] }, potm: "Harry Nwosu" },
  { date: "2026-05-09", opponent: "Oakfield CC", home: true, first: "them", result: "lost", them: { runs: 231, wickets: 8, overs: "45" }, us: { runs: 198, wickets: 10, overs: "42.4", bat: [{ name: "Aisha Khan", runs: 71, balls: 80 }] } },
  // The brief's own sentence: "Won by 5 wickets chasing 187. Sam 64 not out, Priya 3-22."
  { date: "2026-05-16", opponent: "Castleview CC", home: false, first: "them", result: "won", them: { runs: 187, wickets: 9, overs: "45", bowl: [{ name: "Priya Shah", wickets: 3, runs: 22, overs: "9" }] }, us: { runs: 191, wickets: 5, overs: "41.1", bat: [{ name: "Sam Patel", runs: 64, balls: 58, notOut: true }] }, potm: "Sam Patel" },
  { date: "2026-05-23", opponent: "Millford CC", home: true, first: "us", result: "abandoned" },
  { date: "2026-05-30", opponent: "Westmoor CC", home: false, first: "us", result: "won", us: { runs: 245, wickets: 6, overs: "45", bat: [{ name: "Sam Patel", runs: 112, balls: 121, notOut: true }] }, them: { runs: 181, wickets: 10, overs: "39.5" }, potm: "Sam Patel" },
  { date: "2026-06-06", opponent: "Bramley Park CC", home: true, first: "us", result: "lost", us: { runs: 143, wickets: 10, overs: "37.3" }, them: { runs: 144, wickets: 3, overs: "31.4" } },
  { date: "2026-06-13", opponent: "Northgate CC", home: false, first: "us", result: "won", us: { runs: 198, wickets: 9, overs: "45" }, them: { runs: 170, wickets: 10, overs: "44.1", bowl: [{ name: "Priya Shah", wickets: 5, runs: 31, overs: "8.1" }] }, potm: "Priya Shah" },
  { date: "2026-06-27", opponent: "Kingsmere CC", home: true, first: "us", result: "tied", us: { runs: 176, wickets: 9, overs: "45", bat: [{ name: "Ben Carter", runs: 52, balls: 61 }] }, them: { runs: 176, wickets: 10, overs: "44.5" }, potm: "Ben Carter" },
  { date: "2026-07-04", opponent: "Harbourside CC", home: false, first: "them", result: "won", them: { runs: 201, wickets: 8, overs: "45" }, us: { runs: 205, wickets: 4, overs: "43.2", bat: [{ name: "Tom Ellis", runs: 88, balls: 104 }] }, potm: "Tom Ellis" },
  // DLS: rain cut Eastfield's chase to 35 overs with a revised target of 181; they finished on 150/7.
  { date: "2026-07-11", opponent: "Eastfield CC", home: true, first: "us", result: "won", us: { runs: 224, wickets: 6, overs: "45" }, them: { runs: 150, wickets: 7, overs: "35", revisedTarget: { runs: 181, overs: 35 }, bowl: [{ name: "Harry Nwosu", wickets: 4, runs: 18, overs: "7" }] }, potm: "Harry Nwosu" },
  { date: "2026-07-18", opponent: "Oakfield CC", home: false, first: "them", result: "lost", them: { runs: 267, wickets: 5, overs: "45" }, us: { runs: 221, wickets: 10, overs: "41.3", bat: [{ name: "Josh Okoro", runs: 76, balls: 83 }] } },
  // Rain after an innings and a bit: abandoned with play, a no result.
  { date: "2026-07-25", opponent: "Castleview CC", home: true, first: "them", result: "abandoned", them: { runs: 162, wickets: 8, overs: "45" }, us: { runs: 41, wickets: 1, overs: "9.2" } },
  { date: "2026-08-01", opponent: "Millford CC", home: false, first: "them", result: "won", them: { runs: 133, wickets: 10, overs: "36.4", bowl: [{ name: "Mo Rahman", wickets: 4, runs: 25, overs: "7.4" }] }, us: { runs: 134, wickets: 2, overs: "26.5", bat: [{ name: "Sam Patel", runs: 71, balls: 69, notOut: true }] }, potm: "Mo Rahman" },
  { date: "2026-08-15", opponent: "Westmoor CC", home: true, first: "us", result: "lost", us: { runs: 168, wickets: 10, overs: "40.2" }, them: { runs: 171, wickets: 6, overs: "42.1" } },
  { date: "2026-08-22", opponent: "Bramley Park CC", home: false, first: "us", result: "won", us: { runs: 238, wickets: 8, overs: "45", bat: [{ name: "Aisha Khan", runs: 63, balls: 70 }, { name: "Liam Doyle", runs: 51, balls: 44 }] }, them: { runs: 199, wickets: 10, overs: "43.4" }, potm: "Aisha Khan" },
  { date: "2026-08-29", opponent: "Northgate CC", home: true, first: "us", result: "won", us: { runs: 207, wickets: 7, overs: "45" }, them: { runs: 158, wickets: 10, overs: "38.2", bowl: [{ name: "Priya Shah", wickets: 4, runs: 29, overs: "8.2" }] }, potm: "Priya Shah" },
  { date: "2026-09-05", opponent: "Kingsmere CC", home: false, first: "them", result: "lost", them: { runs: 219, wickets: 7, overs: "45" }, us: { runs: 196, wickets: 10, overs: "44.3", bat: [{ name: "Sam Patel", runs: 55, balls: 62 }] } },
];

/** The hat-trick Play-Cricket doesn't record: the club adds it at review. */
export const DEMO_HAT_TRICK = { date: "2026-07-11", name: "Harry Nwosu" };

/* ---------------- A deterministic scorecard generator ---------------- */

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const toBalls = (o: string) => {
  const [a, b] = o.split(".");
  return Number(a) * 6 + Number(b ?? 0);
};
const toOvers = (b: number) => (b % 6 ? `${Math.floor(b / 6)}.${b % 6}` : String(b / 6));

/** Split `total` into parts by weight, whole numbers, each at most `cap` where possible. */
function split(total: number, weights: number[], cap: number): number[] {
  if (!weights.length) return [];
  const sum = weights.reduce((a, b) => a + b, 0);
  const parts = weights.map((w) => Math.floor((total * w) / sum));
  let left = total - parts.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i = (i + 1) % parts.length) {
    parts[i]++;
    left--;
  }
  // Move anything over the cap to whoever has room.
  for (let i = 0; i < parts.length; i++) {
    while (parts[i] > cap) {
      const j = parts.findIndex((p) => p < cap);
      if (j < 0) break;
      parts[i]--;
      parts[j]++;
    }
  }
  return parts;
}

const DISMISSALS = ["ct", "b", "ct", "lbw", "ct", "b", "run out", "st", "ct", "lbw"];

function battingCard(side: Side, lineup: string[], maxRunOuts: number, rand: () => number): { bat: PcBat[]; runOuts: number; extras: { byes: number; legByes: number; wides: number; noBalls: number } } {
  const featured = side.bat ?? [];
  const featuredRuns = featured.reduce((a, b) => a + b.runs, 0);
  const extrasTotal = Math.min(Math.max(3, Math.round(side.runs * (0.04 + rand() * 0.04))), side.runs - featuredRuns);
  const wides = Math.round(extrasTotal * 0.45);
  const noBalls = Math.round(extrasTotal * 0.1);
  const legByes = Math.round(extrasTotal * 0.25);
  const byes = extrasTotal - wides - noBalls - legByes;
  const batted = Math.min(11, side.wickets + 2);
  const notOutCount = batted - side.wickets;
  const order = lineup.slice(0, batted);
  const notOut = new Set(featured.filter((f) => f.notOut).map((f) => f.name));
  for (let i = order.length - 1; notOut.size < notOutCount && i >= 0; i--) if (!featured.some((f) => f.name === order[i] && !f.notOut)) notOut.add(order[i]);
  const others = order.filter((n) => !featured.some((f) => f.name === n));
  const runs = split(side.runs - extrasTotal - featuredRuns, others.map((_, i) => (1 - i * 0.08) * (0.3 + rand())), 45);
  const legalBalls = toBalls(side.overs);
  const featuredBalls = featured.reduce((a, b) => a + b.balls, 0);
  // Balls faced add up to the legal balls bowled; nobody scores more than six a ball.
  const balls = split(Math.max(others.length, legalBalls - featuredBalls), others.map((_, i) => Math.max(1, runs[i]) * (0.9 + rand() * 0.6) + 2), 200);
  for (let i = 0; i < others.length; i++) if (runs[i] > balls[i] * 6) balls[i] = Math.ceil(runs[i] / 3);
  let runOuts = 0;
  const bat = order.map((name, k) => {
    const f = featured.find((x) => x.name === name);
    const i = others.indexOf(name);
    const r = f ? f.runs : runs[i];
    const b = f ? f.balls : Math.max(1, balls[i]);
    const sixes = Math.floor((r / 30) * rand());
    const fours = Math.floor(((r - sixes * 6) * (0.3 + rand() * 0.3)) / 4);
    let out = notOut.has(name) ? "no" : DISMISSALS[Math.floor(rand() * DISMISSALS.length)];
    // Run outs aren't the bowlers' wickets: never so many that the bowlers' given figures can't fit.
    if (out === "run out" && runOuts >= maxRunOuts) out = "ct";
    if (out === "run out") runOuts++;
    return { position: String(k + 1), batsman_name: name, batsman_id: "", how_out: out, runs: String(r), fours: String(fours), sixes: String(sixes), balls: String(b) };
  });
  return { bat, runOuts, extras: { byes, legByes, wides, noBalls } };
}

function bowlingCard(conceded: number, wickets: number, overs: string, bowlers: string[], featured: NonNullable<Side["bowl"]>, rand: () => number): PcBowl[] {
  const total = toBalls(overs);
  const perBowler = (OVERS / 5) * 6;
  const alloc = new Map<string, number>();
  for (const f of featured) alloc.set(f.name, toBalls(f.overs));
  let left = total - [...alloc.values()].reduce((a, b) => a + b, 0);
  // Whole overs to each bowler in turn, the last one possibly part-bowled.
  for (let round = 0; left > 0 && round < 20; round++)
    for (const b of bowlers) {
      if (left <= 0) break;
      const has = alloc.get(b) ?? 0;
      if (featured.some((f) => f.name === b) || has >= perBowler) continue;
      const give = Math.min(left, 6 * (1 + Math.floor(rand() * 3)), perBowler - has);
      alloc.set(b, has + give);
      left -= give;
    }
  const used = bowlers.filter((b) => alloc.get(b));
  const others = used.filter((b) => !featured.some((f) => f.name === b));
  const featuredRuns = featured.reduce((a, b) => a + b.runs, 0);
  const featuredWkts = featured.reduce((a, b) => a + b.wickets, 0);
  const runs = split(Math.max(0, conceded - featuredRuns), others.map((b) => alloc.get(b)! * (0.8 + rand() * 0.5)), 80);
  const wkts = split(Math.max(0, wickets - featuredWkts), others.map((b) => alloc.get(b)! * (0.5 + rand())), 3);
  return used.map((name) => {
    const f = featured.find((x) => x.name === name);
    const balls = alloc.get(name)!;
    const i = others.indexOf(name);
    const r = f ? f.runs : runs[i];
    const w = f ? f.wickets : wkts[i];
    const maidens = Math.min(Math.floor(balls / 6) - Math.ceil(r / 12), Math.floor(rand() * 3));
    return { bowler_name: name, bowler_id: "", overs: toOvers(balls), maidens: String(Math.max(0, maidens)), runs: String(r), wickets: String(w), wides: "0", no_balls: "0" };
  });
}

const pcDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export interface DemoPlayCricket {
  teams: PcTeam[];
  summaries: PcSummary[];
  details: Record<string, PcDetail>;
}

/** The season as Play-Cricket would serve it (fictional). The same every time. */
export function demoPlayCricket(): DemoPlayCricket {
  const summaries: PcSummary[] = [];
  const details: Record<string, PcDetail> = {};
  FIXTURES.forEach((fx, n) => {
    const rand = rng(2026 * 100 + n);
    const opp = OPPONENTS[fx.opponent];
    const id = String(7_000_000 + n + 1);
    const ourId = DEMO_PC_TEAM_ID;
    const innings: PcInnings[] = [];
    const order = fx.first === "us" ? (["us", "them"] as const) : (["them", "us"] as const);
    order.forEach((who, k) => {
      const side = who === "us" ? fx.us : fx.them;
      if (!side) return;
      const lineup = who === "us" ? US : opp.players;
      const bowlers = who === "us" ? opp.players.slice(4).reverse() : US_BOWLERS;
      // Their standout bowling in our innings is generated; ours in theirs is given.
      const featuredBowl = who === "them" ? (fx.them?.bowl ?? []) : [];
      const card = battingCard(who === "us" ? side : { ...side, bat: [] }, lineup, side.wickets - featuredBowl.reduce((a, b) => a + b.wickets, 0), rand);
      const conceded = side.runs - card.extras.byes - card.extras.legByes;
      const bowl = bowlingCard(conceded, side.wickets - card.runOuts, side.overs, bowlers, featuredBowl, rand);
      innings.push({
        team_batting_id: who === "us" ? ourId : opp.id,
        innings_number: String(k + 1),
        runs: String(side.runs),
        wickets: String(side.wickets),
        overs: side.overs,
        declared: false,
        revised_target_runs: side.revisedTarget ? String(side.revisedTarget.runs) : "",
        revised_target_overs: side.revisedTarget ? String(side.revisedTarget.overs) : "",
        bat: card.bat,
        bowl,
      });
    });
    const us = { club: DEMO_CRICKET_CLUB, team: DEMO_CRICKET_TEAM, id: ourId };
    const them = { club: fx.opponent, team: "1st XI", id: opp.id };
    const [h, a] = fx.home ? [us, them] : [them, us];
    const winnerId = fx.result === "won" ? ourId : fx.result === "lost" ? opp.id : "";
    const winnerName = fx.result === "won" ? `${DEMO_CRICKET_CLUB} - ${DEMO_CRICKET_TEAM}` : `${fx.opponent} - 1st XI`;
    const summary: PcSummary = {
      id,
      last_updated: pcDate(fx.date),
      match_date: pcDate(fx.date),
      competition_name: DEMO_CRICKET_DIVISION,
      competition_type: "League",
      ground_name: fx.home ? HOME_GROUND : opp.ground,
      home_club_name: h.club,
      home_team_name: h.team,
      home_team_id: h.id,
      away_club_name: a.club,
      away_team_name: a.team,
      away_team_id: a.id,
      batted_first: innings[0]?.team_batting_id ?? "",
      no_of_overs: String(OVERS),
      result: fx.result === "won" || fx.result === "lost" ? "W" : fx.result === "tied" ? "T" : "A",
      result_description: fx.result === "won" || fx.result === "lost" ? `${winnerName} - Won` : fx.result === "tied" ? "Tied" : "Abandoned",
      result_applied_to: winnerId,
      innings: innings.map(({ bat: _b, bowl: _w, ...rest }) => rest),
    };
    summaries.push(summary);
    details[id] = { ...summary, no_of_players: "11", innings };
  });
  const teams: PcTeam[] = [
    { id: DEMO_PC_TEAM_ID, team_name: DEMO_CRICKET_TEAM, other_team_name: "", nickname: "Saturday 1st XI", status: "Active" },
    { id: "902102", team_name: "2nd XI", other_team_name: "", nickname: "Saturday 2nd XI", status: "Active" },
  ];
  return { teams, summaries, details };
}

export const DEMO_CRICKET_CONTRACT_NAME = "Kingfisher Lane Dental and Riverside CC, 2026 (fictional).txt";
export const DEMO_CRICKET_CONTRACT = `FICTIONAL EXAMPLE
Sponsorship agreement: Kingfisher Lane Dental and Riverside CC, 2026 season.
1. Kingfisher Lane Dental is the title sponsor of the Riverside CC 1st XI from 1 April 2026 to 30 September 2026.
2. The club will show the Kingfisher Lane Dental name on every result graphic it posts for the 1st XI.
3. Two boundary boards at Riverside Recreation Ground for the season.
Fee: £1,200.`;
export const DEMO_MATCH_BALL_NAME = "The Ferryman Inn, match balls 2026 (fictional).txt";
export const DEMO_MATCH_BALL = `FICTIONAL EXAMPLE
From an email, 12 March 2026: The Ferryman Inn will sponsor the match ball for every 1st XI home league match in 2026, and the club will thank the Ferryman in its post for each one.`;

/**
 * Adds Riverside CC (a separate club, in its own cricket league) with its
 * 1st XI, sponsors and the whole 2026 season, read from the Play-Cricket
 * data and confirmed by a named person at the review step.
 */
export async function addDemoCricket(l: Ledger, reviewer: string, clock: Clock): Promise<Ledger> {
  const must = <T,>(r: Result<T>) => {
    if (!r.ok) throw new Error(`Example season (cricket): ${r.error}`);
    return r;
  };
  const prevClub = l.settings.clubId;
  let next = l;
  const club = must(setUpClub(next, DEMO_CRICKET_CLUB, DEMO_CRICKET_LEAGUE, clock));
  next = club.ledger;
  next = must(updateClub(next, club.value.clubId, { customer: true, colours: { primary: "#0F3B2E", accent: "#E8C547" }, aliases: ["Riverside"] })).ledger;
  const team = must(addTeam(next, { clubId: club.value.clubId, name: DEMO_CRICKET_TEAM, sport: "cricket" }, clock));
  next = team.ledger;

  // Sponsors: a title sponsor (with its contract) and a match-ball sponsor (from an email).
  next = { ...next, settings: { ...next.settings, clubId: club.value.clubId } };
  const dental = must(startDeal(next, { sponsorName: "Kingfisher Lane Dental", wording: "Riverside CC, supported by Kingfisher Lane Dental", covers: "club", title: "", termStart: "2026-04-01", termEnd: "2026-09-30", valuePence: 120_000, primary: true, contract: { name: DEMO_CRICKET_CONTRACT_NAME, text: DEMO_CRICKET_CONTRACT, sha256: await sha256Hex(DEMO_CRICKET_CONTRACT) } }, clock));
  next = { ...dental.ledger, deals: dental.ledger.deals.map((d) => (d.id === dental.value.id ? { ...d, tier: "title" as const } : d)) };
  next = must(
    confirmDeliverables(
      next,
      dental.value.id,
      [
        { what: "Name on every 1st XI result graphic", channel: "matchday_graphics", quantity: null, unit: "graphics", counts: ["feed", "story"], clause: { ref: "2", quote: "The club will show the Kingfisher Lane Dental name on every result graphic it posts for the 1st XI." }, periodStart: "2026-04-01", periodEnd: "2026-09-30", confirmedBy: reviewer },
        { what: "Two boundary boards", channel: "boundary_board", quantity: 2, unit: "boards", counts: [], clause: { ref: "3", quote: "Two boundary boards at Riverside Recreation Ground for the season." }, periodStart: "2026-04-01", periodEnd: "2026-09-30", confirmedBy: reviewer },
      ],
      clock,
    ),
  ).ledger;
  const ferryman = must(startDeal(next, { sponsorName: "The Ferryman Inn", wording: "", covers: "club", title: "", termStart: "2026-04-01", termEnd: "2026-09-30", valuePence: 30_000, primary: false, contract: { name: DEMO_MATCH_BALL_NAME, text: DEMO_MATCH_BALL, sha256: await sha256Hex(DEMO_MATCH_BALL) } }, clock));
  next = { ...ferryman.ledger, deals: ferryman.ledger.deals.map((d) => (d.id === ferryman.value.id ? { ...d, tier: "official_partner" as const } : d)) };
  next = must(
    confirmDeliverables(
      next,
      ferryman.value.id,
      [{ what: "Match-ball sponsor, thanked in each home match post", channel: "match_ball", quantity: FIXTURES.filter((f) => f.home).length, unit: "posts", counts: [], clause: { ref: "email", quote: "The Ferryman Inn will sponsor the match ball for every 1st XI home league match in 2026, and the club will thank the Ferryman in its post for each one." }, periodStart: "2026-04-01", periodEnd: "2026-09-30", confirmedBy: reviewer }],
      clock,
    ),
  ).ledger;
  next = { ...next, settings: { ...next.settings, clubId: prevClub } };

  // The season, from Play-Cricket, through the review step.
  const comp = must(ensureCompetition(next, { sport: "cricket", name: DEMO_CRICKET_DIVISION, kind: "league", season: "2026", leagueId: club.value.leagueId }, clock));
  next = comp.ledger;
  const ctx: ReadContext = { clubName: DEMO_CRICKET_CLUB, teamName: DEMO_CRICKET_TEAM, aliases: ["Riverside"], seasonLabel: "2026", today: "2026-09-12" };
  const pc = demoPlayCricket();
  const drafts: CricketDraft[] = pc.summaries.map((s) => {
    const d = mapPlayCricket(s, pc.details[String(s.id)], DEMO_PC_TEAM_ID, ctx);
    if (typeof d === "string") throw new Error(`Example season (cricket): ${d}`);
    const fx = FIXTURES.find((f) => f.date === d.date)!;
    // At review the club adds player of the match and the hat-trick Play-Cricket doesn't record.
    const hat = d.date === DEMO_HAT_TRICK.date;
    return { ...d, playerOfMatch: fx.potm ?? null, cricket: hat ? { ...d.cricket, bowling: d.cricket.bowling.map((b) => ({ ...b, hatTrick: b.side === d.ourSide && b.name === DEMO_HAT_TRICK.name })) } : d.cricket };
  });
  next = must(confirmDrafts(next, drafts, { teamId: team.value.id, competitionId: comp.value.id, reviewer }, clock)).ledger;
  return next;
}
