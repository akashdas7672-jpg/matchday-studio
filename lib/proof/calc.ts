// Ported from Sponsor Proof (akashdas-dasnogood/sponsor-proof-with-git@d6f5cf3, lib/calc.ts). Logic unchanged.
/**
 * Delivery calculation. Pure TypeScript, deterministic for a given dataset and
 * as-of date. No LLM is involved anywhere in this file.
 */
import { compareDates, isOnOrBefore, isWithin } from "./dates";
import { compareQuantity, fulfillment, sumExact } from "./decimal";
import type { Commitment, Dataset, Evidence, SocialMetric } from "./types";

export type CommitmentStatus = "Met" | "Partial" | "Missing Evidence" | "Not Yet Due";

export type FlagCode =
  | "UNKNOWN_COMMITMENT"
  | "UNIT_MISMATCH"
  | "MISSING_REFERENCE"
  | "OUT_OF_PERIOD"
  | "AFTER_AS_OF"
  | "SUSPECTED_DUPLICATE_DELIVERY"
  | "IMPORT_CONFLICT"
  | "UNVERIFIED_EVIDENCE"
  | "OVERDELIVERY"
  | "NO_COMMITMENTS"
  | "NO_SPONSOR_MATCH";

export interface Flag {
  code: FlagCode;
  severity: "error" | "warning" | "info";
  message: string;
  commitment_id?: string;
  evidence_id?: string;
  post_id?: string;
}

export interface EvidenceAssessment {
  evidence: Evidence;
  in_period: boolean;
  after_as_of: boolean;
  unit_mismatch: boolean;
  missing_reference: boolean;
  unknown_commitment: boolean;
  /** Set when another row for the same commitment has the same date, quantity, unit and reference. */
  suspected_duplicate_of?: string;
  /** True when the row contributes to verified delivery. */
  counted: boolean;
  /** Why the row does not contribute to verified delivery. */
  exclusion_reasons: string[];
}

export interface Metric {
  id: string;
  label: string;
  value: number | string;
  unit?: string;
  commitment_id?: string;
  platform?: string;
}

export interface CommitmentResult {
  commitment: Commitment;
  status: CommitmentStatus;
  due_passed: boolean;
  verified_quantity: number;
  unverified_quantity: number;
  rejected_count: number;
  fulfillment_pct: number;
  raw_pct: number;
  overdelivery: number;
  evidence: EvidenceAssessment[];
  flags: Flag[];
  metric_ids: Record<"promised" | "verified" | "unverified" | "pct" | "overdelivery" | "status", string>;
}

export interface PlatformMetrics {
  platform: string;
  posts: number;
  impressions: number;
  engagements: number;
  clicks: number;
  metric_ids: Record<"posts" | "impressions" | "engagements" | "clicks", string>;
}

export interface CalcSummary {
  total: number;
  met: number;
  partial: number;
  missing_evidence: number;
  not_yet_due: number;
  verified_evidence: number;
  unverified_evidence: number;
  rejected_evidence: number;
  open_flags: number;
  metric_ids: Record<"total" | "met" | "partial" | "missing_evidence" | "not_yet_due" | "verified_evidence" | "unverified_evidence" | "open_flags", string>;
}

export interface CalcResult {
  as_of: string;
  period_start: string;
  period_end: string;
  commitments: CommitmentResult[];
  orphan_evidence: EvidenceAssessment[];
  platforms: PlatformMetrics[];
  /** Sum of impressions across platforms. Non-unique exposures, never people. */
  total_exposures: number;
  total_exposures_metric_id: string;
  flags: Flag[];
  metrics: Metric[];
  summary: CalcSummary;
}

export function normaliseUnit(u: string): string {
  return u.trim().toLowerCase();
}

