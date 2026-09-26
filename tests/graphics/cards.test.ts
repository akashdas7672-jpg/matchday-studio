import { describe, expect, it } from "vitest";
import { drawCard, type Card } from "@/lib/graphics/cards";
import type { GraphicSpec } from "@/lib/graphics/common";
import { drawResultGraphic } from "@/lib/graphics/result";
import { drawStoryGraphic } from "@/lib/graphics/story";
import { makeBrief } from "../helpers";
import { tracingContext } from "./trace";

/**
 * Draw-call snapshots for the season graphics and for result graphics as a
 * pack draws them (no next game, a catch-up tag). Any change to how these
 * draw fails here, as the Classic export snapshots do for results.
 */

const colours = { primary: "#14213D", accent: "#F26B38" };
const frame = { colours, subline: "Riverside Athletic · Saturday 5 September 2026", strip: { text: "Proudly supported by Bramley's Bakery", marks: null }, fictional: true, tag: null };
const CARDS: Array<[string, Card]> = [
  ["player of the match, sponsored, catch-up", { ...frame, tag: "SEASON CATCH-UP · POSTED NOW", card: "potm", kicker: "PLAYER OF THE MATCH", name: "Okafor", line: "1 goal", match: "Riverside Athletic 2–1 Harbourside Rovers", sponsoredBy: "SPONSORED BY THE RIVERSIDE ARMS" }],
  ["top scorer", { ...frame, subline: "First Team · 1 Aug 2026 to 26 Sep 2026", card: "leader", kicker: "TOP SCORER", name: "Patel", value: 3, unit: "GOALS", detail: "SCORED IN 1 MATCH · 1 PENALTY" }],
  ["season in numbers, with form", { ...frame, card: "numbers", kicker: "SEASON IN NUMBERS", team: "Riverside Athletic", numbers: [{ label: "PLAYED", value: "5" }, { label: "WON", value: "3" }, { label: "DRAWN", value: "0" }, { label: "LOST", value: "2" }, { label: "GOALS FOR", value: "9" }, { label: "AGAINST", value: "6" }, { label: "CLEAN SHEETS", value: "1" }], formLabel: "FORM", form: ["win", "loss", "win", "loss", "win"] }],
  ["milestones", { ...frame, strip: null, fictional: false, card: "milestones", kicker: "MILESTONES", items: [{ date: "22 Aug", text: "Hat-trick for Patel against Millford Albion on Saturday 22 August 2026." }, { date: "29 Aug", text: "First goal for the club for Lee, against Castleview on Saturday 29 August 2026." }], empty: "No milestones yet" }],
  ["no milestones yet", { ...frame, card: "milestones", kicker: "MILESTONES", items: [], empty: "No milestones yet" }],
];

describe("season graphics", () => {
  for (const [name, card] of CARDS) {
    it(name, () => {
      const { ctx, trace } = tracingContext();
      drawCard(ctx, card);
      expect(trace).toMatchSnapshot();
    });
  }

  it("a long name is drawn whole, at a readable size", () => {
    const { ctx, trace } = tracingContext();
    drawCard(ctx, { ...(CARDS[0][1] as Extract<Card, { card: "potm" }>), name: "Oluwaseun Adebayo-Richardson" });
    const lines = trace.filter((l) => /^fillText\((OLUWASEUN|ADEBAYO)/.test(l));
    expect(lines.join(" ")).toMatch(/OLUWASEUN/);
    expect(lines.join(" ")).toMatch(/ADEBAYO-RICHARDSON/);
    for (const l of lines) expect(Number(/ (\d+)px/.exec(l)![1])).toBeGreaterThanOrEqual(48);
  });
});

/** Note cards or moments numbered 2 or 3 (markers are drawn at 900 36px in Classic, 900 44px in Scoreline). */
const markers = (trace: string[]) => trace.filter((l) => /^fillText\((2|3),/.test(l) && /^900 (36|44)px/.test(l.slice(l.indexOf(") ") + 2))).length;

describe("result graphics in a pack: no next game, empty notes skipped, catch-up tagged", () => {
  it("(control) a normal story with three notes does number them", () => {
    for (const layout of ["classic", "scoreline"] as const) {
      const { ctx, trace } = tracingContext();
      drawStoryGraphic(ctx, { brief: makeBrief(), photo: null, fictional: false, layout });
      expect(markers(trace), layout).toBe(2);
    }
  });

  // A pack builds its brief from confirmed results, with empty notes where there's nothing to say.
  const brief = { ...makeBrief(), notes: ["Goals: Okafor and Elsworth.", "", ""] as [string, string, string] };
  const pack = { omitNext: true, tag: "SEASON CATCH-UP · POSTED NOW" };
  for (const layout of ["classic", "scoreline"] as const) {
    const spec: GraphicSpec = { brief, photo: null, fictional: true, layout, pack };
    it(`${layout} feed post`, () => {
      const { ctx, trace, texts } = tracingContext();
      drawResultGraphic(ctx, spec);
      expect(texts).not.toContain("NEXT");
      expect(texts).toContain("SEASON CATCH-UP · POSTED NOW");
      expect(trace).toMatchSnapshot();
    });
    it(`${layout} story`, () => {
      const { ctx, trace, texts } = tracingContext();
      drawStoryGraphic(ctx, spec);
      expect(texts.some((t) => /NEXT/.test(t))).toBe(false);
      // Only one note, so no note card or moment is numbered 2 or 3 (markers are drawn at 900 36px or 900 44px).
      expect(markers(trace)).toBe(0);
      expect(trace).toMatchSnapshot();
    });
  }
});
