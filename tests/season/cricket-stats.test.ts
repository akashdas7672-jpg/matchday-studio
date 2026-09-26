import { describe, expect, it } from "vitest";
import { buildExampleSeasons } from "@/lib/demo/season";
import { withCatalog, type Catalog } from "@/lib/i18n";
import { EN_GB } from "@/lib/i18n/en-GB";
import type { CricketMatch } from "@/lib/ledger/schema";
import { cricketPotmLine, cricketResultCaption } from "@/lib/sport/cricket/captions";
import { cricketAdapter } from "@/lib/sport/cricket";
import type { Batting, Bowling, CricketData, Innings } from "@/lib/sport/cricket/model";
import { cricketSeason } from "@/lib/sport/cricket/stats";

let seq = 0;
const R = "Riverside CC";
function match(date: string, opp: string, d: Partial<CricketData> & { result: CricketData["result"] }, ours: "home" | "away" = "home"): CricketMatch {
  seq++;
  return {
    id: `mat_${String(seq).padStart(26, "0")}`,
    teamId: "org_01J00000000000000000000000",
    competitionId: null,
    date,
    home: ours === "home" ? R : opp,
    away: ours === "home" ? opp : R,
    ourSide: ours,
    venue: "",
    playerOfMatch: null,
    source: { kind: "form", ref: "", importedAt: "2026-09-20T10:00:00.000Z" },
    flags: [],
    reviewed: { by: "Priya Shah", at: "2026-09-20T10:00:00.000Z" },
    createdAt: `2026-09-20T10:00:${String(seq % 60).padStart(2, "0")}.000Z`,
    sport: "cricket",
    cricket: { winner: null, marginType: null, margin: null, dls: false, oversLimit: null, innings: [], batting: [], bowling: [], ...d },
  };
}
const inn = (side: "home" | "away", runs: number | null, wickets: number | null, overs: string | null = null): Innings => ({ side, runs, wickets, overs, declared: false });
const bat = (name: string, runs: number | null, balls: number | null, notOut = false, side: "home" | "away" = "home"): Batting => ({ side, name, runs, balls, fours: null, sixes: null, notOut, howOut: null });
const bowl = (name: string, overs: string | null, runs: number | null, wickets: number | null, hatTrick = false, side: "home" | "away" = "home"): Bowling => ({ side, name, overs, maidens: 0, runs, wickets, hatTrick });

