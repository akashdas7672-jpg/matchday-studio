// Ported from Sponsor Proof (akashdas-dasnogood/sponsor-proof-with-git@d6f5cf3, lib/narrative.ts). Logic unchanged.
/**
 * Narrative text about validated results. The template narrative is built from
 * calculated metrics only. AI narratives are validated with the same rules: every
 * factual sentence must cite an evidence ID or metric ID that exists.
 */
import type { CalcResult } from "./calc";
import { formatDate } from "./dates";
import { formatInteger, formatQuantity } from "./decimal";
import type { NarrativeRequest } from "./schemas";
import type { Dataset } from "./types";

export const CITATION_RE = /\[([A-Za-z0-9._:/-]+)\]/g;

export interface ClaimCheck {
  sentence: string;
  cited: string[];
  unknown: string[];
  status: "supported" | "unknown_id" | "uncited" | "no_claim";
}

export interface NarrativeValidation {
  checks: ClaimCheck[];
  supported: number;
  uncited: number;
  unknown: number;
  ok: boolean;
}

const CLAIM_WORDS = /\b(met|partial|partially|missing evidence|not yet due|delivered|verified|unverified|overdeliver|impressions|engagements|clicks|posts|fulfil|percent|%)\b/i;

export function splitSentences(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((p) => p.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(\[])/))
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function validateNarrative(text: string, validIds: Set<string>): NarrativeValidation {
  const checks: ClaimCheck[] = splitSentences(text).map((sentence) => {
    const cited = [...sentence.matchAll(CITATION_RE)].map((m) => m[1]);
    const unknown = cited.filter((id) => !validIds.has(id));
    const isClaim = /\d/.test(sentence) || CLAIM_WORDS.test(sentence);
    let status: ClaimCheck["status"];
    if (unknown.length > 0) status = "unknown_id";
    else if (cited.length > 0) status = "supported";
    else if (isClaim) status = "uncited";
    else status = "no_claim";
    return { sentence, cited, unknown, status };
  });
  const count = (s: ClaimCheck["status"]) => checks.filter((c) => c.status === s).length;
  const uncited = count("uncited");
  const unknown = count("unknown_id");
  return { checks, supported: count("supported"), uncited, unknown, ok: uncited === 0 && unknown === 0 };
}

const FORBIDDEN = /\b(roi|return on investment|attributable sales|sales uplift|renewal probability|likelihood of renewal|unique (people|reach|users|viewers))\b/i;

const NEGATION = /\b(not|never|no|without|does not|cannot)\b/i;

/** Sentences that appear to make claims this tool refuses to make. Negated disclaimers are allowed. */
export function forbiddenClaims(text: string): string[] {
  return splitSentences(text).filter((s) => FORBIDDEN.test(s) && !NEGATION.test(s));
}

