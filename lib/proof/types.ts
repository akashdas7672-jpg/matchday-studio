// Ported from Sponsor Proof (akashdas-dasnogood/sponsor-proof-with-git@d6f5cf3, lib/types.ts). Logic unchanged.
import type { ISODate } from "./dates";

export type ReviewStatus = "unverified" | "verified" | "rejected";

export interface Commitment {
  commitment_id: string;
  sponsor: string;
  description: string;
  quantity_promised: number;
  unit: string;
  due_date: ISODate;
}

export interface Evidence {
  evidence_id: string;
  commitment_id: string;
  date: ISODate;
  quantity: number;
  unit: string;
  /** Free-text pointer to where the proof lives (URL, file name, photo ID). A URL is a reference, not proof its content was checked. */
  source_reference: string;
  /** Always "unverified" on import. Only an explicit reviewer action can set "verified". */
  status: ReviewStatus;
  reviewer_note?: string;
  reviewed_at?: string;
  /** Reviewer confirmed this row is a distinct delivery even though it looks like a duplicate of another row. */
  distinct_delivery_confirmed?: boolean;
}

export interface SocialMetric {
  platform: string;
  post_id: string;
  impressions: number;
  engagements: number;
  clicks: number;
}

export interface ReportSettings {
  club_name: string;
  sponsor_name: string;
  period_start: ISODate;
  period_end: ISODate;
  /** Results are calculated as of this date so sample output is reproducible. */
  as_of: ISODate;
  reviewer_name: string;
}

export type ConflictKind = "commitment" | "evidence" | "social";

/** Two imported rows shared an identifier but disagreed on content. The first row was kept. */
export interface ConflictRecord {
  kind: ConflictKind;
  key: string;
  kept_line: number;
  conflicting_line: number;
  differences: string[];
  kept: Record<string, string | number>;
  conflicting: Record<string, string | number>;
  source_file?: string;
}

export interface RecapEdits {
  headline: string;
  introduction: string;
  renewal_questions: string[];
  closing_note: string;
  narrative: string;
  narrative_source: "none" | "template" | "ai";
  narrative_model?: string;
  /** Fingerprint of the results the recap was built from, used to warn when results change. */
  built_from?: string;
  /** True once the user has typed into any recap field; regeneration then asks first. */
  edited?: boolean;
}

export interface Dataset {
  settings: ReportSettings;
  commitments: Commitment[];
  evidence: Evidence[];
  social: SocialMetric[];
  conflicts: ConflictRecord[];
  /** True when the dataset is the built-in synthetic sample. */
  synthetic: boolean;
}
