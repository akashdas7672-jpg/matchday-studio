import type { Deal, Ledger, Sponsor } from "../ledger/schema";
import { dealsCovering } from "../ledger/status";
import { PLACEMENT, dealTier } from "../sport/sponsorship";
import type { AssetKind } from "../ledger/schema";

/**
 * Who appears on a pack graphic, from the deals covering the club (or its
 * league) on the date, by each deal's tier and the placement rules. The
 * player-of-the-match sponsor is whoever has a player-of-the-match promise,
 * and the match-ball sponsor (cricket) whoever has a match-ball promise; a
 * match-ball sponsor is thanked in the caption.
 */

export interface PackSponsors {
  main: Sponsor | null;
  poweredBy: Sponsor | null;
  partners: Sponsor[];
  potm: Sponsor | null;
  matchBall: Sponsor | null;
}

const order = (a: Deal, b: Deal) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

export function packSponsors(l: Ledger, clubId: string, date: string, kind: AssetKind): PackSponsors {
  const deals = dealsCovering(l, clubId, date).sort(order);
  const sponsor = (d: Deal) => l.sponsors.find((s) => s.id === d.sponsorId) ?? null;
  const at = (p: string) => deals.filter((d) => PLACEMENT[kind][dealTier(d)] === p).map(sponsor).filter((s): s is Sponsor => Boolean(s));
  const main = at("main")[0] ?? null;
  const poweredBy = at("powered_by")[0] ?? null;
  const partners = at("partner").filter((s) => s.id !== main?.id && s.id !== poweredBy?.id);
  const promised = (channel: string) => deals.find((d) => l.deliverables.some((x) => x.dealId === d.id && x.channel === channel && x.periodStart <= date && date <= x.periodEnd));
  const potmDeal = promised("player_of_match");
  const ballDeal = promised("match_ball");
  return { main, poweredBy, partners: [...new Map(partners.map((p) => [p.id, p])).values()], potm: potmDeal ? sponsor(potmDeal) : null, matchBall: ballDeal ? sponsor(ballDeal) : null };
}

/** Everyone on it, for the "what sponsors received" tally. */
export function sponsorIdsOn(s: PackSponsors, kind: AssetKind): string[] {
  return [...new Set([s.main, s.poweredBy, ...s.partners, kind === "potm" ? s.potm : null].filter((x): x is Sponsor => Boolean(x)).map((x) => x.id))];
}
