import { describe, expect, it } from "vitest";
import type { ReadContext } from "@/lib/season/draft";
import { matchesUs } from "@/lib/season/draft";
import { readDate } from "@/lib/season/dates";
import { CSV_COLUMNS, EXAMPLE_MARK, csvTemplate, parseCsv, readFootballCsv } from "@/lib/sport/football/csv";
import { readFootballLine, readFootballPaste, readFootballSentence, readScorers } from "@/lib/sport/football/read";
import type { FootballDraft } from "@/lib/season/draft";

const ctx: ReadContext = { clubName: "Riverside Athletic", teamName: "First Team", aliases: [], seasonLabel: "2026/27", today: "2026-09-26" };
const line = (text: string) => {
  const r = readFootballLine(text, ctx);
  if (typeof r === "string") throw new Error(r);
  return r;
};
const goals = (d: FootballDraft) => d.football.goals.map((g) => `${g.side[0]}:${g.scorer ?? "?"}${g.ownGoal ? "(og)" : ""}${g.penalty ? "(p)" : ""}${g.assist ? `<${g.assist}` : ""}`);
const levels = (d: FootballDraft) => d.flags.map((f) => f.level);

describe("every football result type", () => {
  it("played: win, draw and loss, home and away, scores kept home-first", () => {
    const win = line("8 Aug 2026 Riverside Athletic 2-0 Westmoor Wanderers");
    expect([win.home, win.away, win.ourSide, win.football.status, win.football.homeGoals, win.football.awayGoals]).toEqual(["Riverside Athletic", "Westmoor Wanderers", "home", "played", 2, 0]);
    const loss = line("15/08/2026 St Anne's 1-0 Riverside Athletic");
    expect([loss.ourSide, loss.football.homeGoals, loss.football.awayGoals]).toEqual(["away", 1, 0]);
    const draw = line("19/09/2026 Riverside Athletic 3-3 Kingsbridge Town");
    expect([draw.football.homeGoals, draw.football.awayGoals]).toEqual([3, 3]);
  });

  it("postponed: no score, whatever the line says", () => {
    const d = line("12 Sep 2026 Oakfield Town v Riverside Athletic - postponed (waterlogged pitch)");
    expect([d.football.status, d.football.homeGoals, d.football.awayGoals, d.ourSide]).toEqual(["postponed", null, null, "away"]);
    expect(line("12/09/2026 Oakfield Town v Riverside Athletic P-P").football.status).toBe("postponed");
  });

  it("abandoned: with the score at the time kept for the record, or none", () => {
    const at = line("3 Oct 2026 Riverside Athletic 1-0 Castleview abandoned (floodlight failure)");
    expect([at.football.status, at.football.homeGoals, at.football.awayGoals]).toEqual(["abandoned", 1, 0]);
    expect(line("3/10/2026 Riverside Athletic v Castleview A-A").football.status).toBe("abandoned");
  });

  it("awarded and walkover: who it was awarded to, and no goals invented", () => {
    const wo = line("26 Sep 2026 Riverside Athletic v Eastfield United H W/O");
    expect([wo.football.status, wo.football.awardedTo, wo.football.walkover, wo.football.homeGoals]).toEqual(["awarded", "home", true, null]);
    const away = line("26/09/2026 Riverside Athletic v Eastfield United A W/O");
    expect(away.football.awardedTo).toBe("away");
    const unknown = line("26/09/2026 Riverside Athletic v Eastfield United awarded");
    expect(unknown.flags.find((f) => f.field === "awardedTo")?.level).toBe("missing");
  });
});

