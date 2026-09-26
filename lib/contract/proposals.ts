import { z } from "zod";
import { CHANNELS } from "../ledger/links";
import { ASSET_KINDS } from "../ledger/schema";
import { locateQuote, clauseRefAt } from "./document";
import type { PromiseDraft } from "./suggest";
import type { Chunk } from "./types";
import { quoteOccursIn } from "./validate";

/**
 * What the model may propose, and the checks every proposal must pass before
 * a person even sees it. Same rule as Club Desk's validator: a proposal must
 * cite a passage that was sent, and its quote must occur in that passage.
 * Rejected proposals are returned with the reason so the screen can say how
 * many were left out and why. Passing doesn't make a proposal right: a
 * person still confirms every line.
 */

/** Sent to the model as the output format: kept simple, checked strictly below. */
export const AiProposalsSchema = z.object({
  proposals: z.array(
    z.object({
      chunkId: z.string(),
      quote: z.string(),
      what: z.string(),
      channel: z.enum(CHANNELS),
      quantity: z.number().nullable(),
      unit: z.string(),
      counts: z.array(z.enum(ASSET_KINDS)),
    }),
  ),
});
export type AiProposals = z.infer<typeof AiProposalsSchema>;

const StrictProposal = z.object({
  chunkId: z.string().min(1).max(60),
  quote: z.string().min(8).max(600),
  what: z.string().trim().min(1).max(120),
  channel: z.enum(CHANNELS),
  quantity: z.number().int().min(1).max(999).nullable(),
  unit: z.string().trim().min(1).max(40),
  counts: z.array(z.enum(ASSET_KINDS)).max(ASSET_KINDS.length),
});

export interface RejectedProposal {
  what: string;
  quote: string;
  reason: string;
}

export interface CheckedProposals {
  accepted: PromiseDraft[];
  rejected: RejectedProposal[];
}

export const MAX_PROPOSALS = 30;

export function checkProposals(ai: AiProposals, text: string, chunks: Chunk[]): CheckedProposals {
  const byId = new Map(chunks.map((c) => [c.id, c]));
  const accepted: PromiseDraft[] = [];
  const rejected: RejectedProposal[] = [];
  for (const raw of ai.proposals.slice(0, MAX_PROPOSALS)) {
    const reject = (reason: string) => rejected.push({ what: String(raw.what ?? "").slice(0, 120), quote: String(raw.quote ?? "").slice(0, 300), reason });
    const parsed = StrictProposal.safeParse(raw);
    if (!parsed.success) {
      reject("It wasn't a complete promise (a missing or impossible number, name or quote).");
      continue;
    }
    const p = parsed.data;
    const chunk = byId.get(p.chunkId);
    if (!chunk) {
      reject("It pointed at a part of the contract that doesn't exist.");
      continue;
    }
    if (!quoteOccursIn(p.quote, chunk.text)) {
      reject("Its quote isn't in the contract, word for word.");
      continue;
    }
    const span = locateQuote(p.quote, text);
    if (!span) {
      reject("Its quote isn't in the contract, word for word.");
      continue;
    }
    if (accepted.some((a) => a.start === span.start && a.end === span.end && a.channel === p.channel)) continue;
    accepted.push({
      what: p.what,
      channel: p.channel,
      quantity: p.quantity,
      unit: p.unit,
      counts: p.counts,
      clause: { ref: clauseRefAt(text, span.start), quote: span.exact },
      start: span.start,
      end: span.end,
      source: "ai",
      check: null,
    });
  }
  if (ai.proposals.length > MAX_PROPOSALS) rejected.push({ what: "", quote: "", reason: `Only the first ${MAX_PROPOSALS} suggestions were kept.` });
  return { accepted: accepted.sort((a, b) => a.start - b.start), rejected };
}
