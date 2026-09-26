import { z } from "zod";
import { isValidIsoDate } from "../dates";
import { idPattern, type IdKind } from "./ids";
import { CHANNELS, PLATFORMS, checkLink } from "./links";

/**
 * The season's record of sponsorship: who was promised what, what was made,
 * where it went live and who checked it. One Zod schema per record is the
 * single source for the TypeScript types, IndexedDB and the season file.
 *
 * Stages (Promised, Planned, Posted, Proven) are never stored: they are
 * derived in lib/ledger/status.ts from these records.
 */

const id = (kind: IdKind) => z.string().regex(idPattern(kind), `Not a ${kind} id`);
const isoDate = z.string().refine(isValidIsoDate, "Not a real calendar date (YYYY-MM-DD)");
const isoDateTime = z.string().refine((s) => !Number.isNaN(Date.parse(s)) && /^\d{4}-\d{2}-\d{2}T/.test(s), "Not a timestamp");
const text = (max: number) => z.string().trim().min(1).max(max);

export const OrganisationSchema = z
  .object({
    id: id("organisation"),
    kind: z.enum(["league", "club", "team"]),
    name: text(120),
    parentId: id("organisation").nullable(),
  })
  .refine((o) => (o.kind === "league" ? o.parentId === null : o.parentId !== null), { message: "A league has no parent; a club belongs to a league and a team to a club.", path: ["parentId"] });

/** Logos are brand assets the club was given, so they are kept with the season (images only, 400 KB max). */
export const LogoSchema = z.object({
  dataUrl: z.string().regex(/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/, "Logos must be PNG, JPEG, WebP or SVG images").max(560_000, "Logos must be 400 KB or smaller"),
  alt: text(120),
});

export const SponsorSchema = z.object({
  id: id("sponsor"),
  name: text(80),
  /** Wording the contract requires on graphics, if any. */
  wording: z.string().trim().max(200).default(""),
  logo: LogoSchema.nullable().default(null),
});

export const ContractSchema = z.object({
  name: text(200),
  text: z.string().min(1).max(200_000),
  /** SHA-256 of the text, so a report can say exactly which contract it was measured against. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

export const ResultSchema = z.object({
  /** e.g. "Discount code BRAMLEY10 redemptions" */
  label: text(120),
  value: z.number().finite().nonnegative(),
  unit: text(40),
  source: text(200),
  recordedAt: isoDate,
});

export const DealSchema = z
  .object({
    id: id("deal"),
    sponsorId: id("sponsor"),
    /** A club, or a whole league so a competition sponsor covers every club in it. */
    orgId: id("organisation"),
    title: text(120),
    termStart: isoDate,
    termEnd: isoDate,
    /** Optional: what the deal is worth, in pence. */
    valuePence: z.number().int().nonnegative().nullable().default(null),
    /** The primary sponsor leads on graphics; others appear as partners. */
    primary: z.boolean().default(false),
    contract: ContractSchema.nullable().default(null),
    result: ResultSchema.nullable().default(null),
    createdAt: isoDateTime,
  })
  .refine((d) => d.termStart <= d.termEnd, { message: "The deal ends before it starts.", path: ["termEnd"] });

export const ASSET_KINDS = ["feed", "story", "caption"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const DeliverableSchema = z
  .object({
    id: id("deliverable"),
    dealId: id("deal"),
    what: text(200),
    channel: z.enum(CHANNELS),
    /** How many were promised; null means "every one" in the period (e.g. logo on all matchday graphics). */
    quantity: z.number().int().positive().max(10_000).nullable(),
    unit: text(40),
    periodStart: isoDate,
    periodEnd: isoDate,
    /** Where it is in the contract, and the words that promise it, copied exactly. */
    clause: z.object({ ref: z.string().trim().max(60), quote: text(1000) }),
    /** Which things the app makes count towards it. Empty: only posts logged by hand count. */
    counts: z.array(z.enum(ASSET_KINDS)).default([]),
    /** A person confirmed this line against the contract before it entered the season. */
    confirmedBy: text(80),
    confirmedAt: isoDateTime,
  })
  .refine((d) => d.periodStart <= d.periodEnd, { message: "The period ends before it starts.", path: ["periodEnd"] });

export const AssetSchema = z.object({
  id: id("asset"),
  kind: z.enum(ASSET_KINDS),
  /** SHA-256 of the exact bytes downloaded (PNG, or the text file). */
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  style: z.enum(["classic", "scoreline", "text"]),
  clubId: id("organisation"),
  matchDate: isoDate,
  /** e.g. "Riverside Athletic 2–1 Harbourside Rovers" */
  label: text(200),
  sponsorIds: z.array(id("sponsor")),
  createdAt: isoDateTime,
});

export const PlacementSchema = z.object({
  id: id("placement"),
  /** The thing made; null when a delivery the app did not make is logged by hand (an LED board photo post, say). */
  assetId: id("asset").nullable(),
  deliverableId: id("deliverable"),
  createdAt: isoDateTime,
  note: z.string().trim().max(200).default(""),
});

export const ReviewSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending") }),
  z.object({ status: z.literal("confirmed"), by: text(80), at: isoDateTime, note: z.string().max(300).default("") }),
  z.object({ status: z.literal("rejected"), by: text(80), at: isoDateTime, note: z.string().max(300).default("") }),
]);

