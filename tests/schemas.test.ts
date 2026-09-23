import { describe, expect, it } from "vitest";
import { BriefSchema, PackCopySchema } from "@/lib/schemas";
import { RIVERSIDE_EXAMPLE } from "@/lib/sample";
import { parseForm, toForm, draftBrief } from "@/lib/form";

describe("BriefSchema", () => {
  it("accepts the fictional example", () => {
    expect(BriefSchema.safeParse(RIVERSIDE_EXAMPLE).success).toBe(true);
  });
  it("accepts a 0-0 draw", () => {
    const r = BriefSchema.safeParse({ ...RIVERSIDE_EXAMPLE, clubScore: 0, opponentScore: 0 });
    expect(r.success).toBe(true);
  });
  it("rejects negative and fractional scores", () => {
    expect(BriefSchema.safeParse({ ...RIVERSIDE_EXAMPLE, clubScore: -1 }).success).toBe(false);
    expect(BriefSchema.safeParse({ ...RIVERSIDE_EXAMPLE, clubScore: 1.5 }).success).toBe(false);
  });
  it("rejects a bad date and an empty note", () => {
    expect(BriefSchema.safeParse({ ...RIVERSIDE_EXAMPLE, matchDate: "2026-13-40" }).success).toBe(false);
    expect(BriefSchema.safeParse({ ...RIVERSIDE_EXAMPLE, notes: ["a", "", "c"] }).success).toBe(false);
  });
  it("allows optional fields to be missing", () => {
    const { sponsorName, sponsorWording, colours, ...rest } = RIVERSIDE_EXAMPLE;
    void sponsorName;
    void sponsorWording;
    void colours;
    const r = BriefSchema.parse({ ...rest, nextFixture: { ...rest.nextFixture, time: "" } });
    expect(r.sponsorName).toBe("");
    expect(r.colours.primary).toBe("#14213D");
  });
  it("rejects over-long club names", () => {
    expect(BriefSchema.safeParse({ ...RIVERSIDE_EXAMPLE, clubName: "x".repeat(61) }).success).toBe(false);
  });
});

describe("PackCopySchema", () => {
  it("rejects an over-long caption", () => {
    expect(PackCopySchema.safeParse({ caption: "x".repeat(2201), voiceover: "y".repeat(200), cta: "z".repeat(20) }).success).toBe(false);
  });
});

describe("form helpers", () => {
  it("round-trips through the form state", () => {
    const { brief, errors } = parseForm(toForm(RIVERSIDE_EXAMPLE));
    expect(errors).toEqual({});
    expect(brief?.clubScore).toBe(2);
  });
  it("maps blank scores to a field error, not a crash", () => {
    const form = toForm(RIVERSIDE_EXAMPLE);
    form.clubScore = "";
    const { brief, errors } = parseForm(form);
    expect(brief).toBeNull();
    expect(errors.clubScore).toBeTruthy();
  });
  it("draftBrief fills blanks with placeholders for preview only", () => {
    const form = toForm(RIVERSIDE_EXAMPLE);
    form.clubName = "";
    form.matchDate = "not-a-date";
    const d = draftBrief(form);
    expect(d.clubName).toBe("Club name");
    expect(d.matchDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