export function templateNarrative(ds: Dataset, calc: CalcResult): string {
  const s = calc.summary;
  const { settings } = ds;
  const parts: string[] = [];
  if (ds.synthetic) parts.push("This recap uses synthetic sample data for a fictional club and sponsor.");
  parts.push(
    `Between ${formatDate(calc.period_start)} and ${formatDate(calc.period_end)}, ${settings.club_name} tracked ${s.total} commitment${s.total === 1 ? "" : "s"} to ${settings.sponsor_name || "the sponsor"}, calculated as of ${formatDate(calc.as_of)} [${s.metric_ids.total}].`,
  );
  parts.push(
    `Of these, ${s.met} ${s.met === 1 ? "is" : "are"} met [${s.metric_ids.met}], ${s.partial} ${s.partial === 1 ? "is" : "are"} partially delivered [${s.metric_ids.partial}], ${s.missing_evidence} ${s.missing_evidence === 1 ? "is" : "are"} missing verified evidence [${s.metric_ids.missing_evidence}] and ${s.not_yet_due} ${s.not_yet_due === 1 ? "is" : "are"} not yet due [${s.metric_ids.not_yet_due}].`,
  );
  const lines: string[] = [];
  for (const r of calc.commitments) {
    const c = r.commitment;
    const counted = r.evidence.filter((e) => e.counted).map((e) => e.evidence.evidence_id);
    const cite = counted.length > 0 ? ` (evidence ${counted.map((id) => `[${id}]`).join(", ")})` : "";
    let sentence = `${c.commitment_id}, ${c.description.toLowerCase()}: ${formatQuantity(r.verified_quantity)} of ${formatQuantity(c.quantity_promised)} ${c.unit} verified [${r.metric_ids.verified}], ${formatQuantity(r.fulfillment_pct)}% of the promise [${r.metric_ids.pct}], status ${r.status} [${r.metric_ids.status}]${cite}.`;
    if (r.overdelivery > 0) sentence += ` Verified delivery exceeds the promise by ${formatQuantity(r.overdelivery)} ${c.unit} [${r.metric_ids.overdelivery}].`;
    if (r.unverified_quantity > 0) sentence += ` A further ${formatQuantity(r.unverified_quantity)} ${c.unit} await review and are not counted [${r.metric_ids.unverified}].`;
    lines.push(sentence);
  }
  parts.push(...lines);
  if (calc.platforms.length > 0) {
    const p = calc.platforms
      .map((pm) => `${pm.platform} recorded ${pm.posts} post${pm.posts === 1 ? "" : "s"} [${pm.metric_ids.posts}] with ${formatInteger(pm.impressions)} impressions [${pm.metric_ids.impressions}], ${formatInteger(pm.engagements)} engagements [${pm.metric_ids.engagements}] and ${formatInteger(pm.clicks)} clicks [${pm.metric_ids.clicks}]`)
      .join("; ");
    parts.push(`On social platforms, ${p}. These impressions are non-unique exposures, not unique people, and platform figures are not combined into a reach total [${calc.total_exposures_metric_id}].`);
  }
  const open = calc.flags.filter((f) => f.severity !== "info");
  if (open.length > 0) {
    parts.push(`${open.length} data flag${open.length === 1 ? "" : "s"} remain open for review [${s.metric_ids.open_flags}], starting with: ${open[0].message}`);
  }
  parts.push("This recap reports what was promised and what a reviewer has checked, nothing more. It does not estimate monetary return, attributable sales or renewal likelihood.");
  return parts.join("\n\n");
}

/**
 * The exact payload sent to the server for an AI narrative: calculated figures,
 * IDs and commitment descriptions. Raw uploads, reviewer notes and references
 * never leave the device.
 */
export function buildNarrativeRequest(ds: Dataset, calc: CalcResult): NarrativeRequest {
  const s = calc.summary;
  return {
    club_name: ds.settings.club_name,
    sponsor_name: ds.settings.sponsor_name,
    period_start: calc.period_start,
    period_end: calc.period_end,
    as_of: calc.as_of,
    synthetic: ds.synthetic,
    summary: { total: s.total, met: s.met, partial: s.partial, missing_evidence: s.missing_evidence, not_yet_due: s.not_yet_due, metric_ids: Object.values(s.metric_ids) },
    commitments: calc.commitments.map((r) => ({
      commitment_id: r.commitment.commitment_id,
      description: r.commitment.description,
      quantity_promised: r.commitment.quantity_promised,
      unit: r.commitment.unit,
      due_date: r.commitment.due_date,
      status: r.status,
      verified_quantity: r.verified_quantity,
      unverified_quantity: r.unverified_quantity,
      fulfillment_pct: r.fulfillment_pct,
      overdelivery: r.overdelivery,
      verified_evidence_ids: r.evidence.filter((e) => e.counted).map((e) => e.evidence.evidence_id),
      unverified_evidence_ids: r.evidence.filter((e) => e.evidence.status === "unverified").map((e) => e.evidence.evidence_id),
      metric_ids: Object.values(r.metric_ids),
    })),
    platforms: calc.platforms.map((p) => ({ platform: p.platform, posts: p.posts, impressions: p.impressions, engagements: p.engagements, clicks: p.clicks, metric_ids: Object.values(p.metric_ids) })),
    open_flags: calc.flags.filter((f) => f.severity !== "info").map((f) => `${f.code}: ${f.message}`.slice(0, 300)),
    valid_ids: [...new Set([...ds.evidence.map((e) => e.evidence_id), ...calc.metrics.map((m) => m.id)])],
  };
}