/** No link, no evidence: a live link that passes the platform check is required. Photos never enter the season. */
export const EvidenceSchema = z
  .object({
    id: id("evidence"),
    placementId: id("placement"),
    url: z.string().max(2000).refine((u) => checkLink(u).ok, "Not a link to a single live post"),
    platform: z.enum(PLATFORMS),
    /** When it went live, as the club recorded it. */
    postedAt: isoDate,
    recordedAt: isoDateTime,
    review: ReviewSchema,
  })
  .refine((e) => { const c = checkLink(e.url); return c.ok && c.platform === e.platform; }, { message: "The platform doesn't match the link.", path: ["platform"] });

export const SettingsSchema = z.object({
  /** The person confirming links on this device. */
  reviewerName: z.string().trim().max(80).default(""),
  /** The club this device makes posts for. */
  clubId: id("organisation").nullable().default(null),
  /** True when the season is the built-in fictional demo. */
  demo: z.boolean().default(false),
});

export const LEDGER_VERSION = 1;

export const LedgerSchema = z.object({
  version: z.literal(LEDGER_VERSION),
  organisations: z.array(OrganisationSchema),
  sponsors: z.array(SponsorSchema),
  deals: z.array(DealSchema),
  deliverables: z.array(DeliverableSchema),
  assets: z.array(AssetSchema),
  placements: z.array(PlacementSchema),
  evidence: z.array(EvidenceSchema),
  settings: SettingsSchema,
});

export type Organisation = z.infer<typeof OrganisationSchema>;
export type Sponsor = z.infer<typeof SponsorSchema>;
export type Deal = z.infer<typeof DealSchema>;
export type Deliverable = z.infer<typeof DeliverableSchema>;
export type Asset = z.infer<typeof AssetSchema>;
export type Placement = z.infer<typeof PlacementSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type Review = z.infer<typeof ReviewSchema>;
export type Ledger = z.infer<typeof LedgerSchema>;
export type LedgerInput = z.input<typeof LedgerSchema>;

export function emptyLedger(): Ledger {
  return { version: LEDGER_VERSION, organisations: [], sponsors: [], deals: [], deliverables: [], assets: [], placements: [], evidence: [], settings: { reviewerName: "", clubId: null, demo: false } };
}

/**
 * Checks the records point at each other correctly (Zod checks each record alone).
 * Returns plain-English problems; an empty list means the season hangs together.
 */
export function integrityProblems(l: Ledger): string[] {
  const problems: string[] = [];
  const ids = (xs: Array<{ id: string }>) => new Set(xs.map((x) => x.id));
  const orgs = ids(l.organisations);
  const sponsors = ids(l.sponsors);
  const deals = ids(l.deals);
  const deliverables = ids(l.deliverables);
  const assets = ids(l.assets);
  const placements = ids(l.placements);
  const all = [...l.organisations, ...l.sponsors, ...l.deals, ...l.deliverables, ...l.assets, ...l.placements, ...l.evidence];
  if (new Set(all.map((x) => x.id)).size !== all.length) problems.push("Two records share an id.");
  const byId = new Map(l.organisations.map((o) => [o.id, o]));
  for (const o of l.organisations) {
    if (o.parentId && !orgs.has(o.parentId)) problems.push(`${o.name} belongs to an organisation that isn't in the season.`);
    const parent = o.parentId ? byId.get(o.parentId) : null;
    if (parent && !((o.kind === "club" && parent.kind === "league") || (o.kind === "team" && parent.kind === "club"))) problems.push(`${o.name} is a ${o.kind} under a ${parent.kind}.`);
  }
  for (const d of l.deals) {
    if (!sponsors.has(d.sponsorId)) problems.push(`Deal "${d.title}" names a sponsor that isn't in the season.`);
    const org = byId.get(d.orgId);
    if (!org) problems.push(`Deal "${d.title}" belongs to an organisation that isn't in the season.`);
    else if (org.kind === "team") problems.push(`Deal "${d.title}" belongs to a team; deals belong to a club or a league.`);
  }
  for (const d of l.deliverables) if (!deals.has(d.dealId)) problems.push(`Promise "${d.what}" belongs to a deal that isn't in the season.`);
  for (const a of l.assets) {
    if (!orgs.has(a.clubId)) problems.push(`A ${a.kind} was made for a club that isn't in the season.`);
    for (const s of a.sponsorIds) if (!sponsors.has(s)) problems.push(`A ${a.kind} shows a sponsor that isn't in the season.`);
  }
  for (const p of l.placements) {
    if (!deliverables.has(p.deliverableId)) problems.push("A post counts towards a promise that isn't in the season.");
    if (p.assetId && !assets.has(p.assetId)) problems.push("A post points at a graphic that isn't in the season.");
  }
  for (const e of l.evidence) if (!placements.has(e.placementId)) problems.push("A live link belongs to a post that isn't in the season.");
  return problems;
}
