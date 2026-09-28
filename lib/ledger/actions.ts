import { newId, type RandomBytes } from "./ids";
import { CHANNEL_NAMES, checkLink, platformFits, PLATFORM_NAMES } from "./links";
import type { Asset, AssetKind, Deal, Deliverable, Evidence, Ledger, Placement } from "./schema";
import { DealSchema, LogoSchema, OrganisationSchema, ResultSchema, type Organisation } from "./schema";
import { fanMadeNotice, noticeFromText, professionalClub } from "../sport/rights";
import type { z } from "zod";
import { deliverablesFor, placementState } from "./status";

/**
 * Everything that changes the season, as pure functions: each returns a new
 * season and never edits the one it was given. Stages are not set here; they
 * follow from the records (lib/ledger/status.ts).
 */

export interface Clock {
  /** ISO timestamp for "now". */
  now: () => string;
  random?: RandomBytes;
}

export const systemClock: Clock = { now: () => new Date().toISOString() };

const idAt = (kind: Parameters<typeof newId>[0], clock: Clock) => newId(kind, Date.parse(clock.now()), clock.random);

export type Result<T> = { ok: true; ledger: Ledger; value: T } | { ok: false; error: string };

/* ---------------- Deals and promises ---------------- */

export type NewDealRecord = Omit<z.input<typeof DealSchema>, "id" | "createdAt">;

export function addDeal(l: Ledger, deal: NewDealRecord, clock: Clock = systemClock): Result<Deal> {
  if (!l.sponsors.some((s) => s.id === deal.sponsorId)) return { ok: false, error: "Add the sponsor first." };
  const org = l.organisations.find((o) => o.id === deal.orgId);
  if (!org || org.kind === "team") return { ok: false, error: "A deal belongs to a club or a whole league." };
  const created: Deal = { ...deal, valuePence: deal.valuePence ?? null, primary: deal.primary ?? false, tier: deal.tier ?? null, contract: deal.contract ?? null, result: deal.result ?? null, id: idAt("deal", clock), createdAt: clock.now() };
  return { ok: true, ledger: { ...l, deals: [...l.deals, created] }, value: created };
}

/** A line of the contract a person has confirmed. Unconfirmed suggestions never reach the season. */
export type ConfirmedLine = Omit<Deliverable, "id" | "dealId" | "confirmedAt" | "externalId" | "pace" | "assetType"> & Partial<Pick<Deliverable, "externalId" | "pace" | "assetType">>;

export function confirmDeliverables(l: Ledger, dealId: string, lines: ConfirmedLine[], clock: Clock = systemClock): Result<Deliverable[]> {
  const deal = l.deals.find((d) => d.id === dealId);
  if (!deal) return { ok: false, error: "That deal isn't in the season." };
  if (lines.some((x) => !x.confirmedBy.trim())) return { ok: false, error: "Each promise needs the name of the person who confirmed it." };
  if (deal.contract) {
    const contract = deal.contract.text.replace(/\s+/g, " ");
    const missing = lines.find((x) => !contract.includes(x.clause.quote.replace(/\s+/g, " ").trim()));
    if (missing) return { ok: false, error: `"${missing.what}" quotes words that aren't in the contract.` };
  }
  const created: Deliverable[] = lines.map((x) => ({ ...x, externalId: x.externalId ?? null, pace: x.pace ?? null, assetType: x.assetType ?? null, id: idAt("deliverable", clock), dealId, confirmedAt: clock.now() }));
  return { ok: true, ledger: { ...l, deliverables: [...l.deliverables, ...created] }, value: created };
}

/* ---------------- Made: every download ---------------- */

export interface MadeThing {
  kind: AssetKind;
  contentHash: string;
  style: Asset["style"];
  clubId: string;
  matchDate: string;
  label: string;
  sponsorIds: string[];
}

/**
 * Records a download and the promises it counts towards (Planned). Only
 * promises of the sponsors actually shown on it count. Downloading the same
 * bytes again adds nothing.
 */
export function recordDownload(l: Ledger, made: MadeThing, clock: Clock = systemClock): Result<{ asset: Asset; placements: Placement[] }> {
  const existing = l.assets.find((a) => a.contentHash === made.contentHash && a.kind === made.kind);
  if (existing) return { ok: true, ledger: l, value: { asset: existing, placements: l.placements.filter((p) => p.assetId === existing.id) } };
  const asset: Asset = { ...made, id: idAt("asset", clock), createdAt: clock.now() };
  const shown = new Set(made.sponsorIds);
  const dealSponsor = new Map(l.deals.map((d) => [d.id, d.sponsorId]));
  const placements: Placement[] = deliverablesFor(l, made.clubId, made.matchDate, made.kind)
    .filter((d) => shown.has(dealSponsor.get(d.dealId) ?? ""))
    .map((d) => ({ id: idAt("placement", clock), assetId: asset.id, deliverableId: d.id, createdAt: clock.now(), note: "", matchDate: null, postRef: null, assetType: null }));
  return { ok: true, ledger: { ...l, assets: [...l.assets, asset], placements: [...l.placements, ...placements] }, value: { asset, placements } };
}

