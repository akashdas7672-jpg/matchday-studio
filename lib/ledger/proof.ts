import type { Dataset, Evidence as ProofRow } from "../proof/types";
import type { Deliverable, Ledger } from "./schema";
import { linkCounts } from "./status";

/**
 * Bridge to the Sponsor Proof calculation (lib/proof, ported unchanged).
 * One sponsor's promises become commitments and their live links become
 * evidence rows: a checked link is "verified", one waiting is "unverified",
 * one turned down is "rejected". Every row carries its link as the source
 * reference. Links that fail the platform check never become rows.
 *
 * Promises get short references (P1, P2 …) and links (L1, L2 …) in a stable
 * order, so reports and claim-checked summaries can cite them.
 */

export interface ProofOptions {
  asOf: string;
  periodStart: string;
  periodEnd: string;
  reviewerName: string;
}

export interface ProofBridge {
  dataset: Dataset;
  /** deliverable id -> P1 … */
  promiseRef: Map<string, string>;
  /** evidence id -> L1 … */
  linkRef: Map<string, string>;
  deliverables: Deliverable[];
}

export function sponsorDeliverables(l: Ledger, sponsorId: string): Deliverable[] {
  const deals = l.deals.filter((d) => d.sponsorId === sponsorId).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const order = new Map(deals.map((d, i) => [d.id, i]));
  return l.deliverables.filter((d) => order.has(d.dealId)).sort((a, b) => order.get(a.dealId)! - order.get(b.dealId)! || a.confirmedAt.localeCompare(b.confirmedAt) || a.id.localeCompare(b.id));
}

export function toProofDataset(l: Ledger, sponsorId: string, opts: ProofOptions): ProofBridge {
  const sponsor = l.sponsors.find((s) => s.id === sponsorId);
  const club = l.organisations.find((o) => o.id === l.settings.clubId) ?? l.organisations.find((o) => o.kind === "club");
  const deliverables = sponsorDeliverables(l, sponsorId);
  const promiseRef = new Map(deliverables.map((d, i) => [d.id, `P${i + 1}`]));
  const linkRef = new Map<string, string>();
  const rows: ProofRow[] = [];
  for (const d of deliverables) {
    const placements = l.placements.filter((p) => p.deliverableId === d.id);
    const links = l.evidence
      .filter((e) => placements.some((p) => p.id === e.placementId) && linkCounts(e, d))
      .sort((a, b) => a.postedAt.localeCompare(b.postedAt) || a.recordedAt.localeCompare(b.recordedAt) || a.id.localeCompare(b.id));
    for (const e of links) {
      const ref = `L${linkRef.size + 1}`;
      linkRef.set(e.id, ref);
      // As of the report date: a decision made after it hadn't happened yet, so the link was still waiting.
      const decided = e.review.status !== "pending" && e.review.at <= `${opts.asOf}T23:59:59.999Z` ? e.review : null;
      rows.push({
        evidence_id: ref,
        commitment_id: promiseRef.get(d.id)!,
        date: e.postedAt,
        quantity: 1,
        unit: d.unit,
        source_reference: e.url,
        status: decided?.status === "confirmed" ? "verified" : decided?.status === "rejected" ? "rejected" : "unverified",
        reviewer_note: decided ? [decided.by && `Checked by ${decided.by}`, decided.note].filter(Boolean).join(". ") : undefined,
        reviewed_at: decided ? decided.at : undefined,
      });
    }
  }
  const madeBy = (d: Deliverable) => l.placements.filter((p) => p.deliverableId === d.id && p.createdAt.slice(0, 10) <= opts.asOf).length;
  const dataset: Dataset = {
    settings: {
      club_name: club?.name ?? "",
      sponsor_name: sponsor?.name ?? "",
      period_start: opts.periodStart,
      period_end: opts.periodEnd,
      as_of: opts.asOf,
      reviewer_name: opts.reviewerName,
    },
    commitments: deliverables.map((d) => ({
      commitment_id: promiseRef.get(d.id)!,
      sponsor: sponsor?.name ?? "",
      description: d.what,
      // "Every one" promises are measured against what was made in the period (at least one).
      quantity_promised: d.quantity ?? Math.max(1, madeBy(d)),
      unit: d.unit,
      due_date: d.periodEnd,
    })),
    evidence: rows,
    social: [],
    conflicts: [],
    synthetic: l.settings.demo,
  };
  return { dataset, promiseRef, linkRef, deliverables };
}
