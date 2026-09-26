import { describe, expect, it } from "vitest";
import { describedForm, parseMatchDescription, scorersNote, type ParsedMatch } from "@/lib/describe";
import { parseForm } from "@/lib/form";
import { runChecks } from "@/lib/checks";

/** Wednesday 23 September 2026. Next Saturday is the 26th, last Saturday the 19th. */
const TODAY = "2026-09-23";
const CLUB = "Riverside Athletic";

type Field = "clubScore" | "opponent" | "homeAway" | "matchDate" | "scorers" | "ownGoals" | "next.opponent" | "next.date" | "next.time" | "next.homeAway" | "sponsorName";

function get(p: ParsedMatch, f: Field): unknown {
  switch (f) {
    case "clubScore":
      return p.clubScore === undefined ? undefined : `${p.clubScore}-${p.opponentScore}`;
    case "scorers":
      return p.scorers.length ? p.scorers.map((s) => (s.goals > 1 ? `${s.name} ${s.goals}` : s.name)).join(", ") : undefined;
    case "ownGoals":
      return p.ownGoals || undefined;
    case "next.opponent":
      return p.next.opponent;
    case "next.date":
      return p.next.date;
    case "next.time":
      return p.next.time;
    case "next.homeAway":
      return p.next.homeAway;
    default:
      return p[f];
  }
}

const ALL: Field[] = ["clubScore", "opponent", "homeAway", "matchDate", "scorers", "ownGoals", "next.opponent", "next.date", "next.time", "next.homeAway", "sponsorName"];

/**
 * `extract` lists what must be read ("clubScore" is written club-first, e.g. "1-3").
 * Every other field must stay blank. `check` lists the fields that must be flagged.
 */
function expectReads(text: string, extract: Partial<Record<Field, unknown>>, check: string[] = [], club = CLUB) {
  const p = parseMatchDescription(text, club, TODAY);
  for (const f of ALL) {
    if (f in extract) expect(get(p, f), `${f} should be read from: ${text}`).toEqual(extract[f]);
    else expect(get(p, f), `${f} should stay blank for: ${text}`).toBeUndefined();
  }
  expect([...p.check].sort()).toEqual([...check].sort());
  return p;
}

describe("describe your match: the placeholder sentence", () => {
  it("reads the score, opponent, scorers and next game, and leaves the rest blank", () => {
    expectReads(
      "We drew 2–2 with Oakfield. Sam and Priya scored. Next game Saturday at home vs Hillside.",
      { clubScore: "2-2", opponent: "Oakfield", scorers: "Sam, Priya", "next.opponent": "Hillside", "next.date": "2026-09-26", "next.homeAway": "home" },
      ["nextFixture.date"],
    );
  });
});