/** A delivery the app didn't make (an LED board, a programme advert), logged by hand. It still needs a link to count. */
export function logByHand(l: Ledger, deliverableId: string, note: string, clock: Clock = systemClock): Result<Placement> {
  if (!l.deliverables.some((d) => d.id === deliverableId)) return { ok: false, error: "That promise isn't in the season." };
  const placement: Placement = { id: idAt("placement", clock), assetId: null, deliverableId, createdAt: clock.now(), note: note.trim().slice(0, 200), matchDate: null, postRef: null, assetType: null };
  return { ok: true, ledger: { ...l, placements: [...l.placements, placement] }, value: placement };
}

/* ---------------- Posted: a live link ---------------- */

/**
 * Records the live link for something made. One link serves every promise
 * the thing counts towards, as long as the platform can prove that promise
 * (an Instagram link can't prove a Facebook promise). No link, no delivery.
 */
export function recordLink(l: Ledger, placementIds: string[], rawUrl: string, postedAt: string, clock: Clock = systemClock): Result<{ created: Evidence[]; skipped: string[] }> {
  const check = checkLink(rawUrl);
  if (!check.ok) return { ok: false, error: check.reason };
  const created: Evidence[] = [];
  const skipped: string[] = [];
  for (const pid of placementIds) {
    const p = l.placements.find((x) => x.id === pid);
    const d = p && l.deliverables.find((x) => x.id === p.deliverableId);
    if (!p || !d) continue;
    if (!platformFits(d.channel, check.platform)) {
      skipped.push(`${d.what}: needs a ${CHANNEL_NAMES[d.channel]} link, not ${PLATFORM_NAMES[check.platform]}.`);
      continue;
    }
    if (placementState(l, p).stage !== "planned") continue; // already has a live link
    created.push({ id: idAt("evidence", clock), placementId: p.id, url: check.url, platform: check.platform, postedAt, recordedAt: clock.now(), review: { status: "pending" } });
  }
  if (created.length === 0) return { ok: false, error: skipped[0] ?? "Nothing here is waiting for a link." };
  return { ok: true, ledger: { ...l, evidence: [...l.evidence, ...created] }, value: { created, skipped } };
}

/* ---------------- Proven: a named person checked it ---------------- */

/** The thing a link is for: the file made, or one imported post (which may count toward several promises). */
export function thingOf(l: Ledger, e: Evidence): string {
  const p = l.placements.find((x) => x.id === e.placementId);
  return p?.assetId ?? (p?.postRef ? `post:${p.postRef}` : e.placementId);
}

/**
 * Confirms or turns down a link (and the same link recorded for the thing's
 * other promises). Only a named person can do it, and only once per link:
 * a turned-down post goes back to waiting for a link.
 */
export function reviewLink(l: Ledger, evidenceId: string, decision: "confirmed" | "rejected", reviewer: string, clock: Clock = systemClock, note = ""): Result<Evidence[]> {
  const by = reviewer.trim();
  if (!by) return { ok: false, error: "Add your name so the sponsor knows who checked it." };
  const target = l.evidence.find((e) => e.id === evidenceId);
  if (!target) return { ok: false, error: "That link isn't in the season." };
  if (target.review.status !== "pending") return { ok: false, error: "That link has already been checked." };
  const assetOf = (e: Evidence) => thingOf(l, e);
  const group = l.evidence.filter((e) => e.review.status === "pending" && e.url === target.url && assetOf(e) === assetOf(target));
  const at = clock.now();
  const reviewed = new Set(group.map((e) => e.id));
  const evidence = l.evidence.map((e) => (reviewed.has(e.id) ? { ...e, review: { status: decision, by, at, note: note.trim().slice(0, 300) } } : e));
  return { ok: true, ledger: { ...l, evidence }, value: evidence.filter((e) => reviewed.has(e.id)) };
}

/* ---------------- Results and settings ---------------- */

export function setResult(l: Ledger, dealId: string, result: Deal["result"]): Ledger {
  return { ...l, deals: l.deals.map((d) => (d.id === dealId ? { ...d, result } : d)) };
}

