import { detectFanMade, type Clock } from "../ledger/actions";
import { newId, type IdKind } from "../ledger/ids";
import { checkLink, platformFits, type Channel } from "../ledger/links";
import { DealSchema, DeliverableSchema, EvidenceSchema, PlacementSchema, type AssetKind, type Deal, type Deliverable, type Evidence, type Ledger, type Pace, type Placement } from "../ledger/schema";
import { isValidIsoDate } from "../dates";
import { parseCsv } from "../sport/football/csv";

/**
 * "Import from spreadsheet": the club's own sponsorship workbook (.xlsx, or
 * one .csv per sheet) with the sheets Sponsors, Deliverables, Posts and
 * Outcomes, and the column names below exactly as the workbook has them.
 *
 * Imported posts are evidence, under the same rules as everything else:
 *  - a post counts toward a promise only if that promise is listed in its
 *    deliverables_covered (sponsors_shown is for people, not counting);
 *  - a post counts as proven only if it has checked_by (a named person);
 *    without it, it's live and waiting for a check;
 *  - a link must pass the platform check for a single post.
 * Promises that came from a contract stay the contract's: a Deliverables row
 * is matched to the confirmed promise by its clause (Sch. 1, cl. 2.1 → 2.1),
 * never added beside it. Re-importing the same workbook adds nothing twice.
 *
 * Pure: it reads rows already parsed from the file and returns a new season
 * plus a report of every row read, added, matched or skipped, and why.
 */

export type Cell = string | number | boolean | Date | null | undefined;
export interface SheetRows {
  name: string;
  rows: Cell[][];
}

interface SheetSpec {
  required: string[];
  optional: string[];
  /** Columns read but not kept, with why. */
  unused?: Record<string, string>;
}

/** Sheet and column names, exactly as in the workbook. A note in brackets, like "(fictional)", may be left off. */
export const SHEETS: Record<"Sponsors" | "Deliverables" | "Posts" | "Outcomes", SheetSpec> = {
  Sponsors: {
    required: ["sponsor_id", "sponsor", "tier", "term_start", "term_end"],
    optional: ["category", "what they get (headline)", "season_fee_gbp (fictional)", "contact"],
    unused: { category: "not used by the app", contact: "not kept (a person's details stay in your workbook)" },
  },
  Deliverables: { required: ["deliverable_id", "sponsor_id", "promise", "channel"], optional: ["asset_type", "season_target", "pace", "clause_ref"] },
  Posts: {
    required: ["post_id", "posted_on", "post_url (fictional)", "deliverables_covered"],
    optional: ["match_no", "asset_type", "channel", "sponsors_shown", "posted_by", "checked_by", "checked_on", "notes"],
    unused: { sponsors_shown: "for people reading the sheet: a post counts only through deliverables_covered", posted_by: "not kept", channel: "the link says where it was posted" },
  },
  Outcomes: { required: ["sponsor_id", "metric", "value", "as_of", "source"], optional: ["code_or_link"] },
};
export type SheetName = keyof typeof SHEETS;
const ORDER: SheetName[] = ["Sponsors", "Deliverables", "Posts", "Outcomes"];

export interface Skipped {
  /** The spreadsheet row number (the header is row 1). */
  row: number;
  id: string;
  reason: string;
}

export interface SheetReport {
  sheet: SheetName;
  found: boolean;
  rowsRead: number;
  added: number;
  /** Rows matched to something already in the season (updated or already there). */
  matched: number;
  skipped: Skipped[];
  notes: string[];
  /** Columns in the sheet this import doesn't use. */
  ignoredColumns: string[];
  /** Required columns the sheet is missing (then it isn't read). */
  missingColumns: string[];
}

export interface ImportReport {
  sheets: SheetReport[];
  /** Sheets in the file that aren't imported (README, Summary, …), and Results if used only to date posts. */
  otherSheets: string[];
  fanMade: string | null;
}

