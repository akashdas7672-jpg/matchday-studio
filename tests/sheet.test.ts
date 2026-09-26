import { describe, expect, it } from "vitest";
import { chooseSnap, flingEasing, releaseVelocity, rubberBand, scrimOpacity, snapPoints } from "@/lib/sheet";
import { EASE } from "@/lib/motion";

/** A 700px sheet on an 812px phone: full at 0, half at 294, closed at 724. */
const points = snapPoints(700, 812);

describe("bottom sheet physics", () => {
  it("places half so half the screen stays for the graphic", () => {
    expect(points).toEqual({ full: 0, half: 294, closed: 724 });
    expect(snapPoints(300, 812).half).toBe(0); // a short sheet has no separate half
  });

  it("follows the finger 1:1 downwards and resists past the top", () => {
    expect(rubberBand(120)).toBe(120);
    expect(rubberBand(-80)).toBe(-20);
  });

  it("a slow release settles on the nearest snap", () => {
    expect(chooseSnap(100, 0, points)).toBe("full");
    expect(chooseSnap(250, 0, points)).toBe("half");
    expect(chooseSnap(560, 0, points)).toBe("closed");
  });

  it("a flick carries further than a slow drag of the same length", () => {
    // Just below full, a firm downward flick (2 px/ms) projects 300px on: nearest to 400 is half, not full.
    expect(chooseSnap(100, 2, points)).toBe("half");
    // From half, a fast downward flick closes it; a fast upward flick opens it fully.
    expect(chooseSnap(300, 3, points)).toBe("closed");
    expect(chooseSnap(300, -3, points)).toBe("full");
    // The same position with no speed stays at half.
    expect(chooseSnap(300, 0, points)).toBe("half");
  });

  it("measures release velocity from the last 100ms only", () => {
    const samples = [
      { t: 0, y: 0 },
      { t: 400, y: 10 }, // an old, slow part of the drag
      { t: 450, y: 60 },
      { t: 500, y: 110 },
    ];
    expect(releaseVelocity(samples)).toBeCloseTo(1, 5);
    expect(releaseVelocity([])).toBe(0);
  });

  it("seeds the spring with the finger's velocity, and caps a wild flick", () => {
    const first = (e: string) => Number(e.slice("linear(".length).split(", ")[1]);
    const still = flingEasing(300, 724, 0);
    const moving = flingEasing(300, 724, 2);
    const wild = flingEasing(300, 724, 400);
    expect(still).toBe(EASE.spring);
    expect(first(moving)).toBeGreaterThan(first(still));
    expect(Math.max(...wild.slice(7, -1).split(", ").map(Number))).toBeLessThan(1.35);
    expect(flingEasing(300, 300.5, 2)).toBe(EASE.spring); // nowhere to go
  });

  it("the backdrop tracks the sheet: full 1, half 0.35, closed 0", () => {
    expect(scrimOpacity(0, points)).toBe(1);
    expect(scrimOpacity(points.half, points)).toBeCloseTo(0.35, 5);
    expect(scrimOpacity(points.closed, points)).toBe(0);
    expect(scrimOpacity(-20, points)).toBeGreaterThan(1 - 1e-9);
  });
});
