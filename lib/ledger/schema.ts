import { z } from "zod";
import { isValidIsoDate } from "../dates";
import { idPattern, type IdKind } from "./ids";
import { CHANNELS, PLATFORMS, checkLink } from "./links";
import { CricketDataSchema } from "../sport/cricket/model";
import { FootballDataSchema } from "../sport/football/model";
import { SPORTS } from "../sport/types";

/**
 * The season: the club's teams and results, and its record of sponsorship
 * (who was promised what, what was made, where it went live and who checked
 * it). One Zod schema per record is the single source for the TypeScript
 * types, IndexedDB and the season file.
 *
 * Nothing derived is stored: sponsorship stages (lib/ledger/status.ts) and
 * season stats (lib/season/) are worked out from these records.
 */

const id = (kind: IdKind) => z.string().regex(idPattern(kind), `Not a ${kind} id`);
const isoDate = z.string().refine(isValidIsoDate, "Not a real calendar date (YYYY-MM-DD)");
const isoDateTime = z.string().refine((s) => !Number.isNaN(Date.parse(s)) && /^\d{4}-\d{2}-\d{2}T/.test(s), "Not a timestamp");
const text = (max: number) => z.string().trim().min(1).max(max);

/** A junior team's consent, confirmed by a named person at the club. Without it, photos and individual stats stay hidden. */
export const ConsentSchema = z.object({
  photos: z.boolean(),
  individualStats: z.boolean(),
  by: text(80),
  at: isoDateTime,
});

export const OrganisationSchema = z
  .object({
    id: id("organisation"),
    kind: z.enum(["league", "club", "team"]),
    name: text(120),
    parentId: id("organisation").nullable(),
    /** Teams only: the sport this side plays. Set per team, never per match. */
    sport: z.enum(SPORTS).nullable().default(null),
    /** Teams only: a junior side. */
    youth: z.boolean().default(false),
    consent: ConsentSchema.nullable().default(null),
    /** Teams only: the day of the week the weekly pack runs (0 Sunday … 6 Saturday). Null: the sport's default. */
    weeklyDay: z.number().int().min(0).max(6).nullable().default(null),
    /** Clubs only: this club is the customer, so its own marks may be used (rights rules). */
    customer: z.boolean().default(false),
    /** Other names the results use for this club or team ("Riverside" for Riverside Athletic). */
    aliases: z.array(text(80)).max(10).default([]),
    /** Teams only: an age group like "U10" for junior sides. FA rules stop U7–U11 results and tables being published. */
    ageGroup: z.string().trim().regex(/^U\d{1,2}$/i, "Write an age group like U10").nullable().default(null),
    /** Clubs only: colours for season graphics. Null: the house colours. */
    colours: z.object({ primary: z.string().regex(/^#[0-9a-fA-F]{6}$/), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/) }).nullable().default(null),
  })
  .refine((o) => (o.kind === "league" ? o.parentId === null : o.parentId !== null), { message: "A league has no parent; a club belongs to a league and a team to a club.", path: ["parentId"] })
  .refine((o) => (o.kind === "team") === (o.sport !== null), { message: "Every team plays a sport; leagues and clubs don't have one.", path: ["sport"] });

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
  /** The sponsor's id in the club's own spreadsheet ("SP-HAL"), so a re-import updates rather than duplicates. */
  externalId: z.string().trim().max(40).nullable().default(null),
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
    /** Title, "powered by", associate or official partner (lib/sport/sponsorship.ts). Null: title if primary, else associate. */
    tier: z.enum(["title", "powered_by", "associate", "official_partner"]).nullable().default(null),
    contract: ContractSchema.nullable().default(null),
    result: ResultSchema.nullable().default(null),
    createdAt: isoDateTime,
  })
  .refine((d) => d.termStart <= d.termEnd, { message: "The deal ends before it starts.", path: ["termEnd"] });

/** Things the app makes: result graphics (feed, story), captions, player of the match cards and season cards. */
export const ASSET_KINDS = ["feed", "story", "caption", "potm", "season"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

/** How a promise is paced, for "due so far" and which matches are missing one. */
export const PACES = ["per_match", "per_home_match", "per_month", "per_season"] as const;
export type Pace = (typeof PACES)[number];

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
    /** The promise's id in the club's own spreadsheet ("D-01"). */
    externalId: z.string().trim().max(40).nullable().default(null),
    /** How it's paced: one per match, per home match, a share each month, or across the season. Null: not said. */
    pace: z.enum(PACES).nullable().default(null),
    /** What kind of post delivers it, in the club's words ("result graphic", "POTM card"). */
    assetType: z.string().trim().max(60).nullable().default(null),
  })
  .refine((d) => d.periodStart <= d.periodEnd, { message: "The period ends before it starts.", path: ["periodEnd"] });