/**
 * Marks the season as a fan-made demo when what was loaded says so (a
 * contract or workbook saying "Fan-made demo … not affiliated with X"), or
 * when a club in it is a professional club that isn't the customer. The
 * notice then shows in the app and on every export. Already marked: kept.
 */
export function detectFanMade(l: Ledger, texts: string[] = []): Ledger {
  if (l.settings.fanMade) return l;
  const fromText = texts.map(noticeFromText).find(Boolean) ?? null;
  const pro = l.organisations.filter((o) => o.kind === "club" && !o.customer).map((o) => professionalClub(o.name)).find(Boolean) ?? null;
  const notice = fromText ?? (pro ? fanMadeNotice(pro.official) : null);
  return notice ? { ...l, settings: { ...l.settings, fanMade: notice.slice(0, 200) } } : l;
}

export function setReviewer(l: Ledger, name: string): Ledger {
  return { ...l, settings: { ...l.settings, reviewerName: name.trim().slice(0, 80) } };
}

/* ---------------- Organisations and sponsors ---------------- */

export type NewOrganisation = Omit<z.input<typeof OrganisationSchema>, "id">;

export function addOrganisation(l: Ledger, org: NewOrganisation, clock: Clock = systemClock): Result<Organisation> {
  const parent = org.parentId ? l.organisations.find((o) => o.id === org.parentId) : null;
  const fits = org.kind === "league" ? org.parentId === null : (org.kind === "club" && parent?.kind === "league") || (org.kind === "team" && parent?.kind === "club");
  if (!fits) return { ok: false, error: "A club belongs to a league, and a team to a club." };
  // A team without a sport is a football side: every team was, before sports were set per team.
  const parsed = OrganisationSchema.safeParse({ ...org, sport: org.kind === "team" ? (org.sport ?? "football") : null, id: idAt("organisation", clock) });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That organisation can't be added." };
  const created = parsed.data;
  return { ok: true, ledger: { ...l, organisations: [...l.organisations, created] }, value: created };
}

export function addSponsor(l: Ledger, sponsor: Omit<Ledger["sponsors"][number], "id" | "externalId"> & { externalId?: string | null }, clock: Clock = systemClock): Result<Ledger["sponsors"][number]> {
  const name = sponsor.name.trim();
  if (!name) return { ok: false, error: "The sponsor needs a name." };
  const existing = l.sponsors.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (existing) return { ok: true, ledger: l, value: existing };
  const created = { ...sponsor, externalId: sponsor.externalId ?? null, name, id: idAt("sponsor", clock) };
  return { ok: true, ledger: { ...l, sponsors: [...l.sponsors, created] }, value: created };
}

/**
 * Makes sure the season knows the club and its league (a league sponsor
 * covers every club in it). Reuses them by name, so running it twice adds
 * nothing.
 */
export function setUpClub(l: Ledger, clubName: string, leagueName: string, clock: Clock = systemClock): Result<{ clubId: string; leagueId: string }> {
  const club = clubName.trim();
  const league = leagueName.trim();
  if (!club) return { ok: false, error: "Add your club's name." };
  if (!league) return { ok: false, error: "Add your league's name, so a league sponsor can cover you too." };
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  let next = l;
  let leagueOrg = next.organisations.find((o) => o.kind === "league" && same(o.name, league));
  if (!leagueOrg) {
    const r = addOrganisation(next, { kind: "league", name: league, parentId: null }, clock);
    if (!r.ok) return r;
    next = r.ledger;
    leagueOrg = r.value;
  }
  let clubOrg = next.organisations.find((o) => o.kind === "club" && same(o.name, club) && o.parentId === leagueOrg!.id);
  if (!clubOrg) {
    const r = addOrganisation(next, { kind: "club", name: club, parentId: leagueOrg.id }, clock);
    if (!r.ok) return r;
    next = r.ledger;
    clubOrg = r.value;
  }
  next = { ...next, settings: { ...next.settings, clubId: clubOrg.id } };
  return { ok: true, ledger: next, value: { clubId: clubOrg.id, leagueId: leagueOrg.id } };
}

export interface NewDeal {
  sponsorName: string;
  wording: string;
  /** The club the season is for, or the league it plays in. */
  covers: "club" | "league";
  title: string;
  termStart: string;
  termEnd: string;
  valuePence: number | null;
  primary: boolean;
  contract: NonNullable<Deal["contract"]>;
}