describe("describe your match: scores", () => {
  it("reads '2 all' as 2-2", () => {
    expectReads("drew 2 all with Hillside", { clubScore: "2-2", opponent: "Hillside" });
  });
  it("reads a hyphen, an en dash and an em dash the same way", () => {
    for (const dash of ["-", "–", "—"]) expectReads(`We won 3${dash}1 against Hillside`, { clubScore: "3-1", opponent: "Hillside" });
  });
  it("reads 'we got battered 5-0' as a 0-5 defeat and leaves the opponent blank", () => {
    expectReads("we got battered 5-0", { clubScore: "0-5" });
  });
  it("reads the opponent after 'by' in a passive defeat", () => {
    expectReads("We got battered 5-0 by Hillside Rangers", { clubScore: "0-5", opponent: "Hillside Rangers" });
  });
  it("reads 'we lost 1-3' from the club's point of view", () => {
    expectReads("we lost 1-3 to Oakfield Town away", { clubScore: "1-3", opponent: "Oakfield Town", homeAway: "away" });
  });
  it("reads 'lost 3-1' the same way: the club has the lower score", () => {
    expectReads("Lost 3-1 at home to Hillside", { clubScore: "1-3", opponent: "Hillside", homeAway: "home" });
  });
  it("reads 'X beat us' as a defeat with X as the opponent", () => {
    expectReads("Oakfield beat us 2-0.", { clubScore: "0-2", opponent: "Oakfield" });
  });
  it("reads a goalless draw as 0-0", () => {
    expectReads("A goalless draw with Oakfield", { clubScore: "0-0", opponent: "Oakfield" });
  });
  it("reads spoken scores such as 'two-one' and 'three nil'", () => {
    expectReads("two-one win over Hillside", { clubScore: "2-1", opponent: "Hillside" });
    expectReads("three nil win, away", { clubScore: "3-0", homeAway: "away" });
  });
  it("ignores an in-game score and keeps the final one", () => {
    expectReads("We were 1-0 down at half time but won 2-1 against Hillside", { clubScore: "2-1", opponent: "Hillside" });
  });
  it("leaves the score blank when 'drew' contradicts an unequal score", () => {
    expectReads("we drew 2-1 with Oakfield", { opponent: "Oakfield" });
  });
  it("reads a score with no result word club-first, and flags it", () => {
    expectReads("2-1 v Oakfield", { clubScore: "2-1", opponent: "Oakfield" }, ["clubScore", "opponentScore"]);
  });
  it("leaves everything blank for a sentence with no score or names", () => {
    expectReads("we won!!", {});
  });
  it("does not read kick-off times as a score", () => {
    expectReads("Drew 1-1 with Oakfield. Next game Sunday 10:30 vs Hillside", {
      clubScore: "1-1",
      opponent: "Oakfield",
      "next.opponent": "Hillside",
      "next.date": "2026-09-27",
      "next.time": "10:30",
    }, ["nextFixture.date"]);
  });
});

describe("describe your match: names", () => {
  it("re-cases lowercase names and flags them", () => {
    expectReads("we drew 2-2 with oakfield, sam and priya scored", { clubScore: "2-2", opponent: "Oakfield", scorers: "Sam, Priya" }, ["opponent", "notes.0"]);
  });
  it("leaves the opponent and scorers blank when a run-on sentence makes them indistinguishable", () => {
    expectReads("we drew 2-2 with oakfield sam and priya scored", { clubScore: "2-2" });
  });
  it("replaces the club's own name so third-person descriptions work", () => {
    expectReads("Riverside beat Oakfield 3-1 on Saturday", { clubScore: "3-1", opponent: "Oakfield", matchDate: "2026-09-19" }, ["matchDate"]);
  });
  it("leaves the opponent blank when two different opponents are named", () => {
    expectReads("We beat Oakfield 2-0 against Hillside", { clubScore: "2-0" });
  });
  it("never lists the opponent as one of our scorers", () => {
    expectReads("We lost 2-1 to Oakfield. Sam scored for us and Oakfield scored twice late on", { clubScore: "1-2", opponent: "Oakfield", scorers: "Sam" });
  });
});

describe("describe your match: scorers", () => {
  it("reads 'X scored twice' and 'Y got one'", () => {
    expectReads("Sam scored twice and Priya got one as we beat Hillside 3-1", { clubScore: "3-1", opponent: "Hillside", scorers: "Sam 2, Priya" });
  });
  it("reads 'goals from X and Y' with counts in brackets, plus an own goal (flagged)", () => {
    const p = expectReads("Won 3-1 against Hillside. Goals from Sam (2) and an own goal.", { clubScore: "3-1", opponent: "Hillside", scorers: "Sam 2", ownGoals: 1 }, ["notes.0"]);
    expect(scorersNote(p)).toBe("Scorers: Sam (2), own goal.");
  });
  it("does not credit a named player with an own goal it cannot place", () => {
    expectReads("We lost 1-2 to Oakfield. Sam scored an own goal.", { clubScore: "1-2", opponent: "Oakfield" });
  });
  it("reads a hat-trick in a sentence with no score", () => {
    expectReads("Sam scored a hat-trick", { scorers: "Sam 3" });
  });
  it("flags scorers who add up to more goals than the club scored", () => {
    expectReads("We won 1-0 against Oakfield. Sam and Priya scored.", { clubScore: "1-0", opponent: "Oakfield", scorers: "Sam, Priya" }, ["notes.0"]);
  });
});

