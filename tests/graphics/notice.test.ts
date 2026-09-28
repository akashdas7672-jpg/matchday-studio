import { describe, expect, it } from "vitest";
import { drawCard, type Card } from "@/lib/graphics/cards";
import type { GraphicSpec } from "@/lib/graphics/common";
import { drawCricketResult, type CricketResult } from "@/lib/graphics/cricket";
import { drawResultGraphic } from "@/lib/graphics/result";
import { drawStoryGraphic } from "@/lib/graphics/story";
import { makeBrief } from "../helpers";
import { tracingContext } from "./trace";

/**
 * The fan-made demo notice is burned into every kind of graphic above the
 * strip; without one, every renderer draws exactly what it drew before
 * (the draw-call snapshots elsewhere guard that too).
 */

const NOTICE = "Fan-made demo — sponsors and figures are fictional; not affiliated with Arsenal FC";
const brief = makeBrief();
const spec = (layout: "classic" | "scoreline", extra: Partial<GraphicSpec> = {}): GraphicSpec => ({ brief, photo: null, fictional: false, layout, pack: { omitNext: true, tag: "SEASON CATCH-UP · POSTED NOW" }, ...extra });
const card: Card = { card: "potm", colours: null, kicker: "PLAYER OF THE MATCH", subline: "Arsenal · 21 Aug 2026", strip: { text: "Full-time, presented by Halden Bank", marks: null }, fictional: false, tag: null, name: "Havertz", line: "1 goal", match: "Arsenal 3–0 Coventry City", sponsoredBy: null };
const cricket: CricketResult = { colours: null, kicker: "RESULT", dateLine: "2 May 2026 · HOME", clubName: "Riverside CC", word: "WON", outcome: "win", margin: "BY 4 WICKETS", dls: null, rows: [{ team: "Riverside CC", ours: true, won: true, total: "157/6", overs: "38.2 OV" }], performers: [], venue: "", strip: { text: "", marks: null }, plainStrip: "GRASSROOTS CRICKET", fictional: false, tag: null };

const draws: Array<[string, (ctx: CanvasRenderingContext2D, notice: string | null) => void]> = [
  ["classic feed", (ctx, n) => void drawResultGraphic(ctx, spec("classic", n ? { notice: n } : {}))],
  ["scoreline feed", (ctx, n) => void drawResultGraphic(ctx, spec("scoreline", n ? { notice: n } : {}))],
  ["classic story", (ctx, n) => void drawStoryGraphic(ctx, spec("classic", n ? { notice: n } : {}))],
  ["scoreline story", (ctx, n) => void drawStoryGraphic(ctx, spec("scoreline", n ? { notice: n } : {}))],
  ["season card", (ctx, n) => void drawCard(ctx, n ? { ...card, notice: n } : card)],
  ["cricket result", (ctx, n) => void drawCricketResult(ctx, { result: n ? { ...cricket, notice: n } : cricket, format: "feed", layout: "classic" })],
];

describe("the fan-made notice on graphics", () => {
  for (const [name, draw] of draws) {
    it(`${name}: drawn when set, and nothing changes when it isn't`, () => {
      const withNotice = tracingContext();
      draw(withNotice.ctx, NOTICE);
      expect(withNotice.texts).toContain(NOTICE);
      const without = tracingContext();
      const nulled = tracingContext();
      draw(without.ctx, null);
      draw(nulled.ctx, "");
      expect(without.texts).not.toContain(NOTICE);
      expect(nulled.trace).toEqual(without.trace);
    });
  }
});