describe("scorers", () => {
  it("reads penalties, own goals, braces and assists", () => {
    expect(goals(line("8 Aug 2026 Riverside Athletic 2-0 Westmoor Wanderers (Okafor, Elsworth pen; assists: Lee)"))).toEqual(["h:Okafor<Lee", "h:Elsworth(p)"]);
    expect(goals(line("22/08/2026 Riverside Athletic 4-2 Millford Albion. Goals: Patel 3 (1 pen), own goal"))).toEqual(["h:Patel(p)", "h:Patel", "h:Patel", "h:?(og)"]);
    expect(goals(line("29.08.26 Castleview 2 Riverside Athletic 1 (Hughes)"))).toEqual(["a:Hughes"]);
  });

  it("an own goal counts for our side and is never a player's goal", () => {
    const s = readScorers("Patel, Jones og");
    expect(s.goals.map((g) => [g.scorer, g.ownGoal])).toEqual([["Patel", false], ["Jones", true]]);
  });

  it("scorers for both sides, when the line gives both", () => {
    expect(goals(line("5/9/2026 Riverside Athletic 2-1 Harbourside Rovers (Okafor, Elsworth) (Smith)"))).toEqual(["h:Okafor", "h:Elsworth", "a:Smith"]);
  });

  it("flags more scorers than goals, and goals without a scorer", () => {
    expect(line("5/9/2026 Riverside Athletic 1-0 Harbourside Rovers (Okafor, Elsworth)").flags.some((f) => /2 scorers listed/.test(f.message))).toBe(true);
    expect(line("5/9/2026 Riverside Athletic 3-0 Harbourside Rovers (Okafor)").flags.some((f) => /2 of 3 goals have no scorer/.test(f.message))).toBe(true);
  });

  it("never lists the other side's scorer as ours (the Oakfield's Jones rule)", () => {
    const d = readFootballSentence("We lost 3-1 away at Oakfield. Jones scored for them twice.", ctx);
    if (typeof d === "string") throw new Error(d);
    expect(d.football.goals.filter((g) => g.side === d.ourSide).map((g) => g.scorer)).not.toContain("Jones");
  });
});

describe("paste your season so far", () => {
  it("reads club pages, spreadsheets and WhatsApp, skips headings, lists what it couldn't read", () => {
    const text = ["Results 2026/27", "Date\tOpponent\tScore", "Sat 8 Aug: Riverside Athletic 2-0 Westmoor Wanderers (Okafor, Elsworth pen)", "W 3-0 v Brookside (A) (Patel, Okafor, Lee)", "[19/09/2026, 17:12] Sam: FT Riverside 3-3 Kingsbridge! Goals Okafor 2 (1 pen), Lee", "5 Sep: We beat Harbourside Rovers 2-1 at home. Okafor and Elsworth scored.", "lol what a game"].join("\n");
    const r = readFootballPaste(text, ctx);
    expect(r.drafts).toHaveLength(4);
    expect(r.unread.map((u) => u.text)).toEqual(["lol what a game"]);
    const [westmoor, brookside, kingsbridge, harbourside] = r.drafts;
    expect(westmoor.date).toBe("2026-08-08");
    expect([brookside.ourSide, brookside.football.homeGoals, brookside.football.awayGoals]).toEqual(["away", 0, 3]);
    expect(levels(brookside)).toContain("missing"); // no date on that line
    expect(kingsbridge.date).toBe("2026-09-19");
    expect(kingsbridge.flags.some((f) => /Read “Riverside” as Riverside Athletic/.test(f.message))).toBe(true);
    expect(goals(kingsbridge)).toEqual(["h:Okafor(p)", "h:Okafor", "h:Lee"]);
    expect([harbourside.ourSide, harbourside.away, goals(harbourside)]).toEqual(["home", "Harbourside Rovers", ["h:Okafor", "h:Elsworth"]]);
  });

  it("a line where neither side is us is kept but can't be confirmed until someone says", () => {
    const d = line("8 Aug 2026 Westmoor Wanderers 2-0 Castleview");
    expect(d.ourSide).toBeNull();
    expect(d.flags.find((f) => f.field === "ourSide")?.level).toBe("missing");
  });
});

