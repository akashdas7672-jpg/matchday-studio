import { describe, expect, it } from "vitest";
import { buildDemoSeason } from "@/lib/demo/season";
import type { Competition, FootballMatch } from "@/lib/ledger/schema";
import { footballSeason } from "@/lib/sport/football/stats";
import { footballTable } from "@/lib/sport/football/table";
import type { FootballGoal } from "@/lib/sport/football/model";

let seq = 0;
function match(date: string, home: string, away: string, hg: number | null, ag: number | null, opts: Omit<Partial<FootballMatch["football"]>, "goals"> & { ours?: "home" | "away" | null; goals?: Array<Partial<FootballGoal> & { side: "home" | "away" }>; comp?: string } = {}): FootballMatch {
  seq++;
  const ours = opts.ours === undefined ? (home === "Riverside Athletic" ? "home" : away === "Riverside Athletic" ? "away" : null) : opts.ours;
  return {
    id: `mat_${String(seq).padStart(26, "0")}`,
    teamId: ours ? "org_01J00000000000000000000000" : null,
    competitionId: opts.comp ?? "cmp_01J00000000000000000000000",
    date,
    home,
    away,
    ourSide: ours,
    venue: "",
    playerOfMatch: null,
    source: { kind: "form", ref: "", importedAt: "2026-09-20T10:00:00.000Z" },
    flags: [],
    reviewed: { by: "Priya Shah", at: "2026-09-20T10:00:00.000Z" },
    createdAt: `2026-09-20T10:00:${String(seq % 60).padStart(2, "0")}.000Z`,
    sport: "football",
    football: {
      status: opts.status ?? "played",
      homeGoals: hg,
      awayGoals: ag,
      awardedTo: opts.awardedTo ?? null,
      walkover: opts.walkover ?? false,
      goals: (opts.goals ?? []).map((g) => ({ side: g.side, scorer: g.scorer ?? null, ownGoal: g.ownGoal ?? false, penalty: g.penalty ?? false, minute: g.minute ?? null, assist: g.assist ?? null })),
    },
  };
}
const R = "Riverside Athletic";

describe("a football season, worked out", () => {
  const season = [
    match("2026-08-08", R, "Westmoor Wanderers", 2, 0, { goals: [{ side: "home", scorer: "Okafor", assist: "Lee" }, { side: "home", scorer: "Elsworth", penalty: true }] }),
    match("2026-08-15", "St Anne's", R, 1, 0),
    match("2026-08-22", R, "Millford Albion", 4, 2, { goals: [{ side: "home", scorer: "Patel", penalty: true }, { side: "home", scorer: "Patel" }, { side: "home", scorer: "Patel" }, { side: "home", ownGoal: true, scorer: "Dawson" }, { side: "away", scorer: "Kerr" }] }),
    match("2026-08-29", "Castleview", R, 2, 1, { goals: [{ side: "away", scorer: "Lee" }] }),
    match("2026-09-05", R, "Harbourside Rovers", 2, 1, { goals: [{ side: "home", scorer: "Okafor" }, { side: "home" }] }),
    match("2026-09-12", "Oakfield Town", R, null, null, { status: "postponed" }),
    match("2026-09-19", R, "Kingsbridge Town", 1, 0, { status: "abandoned" }),
    match("2026-09-26", R, "Eastfield United", 3, 0, { status: "awarded", awardedTo: "home", walkover: true }),
  ];
  const s = footballSeason(season, [{ id: "ply_01J00000000000000000000000", teamId: "org_01J00000000000000000000000", name: "Lee", aliases: [], goalsBefore: 0, externalId: null }]);

  it("counts the record: abandoned and postponed don't count, an awarded win does but adds no goals", () => {
    expect(s.record).toEqual({ played: 6, won: 4, drawn: 0, lost: 2, goalsFor: 9, goalsAgainst: 6, cleanSheets: 1, postponed: 1, abandoned: 1, awarded: 1 });
  });

  it("form is the last five results that count", () => {
    expect(s.form).toEqual(["loss", "win", "loss", "win", "win"]);
  });

  it("top scorers leave out own goals and unknown scorers, and count penalties", () => {
    expect(s.scorers).toEqual([
      { name: "Patel", goals: 3, penalties: 1, matches: 1 },
      { name: "Okafor", goals: 2, penalties: 0, matches: 2 },
      { name: "Elsworth", goals: 1, penalties: 1, matches: 1 },
      { name: "Lee", goals: 1, penalties: 0, matches: 1 },
    ]);
    expect([s.ownGoalsFor, s.unknownScorers]).toEqual([1, 1]);
    expect(s.assists).toEqual([{ name: "Lee", assists: 1 }]);
  });

  it("milestones: a hat-trick, a first goal for the club (only when the club said so)", () => {
    expect(s.milestones.map((m) => [m.kind, m.name, m.date])).toEqual([
      ["hat_trick", "Patel", "2026-08-22"],
      ["first_for_club", "Lee", "2026-08-29"],
    ]);
  });

  it("the 10th goal of the season is a milestone", () => {
    const tenGoals = Array.from({ length: 5 }, (_, i) => match(`2026-10-${String(i * 7 + 3).padStart(2, "0")}`, R, "Castleview", 2, 0, { goals: [{ side: "home", scorer: "Patel" }, { side: "home", scorer: "Patel" }] }));
    const m = footballSeason(tenGoals).milestones.filter((x) => x.kind === "goal_number");
    expect(m).toEqual([expect.objectContaining({ name: "Patel", number: 10, date: "2026-10-31" })]);
  });

  it("streaks: longest unbeaten and winning runs, and the current one", () => {
    const run = ["W", "D", "W", "W", "W", "L", "W", "W"].map((r, i) => match(`2026-10-${String(i + 1).padStart(2, "0")}`, R, "X", r === "W" ? 1 : r === "D" ? 0 : 0, r === "L" ? 1 : 0));
    const st = footballSeason(run).streaks;
    expect(st.longestUnbeaten).toEqual({ kind: "unbeaten", count: 5, from: "2026-10-01", to: "2026-10-05" });
    expect(st.longestWins).toEqual({ kind: "wins", count: 3, from: "2026-10-03", to: "2026-10-05" });
    expect(st.current).toEqual({ kind: "wins", count: 2, from: "2026-10-07", to: "2026-10-08" });
  });

  it("unreviewed results and other clubs' matches never count", () => {
    const other = match("2026-08-08", "Castleview", "Millford Albion", 5, 0);
    const unreviewed = { ...match("2026-08-09", R, "X", 9, 0), reviewed: null };
    expect(footballSeason([other, unreviewed]).record.played).toBe(0);
  });
});

