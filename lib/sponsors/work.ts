import type { Evidence, Ledger, Placement } from "../ledger/schema";
import { linksToCheck, placementState, waitingForLinks } from "../ledger/status";
import type { Platform } from "../ledger/links";
import { placementLabel } from "./gaps";

/**
 * The two work lists on the Sponsors screen, derived from the season:
 * links waiting for a person to check them, and things made that have no
 * live link yet. One row per link or per thing made, however many promises
 * it counts towards.
 */

export interface CountsFor {
  sponsor: string;
  what: string;
}

export type LinkTarget = { assetId: string } | { placementId: string };

function countsFor(l: Ledger, placements: Placement[]): CountsFor[] {
  const out: CountsFor[] = [];
  for (const p of placements) {
    const d = l.deliverables.find((x) => x.id === p.deliverableId);
    const deal = d && l.deals.find((x) => x.id === d.dealId);
    const sponsor = deal && l.sponsors.find((s) => s.id === deal.sponsorId);
    if (d && sponsor && !out.some((c) => c.sponsor === sponsor.name && c.what === d.what)) out.push({ sponsor: sponsor.name, what: d.what });
  }
  return out;
}

function labelFor(l: Ledger, p: Placement): string {
  const asset = p.assetId ? l.assets.find((a) => a.id === p.assetId) : null;
  if (asset) return `${asset.label} · ${asset.kind === "feed" ? "feed post" : asset.kind === "story" ? "story" : "caption"}`;
  const d = l.deliverables.find((x) => x.id === p.deliverableId);
  return p.postRef ? placementLabel(l, p, d?.what || "Post") : p.note || d?.what || "Post";
}

export interface CheckItem {
  key: string;
  /** The first of the grouped rows; reviewing it reviews the group (reviewLink). */
  evidenceId: string;
  url: string;
  platform: Platform;
  postedAt: string;
  label: string;
  counts: CountsFor[];
}

export function checkList(l: Ledger): CheckItem[] {
  const groups = new Map<string, { first: Evidence; placements: Placement[] }>();
  for (const e of linksToCheck(l)) {
    const p = l.placements.find((x) => x.id === e.placementId);
    if (!p) continue;
    const key = `${e.url}|${p.assetId ?? (p.postRef ? `post:${p.postRef}` : p.id)}`;
    const g = groups.get(key) ?? { first: e, placements: [] };
    g.placements.push(p);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .map(([key, g]) => ({ key, evidenceId: g.first.id, url: g.first.url, platform: g.first.platform, postedAt: g.first.postedAt, label: labelFor(l, g.placements[0]), counts: countsFor(l, g.placements) }))
    .sort((a, b) => a.postedAt.localeCompare(b.postedAt) || a.key.localeCompare(b.key));
}

export interface WaitItem {
  key: string;
  target: LinkTarget;
  label: string;
  madeAt: string;
  counts: CountsFor[];
  /** A link for it was turned down, so it's waiting again. */
  turnedDown: boolean;
}

/** Things made with nothing live yet (a thing with one link but not another shows on its deal instead). */
export function waitingList(l: Ledger): WaitItem[] {
  return waitingForLinks(l)
    .filter((w) => !w.assetId || l.placements.filter((p) => p.assetId === w.assetId).every((p) => placementState(l, p).stage === "planned"))
    .map((w) => ({
      key: w.key,
      target: w.assetId ? { assetId: w.assetId } : { placementId: w.placements[0].id },
      label: labelFor(l, w.placements[0]),
      madeAt: w.madeAt,
      counts: countsFor(l, w.placements),
      turnedDown: w.placements.some((p) => placementState(l, p).rejected.length > 0),
    }));
}

/** Placements of a thing that still need a link, for recordLink. */
export function plannedIds(l: Ledger, target: LinkTarget): string[] {
  const ps = "assetId" in target ? l.placements.filter((p) => p.assetId === target.assetId) : l.placements.filter((p) => p.id === target.placementId);
  return ps.filter((p) => placementState(l, p).stage === "planned").map((p) => p.id);
}
