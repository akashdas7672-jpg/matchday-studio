import type { Deliverable, Ledger, Match, Pace } from "../ledger/schema";
import { deliverableProgress } from "../ledger/status";
import { adapterFor } from "../sport/registry";
import { dayMonth, dayMonthYear } from "./format";
import type { Placement } from "../ledger/schema";

/**
 * How a paced promise is going: what's due so far, and for a promise made
 * per match, which matches have no post that counts. A post counts toward a
 * promise only if it was recorded against it (a spreadsheet's
 * deliverables_covered, or a download showing the sponsor); a post for the
 * same match that doesn't count is named, with the club's note, so a gap
 * like "posted without the logo" is visible rather than silently missing.
 * Nothing here is stored.
 */

export interface Gap {
  date: string;
  /** "Brighton & Hove Albion 3–0 Arsenal" */
  match: string;
  /** Why nothing counts: a post for the match that doesn't cover this promise, or null (nothing posted for it). */
  why: string | null;
}

export interface Pacing {
  pace: Pace;
  /** Units due by the as-of date; null for a promise due by the end of the season. */
  due: number | null;
  /** Posts that count (live), and of those, checked. */
  posted: number;
  checked: number;
  /** Live but not yet checked by a named person. */
  waiting: number;
  words: string;
  gaps: Gap[];
}

const PACE_WORDS: Record<Pace, string> = { per_match: "one per match", per_home_match: "one per home match", per_month: "spread over the months", per_season: "across the season" };

/** Months from the first of start's month to the first of end's month, inclusive of both. */
const monthsBetween = (start: string, end: string) => (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(end.slice(5, 7)) - Number(start.slice(5, 7)) + 1;

function scoreLine(m: Match): string {
  const score = adapterFor(m.sport).scoreText(m);
  return score ? `${m.home} ${score} ${m.away}` : `${m.home} v ${m.away}`;
}

/** The deal's club's matches in the promise's period, up to the date, that had a result (a postponement needs no post). */
function matchesFor(l: Ledger, d: Deliverable, asOf: string): Match[] {
  const deal = l.deals.find((x) => x.id === d.dealId);
  const org = deal && l.organisations.find((o) => o.id === deal.orgId);
  if (!org || org.kind !== "club") return [];
  const teams = new Set(l.organisations.filter((o) => o.kind === "team" && o.parentId === org.id).map((o) => o.id));
  const to = d.periodEnd < asOf ? d.periodEnd : asOf;
  return l.matches
    .filter((m) => m.teamId && teams.has(m.teamId) && m.reviewed && m.ourSide && m.date >= d.periodStart && m.date <= to && adapterFor(m.sport).hasResultGraphic(m))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function pacing(l: Ledger, d: Deliverable, asOf: string): Pacing | null {
  if (!d.pace) return null;
  const p = deliverableProgress(l, d, asOf);
  const live = p.placements.filter((s) => s.stage !== "planned");
  const matchOf = (placementId: string) => {
    const pl = l.placements.find((x) => x.id === placementId);
    return pl?.matchDate ?? (pl?.assetId ? (l.assets.find((a) => a.id === pl.assetId)?.matchDate ?? null) : null);
  };
  let due: number | null = null;
  const gaps: Gap[] = [];
  if (d.pace === "per_match" || d.pace === "per_home_match") {
    const ms = matchesFor(l, d, asOf).filter((m) => d.pace === "per_match" || m.ourSide === "home");
    due = ms.length;
    const covered = new Set(live.map((s) => matchOf(s.placement.id)).filter(Boolean));
    const deal = l.deals.find((x) => x.id === d.dealId);
    const sameDeal = new Set(l.deliverables.filter((x) => x.dealId === deal?.id && x.id !== d.id).map((x) => x.id));
    for (const m of ms) {
      if (covered.has(m.date)) continue;
      // A post for this match on the same deal that wasn't recorded against this promise: say what it was.
      const onMatch = l.placements.filter((x) => sameDeal.has(x.deliverableId) && x.matchDate === m.date && x.postRef);
      const sameKind = (x: (typeof onMatch)[number]) => !d.assetType || !x.assetType || x.assetType.toLowerCase() === d.assetType.toLowerCase();
      const other = onMatch.find(sameKind) ?? onMatch.find((x) => x.note);
      const why = other ? `${other.postRef} (${other.assetType ?? "post"}) was posted but doesn't count toward this${other.note ? `: ${other.note}` : ""}` : null;
      gaps.push({ date: m.date, match: scoreLine(m), why });
    }
  } else if (d.pace === "per_month" && d.quantity !== null) {
    // Months finished before the as-of date's month, at the promised rate.
    const months = monthsBetween(d.periodStart, d.periodEnd);
    const done = Math.max(0, Math.min(months, monthsBetween(d.periodStart, asOf) - 1));
    due = Math.floor((d.quantity / months) * done);
  }
  const posted = live.length;
  const checked = live.filter((s) => s.stage === "proven").length;
  const waiting = posted - checked;
  const status = due === null ? `due by ${dayMonthYear(d.periodEnd)}` : posted >= due ? "on track" : `${due - posted} behind`;
  const words = due === null ? `${posted} posted, ${status}` : `${due} due so far (${PACE_WORDS[d.pace]}), ${posted} posted, ${checked} checked: ${status}`;
  return { pace: d.pace, due, posted, checked, waiting, words, gaps };
}

/** Every gap across a sponsor's promises, for the sponsors screen. */
export function gapsFor(l: Ledger, asOf: string): Array<{ dealId: string; deliverable: Deliverable; gap: Gap }> {
  return l.deliverables.flatMap((d) => (pacing(l, d, asOf)?.gaps ?? []).map((gap) => ({ dealId: d.dealId, deliverable: d, gap })));
}

export const gapWords = (g: Gap) => `${g.match}, ${dayMonth(g.date)}: ${g.why ?? "nothing posted for it"}`;

/** How a post is named on screen and in reports: the file made, or for an imported post its id, kind and match. */
export function placementLabel(l: Ledger, p: Placement, fallback: string): string {
  const asset = p.assetId ? l.assets.find((a) => a.id === p.assetId) : null;
  if (asset) return `${asset.label} (${asset.kind === "feed" ? "feed post" : asset.kind === "story" ? "story" : asset.kind === "potm" ? "player of the match card" : asset.kind === "season" ? "season card" : "caption"})`;
  if (p.postRef) {
    const m = p.matchDate ? l.matches.find((x) => x.date === p.matchDate && x.ourSide) : null;
    return [p.postRef, p.assetType, m ? scoreLine(m) : null].filter(Boolean).join(" · ") + (p.note ? ` (${p.note})` : "");
  }
  return p.note || fallback;
}
