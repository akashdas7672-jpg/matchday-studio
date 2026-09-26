import { describe, expect, it } from "vitest";
import type { AnimPiece } from "@/lib/graphics/common";
import { drawCricketResult, type CricketResult, type CricketSpec } from "@/lib/graphics/cricket";
import { numbersDrawn, tracingContext } from "./trace";

/**
 * Draw-call snapshots for the cricket result graphics (feed and story,
 * Classic and Scoreline), as the Classic export snapshots guard football.
 * Any change to how these draw fails here.
 */

const RESULT: CricketResult = {
  colours: { primary: "#0F3B2E", accent: "#E8C547" },
  kicker: "RESULT",
  dateLine: "16 May 2026 · AWAY",
  clubName: "Riverside CC",
  word: "WON",
  outcome: "win",
  margin: "BY 5 WICKETS",
  dls: null,
  rows: [
    { team: "Castleview CC", ours: false, won: false, total: "187/9", overs: "45 OV" },
    { team: "Riverside CC", ours: true, won: true, total: "191/5", overs: "41.1 OV" },
  ],
  performers: [
    { name: "Sam Patel", figure: "64*" },
    { name: "Priya Shah", figure: "3-22" },
  ],
  venue: "Castleview Meadow",
  strip: { text: "Riverside CC, supported by Kingfisher Lane Dental", marks: null },
  plainStrip: "GRASSROOTS CRICKET",
  fictional: true,
  tag: null,
};

const CASES: Array<[string, CricketSpec]> = [
  ["feed, classic", { result: RESULT, format: "feed", layout: "classic" }],
  ["feed, scoreline", { result: RESULT, format: "feed", layout: "scoreline" }],
  ["story, classic", { result: RESULT, format: "story", layout: "classic" }],
  ["story, scoreline", { result: RESULT, format: "story", layout: "scoreline" }],
  ["feed, scoreline, a DLS win posted now, no sponsor", { result: { ...RESULT, margin: "", dls: "DLS", tag: "SEASON CATCH-UP · POSTED NOW", strip: { text: "", marks: null } }, format: "feed", layout: "scoreline" }],
  ["feed, classic, a tie", { result: { ...RESULT, word: "TIED", outcome: "tie", margin: "", rows: RESULT.rows.map((r) => ({ ...r, won: false, total: "176/9" })) }, format: "feed", layout: "classic" }],
  ["story, classic, no result with one innings", { result: { ...RESULT, word: "NO RESULT", outcome: "no_result", margin: "", rows: [RESULT.rows[0]], performers: [] }, format: "story", layout: "classic" }],
];

describe("cricket result graphics", () => {
  for (const [name, spec] of CASES) {
    it(name, () => {
      const { ctx, trace } = tracingContext();
      drawCricketResult(ctx, spec);
      expect(trace).toMatchSnapshot();
    });
  }

  it("draws only the numbers it was given (and the date's)", () => {
    for (const [, spec] of CASES) {
      const { ctx, placed } = tracingContext();
      drawCricketResult(ctx, spec);
      const given = new Set([...JSON.stringify(spec.result).matchAll(/\d+/g)].map((m) => String(Number(m[0]))));
      for (const n of numbersDrawn(placed)) expect(given.has(n), `drew ${n}`).toBe(true);
    }
  });

  it("builds in like the football result: the word, then the totals, then the performers", () => {
    const pieces: AnimPiece[] = [];
    drawCricketResult(tracingContext().ctx, { ...CASES[1][1], pieces });
    expect(pieces.map((p) => `${p.layer}:${p.kind}`)).toEqual(["word:slam", "score:flip", "score:flip", "scorers:slide", "scorers:slide"]);
    // A normal draw (no build) is the same with or without the collector.
    const a = tracingContext();
    const b = tracingContext();
    drawCricketResult(a.ctx, CASES[1][1]);
    drawCricketResult(b.ctx, { ...CASES[1][1], pieces: [] });
    expect(b.trace).toEqual(a.trace);
  });

  it("a build frame with nothing built yet leaves out the word, totals and performers", () => {
    const { ctx, texts } = tracingContext();
    drawCricketResult(ctx, { ...CASES[0][1], build: { score: 0, word: 0, scorers: 0, next: 0 } });
    expect(texts).not.toContain("WON");
    expect(texts).not.toContain("191/5");
    expect(texts).not.toContain("64*");
    expect(texts).toContain("RIVERSIDE CC");
  });

  it("performers that don't fit above the strip are left out, never squashed", () => {
    const many = { ...RESULT, clubName: "Riverside and District Cricket Club Saturday", performers: Array.from({ length: 4 }, (_, i) => ({ name: `Player ${i}`, figure: `${i}` })), fictional: true, tag: "SEASON CATCH-UP · POSTED NOW" };
    const { ctx, placed } = tracingContext();
    drawCricketResult(ctx, { result: many, format: "feed", layout: "classic" });
    const perf = placed.filter((p) => /^PLAYER \d$/.test(p.text));
    expect(perf.length).toBeLessThanOrEqual(4);
    for (const p of perf) expect(p.y).toBeLessThan(1350 - 100 - 104);
  });
});
