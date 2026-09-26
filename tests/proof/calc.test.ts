// Ported from Sponsor Proof (sponsor-proof-with-git@d6f5cf3, tests/calc.test.ts). Assertions unchanged; imports point at lib/proof.
import { describe, expect, it } from "vitest";
import { calculate, citableIds } from "@/lib/proof/calc";
import type { Dataset } from "@/lib/proof/types";
import { sampleDataset } from "./sample";

const byId = (ds: Dataset) => {
  const calc = calculate(ds);
  return { calc, get: (id: string) => calc.commitments.find((r) => r.commitment.commitment_id === id)! };
};

describe("sample calculation as of 2026-08-15", () => {
  const ds = sampleDataset();
  const { calc, get } = byId(ds);

  it("C001 is met with overdelivery identified separately and fulfilment capped", () => {
    const r = get("C001");
    expect(r.status).toBe("Met");
    expect(r.verified_quantity).toBe(11);
    expect(r.fulfillment_pct).toBe(100);
    expect(r.raw_pct).toBe(110);
    expect(r.overdelivery).toBe(1);
    expect(r.evidence.find((e) => e.evidence.evidence_id === "E031")?.counted).toBe(false);
    expect(r.evidence.find((e) => e.evidence.evidence_id === "E032")?.counted).toBe(false);
    expect(r.flags.some((f) => f.code === "OUT_OF_PERIOD" && f.evidence_id === "E031")).toBe(true);
    expect(r.flags.some((f) => f.code === "AFTER_AS_OF" && f.evidence_id === "E032")).toBe(true);
  });
  it("C002 is partial and keeps unverified evidence visible but uncounted", () => {
    const r = get("C002");
    expect(r.status).toBe("Partial");
    expect(r.verified_quantity).toBe(5);
    expect(r.fulfillment_pct).toBe(62.5);
    expect(r.unverified_quantity).toBe(1);
    expect(r.flags.some((f) => f.code === "MISSING_REFERENCE" && f.evidence_id === "E017")).toBe(true);
  });
  it("C003 does not double-count a suspected duplicate delivery", () => {
    const r = get("C003");
    expect(r.verified_quantity).toBe(5);
    expect(r.status).toBe("Partial");
    const dup = r.evidence.find((e) => e.evidence.evidence_id === "E021")!;
    expect(dup.suspected_duplicate_of).toBe("E020");
    expect(dup.counted).toBe(false);
  });
  it("C004 is missing evidence, C005 is missing evidence with unverified rows, C006 not yet due", () => {
    expect(get("C004").status).toBe("Missing Evidence");
    expect(get("C005").status).toBe("Missing Evidence");
    expect(get("C005").unverified_quantity).toBe(2);
    expect(get("C006").status).toBe("Not Yet Due");
  });
  it("C007 excludes a unit mismatch and is not yet due", () => {
    const r = get("C007");
    expect(r.status).toBe("Not Yet Due");
    expect(r.verified_quantity).toBe(4);
    expect(r.flags.some((f) => f.code === "UNIT_MISMATCH" && f.evidence_id === "E030")).toBe(true);
  });
  it("flags unknown commitments and import conflicts", () => {
    expect(calc.orphan_evidence.map((a) => a.evidence.evidence_id)).toEqual(["E033"]);
    expect(calc.flags.filter((f) => f.code === "IMPORT_CONFLICT")).toHaveLength(2);
  });
  it("reports social metrics per platform without treating exposures as people", () => {
    expect(calc.platforms.map((p) => [p.platform, p.posts, p.impressions])).toEqual([
      ["facebook", 2, 4000],
      ["instagram", 5, 19300],
    ]);
    expect(calc.total_exposures).toBe(23300);
    expect(calc.metrics.find((m) => m.id === "M-SOCIAL-ALL-EXPOSURES")?.label).toMatch(/non-unique/);
  });
  it("summarises counts and exposes citable IDs", () => {
    expect(calc.summary).toMatchObject({ total: 7, met: 1, partial: 2, missing_evidence: 2, not_yet_due: 2 });
    const ids = citableIds(ds, calc);
    expect(ids.has("E001")).toBe(true);
    expect(ids.has("M-C001-VERIFIED")).toBe(true);
    expect(ids.has("M-NOPE")).toBe(false);
  });
});