/** Add a deal: the sponsor (reused by name) and the deal, for the season's club or its league. */
export function startDeal(l: Ledger, input: NewDeal, clock: Clock = systemClock): Result<Deal> {
  const club = l.organisations.find((o) => o.id === l.settings.clubId);
  if (!club) return { ok: false, error: "Add your club first." };
  const orgId = input.covers === "league" ? club.parentId : club.id;
  if (!orgId) return { ok: false, error: "Your club isn't in a league yet." };
  if (!input.contract.text.trim()) return { ok: false, error: "Paste the contract, or the email where the deal was agreed." };
  if (!input.termStart || !input.termEnd) return { ok: false, error: "Add when the deal starts and ends." };
  if (input.termStart > input.termEnd) return { ok: false, error: "The deal ends before it starts." };
  const sponsor = addSponsor(l, { name: input.sponsorName, wording: input.wording.trim(), logo: null }, clock);
  if (!sponsor.ok) return sponsor;
  let next = sponsor.ledger;
  if (input.wording.trim() && !sponsor.value.wording) next = { ...next, sponsors: next.sponsors.map((s) => (s.id === sponsor.value.id ? { ...s, wording: input.wording.trim() } : s)) };
  const title = input.title.trim() || `${sponsor.value.name} ${input.termStart.slice(0, 4)}${input.termEnd.slice(0, 4) !== input.termStart.slice(0, 4) ? `/${input.termEnd.slice(2, 4)}` : ""}`;
  return addDeal(next, { sponsorId: sponsor.value.id, orgId, title, termStart: input.termStart, termEnd: input.termEnd, valuePence: input.valuePence, primary: input.primary, contract: input.contract, result: null }, clock);
}

/** A deal's sponsorship tier (title, powered by, associate, official partner): where the sponsor appears on each kind of graphic. */
export function setDealTier(l: Ledger, dealId: string, tier: Deal["tier"]): Result<Deal> {
  const deal = l.deals.find((d) => d.id === dealId);
  if (!deal) return { ok: false, error: "That deal isn't in the season." };
  const parsed = DealSchema.safeParse({ ...deal, tier });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That tier can't be set." };
  return { ok: true, ledger: { ...l, deals: l.deals.map((d) => (d.id === dealId ? parsed.data : d)) }, value: parsed.data };
}

/** A sponsor's logo for graphics (null removes it). Stored with the season as a small image. */
export function setSponsorLogo(l: Ledger, sponsorId: string, logo: Ledger["sponsors"][number]["logo"]): Result<Ledger["sponsors"][number]> {
  const sponsor = l.sponsors.find((s) => s.id === sponsorId);
  if (!sponsor) return { ok: false, error: "That sponsor isn't in the season." };
  if (logo) {
    const check = LogoSchema.safeParse(logo);
    if (!check.success) return { ok: false, error: check.error.issues[0]?.message ?? "That logo can't be used." };
  }
  const next = { ...sponsor, logo };
  return { ok: true, ledger: { ...l, sponsors: l.sponsors.map((s) => (s.id === sponsorId ? next : s)) }, value: next };
}

/**
 * Takes back a decision on a link (and the same link on the thing's other
 * promises), so it waits to be checked again. For a mis-tap: the person
 * then confirms or turns it down afresh, with their name.
 */
export function reopenLink(l: Ledger, evidenceId: string): Result<Evidence[]> {
  const target = l.evidence.find((e) => e.id === evidenceId);
  if (!target) return { ok: false, error: "That link isn't in the season." };
  if (target.review.status === "pending") return { ok: false, error: "That link hasn't been checked yet." };
  const assetOf = (e: Evidence) => thingOf(l, e);
  const at = target.review.at;
  const group = new Set(l.evidence.filter((e) => e.url === target.url && assetOf(e) === assetOf(target) && e.review.status === target.review.status && e.review.status !== "pending" && e.review.at === at).map((e) => e.id));
  const evidence = l.evidence.map((e) => (group.has(e.id) ? { ...e, review: { status: "pending" as const } } : e));
  return { ok: true, ledger: { ...l, evidence }, value: evidence.filter((e) => group.has(e.id)) };
}

/** The deal's one measured result, entered by the club with its source (null removes it). */
export function saveResult(l: Ledger, dealId: string, result: Deal["result"]): Result<Deal> {
  const deal = l.deals.find((d) => d.id === dealId);
  if (!deal) return { ok: false, error: "That deal isn't in the season." };
  if (result) {
    const check = ResultSchema.safeParse(result);
    if (!check.success) {
      const field = String(check.error.issues[0]?.path[0] ?? "");
      const words: Record<string, string> = { label: "Say what was measured.", value: "The result needs to be a number, 0 or more.", unit: "Say what the number counts, like “redemptions”.", source: "Say where the number came from, so the sponsor can trust it.", recordedAt: "Add the date it was recorded." };
      return { ok: false, error: words[field] ?? "That result can't be saved." };
    }
  }
  const next = { ...deal, result };
  return { ok: true, ledger: setResult(l, dealId, result), value: next };
}