describe("describe your match: venue, dates and the next game", () => {
  it("reads home, a relative match date and an opponent without any score", () => {
    expectReads("Great battling performance at home against Oakfield today, Sam scored.", {
      opponent: "Oakfield",
      homeAway: "home",
      matchDate: TODAY,
      scorers: "Sam",
    }, ["matchDate"]);
  });
  it("reads an explicit date with a year without flagging it", () => {
    expectReads("We won 2-0 against Oakfield on 19/09/2026", { clubScore: "2-0", opponent: "Oakfield", matchDate: "2026-09-19" });
  });
  it("reads the next game's date, time, venue and opponent", () => {
    expectReads("Lost 0-1 to Oakfield. Next up: Hillside away on 4 October, kick-off 2pm.", {
      clubScore: "0-1",
      opponent: "Oakfield",
      "next.opponent": "Hillside",
      "next.homeAway": "away",
      "next.date": "2026-10-04",
      "next.time": "14:00",
    }, ["nextFixture.date"]);
  });
  it("reads 'tomorrow' and flags it", () => {
    expectReads("Next match tomorrow vs Hillside", { "next.opponent": "Hillside", "next.date": "2026-09-24" }, ["nextFixture.date"]);
  });
  it("reads 'we play X at home next Saturday'", () => {
    expectReads("We won 1-0. We play Hillside at home next Saturday", { clubScore: "1-0", "next.opponent": "Hillside", "next.homeAway": "home", "next.date": "2026-09-26" }, ["nextFixture.date"]);
  });
  it("leaves the next date blank for 'next week', which is not a day", () => {
    expectReads("Next game next week vs Hillside", { "next.opponent": "Hillside" });
  });
  it("leaves the next date blank when the weekday and the date disagree", () => {
    expectReads("Next game Friday 3 October vs Hillside", { "next.opponent": "Hillside" });
  });
  it("leaves 'away at X' as the opponent only with a check flag", () => {
    expectReads("Next game Saturday away at Hillside", { "next.opponent": "Hillside", "next.homeAway": "away", "next.date": "2026-09-26" }, ["nextFixture.opponent", "nextFixture.date"]);
  });
});

describe("describe your match: sponsor", () => {
  it("reads the sponsor name and always flags its spelling", () => {
    expectReads("Won 2-0 vs Hillside. Match sponsored by Bramley's Bakery.", { clubScore: "2-0", opponent: "Hillside", sponsorName: "Bramley's Bakery" }, ["sponsorName"]);
  });
});

describe("describe your match: into the form", () => {
  it("fills the form, counts details and highlights what is blank or needs checking", () => {
    const p = parseMatchDescription("We drew 2–2 with Oakfield. Sam and Priya scored. Next game Saturday at home vs Hillside.", CLUB, TODAY);
    const { form, details, check } = describedForm(p, CLUB);
    expect(details).toBe(6);
    expect(form.clubName).toBe(CLUB);
    expect([form.clubScore, form.opponentScore, form.opponent]).toEqual(["2", "2", "Oakfield"]);
    expect(form.notes).toEqual(["Scorers: Sam, Priya.", "", ""]);
    expect(form.nextFixture).toMatchObject({ opponent: "Hillside", date: "2026-09-26", homeAway: "home", venue: "", time: "" });
    expect(check).toEqual(expect.arrayContaining(["nextFixture.date", "homeAway"]));
    // Blank required fields stay blank, so the normal form validation still stops them.
    const errors = parseForm(form).errors;
    expect(Object.keys(errors).sort()).toEqual(["matchDate", "nextFixture.venue", "notes.1", "notes.2", "venue"]);
  });
  it("leaves the score fields empty (not 0-0) when no score was read", () => {
    const { form, details } = describedForm(parseMatchDescription("Sam scored", CLUB, TODAY), CLUB);
    expect([form.clubScore, form.opponentScore]).toEqual(["", ""]);
    expect(details).toBe(1);
    expect(parseForm(form).errors.clubScore).toBeTruthy();
  });
  it("produces notes that the pre-generation checks accept", () => {
    const p = parseMatchDescription("Won 3-1 against Hillside. Goals from Sam (2) and Priya.", CLUB, TODAY);
    const { form } = describedForm(p, CLUB);
    form.notes = [form.notes[0], "A note", "Another note"];
    Object.assign(form, { matchDate: "2026-09-19", venue: "Meadow Lane" });
    form.nextFixture = { ...form.nextFixture, opponent: "Oakfield", date: "2026-09-26", venue: "Oakfield Park" };
    const brief = parseForm(form).brief!;
    expect(brief).not.toBeNull();
    expect(runChecks(brief).filter((f) => f.level === "error")).toEqual([]);
  });
});