describe("cricket season maths", () => {
  const season = [
    match("2026-04-25", "Harbourside CC", { result: "win", winner: "home", marginType: "runs", margin: 23, innings: [inn("home", 212, 7, "45"), inn("away", 189, 10, "43.1")], batting: [bat("Sam", 64, 80), bat("Tom", 20, 40)], bowling: [bowl("Priya", "9", 31, 3), bowl("Harry", "8.4", 40, 2)] }),
    match("2026-05-02", "Eastfield CC", { result: "win", winner: "away", marginType: "wickets", margin: 4, innings: [inn("home", 156, 10), inn("away", 157, 6, "38.2")], batting: [bat("Sam", 30, null, true, "away"), bat("Tom", 101, 90, false, "away")], bowling: [bowl("Priya", "10", 50, 5, false, "away")] }, "away"),
    match("2026-05-09", "Oakfield CC", { result: "abandoned" }),
    match("2026-05-16", "Castleview CC", { result: "win", winner: "home", marginType: "runs", margin: 10, innings: [inn("home", 180, 8), inn("away", 170, 10)], batting: [bat("Sam", 0, 3)], bowling: [bowl("Harry", "6", 18, 4, true)] }),
    match("2026-05-23", "Millford CC", { result: "no_result", innings: [inn("away", 150, 7)] }),
    match("2026-05-30", "Westmoor CC", { result: "win", winner: "home", marginType: "runs", margin: 5, innings: [inn("home", 150, 9), inn("away", 145, 10)] }),
    match("2026-06-06", "Bramley Park CC", { result: "tie", innings: [inn("home", 160, 9), inn("away", 160, 10)] }),
    match("2026-06-13", "Northgate CC", { result: "conceded", winner: "away" }),
  ];
  const s = cricketSeason(season);

  it("the record counts every result type once", () => {
    expect(s.record).toEqual({ matches: 8, won: 4, lost: 1, tied: 1, drawn: 0, noResult: 1, abandoned: 1, conceded: 1, dls: 0 });
    expect(s.form).toEqual(["win", "no_result", "win", "tie", "loss"]);
  });

  it("batting average: runs over dismissals, so a not out raises it; never out has no average", () => {
    const sam = s.batting.find((b) => b.name === "Sam")!;
    // 64 + 30* + 0 = 94 runs, 3 innings, 1 not out: 94 / 2 = 47.
    expect([sam.innings, sam.notOuts, sam.runs, sam.average]).toEqual([3, 1, 94, 47]);
    const solo = cricketSeason([match("2026-07-01", "X CC", { result: "win", winner: "home", batting: [bat("Liam", 12, 10, true)] })]).batting[0];
    expect(solo.average).toBeNull();
  });

  it("strike rate only over innings with balls faced recorded (the rest are counted as gaps)", () => {
    const sam = s.batting.find((b) => b.name === "Sam")!;
    // (64 + 0) runs off (80 + 3) balls; the 30* had no balls recorded.
    expect(sam.strikeRate).toBe(Math.round(((64 / 83) * 100) * 100) / 100);
    expect(sam.noBalls).toBe(1);
  });

  it("highest score keeps its not out; fifties and hundreds", () => {
    const tom = s.batting.find((b) => b.name === "Tom")!;
    expect([tom.highest, tom.highestNotOut, tom.fifties, tom.hundreds]).toEqual([101, false, 0, 1]);
    expect(s.batting.find((b) => b.name === "Sam")!.fifties).toBe(1);
  });

  it("bowling: overs add up in balls, economy per six-ball over, average, best figures", () => {
    const priya = s.bowling.find((b) => b.name === "Priya")!;
    expect([priya.overs, priya.balls, priya.runs, priya.wickets, priya.average, priya.economy]).toEqual(["19", 114, 81, 8, 10.13, 4.26]);
    expect(priya.best).toEqual({ wickets: 5, runs: 50 });
    const harry = s.bowling.find((b) => b.name === "Harry")!;
    // 8.4 + 6 overs = 88 balls; 58 runs: 58 / (88 / 6) = 3.95.
    expect([harry.overs, harry.economy, harry.hatTricks]).toEqual(["14.4", 3.95, 1]);
  });

  it("milestones: 50, 100, five-for and hat-trick, in date order", () => {
    expect(s.milestones.map((m) => `${m.date} ${m.kind} ${m.name}`)).toEqual(["2026-04-25 fifty Sam", "2026-05-02 hundred Tom", "2026-05-02 five_for Priya", "2026-05-16 hat_trick Harry"]);
  });

  it("streaks: a washout or no result neither extends nor breaks a run; a tie keeps it unbeaten", () => {
    // W W (A) W (NR) W T L: four wins in a row across the washout and the no result, five unbeaten with the tie.
    expect(s.streaks.longestWins).toMatchObject({ count: 4, from: "2026-04-25", to: "2026-05-30" });
    expect(s.streaks.longestUnbeaten).toMatchObject({ count: 5, from: "2026-04-25", to: "2026-06-06" });
  });

  it("only our side's players count", () => {
    const m = match("2026-07-04", "Oakfield CC", { result: "win", winner: "home", batting: [bat("Them", 99, 50, false, "away")], bowling: [bowl("Them", "9", 20, 6, false, "away")] });
    const x = cricketSeason([m]);
    expect([x.batting, x.bowling, x.milestones]).toEqual([[], [], []]);
  });
});