describe("league tables only from complete results", () => {
  const comp = (over: Partial<Extract<Competition, { sport: "football" }>> = {}): Extract<Competition, { sport: "football" }> => ({
    id: "cmp_01J00000000000000000000000",
    sport: "football",
    name: "Division One",
    kind: "league",
    season: "2026/27",
    leagueId: null,
    points: { win: 3, draw: 1, loss: 0 },
    youth: false,
    teams: [R, "Castleview", "Millford Albion", "Westmoor Wanderers"],
    complete: { by: "League Secretary", at: "2026-09-20T10:00:00.000Z" },
    ...over,
  });
  const results = [
    match("2026-08-08", R, "Westmoor Wanderers", 2, 0),
    match("2026-08-08", "Castleview", "Millford Albion", 1, 1),
    match("2026-08-15", "Westmoor Wanderers", "Castleview", 0, 3),
    match("2026-08-15", "Millford Albion", R, 2, 2),
    match("2026-08-22", R, "Castleview", 1, 0),
    match("2026-08-22", "Westmoor Wanderers", "Millford Albion", 0, 0, { status: "awarded", awardedTo: "away", walkover: true }),
  ];

  it("refuses one club's results on their own", () => {
    const r = footballTable(comp(), results.filter((m) => m.ourSide !== null));
    expect(!r.ok && r.reason).toMatch(/only one club's results/);
  });

  it("refuses until someone confirms the results are complete", () => {
    const r = footballTable(comp({ complete: null }), results);
    expect(!r.ok && r.reason).toMatch(/nobody has confirmed/);
  });

  it("refuses when a listed team has no results", () => {
    const r = footballTable(comp({ teams: [...comp().teams, "Oakfield Town"] }), results);
    expect(!r.ok && r.reason).toMatch(/Oakfield Town has no results/);
  });

  it("3 for a win and 1 for a draw; walkovers give points without goals; ties broken by GD, goals, wins", () => {
    const r = footballTable(comp(), results);
    if (!r.ok) throw new Error(r.reason);
    expect(r.rows.map((x) => [x.team, x.played, x.won, x.drawn, x.lost, x.goalsFor, x.goalsAgainst, x.points])).toEqual([
      [R, 3, 2, 1, 0, 5, 2, 7],
      ["Millford Albion", 3, 1, 2, 0, 3, 3, 5],
      ["Castleview", 3, 1, 1, 1, 4, 2, 4],
      ["Westmoor Wanderers", 3, 0, 0, 3, 0, 5, 0],
    ]);
  });

  it("youth rules: no goal difference; teams level on points share the place", () => {
    const r = footballTable(comp({ youth: true, teams: ["A", "B", "C"] }), [match("2026-08-08", "A", "B", 5, 0), match("2026-08-15", "C", "A", 0, 0), match("2026-08-22", "B", "C", 1, 0)]);
    if (!r.ok) throw new Error(r.reason);
    expect(r.rows.map((x) => [x.team, x.points, x.level])).toEqual([["A", 4, false], ["B", 3, false], ["C", 1, false]]);
    const tied = footballTable(comp({ youth: true, teams: ["A", "B"] }), [match("2026-08-08", "A", "B", 5, 0), match("2026-08-15", "B", "A", 1, 0)]);
    expect(tied.ok && tied.rows.every((x) => x.level)).toBe(true);
  });
});

describe("the example football season", () => {
  it("six league matches, one postponed, one own goal, a hat-trick and a first goal for the club", async () => {
    const l = await buildDemoSeason();
    const ours = l.matches.filter((m): m is FootballMatch => m.sport === "football" && m.teamId !== null);
    expect(ours).toHaveLength(6);
    expect(ours.filter((m) => m.football.status === "postponed")).toHaveLength(1);
    expect(ours.flatMap((m) => m.football.goals).filter((g) => g.ownGoal)).toHaveLength(1);
    expect(ours.every((m) => m.reviewed?.by === "Priya Shah")).toBe(true);
    const s = footballSeason(ours, l.players);
    expect(s.record).toMatchObject({ played: 5, won: 3, lost: 2, goalsFor: 9, goalsAgainst: 6, cleanSheets: 1, postponed: 1 });
    expect(s.milestones.map((m) => m.kind)).toEqual(["hat_trick", "first_for_club"]);
  });
});
