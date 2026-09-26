import type { Deal, Ledger } from "../ledger/schema";
import { deliverableProgress, type DeliverableProgress, type Stage } from "../ledger/status";

/**
 * Numbers for the screens. Everything here is derived from the season on
 * the fly; nothing is stored.
 */

/** Bar segments scaled to the promise: extra graphics made beyond the target don't stretch it. */
export function barSegments(p: Pick<DeliverableProgress, "target" | "made" | "posted" | "proven">): { scale: number; parts: Record<Stage, number> } {
  const scale = Math.max(p.target, p.posted, 1);
  const planned = Math.min(p.made - p.posted, Math.max(0, scale - p.posted));
  return {
    scale,
    parts: {
      proven: p.proven,
      posted: p.posted - p.proven,
      planned,
      promised: Math.max(0, scale - p.proven - (p.posted - p.proven) - planned),
    },
  };
}

export interface DealSummary {
  promises: number;
  /** Units promised across the deal ("every one" promises count what was made). */
  target: number;
  /** Units a named person has checked, up to what was promised. */
  checked: number;
  posted: number;
  progress: DeliverableProgress[];
}

export function dealSummary(l: Ledger, deal: Deal, asOf?: string): DealSummary {
  const progress = l.deliverables.filter((d) => d.dealId === deal.id).map((d) => deliverableProgress(l, d, asOf));
  return {
    promises: progress.length,
    target: progress.reduce((n, p) => n + p.target, 0),
    checked: progress.reduce((n, p) => n + Math.min(p.proven, p.target), 0),
    posted: progress.reduce((n, p) => n + Math.min(p.posted, p.target), 0),
    progress,
  };
}

/** A deal is running on a date if the date is inside its term. */
export function dealState(deal: Deal, today: string): "upcoming" | "running" | "ended" {
  if (today < deal.termStart) return "upcoming";
  if (today > deal.termEnd) return "ended";
  return "running";
}
