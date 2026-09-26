import type { Channel } from "../ledger/links";
import type { AssetKind, Deal } from "../ledger/schema";
import type { Sport } from "./types";

/**
 * Sponsorship tiers, where each tier appears on each kind of graphic, and
 * the inventory clubs of each sport commonly sell.
 */

export const TIERS = ["title", "powered_by", "associate", "official_partner"] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_NAMES: Record<Tier, string> = {
  title: "Title sponsor",
  powered_by: "Powered by",
  associate: "Associate sponsor",
  official_partner: "Official partner",
};

/** A deal's tier. Deals from before tiers existed: the main sponsor is the title sponsor, the rest associates. */
export function dealTier(d: Pick<Deal, "tier" | "primary">): Tier {
  return d.tier ?? (d.primary ? "title" : "associate");
}

/**
 * Placement rules. "main": the strip's main line (with logo). "powered_by":
 * the strip's right-hand group, labelled POWERED BY. "partner": the
 * right-hand group, labelled PARTNERS. "none": not on this kind of thing.
 * Captions name "main" and "powered_by" sponsors only.
 */
export type Placement = "main" | "powered_by" | "partner" | "none";

export const PLACEMENT: Record<AssetKind, Record<Tier, Placement>> = {
  feed: { title: "main", powered_by: "powered_by", associate: "partner", official_partner: "none" },
  story: { title: "main", powered_by: "powered_by", associate: "partner", official_partner: "none" },
  caption: { title: "main", powered_by: "powered_by", associate: "none", official_partner: "none" },
  potm: { title: "main", powered_by: "none", associate: "none", official_partner: "none" },
  season: { title: "main", powered_by: "powered_by", associate: "partner", official_partner: "partner" },
};

export interface InventoryItem {
  id: string;
  name: string;
  /** How a promise for it is recorded. */
  channel: Channel;
  /** Graphics the app makes that count towards it, if any. */
  counts: AssetKind[];
  note: string;
}

/** What clubs of each sport commonly sell, beyond the social posts and graphics. */
export const INVENTORY: Record<Sport, InventoryItem[]> = {
  football: [
    { id: "pitchside_boards", name: "Pitchside boards", channel: "pitchside_board", counts: [], note: "A board on the pitch fence for the season. Logged by hand with a photo post." },
    { id: "shirt_sleeve", name: "Shirt sleeve", channel: "shirt_sleeve", counts: [], note: "A logo on the playing-shirt sleeve. Logged once, with a photo post." },
    { id: "player_of_match", name: "Player-of-the-match sponsor", channel: "player_of_match", counts: ["potm"], note: "Named on every player of the match card. The cards count automatically." },
  ],
  cricket: [
    { id: "boundary_boards", name: "Boundary boards", channel: "boundary_board", counts: [], note: "A board on the boundary rope for the season. Logged by hand with a photo post." },
    { id: "sight_screens", name: "Sight screens", channel: "sight_screen", counts: [], note: "A name on the sight screens. Logged once, with a photo post." },
    { id: "match_ball", name: "Match-ball sponsor", channel: "match_ball", counts: [], note: "Thanked in the caption of every match they sponsor the ball for. Logged by hand with the post's link." },
  ],
};