export type ImportResult = { ok: true; ledger: Ledger; report: ImportReport } | { ok: false; error: string; report: ImportReport | null };

/* ---------------- Reading cells ---------------- */

const str = (c: Cell): string => (c === null || c === undefined ? "" : c instanceof Date ? c.toISOString().slice(0, 10) : String(c).trim());

/** 2026-08-21, 21/08/2026, a Date, or an Excel day number. */
function isoDate(c: Cell): string | null {
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? null : c.toISOString().slice(0, 10);
  if (typeof c === "number" && c > 20000 && c < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(c) * 86_400_000).toISOString().slice(0, 10);
  const s = str(c);
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(s);
  if (m && isValidIsoDate(`${m[1]}-${m[2]}-${m[3]}`)) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (isValidIsoDate(iso)) return iso;
  }
  return null;
}

function num(c: Cell): number | null {
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  const s = str(c).replace(/[£$€,\s]/g, "");
  return s && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

const baseName = (h: string) => h.replace(/\s*\([^)]*\)\s*$/, "").trim();

/** Header positions for a sheet: exact names (a trailing "(note)" may be left off either side). */
function headerMap(header: Cell[], spec: SheetSpec): { col: Map<string, number>; missing: string[]; ignored: string[] } {
  const names = header.map((h) => str(h));
  const col = new Map<string, number>();
  for (const want of [...spec.required, ...spec.optional]) {
    const i = names.findIndex((n) => n === want || n === baseName(want) || baseName(n) === want);
    if (i >= 0) col.set(want, i);
  }
  const used = new Set(col.values());
  return { col, missing: spec.required.filter((r) => !col.has(r)), ignored: names.filter((n, i) => n && !used.has(i)) };
}

/** Which sheet a CSV is: its file name ("… Posts.csv") or, failing that, its columns. */
export function sheetForCsv(fileName: string, header: Cell[]): SheetName | null {
  const base = fileName.replace(/\.csv$/i, "").trim().toLowerCase();
  const byName = ORDER.find((s) => base === s.toLowerCase() || base.endsWith(` ${s.toLowerCase()}`) || base.endsWith(`-${s.toLowerCase()}`) || base.endsWith(`_${s.toLowerCase()}`));
  if (byName) return byName;
  return ORDER.find((s) => headerMap(header, SHEETS[s]).missing.length === 0) ?? null;
}

/** A workbook from CSV files: one sheet per file. */
export function workbookFromCsv(files: Array<{ name: string; text: string }>): { sheets: SheetRows[]; unknown: string[] } {
  const sheets: SheetRows[] = [];
  const unknown: string[] = [];
  for (const f of files) {
    const rows = parseCsv(f.text);
    const which = rows.length ? sheetForCsv(f.name, rows[0]) : null;
    if (which) sheets.push({ name: which, rows });
    else unknown.push(f.name);
  }
  return { sheets, unknown };
}

/* ---------------- Mapping the club's words ---------------- */

const TIERS: Record<string, Deal["tier"]> = { title: "title", "powered by": "powered_by", associate: "associate", "official partner": "official_partner" };
const PACES: Record<string, Pace> = { "per match": "per_match", "per home match": "per_home_match", "per month": "per_month", "per season": "per_season" };
const words = (s: string) => s.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

function channelOf(raw: string): Channel | null {
  const w = words(raw);
  if (/^instagram\b/.test(w)) return "instagram";
  if (/^facebook\b/.test(w)) return "facebook";
  if (/^(x|twitter)\b/.test(w)) return "x";
  if (/^tiktok\b/.test(w)) return "tiktok";
  if (/^youtube\b/.test(w)) return "youtube";
  if (/^(club )?website\b/.test(w)) return "website";
  return null;
}