describe("describe your match: opposition scorers are never listed as ours", () => {
  it("drops 'Oakfield's Jones' and keeps our scorer", () => {
    expectReads("We lost 2-1 to Oakfield. Oakfield's Jones scored twice and Sam got one for us.", { clubScore: "1-2", opponent: "Oakfield", scorers: "Sam" });
  });
  it("drops an opposition player inside a list of our scorers", () => {
    expectReads("We drew 2-2 with Oakfield. Sam, Priya and Oakfield's Jones scored.", { clubScore: "2-2", opponent: "Oakfield", scorers: "Sam, Priya" });
  });
  it("drops a player of a team that is named but not read as the opponent", () => {
    expectReads("We lost 2-1. Oakfield's Jones scored twice. Sam scored.", { clubScore: "1-2", scorers: "Sam" });
  });
  it("drops a multi-word team's player, and a short form of the opponent's name", () => {
    expectReads("We lost 2-1 to Oakfield Town. Oakfield Town's Jones scored twice. Sam scored.", { clubScore: "1-2", opponent: "Oakfield Town", scorers: "Sam" });
    expectReads("We lost 2-1 to Oakfield Town. Oakfield's Jones scored twice. Sam scored.", { clubScore: "1-2", opponent: "Oakfield Town", scorers: "Sam" });
  });
  it("drops a plural possessive such as 'Rovers' Jones'", () => {
    expectReads("We lost 2-1 to Harbourside Rovers. Rovers' Jones scored twice, Sam scored.", { clubScore: "1-2", opponent: "Harbourside Rovers", scorers: "Sam" });
  });
  it("drops 'their striker Jones' and 'the opposition's Jones'", () => {
    expectReads("We lost 2-1 to Oakfield. Sam scored. Their striker Jones scored twice.", { clubScore: "1-2", opponent: "Oakfield", scorers: "Sam" });
    expectReads("We lost 2-1 to Oakfield. Sam scored and the opposition's Jones got two.", { clubScore: "1-2", opponent: "Oakfield", scorers: "Sam" });
  });
  it("drops 'Jones scored twice for Oakfield', in either case", () => {
    expectReads("We lost 2-1 to Oakfield. Jones scored twice for Oakfield. Sam scored.", { clubScore: "1-2", opponent: "Oakfield", scorers: "Sam" });
    expectReads("we lost 2-1 to oakfield. jones scored twice for oakfield, sam scored.", { clubScore: "1-2", opponent: "Oakfield", scorers: "Sam" }, ["opponent", "notes.0"]);
  });
  it("drops an opposition player from a 'goals from' list", () => {
    expectReads("We drew 1-1 with Oakfield. Goals from Sam and Oakfield's Jones.", { clubScore: "1-1", opponent: "Oakfield", scorers: "Sam" });
  });
  it("keeps our own players named with the club, 'our' or 'for us'", () => {
    expectReads("We won 2-1 against Oakfield. Riverside's Sam scored twice.", { clubScore: "2-1", opponent: "Oakfield", scorers: "Sam 2" });
    expectReads("We won 2-1 against Oakfield. Our striker Sam scored twice.", { clubScore: "2-1", opponent: "Oakfield", scorers: "Sam 2" });
    expectReads("We won 2-1 against Oakfield. Sam scored twice for Riverside.", { clubScore: "2-1", opponent: "Oakfield", scorers: "Sam 2" });
    expectReads("We won 1-0 against Oakfield. Sam scored for the first time.", { clubScore: "1-0", opponent: "Oakfield", scorers: "Sam" });
  });
  it("still counts their keeper's own goal for us without listing a scorer", () => {
    expectReads("We won 1-0 against Oakfield. Their keeper scored an own goal.", { clubScore: "1-0", opponent: "Oakfield", ownGoals: 1 }, ["notes.0"]);
  });
});