describe("cricket captions, for every result type", () => {
  const cap = (m: CricketMatch) => cricketResultCaption(m, { team: R, individuals: true, sponsorWording: null, poweredBy: null, catchUp: false, hashtag: null });
  it("won by runs and by wickets, DLS, tie, draw, no result, abandoned, conceded", () => {
    expect(cap(match("2026-04-25", "Harbourside CC", { result: "win", winner: "home", marginType: "runs", margin: 23, innings: [inn("home", 212, 7, "45"), inn("away", 189, 10, "43.1")] }))).toBe("Riverside CC 212/7 (45 ov). Harbourside CC 189 all out (43.1 ov). Riverside CC won by 23 runs. A win for Riverside CC.");
    expect(cap(match("2026-05-02", "Eastfield CC", { result: "win", winner: "away", marginType: "wickets", margin: 1, innings: [inn("home", 150, 10), inn("away", 151, 9)] }, "away"))).toMatch(/^Eastfield CC 150 all out\. Riverside CC 151\/9\. Riverside CC won by 1 wicket\. A win/);
    expect(cap(match("2026-05-02", "Eastfield CC", { result: "win", winner: "away", marginType: "runs", margin: 12, dls: true }))).toMatch(/Eastfield CC won by 12 runs \(DLS\)\. A defeat for Riverside CC\./);
    expect(cap(match("2026-05-02", "Eastfield CC", { result: "win", winner: "home", dls: true }))).toMatch(/Riverside CC won \(DLS\)\./);
    expect(cap(match("2026-06-27", "Kingsmere CC", { result: "tie", innings: [inn("home", 176, 9), inn("away", 176, 10)] }))).toMatch(/Riverside CC v Kingsmere CC on Saturday 27 June 2026: match tied\.$/);
    expect(cap(match("2026-06-27", "Kingsmere CC", { result: "draw" }))).toMatch(/match drawn\.$/);
    expect(cap(match("2026-07-25", "Castleview CC", { result: "no_result", innings: [inn("away", 162, 8)] }))).toMatch(/^Castleview CC 162\/8\. .*: no result\.$/);
    expect(cap(match("2026-05-23", "Millford CC", { result: "abandoned" }))).toBe("Riverside CC v Millford CC on Saturday 23 May 2026 was abandoned without a ball bowled.");
    expect(cap(match("2026-06-13", "Northgate CC", { result: "conceded", winner: "home" }))).toMatch(/Northgate CC conceded, and the match was awarded to Riverside CC\. A win for Riverside CC\./);
  });

  it("performers only when the team may show individuals", () => {
    const m = match("2026-04-25", "Harbourside CC", { result: "win", winner: "home", marginType: "runs", margin: 23, batting: [bat("Sam", 64, 71, true), bat("Tom", 12, 20)], bowling: [bowl("Priya", "9", 22, 3)] });
    expect(cap(m)).toMatch(/Batting: Sam 64\*\. Bowling: Priya 3-22\./);
    expect(cricketResultCaption(m, { team: R, individuals: false, sponsorWording: null, poweredBy: null, catchUp: false, hashtag: null })).not.toMatch(/Sam|Priya/);
    expect(cricketPotmLine(m, "Sam")).toBe("64* off 71 balls");
    expect(cricketPotmLine(m, "Priya")).toBe("3-22 from 9 overs");
  });

  it("every word comes from the catalog (a pseudo-locale changes all of it)", () => {
    const pseudo: Catalog = Object.fromEntries(Object.entries(EN_GB).map(([k, v]) => [k, typeof v === "string" ? `‹${v}›` : { one: `‹${v.one}›`, other: `‹${v.other}›` }]));
    const m = match("2026-04-25", "Harbourside CC", { result: "win", winner: "home", marginType: "runs", margin: 23, innings: [inn("home", 212, 7, "45"), inn("away", 189, 10)], batting: [bat("Sam", 64, 71, true)], bowling: [bowl("Priya", "9", 22, 3)] });
    const text = withCatalog(pseudo, () => cap(m));
    // Strip what the catalog wrapped: nothing but names and numbers may be left outside ‹ ›.
    let outside = text;
    for (let prev = ""; prev !== outside; ) [prev, outside] = [outside, outside.replace(/‹[^‹›]*›/g, "")];
    expect(outside.replace(/Riverside CC|Harbourside CC|Sam|Priya|Saturday|April|\d+|[\s.,/*()-]/g, "")).toBe("");
  });
});

describe("the example: Riverside CC's 2026 season", () => {
  it("18 matches: 10 won (one on DLS), 5 lost, a tie, a washout and a no result; the milestones are all there", async () => {
    const l = await buildExampleSeasons();
    const team = l.organisations.find((o) => o.kind === "team" && o.sport === "cricket")!;
    const ms = l.matches.filter((m): m is CricketMatch => m.teamId === team.id && m.sport === "cricket");
    const s = cricketSeason(ms);
    expect(s.record).toEqual({ matches: 18, won: 10, lost: 5, tied: 1, drawn: 0, noResult: 1, abandoned: 1, conceded: 0, dls: 1 });
    expect(s.milestones.filter((x) => x.kind !== "fifty").map((x) => `${x.kind} ${x.name}`)).toEqual(["hundred Sam Patel", "five_for Priya Shah", "hat_trick Harry Nwosu"]);
    const view = cricketAdapter.season(ms, { players: [], individuals: true, locale: "en-GB" });
    expect(view.leaders.map((x) => [x.slug, x.name])).toEqual([["top-run-scorer", "Sam Patel"], ["top-wicket-taker", "Priya Shah"]]);
    // Every scorecard adds up: batting within the total, bowlers' overs make the innings, their wickets within it.
    for (const m of ms)
      for (const i of m.cricket.innings) {
        const bats = m.cricket.batting.filter((b) => b.side === i.side);
        const bowls = m.cricket.bowling.filter((b) => b.side !== i.side);
        const balls = (o: string | null) => (o ? Number(o.split(".")[0]) * 6 + Number(o.split(".")[1] ?? 0) : 0);
        expect(bats.reduce((a, b) => a + (b.runs ?? 0), 0)).toBeLessThanOrEqual(i.runs!);
        expect(bats.filter((b) => !b.notOut).length).toBe(i.wickets);
        expect(bowls.reduce((a, b) => a + balls(b.overs), 0)).toBe(balls(i.overs));
        expect(bowls.reduce((a, b) => a + (b.wickets ?? 0), 0)).toBeLessThanOrEqual(i.wickets!);
      }
  });
});
