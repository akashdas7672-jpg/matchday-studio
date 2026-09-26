// Ported from Sponsor Proof (sponsor-proof-with-git@d6f5cf3, tests/dates.test.ts). Assertions unchanged; imports point at lib/proof.
import { describe, expect, it } from "vitest";
import { compareDates, formatDate, isWithin, parseISODate } from "@/lib/proof/dates";

describe("dates", () => {
  it("accepts real calendar dates only", () => {
    expect(parseISODate("2026-03-01")).toBe("2026-03-01");
    expect(parseISODate("2028-02-29")).toBe("2028-02-29");
    for (const bad of ["2026-02-30", "2026-13-01", "2026/03/01", "01-03-2026", "2026-3-1", "", "yesterday", "2027-02-29"]) expect(parseISODate(bad)).toBeNull();
  });
  it("compares chronologically", () => {
    expect(compareDates("2026-03-01", "2026-03-02")).toBeLessThan(0);
    expect(isWithin("2026-08-31", "2026-03-01", "2026-08-31")).toBe(true);
    expect(isWithin("2026-09-01", "2026-03-01", "2026-08-31")).toBe(false);
  });
  it("formats for humans", () => {
    expect(formatDate("2026-08-15")).toBe("15 Aug 2026");
  });
});
