import { describe, expect, it } from "vitest";
import { fitName, fitParagraph, fitSingleLine, inkOn, wrapText, DISPLAY, BODY } from "@/lib/graphics/text";
import { RESULT_H, RESULT_W } from "@/lib/graphics/result";
import { STORY_H, STORY_W } from "@/lib/graphics/story";
import { MockMeasurer } from "./helpers";

describe("text fitting", () => {
  const m = new MockMeasurer();
  it("keeps short text at max size", () => {
    const r = fitSingleLine(m, "RIVERSIDE", { family: DISPLAY, weight: 700, maxWidth: 936, maxSize: 104, minSize: 40 });
    expect(r.size).toBe(104);
    expect(r.truncated).toBe(false);
  });
  it("shrinks long club names to fit the width", () => {
    const long = "RIVERSIDE ATHLETIC COMMUNITY FOOTBALL CLUB";
    const r = fitSingleLine(m, long, { family: DISPLAY, weight: 700, maxWidth: 936, maxSize: 104, minSize: 40 });
    expect(r.size).toBeLessThan(104);
    expect(r.width).toBeLessThanOrEqual(936);
    expect(r.truncated).toBe(false);
  });
  it("ellipsizes when even the minimum size overflows", () => {
    const absurd = "X".repeat(200);
    const r = fitSingleLine(m, absurd, { family: DISPLAY, weight: 700, maxWidth: 936, maxSize: 104, minSize: 40 });
    expect(r.truncated).toBe(true);
    expect(r.text.endsWith("…")).toBe(true);
    expect(r.width).toBeLessThanOrEqual(936);
  });
  it("wraps words and breaks over-long words", () => {
    const lines = wrapText(m, "short words " + "a".repeat(80), "500 30px Hind", 300);
    expect(lines.length).toBeGreaterThan(2);
    for (const l of lines) expect(l.length * 12).toBeLessThanOrEqual(300 + 12);
  });
  it("fits a paragraph into a line budget and truncates gracefully", () => {
    const note = "Priya Okafor equalised early in the second half with a towering header from a corner ".repeat(4);
    const r = fitParagraph(m, note, { family: BODY, weight: 500, maxWidth: 830, maxLines: 3, maxSize: 30, minSize: 20 });
    expect(r.lines.length).toBeLessThanOrEqual(3);
    expect(r.size).toBeGreaterThanOrEqual(20);
  });
  it("keeps short names on one line and wraps long names to two lines instead of ellipsizing", () => {
    const short = fitName(m, "RIVERSIDE ATHLETIC", { family: DISPLAY, weight: 900, maxWidth: 920, maxSize: 116, singleMin: 64, twoLineMax: 76, minSize: 40 });
    expect(short.lines).toEqual(["RIVERSIDE ATHLETIC"]);
    expect(short.size).toBe(116);
    const long = fitName(m, "RIVERSIDE ATHLETIC COMMUNITY FOOTBALL CLUB RESERVES", { family: DISPLAY, weight: 900, maxWidth: 920, maxSize: 116, singleMin: 64, twoLineMax: 76, minSize: 40 });
    expect(long.lines).toHaveLength(2);
    expect(long.size).toBeGreaterThanOrEqual(40);
    expect(long.lines.join(" ")).toBe("RIVERSIDE ATHLETIC COMMUNITY FOOTBALL CLUB RESERVES");
    expect(long.widest).toBeLessThanOrEqual(920);
  });
  it("chooses readable ink for light and dark backgrounds", () => {
    expect(inkOn("#14213D")).toBe("#FFFFFF");
    expect(inkOn("#F4F7F5")).toBe("#111827");
  });
  it("exports the required canvas sizes", () => {
    expect([RESULT_W, RESULT_H]).toEqual([1080, 1350]);
    expect([STORY_W, STORY_H]).toEqual([1080, 1920]);
  });
});
