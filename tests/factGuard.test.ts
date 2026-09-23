import { describe, expect, it } from "vitest";
import { factGuard } from "@/lib/factGuard";
import { generateTemplatePack } from "@/lib/templates";
import { makeBrief } from "./helpers";

describe("factGuard", () => {
  const b = makeBrief();
  const good = generateTemplatePack(b);

  it("passes honest copy", () => {
    expect(factGuard(b, good).ok).toBe(true);
  });
  it("rejects invented numbers", () => {
    const r = factGuard(b, { ...good, caption: good.caption + " A crowd of 340 watched." });
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toContain("340");
  });
  it("rejects quotations", () => {
    const r = factGuard(b, { ...good, voiceover: good.voiceover + ' The manager said "we were brilliant today".' });
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/quotation/i);
  });
  it("rejects statistics vocabulary not in the brief", () => {
    const r = factGuard(b, { ...good, caption: good.caption + " Possession was ours." });
    expect(r.problems.join(" ")).toContain("possession");
  });
  it("rejects a missing or reversed scoreline", () => {
    expect(factGuard(b, { ...good, caption: good.caption.replace(/2-1/g, "two one") }).ok).toBe(false);
    expect(factGuard(b, { ...good, cta: good.cta + " Final score 1-2." }).problems.join(" ")).toContain("reversed");
  });
  it("rejects misspelt sponsors and missing wording", () => {
    const r = factGuard(b, { ...good, caption: good.caption.replace(/Bramley's Bakery/g, "Bramleys Bakery") });
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toContain("Bramley's Bakery");
  });
  it("rejects sponsor mentions when no sponsor supplied", () => {
    const plain = makeBrief({ sponsorName: "", sponsorWording: "" });
    const copy = generateTemplatePack(plain);
    expect(factGuard(plain, { ...copy, caption: copy.caption + " Thanks to our sponsor." }).ok).toBe(false);
  });
  it("allows numbers from the kick-off time in 12-hour form", () => {
    const r = factGuard(b, { ...good, cta: good.cta + " Kick-off 3pm." });
    expect(r.ok).toBe(true);
  });
});

describe("factGuard is a heuristic, not proof", () => {
  it("cannot detect a false prose claim that uses only permitted words and numbers", () => {
    const b = makeBrief();
    const good = generateTemplatePack(b);
    // The scorer is swapped: every token is still in the brief, so the guard passes.
    const swapped = { ...good, caption: good.caption.replace("Tom Elsworth scored the winner", "Priya Okafor scored the winner") };
    expect(factGuard(b, swapped).ok).toBe(true); // documents the limit: a human must still read the copy
  });
  it("accepts a valid in-game scoreline that appears in the notes", () => {
    const b = makeBrief({ notes: ["We were 1-0 down at half-time.", "Priya equalised.", "Tom scored the winner."] });
    const copy = generateTemplatePack(b);
    expect(factGuard(b, copy).ok).toBe(true);
  });
});
