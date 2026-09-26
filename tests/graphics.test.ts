import { describe, expect, it } from "vitest";
import { RESULT_H, RESULT_W, drawResultGraphic } from "@/lib/graphics/result";
import { STORY_H, STORY_W, drawStoryGraphic } from "@/lib/graphics/story";
import { themeFor } from "@/lib/graphics/common";
import { makeBrief } from "./helpers";

/**
 * A recording 2D context: every drawing call is a no-op, measureText uses the
 * same 0.4em-per-glyph model as the text tests, and fillText calls are logged
 * so we can assert what ended up on the artwork.
 */
function mockContext() {
  const texts: string[] = [];
  const state: Record<string, unknown> = { font: "", fillStyle: "", textAlign: "left", textBaseline: "alphabetic" };
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop in state) return state[prop];
        if (prop === "measureText")
          return (text: string) => ({ width: text.length * Number(/(\d+)px/.exec(String(state.font))?.[1] ?? 16) * 0.4 });
        if (prop === "fillText") return (text: string) => void texts.push(text);
        if (prop === "createLinearGradient") return () => gradient;
        return () => undefined;
      },
      set(_t, prop: string, value) {
        state[prop] = value;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}

const fields = (regions: Array<{ field: string }>) => regions.map((r) => r.field);

describe("artwork renderers", () => {
  it("keep the export dimensions", () => {
    expect([RESULT_W, RESULT_H]).toEqual([1080, 1350]);
    expect([STORY_W, STORY_H]).toEqual([1080, 1920]);
  });

  it("result graphic draws the facts and returns regions for the editable fields", () => {
    const { ctx, texts } = mockContext();
    const b = makeBrief();
    const regions = drawResultGraphic(ctx, { brief: b, photo: null, fictional: true });
    expect(texts).toContain("RIVERSIDE ATHLETIC");
    expect(texts).toContain("HARBOURSIDE ROVERS");
    expect(texts).toContain("2  1");
    expect(texts).toContain("WIN");
    expect(texts).toContain("Proudly supported by Bramley's Bakery");
    expect(texts).toContain("FICTIONAL EXAMPLE · NOT A REAL RESULT");
    expect(fields(regions)).toEqual(expect.arrayContaining(["clubName", "opponent", "clubScore", "venue", "matchDate", "sponsorWording"]));
    for (const r of regions) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(RESULT_W + 1);
      expect(r.y + r.h).toBeLessThanOrEqual(RESULT_H + 1);
    }
  });

  it("story graphic draws all three notes and the next fixture inside the safe area", () => {
    const { ctx, texts } = mockContext();
    const b = makeBrief();
    const regions = drawStoryGraphic(ctx, { brief: b, photo: null, fictional: false });
    const joined = texts.join(" ");
    for (const n of b.notes) expect(joined).toContain(n.split(" ")[0]);
    expect(joined).toContain("OAKFIELD TOWN");
    expect(texts).not.toContain("FICTIONAL EXAMPLE · NOT A REAL RESULT");
    expect(fields(regions)).toEqual(expect.arrayContaining(["notes.0", "notes.1", "notes.2", "nextFixture.opponent", "sponsorWording", "clubScore"]));
    const sponsor = regions.find((r) => r.field === "sponsorWording")!;
    expect(sponsor.y + sponsor.h).toBeLessThanOrEqual(1620);
    const header = regions.find((r) => r.field === "matchDate")!;
    expect(header.y).toBeGreaterThanOrEqual(230);
  });

  it("uses a photo composition when a photo is supplied", () => {
    const { ctx } = mockContext();
    const fakePhoto = { width: 1200, height: 800 } as unknown as CanvasImageSource;
    const regions = drawResultGraphic(ctx, { brief: makeBrief(), photo: fakePhoto, fictional: false });
    expect(fields(regions)).toContain("photo");
  });

  it("keeps club colours in the artwork theme and never injects the app accent", () => {
    const t = themeFor(makeBrief({ colours: { primary: "#0B3D2E", accent: "#FFD400" } }));
    expect(t.primary).toBe("#0B3D2E");
    expect(t.accent).toBe("#FFD400");
    expect(JSON.stringify(t).toUpperCase()).not.toContain("D7FF3F");
  });

  it("falls back to ink for the accent when it is unreadable on the background", () => {
    const t = themeFor(makeBrief({ colours: { primary: "#14213D", accent: "#141F3A" } }));
    expect(t.accentOnPrimary).toBe(t.ink);
  });

  it("handles a 0-0 draw and very long names without throwing", () => {
    const { ctx, texts } = mockContext();
    drawResultGraphic(ctx, { brief: makeBrief({ clubScore: 0, opponentScore: 0, clubName: "Riverside Athletic Community Football Club Reserves 2nd XI" }), photo: null, fictional: false });
    expect(texts).toContain("DRAW");
    expect(texts).toContain("0  0");
  });
});

