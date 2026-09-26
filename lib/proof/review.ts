// Ported from Sponsor Proof (sponsor-proof-with-git@d6f5cf3, lib/store.tsx: the set_evidence_status and
// set_distinct_delivery actions), as pure functions. Only an explicit reviewer action verifies a row.
import type { Dataset, ReviewStatus } from "./types";

export function setEvidenceStatus(ds: Dataset, id: string, status: ReviewStatus, reviewedAt: string, note?: string): Dataset {
  return {
    ...ds,
    evidence: ds.evidence.map((e) => (e.evidence_id === id ? { ...e, status, reviewer_note: note ?? e.reviewer_note, reviewed_at: reviewedAt } : e)),
  };
}

export function setDistinctDelivery(ds: Dataset, id: string, confirmed: boolean): Dataset {
  return { ...ds, evidence: ds.evidence.map((e) => (e.evidence_id === id ? { ...e, distinct_delivery_confirmed: confirmed } : e)) };
}