export const AssetSchema = z.object({
  id: id("asset"),
  kind: z.enum(ASSET_KINDS),
  /** SHA-256 of the exact bytes downloaded (PNG, or the text file). */
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  style: z.enum(["classic", "scoreline", "text", "card"]),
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
  /** The match it was for, when that's known without an asset (a post imported from the club's spreadsheet). */
  matchDate: isoDate.nullable().default(null),
  /** The post's id in the club's spreadsheet ("P-019") and what kind of post it was. */
  postRef: z.string().trim().max(40).nullable().default(null),
  assetType: z.string().trim().max(60).nullable().default(null),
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

/* ---------------- Results ---------------- */

export const FootballPointsSchema = z.object({
  win: z.number().int().min(0).max(10),
  draw: z.number().int().min(0).max(10),
  loss: z.number().int().min(0).max(10),
});

/** Cricket points vary by league; the default is the Kent Cricket League's 2026 playing conditions. Bonus points aren't worked out. */
export const CricketPointsSchema = z.object({
  win: z.number().int().min(0).max(40),
  tie: z.number().int().min(0).max(40),
  draw: z.number().int().min(0).max(40),
  noResult: z.number().int().min(0).max(40),
  abandoned: z.number().int().min(0).max(40),
  loss: z.number().int().min(0).max(40),
  concededWin: z.number().int().min(0).max(40),
  concededLoss: z.number().int().min(0).max(40),
});

const CompetitionBase = {
  id: id("competition"),
  name: text(120),
  kind: z.enum(["league", "cup", "friendly"]),
  season: text(20),
  leagueId: id("organisation").nullable().default(null),
  youth: z.boolean().default(false),
  teams: z.array(text(80)).max(60).default([]),
  complete: z.object({ by: text(80), at: isoDateTime }).nullable().default(null),
};

/** A league, cup or friendlies. Points rules are set per competition. */
export const CompetitionSchema = z.discriminatedUnion("sport", [
  z.object({ ...CompetitionBase, sport: z.literal("cricket"), points: CricketPointsSchema }),
  z.object({
    id: id("competition"),
    sport: z.literal("football"),
    name: text(120),
    kind: z.enum(["league", "cup", "friendly"]),
    /** "2026/27" for football, "2026" for cricket. */
    season: text(20),
    /** The league organisation it belongs to, if any. */
    leagueId: id("organisation").nullable().default(null),
    points: FootballPointsSchema,
    /** A junior competition: FA youth rules separate teams level on points by a deciding match, not goal difference. */
    youth: z.boolean().default(false),
    /** Every team in it, as named in the results. */
    teams: z.array(text(80)).max(60).default([]),
    /** Someone confirmed these are every result in the competition (a league secretary's file). Only then is a table worked out. */
    complete: z.object({ by: text(80), at: isoDateTime }).nullable().default(null),
  }),
]);

export const SourceSchema = z.object({
  kind: z.enum(["sentence", "paste", "csv", "form", "play-cricket", "example"]),
  /** What it was read from: the line of text, the CSV row, or the provider's match id. */
  ref: z.string().max(2000),
  importedAt: isoDateTime,
});

/** Something the reader couldn't be sure of ("check") or couldn't find ("missing"). Shown at the review step. */
export const FlagSchema = z.object({
  field: z.string().max(60),
  level: z.enum(["check", "missing"]),
  message: text(300),
});

const MatchBase = z.object({
  id: id("match"),
  /** Our team; null for a match between two other clubs (a league secretary's file). */
  teamId: id("organisation").nullable(),
  competitionId: id("competition").nullable().default(null),
  date: isoDate,
  home: text(80),
  away: text(80),
  /** Which side we were; null when it's two other clubs. */
  ourSide: z.enum(["home", "away"]).nullable(),
  venue: z.string().trim().max(120).default(""),
  playerOfMatch: z.string().trim().max(80).nullable().default(null),
  source: SourceSchema,
  flags: z.array(FlagSchema).max(40).default([]),
  /** The review step: a named person confirmed this result. Only reviewed results count or appear in a pack. */
  reviewed: z.object({ by: text(80), at: isoDateTime }).nullable().default(null),
  createdAt: isoDateTime,
});

export const MatchSchema = z
  .discriminatedUnion("sport", [MatchBase.extend({ sport: z.literal("football"), football: FootballDataSchema }), MatchBase.extend({ sport: z.literal("cricket"), cricket: CricketDataSchema })])
  .refine((m) => (m.teamId === null) === (m.ourSide === null), { message: "Our side is set exactly when the match is one of our team's.", path: ["ourSide"] });

/** Optional facts about a player the results can't know, entered by the club. */
export const PlayerSchema = z.object({
  id: id("player"),
  teamId: id("organisation"),
  name: text(80),
  aliases: z.array(text(80)).max(10).default([]),
  /** Goals for the club before the first match recorded here, if the club knows. Unknown: no "first goal for the club" milestone. */
  goalsBefore: z.number().int().min(0).max(2000).nullable().default(null),
  /** An id at a results provider (Play-Cricket's player id), if the results came from there. */
  externalId: z.string().max(40).nullable().default(null),
});

export const SettingsSchema = z.object({
  /** The person confirming links on this device. */
  reviewerName: z.string().trim().max(80).default(""),
  /** The club this device makes posts for. */
  clubId: id("organisation").nullable().default(null),
  /** True when the season is the built-in fictional demo. */
  demo: z.boolean().default(false),
  /** The team the Season area is showing. */
  teamId: id("organisation").nullable().default(null),
  /**
   * A fan-made demo (a real club's results with fictional sponsors): this line
   * is shown in the app and on every export while the data is loaded.
   */
  fanMade: z.string().trim().max(200).nullable().default(null),
});

export const LEDGER_VERSION = 2;

export const LedgerSchema = z.object({
  version: z.literal(LEDGER_VERSION),
  organisations: z.array(OrganisationSchema),
  sponsors: z.array(SponsorSchema),
  deals: z.array(DealSchema),
  deliverables: z.array(DeliverableSchema),
  assets: z.array(AssetSchema),
  placements: z.array(PlacementSchema),
  evidence: z.array(EvidenceSchema),
  competitions: z.array(CompetitionSchema),
  matches: z.array(MatchSchema),
  players: z.array(PlayerSchema),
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
export type Competition = z.infer<typeof CompetitionSchema>;
export type Match = z.infer<typeof MatchSchema>;
export type FootballMatch = Extract<Match, { sport: "football" }>;
export type CricketMatch = Extract<Match, { sport: "cricket" }>;
export type Player = z.infer<typeof PlayerSchema>;
export type Flag = z.infer<typeof FlagSchema>;
export type MatchSource = z.infer<typeof SourceSchema>;
export type Ledger = z.infer<typeof LedgerSchema>;
export type LedgerInput = z.input<typeof LedgerSchema>;

export function emptyLedger(): Ledger {
  return { version: LEDGER_VERSION, organisations: [], sponsors: [], deals: [], deliverables: [], assets: [], placements: [], evidence: [], competitions: [], matches: [], players: [], settings: { reviewerName: "", clubId: null, demo: false, teamId: null, fanMade: null } };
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
  const all = [...l.organisations, ...l.sponsors, ...l.deals, ...l.deliverables, ...l.assets, ...l.placements, ...l.evidence, ...l.competitions, ...l.matches, ...l.players];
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
  const competitions = ids(l.competitions);
  for (const c of l.competitions) if (c.leagueId && byId.get(c.leagueId)?.kind !== "league") problems.push(`${c.name} belongs to a league that isn't in the season.`);
  for (const m of l.matches) {
    const team = m.teamId ? byId.get(m.teamId) : null;
    if (m.teamId && team?.kind !== "team") problems.push(`A result on ${m.date} belongs to a team that isn't in the season.`);
    else if (team && team.sport !== m.sport) problems.push(`A ${m.sport} result on ${m.date} is filed under ${team.name}, which plays ${team.sport}.`);
    if (m.competitionId && !competitions.has(m.competitionId)) problems.push(`A result on ${m.date} is in a competition that isn't in the season.`);
  }
  for (const p of l.players) if (byId.get(p.teamId)?.kind !== "team") problems.push(`${p.name} belongs to a team that isn't in the season.`);
  if (l.settings.teamId && byId.get(l.settings.teamId)?.kind !== "team") problems.push("The team being shown isn't in the season.");
  return problems;
}