describe("scoreline style", () => {
  it("draws the same facts on the feed post, plus the first moment and the next game", () => {
    const { ctx, texts } = mockContext();
    const b = makeBrief();
    const regions = drawResultGraphic(ctx, { brief: b, photo: null, fictional: true, layout: "scoreline" });
    expect(texts).toEqual(expect.arrayContaining(["RIVERSIDE ATHLETIC", "HARBOURSIDE ROVERS", "2", "1", "WIN", "Proudly supported by Bramley's Bakery", "FICTIONAL EXAMPLE · NOT A REAL RESULT"]));
    expect(texts.join(" ")).toContain("AT OAKFIELD TOWN");
    expect(fields(regions)).toEqual(expect.arrayContaining(["clubName", "opponent", "clubScore", "opponentScore", "venue", "matchDate", "notes.0", "nextFixture.opponent", "sponsorWording"]));
    for (const r of regions) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(RESULT_W + 1);
      expect(r.y + r.h).toBeLessThanOrEqual(RESULT_H + 1);
    }
  });

  it("keeps the story's facts inside the safe area", () => {
    const { ctx, texts } = mockContext();
    const b = makeBrief();
    const regions = drawStoryGraphic(ctx, { brief: b, photo: null, fictional: false, layout: "scoreline" });
    const joined = texts.join(" ");
    for (const n of b.notes) expect(joined).toContain(n.split(" ")[0]);
    for (const r of regions.filter((r) => r.field !== "photo")) {
      expect(r.y).toBeGreaterThanOrEqual(250 - 40);
      expect(r.y + r.h).toBeLessThanOrEqual(1620);
    }
  });

  it("handles a 0-0 draw, a defeat, long names and a photo without throwing", () => {
    const fakePhoto = { width: 1200, height: 800 } as unknown as CanvasImageSource;
    for (const overrides of [
      { clubScore: 0, opponentScore: 0 },
      { clubScore: 1, opponentScore: 4, clubName: "Riverside Athletic Community Football Club Reserves 2nd XI" },
    ]) {
      const { ctx, texts } = mockContext();
      drawResultGraphic(ctx, { brief: makeBrief(overrides), photo: fakePhoto, fictional: false, layout: "scoreline" });
      drawStoryGraphic(ctx, { brief: makeBrief(overrides), photo: fakePhoto, fictional: false, layout: "scoreline" });
      expect(texts).toContain(overrides.clubScore === 0 ? "DRAW" : "DEFEAT");
    }
  });
});

describe("build animation layers", () => {
  const hidden = { score: 0, word: 0, scorers: 0, next: 0 };
  it("hides the score, the moments and the next game until their layer builds in, in both styles", () => {
    for (const layout of ["classic", "scoreline"] as const) {
      const { ctx, texts } = mockContext();
      const regions = drawStoryGraphic(ctx, { brief: makeBrief(), photo: null, fictional: false, layout, build: hidden });
      const joined = texts.join(" ");
      expect(texts).not.toContain("WIN");
      expect(joined).not.toContain("Priya");
      expect(joined).not.toContain("OAKFIELD TOWN");
      // Names and the header are the base the rest builds onto.
      expect(texts).toContain("RIVERSIDE ATHLETIC");
      // Regions (and so layout) do not depend on the animation.
      const full = mockContext();
      expect(drawStoryGraphic(full.ctx, { brief: makeBrief(), photo: null, fictional: false, layout })).toEqual(regions);
    }
  });
  it("draws everything once every layer is complete", () => {
    const a = mockContext();
    const b = mockContext();
    drawResultGraphic(a.ctx, { brief: makeBrief(), photo: null, fictional: false, layout: "scoreline", build: { score: 1, word: 1, scorers: 1, next: 1 } });
    drawResultGraphic(b.ctx, { brief: makeBrief(), photo: null, fictional: false, layout: "scoreline" });
    expect(a.texts).toEqual(b.texts);
  });
});

describe("scoreline story with the longest notes", () => {
  it("still ends the next game above the sponsor strip", () => {
    const long = "Harbourside took the lead in the first half from a corner that was flicked on at the near post and turned in from close range.";
    const { ctx } = mockContext();
    const regions = drawStoryGraphic(ctx, { brief: makeBrief({ notes: [long, long, long] }), photo: null, fictional: false, layout: "scoreline" });
    const next = regions.find((r) => r.field === "nextFixture.opponent")!;
    const strip = regions.find((r) => r.field === "sponsorWording")!;
    expect(next.y + next.h).toBeLessThanOrEqual(strip.y);
  });
});