function metricToken(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export function commitmentMetricId(commitmentId: string, kind: string): string {
  return `M-${metricToken(commitmentId)}-${kind}`;
}

function referenceKey(e: Evidence): string {
  return `${e.date}|${compareQuantity(e.quantity, 0)}|${normaliseUnit(e.unit)}|${e.source_reference.trim().toLowerCase()}`;
}

function assessEvidence(e: Evidence, commitment: Commitment | undefined, ds: Dataset): EvidenceAssessment {
  const { period_start, period_end, as_of } = ds.settings;
  return {
    evidence: e,
    in_period: isWithin(e.date, period_start, period_end),
    after_as_of: !isOnOrBefore(e.date, as_of),
    unit_mismatch: commitment ? normaliseUnit(commitment.unit) !== normaliseUnit(e.unit) : false,
    missing_reference: e.source_reference.trim() === "",
    unknown_commitment: !commitment,
    counted: false,
    exclusion_reasons: [],
  };
}

export function statusFor(verified: number, promised: number, duePassed: boolean): CommitmentStatus {
  if (compareQuantity(verified, promised) >= 0) return "Met";
  if (!duePassed) return "Not Yet Due";
  if (compareQuantity(verified, 0) > 0) return "Partial";
  return "Missing Evidence";
}

export function calculate(ds: Dataset): CalcResult {
  const { settings } = ds;
  const flags: Flag[] = [];
  const metrics: Metric[] = [];
  const byId = new Map<string, Commitment>();
  for (const c of ds.commitments) byId.set(c.commitment_id, c);

  if (ds.commitments.length === 0) {
    flags.push({ code: "NO_COMMITMENTS", severity: "warning", message: "No commitments are loaded, so there is nothing to measure delivery against." });
  }

  const sponsorName = settings.sponsor_name.trim().toLowerCase();
  if (sponsorName) {
    const other = ds.commitments.filter((c) => c.sponsor.trim().toLowerCase() !== sponsorName);
    if (other.length > 0) {
      flags.push({
        code: "NO_SPONSOR_MATCH",
        severity: "warning",
        message: `${other.length} commitment${other.length > 1 ? "s" : ""} name a sponsor other than "${settings.sponsor_name}" (${[...new Set(other.map((c) => c.sponsor))].join(", ")}). This report covers one sponsor; check the sponsor name.`,
      });
    }
  }

  for (const c of ds.conflicts) {
    flags.push({
      code: "IMPORT_CONFLICT",
      severity: "warning",
      message: `Imported ${c.kind} ${c.key} appeared twice with different ${c.differences.join(", ")}. The first row was kept; confirm which version is correct.`,
      evidence_id: c.kind === "evidence" ? c.key : undefined,
      post_id: c.kind === "social" ? c.key : undefined,
      commitment_id: c.kind === "commitment" ? c.key : undefined,
    });
  }

  const evidenceByCommitment = new Map<string, Evidence[]>();
  const orphans: EvidenceAssessment[] = [];
  for (const e of ds.evidence) {
    const c = byId.get(e.commitment_id);
    if (!c) {
      const a = assessEvidence(e, undefined, ds);
      a.exclusion_reasons.push("references an unknown commitment");
      orphans.push(a);
      flags.push({ code: "UNKNOWN_COMMITMENT", severity: "error", message: `Evidence ${e.evidence_id} references commitment ${e.commitment_id}, which is not in the commitments list. It is not counted.`, evidence_id: e.evidence_id });
      continue;
    }
    const list = evidenceByCommitment.get(c.commitment_id) ?? [];
    list.push(e);
    evidenceByCommitment.set(c.commitment_id, list);
  }

  const results: CommitmentResult[] = [];
  const sortedCommitments = [...ds.commitments].sort((a, b) => a.commitment_id.localeCompare(b.commitment_id));
  for (const c of sortedCommitments) {
    const rows = [...(evidenceByCommitment.get(c.commitment_id) ?? [])].sort((a, b) => compareDates(a.date, b.date) || a.evidence_id.localeCompare(b.evidence_id));
    const assessments = rows.map((e) => assessEvidence(e, c, ds));
    const cFlags: Flag[] = [];

    // Suspected duplicate deliveries: identical date, quantity, unit and reference under different IDs.
    const firstByKey = new Map<string, string>();
    for (const a of assessments) {
      const key = referenceKey(a.evidence);
      const first = firstByKey.get(key);
      if (first === undefined) firstByKey.set(key, a.evidence.evidence_id);
      else {
        a.suspected_duplicate_of = first;
        cFlags.push({
          code: "SUSPECTED_DUPLICATE_DELIVERY",
          severity: "warning",
          message: `Evidence ${a.evidence.evidence_id} matches ${first} exactly (same date, quantity, unit and reference). Only ${first} is counted unless a reviewer confirms ${a.evidence.evidence_id} is a distinct delivery.`,
          commitment_id: c.commitment_id,
          evidence_id: a.evidence.evidence_id,
        });
      }
    }

    const verifiedValues: number[] = [];
    const unverifiedValues: number[] = [];
    let rejectedCount = 0;
    for (const a of assessments) {
      const e = a.evidence;
      if (a.unit_mismatch) {
        a.exclusion_reasons.push(`unit "${e.unit}" does not match the commitment unit "${c.unit}"`);
        cFlags.push({ code: "UNIT_MISMATCH", severity: "error", message: `Evidence ${e.evidence_id} is recorded in "${e.unit}" but commitment ${c.commitment_id} is promised in "${c.unit}". It is not counted.`, commitment_id: c.commitment_id, evidence_id: e.evidence_id });
      }
      if (!a.in_period) {
        a.exclusion_reasons.push(`dated ${e.date}, outside the reporting period`);
        cFlags.push({ code: "OUT_OF_PERIOD", severity: "warning", message: `Evidence ${e.evidence_id} is dated ${e.date}, outside the reporting period ${settings.period_start} to ${settings.period_end}. It is not counted.`, commitment_id: c.commitment_id, evidence_id: e.evidence_id });
      } else if (a.after_as_of) {
        a.exclusion_reasons.push(`dated ${e.date}, after the report date ${settings.as_of}`);
        cFlags.push({ code: "AFTER_AS_OF", severity: "warning", message: `Evidence ${e.evidence_id} is dated ${e.date}, after the report date ${settings.as_of}. It is not counted in this report.`, commitment_id: c.commitment_id, evidence_id: e.evidence_id });
      }
      if (a.missing_reference) {
        cFlags.push({
          code: "MISSING_REFERENCE",
          severity: "warning",
          message: `Evidence ${e.evidence_id} has no source reference. ${e.status === "verified" ? "It is counted because a reviewer verified it, but the recap will show it has no reference." : "Add a reference before verifying."}`,
          commitment_id: c.commitment_id,
          evidence_id: e.evidence_id,
        });
      }
      if (a.suspected_duplicate_of && !e.distinct_delivery_confirmed) {
        a.exclusion_reasons.push(`looks like a duplicate of ${a.suspected_duplicate_of}`);
      }
      const eligible = !a.unit_mismatch && a.in_period && !a.after_as_of && !(a.suspected_duplicate_of && !e.distinct_delivery_confirmed);
      if (e.status === "verified") {
        if (eligible) {
          a.counted = true;
          verifiedValues.push(e.quantity);
        }
      } else if (e.status === "unverified") {
        if (eligible) unverifiedValues.push(e.quantity);
        a.exclusion_reasons.push("not yet verified by a reviewer");
      } else {
        rejectedCount += 1;
        a.exclusion_reasons.push("rejected by a reviewer");
      }
    }

    const verified = sumExact(verifiedValues);
    const unverified = sumExact(unverifiedValues);
    const duePassed = compareDates(c.due_date, settings.as_of) < 0;
    const f = fulfillment(verified, c.quantity_promised);
    const status = statusFor(verified, c.quantity_promised, duePassed);

    if (f.overdelivery > 0) {
      cFlags.push({ code: "OVERDELIVERY", severity: "info", message: `Commitment ${c.commitment_id} has verified delivery of ${verified} ${c.unit} against ${c.quantity_promised} promised (${f.overdelivery} ${c.unit} over). Fulfilment is capped at 100%.`, commitment_id: c.commitment_id });
    }
    if (unverifiedValues.length > 0) {
      cFlags.push({ code: "UNVERIFIED_EVIDENCE", severity: "info", message: `Commitment ${c.commitment_id} has ${unverifiedValues.length} unverified evidence row${unverifiedValues.length > 1 ? "s" : ""} (${unverified} ${c.unit}) awaiting review. Unverified evidence never counts toward delivery.`, commitment_id: c.commitment_id });
    }

    const metric_ids = {
      promised: commitmentMetricId(c.commitment_id, "PROMISED"),
      verified: commitmentMetricId(c.commitment_id, "VERIFIED"),
      unverified: commitmentMetricId(c.commitment_id, "UNVERIFIED"),
      pct: commitmentMetricId(c.commitment_id, "PCT"),
      overdelivery: commitmentMetricId(c.commitment_id, "OVERDELIVERY"),
      status: commitmentMetricId(c.commitment_id, "STATUS"),
    };
    metrics.push(
      { id: metric_ids.promised, label: `${c.commitment_id} promised`, value: c.quantity_promised, unit: c.unit, commitment_id: c.commitment_id },
      { id: metric_ids.verified, label: `${c.commitment_id} verified delivery`, value: verified, unit: c.unit, commitment_id: c.commitment_id },
      { id: metric_ids.unverified, label: `${c.commitment_id} unverified (not counted)`, value: unverified, unit: c.unit, commitment_id: c.commitment_id },
      { id: metric_ids.pct, label: `${c.commitment_id} fulfilment (capped)`, value: f.pct, unit: "%", commitment_id: c.commitment_id },
      { id: metric_ids.overdelivery, label: `${c.commitment_id} overdelivery`, value: f.overdelivery, unit: c.unit, commitment_id: c.commitment_id },
      { id: metric_ids.status, label: `${c.commitment_id} status`, value: status, commitment_id: c.commitment_id },
    );
    flags.push(...cFlags);
    results.push({
      commitment: c,
      status,
      due_passed: duePassed,
      verified_quantity: verified,
      unverified_quantity: unverified,
      rejected_count: rejectedCount,
      fulfillment_pct: f.pct,
      raw_pct: f.rawPct,
      overdelivery: f.overdelivery,
      evidence: assessments,
      flags: cFlags,
      metric_ids,
    });
  }

  // Social metrics: per platform only. Impressions are non-unique exposures.
  const platformMap = new Map<string, SocialMetric[]>();
  for (const s of ds.social) {
    const list = platformMap.get(s.platform) ?? [];
    list.push(s);
    platformMap.set(s.platform, list);
  }
  const platforms: PlatformMetrics[] = [...platformMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([platform, posts]) => {
      const token = metricToken(platform);
      const metric_ids = {
        posts: `M-SOCIAL-${token}-POSTS`,
        impressions: `M-SOCIAL-${token}-IMPRESSIONS`,
        engagements: `M-SOCIAL-${token}-ENGAGEMENTS`,
        clicks: `M-SOCIAL-${token}-CLICKS`,
      };
      const pm: PlatformMetrics = {
        platform,
        posts: posts.length,
        impressions: posts.reduce((a, p) => a + p.impressions, 0),
        engagements: posts.reduce((a, p) => a + p.engagements, 0),
        clicks: posts.reduce((a, p) => a + p.clicks, 0),
        metric_ids,
      };
      metrics.push(
        { id: metric_ids.posts, label: `${platform} posts`, value: pm.posts, unit: "posts", platform },
        { id: metric_ids.impressions, label: `${platform} impressions (non-unique exposures)`, value: pm.impressions, unit: "impressions", platform },
        { id: metric_ids.engagements, label: `${platform} engagements`, value: pm.engagements, unit: "engagements", platform },
        { id: metric_ids.clicks, label: `${platform} clicks`, value: pm.clicks, unit: "clicks", platform },
      );
      return pm;
    });
  const total_exposures = platforms.reduce((a, p) => a + p.impressions, 0);
  const total_exposures_metric_id = "M-SOCIAL-ALL-EXPOSURES";
  if (platforms.length > 0) {
    metrics.push({ id: total_exposures_metric_id, label: "All platforms impressions summed (non-unique exposures, not people)", value: total_exposures, unit: "impressions" });
  }

  const count = (s: CommitmentStatus) => results.filter((r) => r.status === s).length;
  const summary: CalcSummary = {
    total: results.length,
    met: count("Met"),
    partial: count("Partial"),
    missing_evidence: count("Missing Evidence"),
    not_yet_due: count("Not Yet Due"),
    verified_evidence: ds.evidence.filter((e) => e.status === "verified").length,
    unverified_evidence: ds.evidence.filter((e) => e.status === "unverified").length,
    rejected_evidence: ds.evidence.filter((e) => e.status === "rejected").length,
    open_flags: flags.filter((f) => f.severity !== "info").length,
    metric_ids: {
      total: "M-SUMMARY-TOTAL",
      met: "M-SUMMARY-MET",
      partial: "M-SUMMARY-PARTIAL",
      missing_evidence: "M-SUMMARY-MISSING_EVIDENCE",
      not_yet_due: "M-SUMMARY-NOT_YET_DUE",
      verified_evidence: "M-SUMMARY-VERIFIED_EVIDENCE",
      unverified_evidence: "M-SUMMARY-UNVERIFIED_EVIDENCE",
      open_flags: "M-SUMMARY-OPEN_FLAGS",
    },
  };
  metrics.push(
    { id: summary.metric_ids.total, label: "Commitments", value: summary.total },
    { id: summary.metric_ids.met, label: "Commitments met", value: summary.met },
    { id: summary.metric_ids.partial, label: "Commitments partially delivered", value: summary.partial },
    { id: summary.metric_ids.missing_evidence, label: "Commitments missing evidence", value: summary.missing_evidence },
    { id: summary.metric_ids.not_yet_due, label: "Commitments not yet due", value: summary.not_yet_due },
    { id: summary.metric_ids.verified_evidence, label: "Verified evidence rows", value: summary.verified_evidence },
    { id: summary.metric_ids.unverified_evidence, label: "Unverified evidence rows", value: summary.unverified_evidence },
    { id: summary.metric_ids.open_flags, label: "Open data flags (errors and warnings)", value: summary.open_flags },
  );

  return {
    as_of: settings.as_of,
    period_start: settings.period_start,
    period_end: settings.period_end,
    commitments: results,
    orphan_evidence: orphans,
    platforms,
    total_exposures,
    total_exposures_metric_id,
    flags,
    metrics,
    summary,
  };
}

/** Every ID a narrative may cite: evidence IDs plus calculated metric IDs. */
export function citableIds(ds: Dataset, calc: CalcResult): Set<string> {
  const ids = new Set<string>();
  for (const e of ds.evidence) ids.add(e.evidence_id);
  for (const m of calc.metrics) ids.add(m.id);
  return ids;
}
