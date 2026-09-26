// Ported from Club Desk (akashdas-dasnogood/club-desk@c5a1407, lib/validate.ts). Logic unchanged.
import type { AiAnswer, RetrievedPassage, ValidatedAnswer, ValidatedCitation } from "./types";

export function normalizeForMatch(s: string): string {
  return s
    .replace(/[‘’‚]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/–|—/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function quoteOccursIn(quote: string, text: string): boolean {
  const q = normalizeForMatch(quote);
  if (q.length < 8) return false;
  return normalizeForMatch(text).includes(q);
}

/**
 * Checks that every citation points at a passage that was actually retrieved and that the
 * quoted text occurs in that passage. Invalid citations are kept (marked invalid) so the UI
 * can show what was rejected. Valid citations do not prove the answer is correct; they only
 * prove the model quoted real text from the retrieved passages.
 */
export function validateAnswer(ai: AiAnswer, passages: RetrievedPassage[]): ValidatedAnswer {
  const byId = new Map(passages.map((p) => [p.id, p]));
  const warnings: string[] = [];

  const citations: ValidatedCitation[] = ai.citations.map((c) => {
    const passage = byId.get(c.chunkId);
    if (!passage) {
      warnings.push(`Citation ${c.chunkId} was not among the retrieved passages and was rejected.`);
      return { ...c, valid: false, reason: "not retrieved" };
    }
    if (!quoteOccursIn(c.quote, passage.text)) {
      warnings.push(`Quote attributed to ${c.chunkId} does not occur in that passage and was rejected.`);
      return { ...c, valid: false, reason: "quote not found in source" };
    }
    return { ...c, valid: true };
  });

  const conflicts = ai.conflicts
    .map((conflict) => ({
      ...conflict,
      chunkIds: conflict.chunkIds.filter((id) => byId.has(id)),
    }))
    .filter((conflict) => {
      if (!conflict.chunkIds.length) {
        warnings.push("A reported conflict referenced no retrieved passages and was dropped.");
        return false;
      }
      return true;
    });

  let contact = ai.contact;
  if (contact) {
    const passage = byId.get(contact.chunkId);
    if (!passage || !quoteOccursIn(contact.detail, passage.text)) {
      warnings.push("The suggested contact could not be verified against the retrieved passages and was dropped.");
      contact = null;
    }
  }

  const supportedByEvidence = citations.some((c) => c.valid);
  let status = ai.status;
  if (!supportedByEvidence && (status === "answered" || status === "partial" || status === "conflict")) {
    warnings.push(
      "The answer has no verified citations, so it is shown as unverified. Check the documents before relying on it.",
    );
  }
  if (status === "conflict" && !conflicts.length) {
    warnings.push("Status was 'conflict' but no verifiable conflict was listed; downgraded to partial.");
    status = "partial";
  }

  return {
    status,
    answer: ai.answer,
    citations,
    conflicts,
    missing: ai.missing,
    contact,
    supportedByEvidence,
    warnings,
  };
}