describe("recalculation after edits", () => {
  it("verifying evidence and moving the as-of date changes statuses deterministically", () => {
    const ds = sampleDataset();
    ds.evidence = ds.evidence.map((e) => (["E024", "E025"].includes(e.evidence_id) ? { ...e, status: "verified" as const } : e));
    expect(byId(ds).get("C005").status).toBe("Partial");
    ds.settings = { ...ds.settings, as_of: "2026-09-20" };
    const later = byId(ds);
    expect(later.get("C006").status).toBe("Missing Evidence");
    expect(later.get("C007").status).toBe("Partial");
    expect(later.get("C001").evidence.find((e) => e.evidence.evidence_id === "E032")?.after_as_of).toBe(false);
  });
  it("confirming a distinct delivery counts it", () => {
    const ds = sampleDataset();
    ds.evidence = ds.evidence.map((e) => (e.evidence_id === "E021" ? { ...e, distinct_delivery_confirmed: true } : e));
    const r = byId(ds).get("C003");
    expect(r.verified_quantity).toBe(6);
    expect(r.status).toBe("Met");
  });
  it("rejecting evidence removes it from delivery", () => {
    const ds = sampleDataset();
    ds.evidence = ds.evidence.map((e) => (e.evidence_id === "E011" ? { ...e, status: "rejected" as const } : e));
    const r = byId(ds).get("C001");
    expect(r.verified_quantity).toBe(10);
    expect(r.overdelivery).toBe(0);
    expect(r.rejected_count).toBe(1);
  });
});

describe("arithmetic and edge cases", () => {
  const base = (): Dataset => ({
    settings: { club_name: "Club", sponsor_name: "S", period_start: "2026-01-01", period_end: "2026-12-31", as_of: "2026-06-30", reviewer_name: "" },
    commitments: [{ commitment_id: "X", sponsor: "S", description: "Hours of coaching", quantity_promised: 0.3, unit: "hours", due_date: "2026-03-01" }],
    evidence: [
      { evidence_id: "A", commitment_id: "X", date: "2026-02-01", quantity: 0.1, unit: "hours", source_reference: "log", status: "verified" },
      { evidence_id: "B", commitment_id: "X", date: "2026-02-02", quantity: 0.2, unit: "hours", source_reference: "log", status: "verified" },
    ],
    social: [],
    conflicts: [],
    synthetic: false,
  });
  it("uses exact decimal sums so 0.1 + 0.2 meets a 0.3 promise", () => {
    const r = calculate(base()).commitments[0];
    expect(r.verified_quantity).toBe(0.3);
    expect(r.status).toBe("Met");
    expect(r.fulfillment_pct).toBe(100);
  });
  it("treats a due date equal to the as-of date as not passed", () => {
    const ds = base();
    ds.commitments[0].due_date = "2026-06-30";
    ds.evidence = [];
    expect(calculate(ds).commitments[0].status).toBe("Not Yet Due");
    ds.settings.as_of = "2026-07-01";
    expect(calculate(ds).commitments[0].status).toBe("Missing Evidence");
  });
  it("warns when there are no commitments and when sponsors do not match", () => {
    const ds = base();
    ds.commitments = [];
    expect(calculate(ds).flags.some((f) => f.code === "NO_COMMITMENTS")).toBe(true);
    const ds2 = base();
    ds2.settings.sponsor_name = "Someone Else";
    expect(calculate(ds2).flags.some((f) => f.code === "NO_SPONSOR_MATCH")).toBe(true);
  });
  it("never sums unlike units: a mismatched row is excluded even when verified", () => {
    const ds = base();
    ds.evidence.push({ evidence_id: "C", commitment_id: "X", date: "2026-02-03", quantity: 5, unit: "minutes", source_reference: "log", status: "verified" });
    const r = calculate(ds).commitments[0];
    expect(r.verified_quantity).toBe(0.3);
    expect(r.evidence.find((e) => e.evidence.evidence_id === "C")?.exclusion_reasons[0]).toMatch(/unit/);
  });
});
