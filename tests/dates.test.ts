import { describe, expect, it } from "vitest";
import { daysInMonth, isLeapYear, isValidIsoDate, parseIsoDate } from "@/lib/dates";
import { BriefSchema } from "@/lib/schemas";
import { RIVERSIDE_EXAMPLE } from "@/lib/sample";
import { longDate } from "@/lib/format";
import { draftBrief, toForm } from "@/lib/form";

describe("calendar-date validation", () => {
  it("rejects impossible days that Date.parse would roll forward", () => {
    for (const d of ["2026-02-30", "2026-02-29", "2026-04-31", "2026-06-31", "2027-02-29", "2026-00-10", "2026-13-01", "2026-01-00", "2026-01-32"]) {
      expect(isValidIsoDate(d), d).toBe(false);
    }
  });
  it("accepts real dates including leap days", () => {
    for (const d of ["2026-09-05", "2028-02-29", "2000-02-29", "2026-12-31", "2026-01-01"]) {
      expect(isValidIsoDate(d), d).toBe(true);
    }
    expect(isValidIsoDate("1900-02-29")).toBe(false); // 1900 was not a leap year
  });
  it("rejects malformed strings", () => {
    for (const d of ["", "2026-9-5", "05/09/2026", "2026-09-05T00:00", "tomorrow"]) expect(isValidIsoDate(d)).toBe(false);
  });
  it("knows month lengths and leap years", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2100)).toBe(false);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2025, 2)).toBe(28);
    expect(daysInMonth(2025, 4)).toBe(30);
  });
  it("parseIsoDate returns null instead of a rolled date", () => {
    expect(parseIsoDate("2026-02-30")).toBeNull();
    expect(parseIsoDate("2026-09-05")?.toISOString().slice(0, 10)).toBe("2026-09-05");
  });
});

describe("date validation is applied end to end", () => {
  it("the brief schema rejects 30 February", () => {
    const r = BriefSchema.safeParse({ ...RIVERSIDE_EXAMPLE, matchDate: "2026-02-30" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toMatch(/calendar date/);
    expect(BriefSchema.safeParse({ ...RIVERSIDE_EXAMPLE, nextFixture: { ...RIVERSIDE_EXAMPLE.nextFixture, date: "2026-04-31" } }).success).toBe(false);
  });
  it("formatting never invents a date for invalid input", () => {
    expect(longDate("2026-02-30")).toBe("2026-02-30");
  });
  it("the draft preview falls back to today for invalid dates rather than rolling forward", () => {
    const form = toForm(RIVERSIDE_EXAMPLE);
    form.matchDate = "2026-02-30";
    const d = draftBrief(form);
    expect(d.matchDate).not.toBe("2026-03-02");
    expect(isValidIsoDate(d.matchDate)).toBe(true);
  });
});
