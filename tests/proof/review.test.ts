// Ported from Sponsor Proof's review flow (store.tsx set_evidence_status); the dataset-level cases mirror its calc tests.
import { describe, expect, it } from "vitest";
import { calculate } from "@/lib/proof/calc";
import { setDistinctDelivery, setEvidenceStatus } from "@/lib/proof/review";
import { sampleDataset } from "./sample";

const get = (ds: ReturnType<typeof sampleDataset>, id: string) => calculate(ds).commitments.find((r) => r.commitment.commitment_id === id)!;

describe("evidence review", () => {
  it("confirming unverified rows counts them; nothing else changes", () => {
    let ds = sampleDataset();
    ds = setEvidenceStatus(ds, "E024", "verified", "2026-08-16T09:00:00.000Z", "Newsletter checked.");
    ds = setEvidenceStatus(ds, "E025", "verified", "2026-08-16T09:00:00.000Z");
    expect(get(ds, "C005").status).toBe("Partial");
    expect(ds.evidence.find((e) => e.evidence_id === "E024")).toMatchObject({ status: "verified", reviewer_note: "Newsletter checked.", reviewed_at: "2026-08-16T09:00:00.000Z" });
  });
  it("rejecting a verified row takes it out of delivery", () => {
    const ds = setEvidenceStatus(sampleDataset(), "E011", "rejected", "2026-08-16T09:00:00.000Z", "Wrong match.");
    expect(get(ds, "C001").verified_quantity).toBe(10);
    expect(get(ds, "C001").rejected_count).toBe(1);
  });
  it("a reviewer can confirm a suspected duplicate is a distinct delivery", () => {
    const ds = setDistinctDelivery(sampleDataset(), "E021", true);
    expect(get(ds, "C003").status).toBe("Met");
  });
  it("does not mutate the dataset it was given", () => {
    const before = sampleDataset();
    const snapshot = JSON.stringify(before);
    setEvidenceStatus(before, "E017", "verified", "2026-08-16T09:00:00.000Z");
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});
