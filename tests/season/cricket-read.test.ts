import { describe, expect, it } from "vitest";
import type { CricketDraft, ReadContext } from "@/lib/season/draft";
import { readCricketPaste, readCricketSentence } from "@/lib/sport/cricket/read";

const ctx: ReadContext = { clubName: "Riverside CC", teamName: "1st XI", aliases: [], seasonLabel: "2026", today: "2026-09-26" };
const read = (text: string) => {
  const r = readCricketSentence(text, ctx);
  if (typeof r === "string") throw new Error(r);
  return r;
};
const inn = (d: CricketDraft) => d.cricket.innings.map((i) => `${i.side[0]}:${i.runs}/${i.wickets}${i.overs ? `(${i.overs})` : ""}`);
const checks = (d: CricketDraft) => d.flags.filter((f) => f.level === "check").map((f) => f.message).join(" | ");

describe("the cricket one-sentence reader", () => {
  it("the brief's example: won by 5 wickets chasing 187, Sam 64 not out, Priya 3-22", () => {
    const d = read("16 May at Castleview CC: Won by 5 wickets chasing 187. Sam 64 not out, Priya 3-22");
    expect([d.date, d.home, d.away, d.ourSide]).toEqual(["2026-05-16", "Castleview CC", "Riverside CC", "away"]);
    expect([d.cricket.result, d.cricket.winner, d.cricket.marginType, d.cricket.margin]).toEqual(["win", "away", "wickets", 5]);
    // They batted first and made 187; our runs weren't given (never guessed), our wickets follow from the margin.
    expect(inn(d)).toEqual(["h:187/null", "a:null/5"]);
    expect(d.cricket.batting.map((b) => [b.name, b.runs, b.notOut])).toEqual([["Sam", 64, true]]);
    expect(d.cricket.bowling.map((b) => [b.name, b.wickets, b.runs])).toEqual([["Priya", 3, 22]]);
    expect(checks(d)).toMatch(/Our total wasn't given/);
  });

  it("won by runs, with both totals in words and a century and a five-for", () => {
    const d = read("Sat 25 Apr: Beat Oakfield CC by 23 runs at home. We made 212/7 (45 ov), they were all out for 189. Carter 104* (98), Nair 5-31");
    expect([d.cricket.result, d.cricket.winner, d.cricket.marginType, d.cricket.margin, d.ourSide]).toEqual(["win", "home", "runs", 23, "home"]);
    expect(inn(d)).toEqual(["h:212/7(45)", "a:189/10"]);
    expect(d.cricket.batting[0]).toMatchObject({ name: "Carter", runs: 104, balls: 98, notOut: true });
    expect(d.cricket.bowling[0]).toMatchObject({ name: "Nair", wickets: 5, runs: 31 });
  });

  it("lost by wickets", () => {
    const d = read("2 May: Lost to Eastfield CC by 4 wickets. We were all out for 156; they got 157/6 in 38.2 overs.");
    expect([d.cricket.result, d.cricket.winner, d.cricket.margin]).toEqual(["win", "away", 4]);
    expect(inn(d)).toEqual(["h:156/10", "a:157/6(38.2)"]);
  });

  it("tie, from a structured line", () => {
    const d = read("16/05/2026 Riverside CC 201/8 (45 ov) v Kingsbridge CC 201/9 (45 ov) - tied");
    expect([d.cricket.result, d.cricket.winner, d.cricket.margin]).toEqual(["tie", null, null]);
    expect(inn(d)).toEqual(["h:201/8(45)", "a:201/9(45)"]);
  });

  it("draw, no result, a washout and a conceded match", () => {
    expect(read("11 Jul: match drawn v Westmoor CC. We made 240/6 dec, they were 170/8").cricket.result).toBe("draw");
    expect(read("18 Jul: no result v Castleview CC, rain after 20 overs").cricket.result).toBe("no_result");
    const wash = read("Washed out at Northgate CC, 23 May");
    expect([wash.cricket.result, wash.cricket.innings, wash.ourSide]).toEqual(["abandoned", [], "away"]);
    const conceded = read("6 Jun: Westmoor CC conceded");
    expect([conceded.cricket.result, conceded.cricket.winner, conceded.ourSide]).toEqual(["conceded", "home", "home"]);
  });

  it("DLS: kept as a win with its margin, marked DLS", () => {
    const d = read("30 May: won by 12 runs (DLS) v Millford CC. Ellis 71");
    expect([d.cricket.result, d.cricket.dls, d.cricket.marginType, d.cricket.margin]).toEqual(["win", true, "runs", 12]);
  });

  it("UK/India notation 187/6; the Australian 6/187 is read the UK way and flagged to check", () => {
    const d = read("13 Jun: we were 6/187 against Castleview CC and lost by 30 runs");
    expect(inn(d)[0]).toBe("h:187/6");
    expect(d.flags.find((f) => /6\/187/.test(f.message))?.level).toBe("check");
  });

  it("a hat-trick, when the sentence says so", () => {
    const d = read("hat-trick for Doyle as we beat St Anne's CC by 9 wickets on 20 Jun");
    expect(d.cricket.bowling.find((b) => b.name === "Doyle")?.hatTrick).toBe(true);
  });

  it("totals that don't match the margin are flagged, not corrected", () => {
    const d = read("1 Aug: beat Harbourside CC by 40 runs at home. We made 200/6, they were all out for 180");
    expect(checks(d)).toMatch(/differ by 20/);
    expect(d.cricket.margin).toBe(40);
  });

  it("no result words: not read, with a reason", () => {
    expect(typeof readCricketSentence("Great day out at Oakfield", ctx)).toBe("string");
  });
});

describe("pasting a cricket season", () => {
  it("one result per line; headings skipped; unreadable lines listed with a reason", () => {
    const r = readCricketPaste(
      ["Results 2026, Riverside CC 1st XI (fictional)", "25/04/2026 Riverside CC 212/7 (45 ov) v Harbourside CC 189 (43.1 ov), won by 23 runs", "2 May: Won by 4 wickets at Eastfield CC. They were all out for 156, we made 157/6", "23 May: washed out v Millford CC", "tea was lovely"].join("\n"),
      ctx,
    );
    expect(r.drafts.map((d) => [d.date, d.cricket.result])).toEqual([["2026-04-25", "win"], ["2026-05-02", "win"], ["2026-05-23", "abandoned"]]);
    expect(r.unread.map((u) => u.line)).toEqual([5]);
    expect(r.drafts.every((d) => d.source.kind === "paste")).toBe(true);
  });
});
