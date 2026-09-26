import { isValidIsoDate } from "../dates";
import type { AssetKind, Ledger, Organisation, Sponsor } from "../ledger/schema";
import { sponsorsFor } from "../ledger/status";

/**
 * Which of the season's sponsors go on a graphic. The strip's text line is
 * still the match form's sponsor (so a graphic with one text sponsor is
 * unchanged); partners are every other sponsor whose active deal covers this
 * club, this date and this kind of graphic, including league-wide deals.
 * Nothing here applies unless the graphic is for the season's own club.
 */

export interface MatchFacts {
  clubName: string;
  matchDate: string;
  sponsorName: string;
}

export interface GraphicSponsors {
  clubId: string | null;
  /** The season sponsor named in the strip's text, if it is one. */
  primary: Sponsor | null;
  partners: Sponsor[];
  /** Everyone shown who is in the season, for the record of the download. */
  sponsorIds: string[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The season's club, if the graphic is for it. */
export function seasonClubFor(l: Ledger, clubName: string): Organisation | null {
  if (!clubName.trim()) return null;
  const club = l.organisations.find((o) => o.id === l.settings.clubId);
  if (club && same(club.name, clubName)) return club;
  return l.organisations.find((o) => o.kind === "club" && same(o.name, clubName)) ?? null;
}

export function sponsorsOnGraphic(l: Ledger, facts: MatchFacts, kind: AssetKind): GraphicSponsors {
  const none: GraphicSponsors = { clubId: null, primary: null, partners: [], sponsorIds: [] };
  const club = seasonClubFor(l, facts.clubName);
  if (!club || !isValidIsoDate(facts.matchDate)) return none;
  const covering = sponsorsFor(l, club.id, facts.matchDate, kind);
  const ids = [covering.primary, ...covering.partners].filter((x): x is string => Boolean(x));
  const byId = (id: string) => l.sponsors.find((s) => s.id === id) ?? null;
  const named = facts.sponsorName.trim() ? l.sponsors.find((s) => same(s.name, facts.sponsorName)) ?? null : null;
  const partners = ids.filter((id) => id !== named?.id).map(byId).filter((s): s is Sponsor => Boolean(s));
  return { clubId: club.id, primary: named, partners, sponsorIds: [...(named ? [named.id] : []), ...partners.map((p) => p.id)] };
}

/**
 * The main sponsor to fill in when the match form has none: the primary deal
 * covering this club and date on feed posts. The person can still change it.
 */
export function suggestedSponsor(l: Ledger, facts: Omit<MatchFacts, "sponsorName">): { name: string; wording: string } | null {
  const club = seasonClubFor(l, facts.clubName);
  if (!club || !isValidIsoDate(facts.matchDate)) return null;
  const { primary } = sponsorsFor(l, club.id, facts.matchDate, "feed");
  const s = primary ? l.sponsors.find((x) => x.id === primary) : null;
  return s ? { name: s.name.slice(0, 60), wording: s.wording } : null;
}

/** "Riverside Athletic 2–1 Harbourside Rovers" (home side first), for the season's record. */
export function assetLabel(b: { clubName: string; opponent: string; clubScore: number; opponentScore: number; homeAway: "home" | "away" }): string {
  const club = b.clubName.trim() || "Club";
  const opp = b.opponent.trim() || "Opponent";
  return b.homeAway === "away" ? `${opp} ${b.opponentScore}–${b.clubScore} ${club}` : `${club} ${b.clubScore}–${b.opponentScore} ${opp}`;
}
