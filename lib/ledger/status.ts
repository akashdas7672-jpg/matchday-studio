import type { AssetKind, Deal, Deliverable, Evidence, Ledger, Organisation, Placement } from "./schema";
import { checkLink, platformFits } from "./links";

/**
 * Derived stages. Nothing here is stored; everything is worked out from the
 * records, so a stage can never be typed in by hand.
 *
 *   Promised  a confirmed line in a deal
 *   Planned   something was made for it (a download that shows the sponsor)
 *   Posted    it went live: a checkable link is recorded
 *   Proven    a named person confirmed the link
 *
 * No link, no delivery: a post without a valid link is at most Planned.
 */

export type Stage = "promised" | "planned" | "posted" | "proven";
export const STAGES: Stage[] = ["promised", "planned", "posted", "proven"];
export const STAGE_NAMES: Record<Stage, string> = { promised: "Promised", planned: "Made", posted: "Posted", proven: "Checked" };

/** End of a calendar day, so "as of 15 Aug" includes everything recorded on 15 Aug. */
const endOf = (isoDate: string) => `${isoDate}T23:59:59.999Z`;

/** A link that still passes the platform check and fits the promise's channel. */
export function linkCounts(e: Evidence, d: Deliverable): boolean {
  const check = checkLink(e.url);
  return check.ok && check.platform === e.platform && platformFits(d.channel, e.platform);
}

export interface PlacementState {
  placement: Placement;
  stage: Exclude<Stage, "promised">;
  /** The link that gives the stage (confirmed if any, else the one waiting to be checked). */
  link: Evidence | null;
  /** Links a reviewer turned down. */
  rejected: Evidence[];
}

export function placementState(l: Ledger, p: Placement, asOf?: string): PlacementState {
  const d = l.deliverables.find((x) => x.id === p.deliverableId);
  const links = l.evidence.filter((e) => e.placementId === p.id && (!asOf || e.postedAt <= asOf) && (d ? linkCounts(e, d) : false));
  const confirmed = links.find((e) => e.review.status === "confirmed" && (!asOf || e.review.at <= endOf(asOf)));
  const pending = links.find((e) => e.review.status === "pending" || (e.review.status === "confirmed" && asOf && e.review.at > endOf(asOf)));
  const rejected = links.filter((e) => e.review.status === "rejected");
  if (confirmed) return { placement: p, stage: "proven", link: confirmed, rejected };
  if (pending) return { placement: p, stage: "posted", link: pending, rejected };
  return { placement: p, stage: "planned", link: null, rejected };
}

export interface DeliverableProgress {
  deliverable: Deliverable;
  /** Units the promise asks for: the quantity, or for "every one" promises the number made. */
  target: number;
  made: number;
  posted: number;
  proven: number;
  /** Units at each stage for the progress bar (they add up to at least the target). */
  bar: Record<Stage, number>;
  placements: PlacementState[];
}

export function deliverableProgress(l: Ledger, d: Deliverable, asOf?: string): DeliverableProgress {
  const placements = l.placements
    .filter((p) => p.deliverableId === d.id && (!asOf || p.createdAt <= endOf(asOf)))
    .map((p) => placementState(l, p, asOf))
    .sort((a, b) => a.placement.createdAt.localeCompare(b.placement.createdAt));
  const made = placements.length;
  const proven = placements.filter((s) => s.stage === "proven").length;
  const posted = placements.filter((s) => s.stage !== "planned").length;
  const target = d.quantity ?? made;
  const bar: Record<Stage, number> = {
    proven,
    posted: posted - proven,
    planned: made - posted,
    promised: Math.max(0, target - made),
  };
  return { deliverable: d, target, made, posted, proven, bar, placements };
}

/** The furthest stage every promised unit has reached. */
export function deliverableStage(p: DeliverableProgress): Stage {
  if (p.target === 0 || p.made < p.target) return p.made === 0 ? "promised" : "planned";
  const done = p.placements.slice(0, p.target);
  if (done.every((s) => s.stage === "proven")) return "proven";
  if (done.every((s) => s.stage !== "planned")) return "posted";
  return "planned";
}

/* ---------------- Who is covered, and by what ---------------- */

export function ancestors(l: Ledger, orgId: string): Organisation[] {
  const out: Organisation[] = [];
  let cur = l.organisations.find((o) => o.id === orgId);
  while (cur) {
    out.push(cur);
    cur = cur.parentId ? l.organisations.find((o) => o.id === cur!.parentId) : undefined;
  }
  return out;
}

/** Deals that cover a club on a date: its own, and any on the league it plays in. */
export function dealsCovering(l: Ledger, clubId: string, date: string): Deal[] {
  const orgIds = new Set(ancestors(l, clubId).map((o) => o.id));
  return l.deals.filter((d) => orgIds.has(d.orgId) && d.termStart <= date && date <= d.termEnd);
}

/** Promises a thing of this kind, made for this club on this date, counts towards. */
export function deliverablesFor(l: Ledger, clubId: string, date: string, kind: AssetKind): Deliverable[] {
  const deals = new Set(dealsCovering(l, clubId, date).map((d) => d.id));
  return l.deliverables.filter((d) => deals.has(d.dealId) && d.counts.includes(kind) && d.periodStart <= date && date <= d.periodEnd);
}

/** The sponsors a graphic should show: primary deals first, then partners, each once. */
export function sponsorsFor(l: Ledger, clubId: string, date: string, kind: AssetKind): { primary: string | null; partners: string[] } {
  const covering = new Set(deliverablesFor(l, clubId, date, kind).map((d) => d.dealId));
  const deals = l.deals.filter((d) => covering.has(d.id)).sort((a, b) => Number(b.primary) - Number(a.primary) || a.createdAt.localeCompare(b.createdAt));
  const order = [...new Set(deals.map((d) => d.sponsorId))];
  const primaryDeal = deals.find((d) => d.primary);
  const primary = primaryDeal ? primaryDeal.sponsorId : order[0] ?? null;
  return { primary, partners: order.filter((s) => s !== primary) };
}

/* ---------------- Work lists ---------------- */

export interface WaitingItem {
  /** One item per thing made (or per hand-logged post): one link serves all its promises. */
  key: string;
  assetId: string | null;
  label: string;
  madeAt: string;
  placements: Placement[];
}

export function waitingForLinks(l: Ledger): WaitingItem[] {
  const planned = l.placements.filter((p) => placementState(l, p).stage === "planned");
  const groups = new Map<string, WaitingItem>();
  for (const p of planned) {
    const key = p.assetId ?? p.id;
    const asset = p.assetId ? l.assets.find((a) => a.id === p.assetId) : null;
    const d = l.deliverables.find((x) => x.id === p.deliverableId);
    const item = groups.get(key) ?? {
      key,
      assetId: p.assetId,
      label: asset ? `${asset.label} (${asset.kind === "feed" ? "feed post" : asset.kind === "story" ? "story" : "caption"})` : p.note || d?.what || "Post",
      madeAt: p.createdAt,
      placements: [],
    };
    item.placements.push(p);
    groups.set(key, item);
  }
  return [...groups.values()].sort((a, b) => b.madeAt.localeCompare(a.madeAt));
}

/** Links waiting for a person to check them. */
export function linksToCheck(l: Ledger): Evidence[] {
  return l.evidence
    .filter((e) => {
      const p = l.placements.find((x) => x.id === e.placementId);
      const d = p && l.deliverables.find((x) => x.id === p.deliverableId);
      return e.review.status === "pending" && d && linkCounts(e, d);
    })
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
}