describe("dates in results lists", () => {
  it("puts the season's year on dates without one", () => {
    expect(readDate("Sat 8 Aug", "2026/27").date).toBe("2026-08-08");
    expect(readDate("Sat 9 Jan", "2026/27").date).toBe("2027-01-09");
    expect(readDate("9/1", "2026/27").date).toBe("2027-01-09");
  });

  it("flags a weekday that doesn't match, and never reads a score as a date", () => {
    expect(readDate("Sun 8 Aug 2026", "2026/27").notes.join(" ")).toMatch(/says Sunday, but 2026-08-08 is a Saturday/);
    expect(readDate("Riverside 2-1 Harbourside", "2026/27").date).toBeNull();
  });
});

describe("which side is us", () => {
  it("exact, alias or partial (which asks for a check)", () => {
    expect(matchesUs("Riverside Athletic FC", ctx)).toBe("exact");
    expect(matchesUs("Riverside", ctx)).toBe("partial");
    expect(matchesUs("Riverside", { ...ctx, aliases: ["Riverside"] })).toBe("alias");
    expect(matchesUs("Riverside Rovers", ctx)).toBeNull();
  });
});

describe("the league secretary's CSV", () => {
  const rows = [
    CSV_COLUMNS.join(","),
    `2026-08-08,Division One,Riverside Athletic,2,0,Westmoor Wanderers,played,,"Okafor; Elsworth (pen)",,`,
    `08/08/2026,Division One,Castleview,1,1,Millford Albion,,,,Dawson,`,
    `2026-09-12,Division One,Oakfield Town,,,Riverside Athletic,postponed,,,,`,
    `2026-09-19,Division One,St Anne's,,,Harbourside Rovers,walkover,home,,,`,
    `2026-09-19,Division One,Westmoor Wanderers,x,1,Castleview,played,,,,`,
    `2026-08-01,Division One,Riverside Athletic,9,9,Nobody,played,,,,${EXAMPLE_MARK}`,
  ].join("\r\n");

  it("reads every club's results, skips example rows, and says which rows it couldn't read", () => {
    const r = readFootballCsv(rows, ctx);
    expect(r.problem).toBeNull();
    expect(r.drafts.map((d) => [d.home, d.away, d.ourSide, d.football.status])).toEqual([
      ["Riverside Athletic", "Westmoor Wanderers", "home", "played"],
      ["Castleview", "Millford Albion", null, "played"],
      ["Oakfield Town", "Riverside Athletic", "away", "postponed"],
      ["St Anne's", "Harbourside Rovers", null, "awarded"],
    ]);
    expect(r.drafts[3].football.awardedTo).toBe("home");
    expect(goals(r.drafts[0])).toEqual(["h:Okafor", "h:Elsworth(p)"]);
    expect(goals(r.drafts[1])).toEqual(["a:Dawson"]);
    expect(r.unread).toEqual([expect.objectContaining({ line: 6, reason: "Scores must be whole numbers." })]);
    expect(r.competitions).toEqual([{ name: "Division One", teams: ["Castleview", "Harbourside Rovers", "Millford Albion", "Oakfield Town", "Riverside Athletic", "St Anne's", "Westmoor Wanderers"] }]);
  });

  it("refuses a file that isn't in the template's shape", () => {
    expect(readFootballCsv("team,score\nA,1", ctx).problem).toMatch(/Missing: date, home_team, away_team/);
  });

  it("the template imports as nothing: its example rows are skipped", () => {
    const r = readFootballCsv(csvTemplate(), ctx);
    expect([r.drafts.length, r.unread.length, r.problem]).toEqual([0, 0, null]);
  });

  it("parses quoted cells, commas and line breaks inside quotes, and a byte-order mark", () => {
    expect(parseCsv('﻿a,"b, c","d ""e""\nf"\r\n1,2,3')).toEqual([["a", "b, c", 'd "e"\nf'], ["1", "2", "3"]]);
  });
});
