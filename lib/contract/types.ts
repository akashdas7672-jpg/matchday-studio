// Ported from Club Desk (akashdas-dasnogood/club-desk@c5a1407, lib/types.ts): the document, chunk and
// answer types only. The Ask API response types stayed behind with Club Desk's screens.
export type DocStatus = "active" | "superseded";

export interface ClubDocument {
  id: string;
  title: string;
  versionDate: string; // YYYY-MM-DD
  status: DocStatus;
  topic?: string;
  supersedes?: string;
  supersededBy?: string;
  source: "sample" | "upload";
  text: string;
}

export interface Chunk {
  id: string; // `${docId}#${index}` (index zero-padded)
  docId: string;
  index: number;
  heading: string | null;
  text: string;
}

export interface RetrievedPassage extends Chunk {
  rank: number; // 1-based keyword match rank (not a confidence)
  score: number; // BM25-style keyword score (not a confidence)
  matchedTerms: string[];
  docTitle: string;
  versionDate: string;
  status: DocStatus;
  topic?: string;
}

export type AnswerStatus =
  | "answered"
  | "partial"
  | "conflict"
  | "insufficient"
  | "out_of_scope";

export interface AiCitation {
  chunkId: string;
  quote: string;
}

export interface AiConflict {
  description: string;
  chunkIds: string[];
}

export interface AiContact {
  role: string;
  detail: string;
  chunkId: string;
}

export interface AiAnswer {
  status: AnswerStatus;
  answer: string;
  citations: AiCitation[];
  conflicts: AiConflict[];
  missing: string[];
  contact: AiContact | null;
}

export interface ValidatedCitation extends AiCitation {
  valid: boolean;
  reason?: string;
}

export interface ValidatedAnswer extends Omit<AiAnswer, "citations"> {
  citations: ValidatedCitation[];
  /** true when at least one citation passed both checks */
  supportedByEvidence: boolean;
  /** citation IDs that were retrieved but whose quote could not be found */
  warnings: string[];
}