/** What the app makes that counts toward a promise of this kind (a download showing the sponsor). */
function countsFor(assetType: string): AssetKind[] {
  const w = words(assetType);
  if (w === "result graphic") return ["feed"];
  if (w === "result caption") return ["caption"];
  if (w === "potm card" || w === "player of the match card") return ["potm"];
  return [];
}

const plural = (w: string) => (/s$/.test(w) ? w : /y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`);
const nameKey = (s: string) => s.toLowerCase().replace(/\b(plc|ltd|limited|llp)\b\.?/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** The clause number at the end of a reference: "Sch. 1, cl. 2.1" → "2.1". */
const clauseNo = (ref: string) => /(\d+(?:\.\d+)*)\s*\)?\s*$/.exec(ref.trim())?.[1] ?? null;
/** "Tracked-link clicks from result captions" → "clicks". */
const unitOfMetric = (metric: string) => metric.split(/\s+(?:with|from|via|for|on|using)\s+/i)[0].trim().split(/\s+/).pop()?.toLowerCase() || "count";
/** Words in quotes in "what they get" become the wording on graphics: "Result graphics 'Full-time, presented by Halden Bank'". */
const quoted = (s: string) => /['‘“"]([^'’”"]{3,120})['’”"]/.exec(s)?.[1]?.trim() ?? null;

/* ---------------- The import ---------------- */

export interface ImportOptions {
  /** The person importing: they confirm the promises that don't come from a contract. */
  reviewer: string;
  today: string;
  clock: Clock;
}

export function importWorkbook(l0: Ledger, book: SheetRows[], opts: ImportOptions): ImportResult {
  const reviewer = opts.reviewer.trim();
  const reports: SheetReport[] = ORDER.map((sheet) => ({ sheet, found: false, rowsRead: 0, added: 0, matched: 0, skipped: [], notes: [], ignoredColumns: [], missingColumns: [] }));
  const report: ImportReport = { sheets: reports, otherSheets: book.map((s) => s.name).filter((n) => !(ORDER as string[]).includes(n)), fanMade: null };
  const rep = (s: SheetName) => reports.find((r) => r.sheet === s)!;
  if (!reviewer) return { ok: false, error: "Add your name: the promises you import are confirmed by a named person.", report: null };
  const club = l0.organisations.find((o) => o.id === l0.settings.clubId && o.kind === "club") ?? null;
  if (!club) return { ok: false, error: "Set up your club first (add a deal or your results), then import.", report: null };
  if (!book.some((s) => (ORDER as string[]).includes(s.name))) return { ok: false, error: `None of the sheets are named ${ORDER.join(", ")}. Check the sheet names match the template.`, report };

  let l = l0;
  const at = opts.clock.now();
  const idOf = (kind: IdKind) => newId(kind, Date.parse(opts.clock.now()), opts.clock.random);

  /** Rows of a sheet as objects keyed by column name, with their row numbers. */
  const read = (name: SheetName): Array<{ row: number; get: (c: string) => Cell }> => {
    const sheet = book.find((s) => s.name === name);
    const r = rep(name);
    if (!sheet || !sheet.rows.length) return [];
    r.found = true;
    const { col, missing, ignored } = headerMap(sheet.rows[0], SHEETS[name]);
    r.missingColumns = missing;
    r.ignoredColumns = ignored;
    for (const [c, why] of Object.entries(SHEETS[name].unused ?? {})) if (col.has(c)) r.notes.push(`${c}: ${why}.`);
    if (missing.length) {
      r.notes.push(`Not read: it needs the column${missing.length === 1 ? "" : "s"} ${missing.join(", ")}.`);
      return [];
    }
    return sheet.rows
      .map((cells, i) => ({ row: i + 1, get: (c: string) => (col.has(c) ? cells[col.get(c)!] : null), cells }))
      .slice(1)
      .filter((x) => x.cells.some((c) => str(c) !== ""));
  };

  /* Sponsors → sponsors and deals. */
  const sponsorIds = new Map<string, string>(); // SP-HAL → sponsor id
  for (const s of l.sponsors) if (s.externalId) sponsorIds.set(s.externalId, s.id);
  const dealOf = (sponsorId: string) => l.deals.filter((d) => d.sponsorId === sponsorId && d.orgId === club.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
  {
    const r = rep("Sponsors");
    const seen = new Set<string>();
    for (const { row, get } of read("Sponsors")) {
      r.rowsRead++;
      const ext = str(get("sponsor_id"));
      const name = str(get("sponsor"));
      if (!ext || !name) {
        r.skipped.push({ row, id: ext || "?", reason: "It needs a sponsor_id and a sponsor name." });
        continue;
      }
      if (seen.has(ext)) {
        r.skipped.push({ row, id: ext, reason: `${ext} appears twice; the first row was used.` });
        continue;
      }
      seen.add(ext);
      const tier = TIERS[words(str(get("tier")))];
      if (!tier) {
        r.skipped.push({ row, id: ext, reason: `Tier “${str(get("tier"))}” isn't one of: title, powered by, associate, official partner.` });
        continue;
      }
      const start = isoDate(get("term_start"));
      const end = isoDate(get("term_end"));
      if (!start || !end || start > end) {
        r.skipped.push({ row, id: ext, reason: !start || !end ? "term_start and term_end must be dates (2026-08-01)." : "The term ends before it starts." });
        continue;
      }
      const feeCell = get("season_fee_gbp (fictional)");
      const fee = num(feeCell);
      if (str(feeCell) && (fee === null || fee < 0)) r.notes.push(`Row ${row} (${ext}): the fee “${str(feeCell)}” isn't an amount; left blank.`);
      const pence = fee !== null && fee >= 0 ? Math.round(fee * 100) : null;
      const wording = quoted(str(get("what they get (headline)")));
      let sponsor = l.sponsors.find((s) => s.externalId === ext) ?? l.sponsors.find((s) => nameKey(s.name) === nameKey(name)) ?? null;
      if (sponsor) {
        const next = { ...sponsor, externalId: ext, wording: sponsor.wording || wording || "" };
        l = { ...l, sponsors: l.sponsors.map((s) => (s.id === sponsor!.id ? next : s)) };
        sponsor = next;
      } else {
        sponsor = { id: idOf("sponsor"), name: name.slice(0, 80), wording: wording ?? "", logo: null, externalId: ext };
        l = { ...l, sponsors: [...l.sponsors, sponsor] };
      }
      sponsorIds.set(ext, sponsor.id);
      const deal = dealOf(sponsor.id);
      if (deal) {
        const next = { ...deal, tier, primary: deal.primary || tier === "title", valuePence: deal.valuePence ?? pence };
        const changed = next.tier !== deal.tier || next.primary !== deal.primary || next.valuePence !== deal.valuePence;
        l = { ...l, deals: l.deals.map((d) => (d.id === deal.id ? next : d)) };
        r.matched++;
        if (deal.contract && (deal.termStart !== start || deal.termEnd !== end)) r.notes.push(`Row ${row} (${ext}): the sheet's term differs from ${name}'s contract; the contract's was kept.`);
        if (changed) r.notes.push(`Row ${row} (${ext}): ${name} was already in the season${deal.contract ? " from its contract" : ""}; its tier${next.valuePence !== deal.valuePence ? " and fee" : ""} came from the sheet.`);
      } else {
        const parsed = DealSchema.safeParse({ id: idOf("deal"), sponsorId: sponsor.id, orgId: club.id, title: `${sponsor.name} ${start.slice(0, 4)}${end.slice(0, 4) !== start.slice(0, 4) ? `/${end.slice(2, 4)}` : ""}`, termStart: start, termEnd: end, valuePence: pence, primary: tier === "title", tier, contract: null, result: null, createdAt: at });
        if (!parsed.success) {
          r.skipped.push({ row, id: ext, reason: parsed.error.issues[0]?.message ?? "This deal doesn't add up." });
          continue;
        }
        l = { ...l, deals: [...l.deals, parsed.data] };
        r.added++;
      }
    }
    if (r.added > 0) r.notes.push("Deals without a contract measure against the sheet's own promise wording.");
  }

  /* Deliverables → promises (matched to a contract's by clause, else added). */
  const deliverableIds = new Map<string, string>(); // D-01 → deliverable id
  for (const d of l.deliverables) if (d.externalId) deliverableIds.set(d.externalId, d.id);
  {
    const r = rep("Deliverables");
    const seen = new Set<string>();
    for (const { row, get } of read("Deliverables")) {
      r.rowsRead++;
      const ext = str(get("deliverable_id"));
      const sp = str(get("sponsor_id"));
      const promise = str(get("promise"));
      if (!ext || !promise) {
        r.skipped.push({ row, id: ext || "?", reason: "It needs a deliverable_id and the promise." });
        continue;
      }
      if (seen.has(ext)) {
        r.skipped.push({ row, id: ext, reason: `${ext} appears twice; the first row was used.` });
        continue;
      }
      seen.add(ext);
      const sponsorId = sponsorIds.get(sp);
      const deal = sponsorId ? dealOf(sponsorId) : null;
      if (!deal) {
        r.skipped.push({ row, id: ext, reason: `Its sponsor ${sp || "(blank)"} isn't in Sponsors or the season.` });
        continue;
      }
      const paceRaw = str(get("pace"));
      const pace = paceRaw ? (PACES[words(paceRaw)] ?? null) : null;
      if (paceRaw && !pace) r.notes.push(`Row ${row} (${ext}): pace “${paceRaw}” isn't one of: per match, per home match, per month, per season; left blank.`);
      const targetCell = get("season_target");
      const target = num(targetCell);
      const quantity = target !== null && Number.isInteger(target) && target > 0 ? target : null;
      if (str(targetCell) && quantity === null) r.notes.push(`Row ${row} (${ext}): season_target “${str(targetCell)}” isn't a whole number; read as every one.`);
      const assetType = str(get("asset_type")) || null;
      const clauseRef = str(get("clause_ref"));
      const onDeal = l.deliverables.filter((d) => d.dealId === deal.id);
      const existing = onDeal.find((d) => d.externalId === ext) ?? (clauseNo(clauseRef) ? onDeal.find((d) => !d.externalId && clauseNo(d.clause.ref) === clauseNo(clauseRef)) : undefined);
      if (existing) {
        const next: Deliverable = { ...existing, externalId: ext, pace: pace ?? existing.pace, assetType: assetType ?? existing.assetType };
        l = { ...l, deliverables: l.deliverables.map((d) => (d.id === existing.id ? next : d)) };
        deliverableIds.set(ext, existing.id);
        r.matched++;
        if (existing.externalId !== ext) r.notes.push(`${ext} is the promise already confirmed from the contract, clause ${existing.clause.ref}: kept the contract's words${quantity !== null && existing.quantity !== null && quantity !== existing.quantity ? ` (the sheet says ${quantity}, the contract ${existing.quantity})` : ""}.`);
        continue;
      }
      if (deal.contract) {
        r.skipped.push({ row, id: ext, reason: `This sponsor's promises come from its contract, and clause “${clauseRef || "(none)"}” isn't one confirmed from it. Confirm it from the contract instead.` });
        continue;
      }
      const channel = channelOf(str(get("channel")));
      if (!channel) r.notes.push(`Row ${row} (${ext}): channel “${str(get("channel"))}” isn't a platform the app checks links for; any post link will do.`);
      const parsed = DeliverableSchema.safeParse({
        id: idOf("deliverable"),
        dealId: deal.id,
        what: promise.slice(0, 200),
        channel: channel ?? "other",
        quantity,
        unit: assetType ? plural(assetType).slice(0, 40) : "posts",
        periodStart: deal.termStart,
        periodEnd: deal.termEnd,
        clause: { ref: clauseRef.slice(0, 60), quote: promise.slice(0, 1000) },
        counts: assetType ? countsFor(assetType) : [],
        confirmedBy: reviewer,
        confirmedAt: at,
        externalId: ext,
        pace,
        assetType,
      });
      if (!parsed.success) {
        r.skipped.push({ row, id: ext, reason: parsed.error.issues[0]?.message ?? "This promise doesn't add up." });
        continue;
      }
      l = { ...l, deliverables: [...l.deliverables, parsed.data] };
      deliverableIds.set(ext, parsed.data.id);
      r.added++;
    }
  }

  /* Posts → evidence. */
  {
    const r = rep("Posts");
    // match_no → date, from the Results sheet if the workbook has one; otherwise the day it was posted.
    const results = book.find((s) => s.name === "Results");
    const matchDates = new Map<string, string>();
    if (results?.rows.length) {
      const h = results.rows[0].map(str);
      const [iNo, iDate] = [h.indexOf("match_no"), h.indexOf("date")];
      if (iNo >= 0 && iDate >= 0) for (const row of results.rows.slice(1)) if (str(row[iNo]) && isoDate(row[iDate])) matchDates.set(str(row[iNo]), isoDate(row[iDate])!);
      if (matchDates.size) {
        report.otherSheets = report.otherSheets.filter((n) => n !== "Results");
        r.notes.push("Results: used only to put each post on its match (match_no); results themselves come from Season › Add results.");
      }
    }
    for (const { row, get } of read("Posts")) {
      r.rowsRead++;
      const ext = str(get("post_id"));
      const postedOn = isoDate(get("posted_on"));
      if (!ext) {
        r.skipped.push({ row, id: "?", reason: "It needs a post_id." });
        continue;
      }
      if (!postedOn) {
        r.skipped.push({ row, id: ext, reason: `posted_on “${str(get("posted_on"))}” isn't a date.` });
        continue;
      }
      if (postedOn > opts.today) {
        r.skipped.push({ row, id: ext, reason: "posted_on is after today." });
        continue;
      }
      const link = checkLink(str(get("post_url (fictional)")));
      if (!link.ok) {
        r.skipped.push({ row, id: ext, reason: `Its link: ${link.reason}` });
        continue;
      }
      const covered = str(get("deliverables_covered")).split(/[;,]/).map((s) => s.trim()).filter(Boolean);
      const unknown = covered.filter((c) => !deliverableIds.has(c));
      const known = covered.filter((c) => deliverableIds.has(c));
      if (!known.length) {
        r.skipped.push({ row, id: ext, reason: covered.length ? `${covered.join(", ")} ${covered.length === 1 ? "isn't a promise" : "aren't promises"} in Deliverables, so it counts toward nothing.` : "deliverables_covered is empty, so it counts toward nothing." });
        continue;
      }
      if (unknown.length) r.notes.push(`${ext}: ${unknown.join(", ")} ${unknown.length === 1 ? "isn't" : "aren't"} in Deliverables; it counts toward ${known.join(", ")} only.`);
      const checkedBy = str(get("checked_by"));
      let checkedOn = isoDate(get("checked_on"));
      if (checkedBy && !checkedOn) {
        checkedOn = postedOn;
        r.notes.push(`${ext}: checked by ${checkedBy} with no checked_on date; dated the day it was posted.`);
      }
      const proven = Boolean(checkedBy) && checkedOn! >= postedOn;
      if (checkedBy && !proven) r.notes.push(`${ext}: checked_on is before posted_on, so it's waiting for a check.`);
      const matchNo = str(get("match_no"));
      const matchDate = matchNo ? (matchDates.get(matchNo) ?? postedOn) : null;
      const assetType = str(get("asset_type")) || null;
      let addedAny = false;
      let already = 0;
      for (const c of known) {
        const d = l.deliverables.find((x) => x.id === deliverableIds.get(c))!;
        if (!platformFits(d.channel, link.platform)) {
          r.notes.push(`${ext}: ${c} needs a ${d.channel} link, so this post doesn't count toward it.`);
          continue;
        }
        const placementsOfD = new Set(l.placements.filter((p) => p.deliverableId === d.id).map((p) => p.id));
        if (l.evidence.some((e) => placementsOfD.has(e.placementId) && e.url === link.url)) {
          already++;
          continue;
        }
        const placement = PlacementSchema.safeParse({ id: idOf("placement"), assetId: null, deliverableId: d.id, createdAt: `${postedOn}T12:00:00.000Z`, note: str(get("notes")).slice(0, 200), matchDate, postRef: ext.slice(0, 40), assetType: assetType?.slice(0, 60) ?? null });
        const evidence = placement.success
          ? EvidenceSchema.safeParse({ id: idOf("evidence"), placementId: placement.data.id, url: link.url, platform: link.platform, postedAt: postedOn, recordedAt: at, review: proven ? { status: "confirmed", by: checkedBy.slice(0, 80), at: `${checkedOn}T12:00:00.000Z`, note: "Checked in the club's spreadsheet" } : { status: "pending" } })
          : null;
        if (!placement.success || !evidence?.success) {
          r.notes.push(`${ext}: couldn't be recorded against ${c}.`);
          continue;
        }
        l = { ...l, placements: [...l.placements, placement.data as Placement], evidence: [...l.evidence, evidence.data as Evidence] };
        addedAny = true;
      }
      if (addedAny) r.added++;
      else if (already) r.matched++;
      else r.skipped.push({ row, id: ext, reason: "None of its promises can take this link." });
    }
  }

  /* Outcomes → one measured result per deal. */
  {
    const r = rep("Outcomes");
    const done = new Set<string>();
    for (const { row, get } of read("Outcomes")) {
      r.rowsRead++;
      const sp = str(get("sponsor_id"));
      const sponsorId = sponsorIds.get(sp);
      const deal = sponsorId ? dealOf(sponsorId) : null;
      if (!deal) {
        r.skipped.push({ row, id: sp || "?", reason: `Sponsor ${sp || "(blank)"} isn't in Sponsors or the season.` });
        continue;
      }
      if (done.has(deal.id)) {
        r.skipped.push({ row, id: sp, reason: "One measured result per deal: the first row was used." });
        continue;
      }
      const metric = str(get("metric"));
      const value = num(get("value"));
      const asOf = isoDate(get("as_of"));
      const source = str(get("source"));
      if (!metric || value === null || value < 0 || !asOf || !source) {
        r.skipped.push({ row, id: sp, reason: "It needs a metric, a value (a number), an as_of date and a source." });
        continue;
      }
      const code = str(get("code_or_link"));
      const result = { label: metric.slice(0, 120), value, unit: unitOfMetric(metric).slice(0, 40), source: `${source}${code && !metric.includes(code) ? `, ${code}` : ""}`.slice(0, 200), recordedAt: asOf };
      const same = deal.result && JSON.stringify(deal.result) === JSON.stringify(result);
      l = { ...l, deals: l.deals.map((d) => (d.id === deal.id ? { ...d, result } : d)) };
      done.add(deal.id);
      if (same) r.matched++;
      else if (deal.result) {
        r.matched++;
        r.notes.push(`${sp}: the measured result was replaced with this one.`);
      } else r.added++;
    }
  }

  // The workbook says it's a fan-made demo: mark the season so every export carries the line.
  const texts = book.flatMap((s) => s.rows.flatMap((row) => row.map(str))).filter((t) => /fan[- ]made/i.test(t));
  l = detectFanMade(l, texts);
  report.fanMade = l.settings.fanMade;
  return { ok: true, ledger: l, report };
}
