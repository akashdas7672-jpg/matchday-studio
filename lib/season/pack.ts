import { DEFAULT_LOCALE, t, type Locale } from "../i18n";
import type { Card } from "../graphics/cards";
import type { CricketResult, CricketSpec } from "../graphics/cricket";
import type { GraphicSpec, Layout } from "../graphics/common";
import type { Ledger, Match, Organisation } from "../ledger/schema";
import { checkTexts, hitMessage, visibilityFor, type RightsHit } from "../sport/rights";
import { adapterFor } from "../sport/registry";
import { scorerItems } from "../sport/football/captions";
import { batScore, bowlFigures, topBatters, topBowlers, totalWords } from "../sport/cricket/captions";
import { cricketOutcome } from "../sport/cricket/model";
import type { Brief } from "../schemas";
import { packSponsors, sponsorIdsOn, type PackSponsors } from "./sponsors";
import { dateWords, listWords, rangeWords } from "./words";
import { buildSummary } from "./summary";
import { buildReport, reportToHtml } from "../sponsors/report";
import { seasonLabel, seasonRange } from "../sport/calendar";

/**
 * The season pack: for any date range, every result graphic the club never
 * posted (feed and story), player of the match cards, season cards,
 * captions, what each sponsor received or would have received, and a
 * one-page summary for the committee. This plans every file; the browser
 * draws the graphics and zips them (components/season/runPack.ts).
 *
 * Rules it obeys: only confirmed results; every number from them; a result
 * made now for a match more than a week old is a catch-up and says
 * "posted now"; junior teams without consent get no names or individual
 * stats; FA U7–U11 results are never published; anything carrying a
 * blocked mark (rights rulebook) is left out and listed.
 */

export type PackMode = "catch_up" | "rebuild" | "weekly";

export interface PackOptions {
  teamId: string;
  from: string;
  to: string;
  mode: PackMode;
  style: Layout;
  /** The day the pack is made. */
  today: string;
  madeAt: string;
  locale?: Locale;
}

/** Sponsor marks by reference; the browser loads the logos before drawing. */
export interface MarkRefs {
  mainLogo: string | null;
  partners: Array<{ name: string; logo: string | null }>;
  label: string | null;
}

export type PackJob =
  | { kind: "result"; path: string; format: "feed" | "story"; spec: GraphicSpec; marks: MarkRefs | null; sponsorIds: string[]; matchId: string; catchUp: boolean }
  | { kind: "cricket"; path: string; format: "feed" | "story"; spec: CricketSpec; marks: MarkRefs | null; sponsorIds: string[]; matchId: string; matchDate: string; catchUp: boolean }
  | { kind: "card"; path: string; card: Card; marks: MarkRefs | null; sponsorIds: string[]; matchId: string | null; catchUp: boolean }
  | { kind: "text"; path: string; content: string; mime: string };

export interface CaptionRow {
  file: string;
  date: string;
  type: string;
  caption: string;
  postedNow: boolean;
}

export interface SponsorTally {
  sponsorId: string;
  name: string;
  /** Posts live and checked, from the season's sponsorship record, in the range. */
  received: number;
  /** Graphics in this pack carrying them. */
  inPack: number;
  /** Of those, catch-ups: what they'd have had if every result had been posted at the time. */
  wouldHave: number;
}

export interface PackPlan {
  team: Organisation;
  club: Organisation;
  sport: Match["sport"];
  from: string;
  to: string;
  mode: PackMode;
  jobs: PackJob[];
  captions: CaptionRow[];
  sponsors: SponsorTally[];
  /** Results that already went live (a checked or waiting link), so they aren't in the pack again. */
  alreadyPosted: string[];
  warnings: string[];
  blocked: RightsHit[];
}

export type PlanResult = { ok: true; plan: PackPlan } | { ok: false; error: string };

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "item";

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** A match more than a week before the day the pack is made is a catch-up, marked "posted now". */
export function isCatchUp(matchDate: string, today: string): boolean {
  return daysBetween(matchDate, today) > 7;
}

function marksFor(s: PackSponsors, kind: "result" | "card", locale: Locale): MarkRefs | null {
  const group = s.poweredBy ? [s.poweredBy] : kind === "result" ? s.partners : s.partners;
  const refs: MarkRefs = {
    mainLogo: s.main?.logo?.dataUrl ?? null,
    partners: group.map((p) => ({ name: p.name, logo: p.logo?.dataUrl ?? null })),
    label: s.poweredBy ? t("graphic.poweredBy", {}, locale) : null,
  };
  return refs.mainLogo || refs.partners.length ? refs : null;
}

function stripText(s: PackSponsors, locale: Locale): string {
  if (!s.main) return "";
  return s.main.wording || t("strip.supportedBy", { name: s.main.name }, locale);
}

/** Posted already: any graphic for the club on that date with a live link. */
function postedDates(l: Ledger, clubId: string): Set<string> {
  const linked = new Set(l.evidence.map((e) => l.placements.find((p) => p.id === e.placementId)?.assetId).filter(Boolean));
  return new Set(l.assets.filter((a) => a.clubId === clubId && (a.kind === "feed" || a.kind === "story") && linked.has(a.id)).map((a) => a.matchDate));
}

function footballBrief(m: Extract<Match, { sport: "football" }>, club: Organisation, s: PackSponsors, individuals: boolean, demo: boolean, locale: Locale): Brief {
  const side = m.ourSide!;
  const d = m.football;
  const [ours, theirs] = side === "home" ? [d.homeGoals!, d.awayGoals!] : [d.awayGoals!, d.homeGoals!];
  const items = individuals ? scorerItems(m, locale) : [];
  const assists = individuals ? d.goals.filter((g) => g.side === side && g.assist).map((g) => g.assist!) : [];
  const goals = d.goals.filter((g) => g.side === side).length;
  return {
    clubName: club.name,
    opponent: side === "home" ? m.away : m.home,
    homeAway: side,
    clubScore: ours,
    opponentScore: theirs,
    matchDate: m.date,
    venue: m.venue || " ",
    notes: [
      items.length ? t("football.caption.goals", { count: goals, list: listWords(items, locale) }, locale) : "",
      assists.length ? t("football.caption.assists", { count: assists.length, list: listWords(assists, locale) }, locale) : "",
      "",
    ],
    nextFixture: { opponent: " ", date: m.date, time: "", venue: " ", homeAway: "home" },
    sponsorName: s.main?.name ?? "",
    sponsorWording: s.main ? stripText(s, locale) : "",
    colours: club.colours ?? { primary: "#14213D", accent: "#F26B38" },
    demo,
  };
}

/** A cricket result graphic's words and numbers, all from the confirmed scorecard and the catalog. */
function cricketResult(m: Extract<Match, { sport: "cricket" }>, club: Organisation, s: PackSponsors, individuals: boolean, demo: boolean, tag: string | null, locale: Locale): CricketResult {
  const side = m.ourSide!;
  const d = m.cricket;
  const o = cricketOutcome(d, side);
  const word = o === "win" ? "graphic.cricket.won" : o === "loss" ? "graphic.cricket.lost" : o === "tie" ? "graphic.cricket.tied" : o === "draw" ? "graphic.cricket.drawn" : "graphic.cricket.noResult";
  const bats = individuals ? topBatters(m) : [];
  const bowls = individuals ? topBowlers(m) : [];
  // Two of each first, then whoever else did well, four at most; someone who did both is one line, batting first.
  const order = [...bats.slice(0, 2), ...bowls.slice(0, 2), ...bats.slice(2), ...bowls.slice(2)].map((p) => p.name);
  const names = [...new Set(order)].slice(0, 4);
  const performers = names.map((name) => {
    const b = bats.find((x) => x.name === name);
    const w = bowls.find((x) => x.name === name);
    return { name, figure: [b ? batScore(b, locale) : "", w ? bowlFigures(w, locale) : ""].filter(Boolean).join(" · ") };
  });
  return {
    colours: club.colours,
    kicker: t("graphic.cricket.result", {}, locale),
    dateLine: `${dateWords(m.date, locale, "medium")} · ${t(side === "home" ? "graphic.cricket.home" : "graphic.cricket.away", {}, locale)}`,
    clubName: club.name,
    word: t(word, {}, locale),
    outcome: o,
    margin: d.result === "win" && d.margin !== null ? t(d.marginType === "runs" ? "graphic.cricket.byRuns" : "graphic.cricket.byWickets", { count: d.margin }, locale) : "",
    dls: d.dls ? t("graphic.cricket.dls", {}, locale) : null,
    rows: d.innings
      .filter((i) => i.runs !== null)
      .map((i) => ({ team: i.side === "home" ? m.home : m.away, ours: i.side === side, won: d.result === "win" && d.winner === i.side, total: totalWords(i, locale), overs: i.overs ? t("graphic.cricket.overs", { overs: i.overs }, locale) : null })),
    performers,
    venue: m.venue,
    strip: { text: s.main ? stripText(s, locale) : "", marks: null },
    plainStrip: t("graphic.cricket.strip", {}, locale),
    fictional: demo,
    tag,
  };
}

export function planPack(l: Ledger, opts: PackOptions): PlanResult {
  const locale = opts.locale ?? DEFAULT_LOCALE;
  const team = l.organisations.find((o) => o.id === opts.teamId && o.kind === "team");
  if (!team || !team.sport) return { ok: false, error: "Choose a team first." };
  const club = l.organisations.find((o) => o.id === team.parentId);
  if (!club) return { ok: false, error: `${team.name} isn't part of a club in the season.` };
  if (opts.from > opts.to) return { ok: false, error: "The range ends before it starts." };
  const nameHits = checkTexts([club.name, team.name], team.sport);
  if (nameHits.length) return { ok: false, error: hitMessage(nameHits[0]) };

  const adapter = adapterFor(team.sport);
  const vis = visibilityFor(team);
  const demo = l.settings.demo;
  // A fan-made demo: the notice goes on every graphic, caption and file in the pack.
  const notice = l.settings.fanMade;
  const withNotice = (caption: string) => (notice ? `${caption}\n\n${notice}` : caption);
  const matches = l.matches.filter((m) => m.teamId === team.id && m.reviewed && m.date >= opts.from && m.date <= opts.to).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const unreviewed = l.matches.filter((m) => m.teamId === team.id && !m.reviewed && m.date >= opts.from && m.date <= opts.to).length;
  const jobs: PackJob[] = [];
  const captions: CaptionRow[] = [];
  const warnings: string[] = [];
  const blocked: RightsHit[] = [];
  const alreadyPosted: string[] = [];
  const posted = postedDates(l, club.id);
  const tagText = t("graphic.catchUp", {}, locale);

  if (unreviewed) warnings.push(`${unreviewed} result${unreviewed === 1 ? " is" : "s are"} still waiting for the review step, so ${unreviewed === 1 ? "it isn't" : "they aren't"} in the pack.`);
  if (vis.reason) warnings.push(vis.reason);

  // Leave out anything carrying a blocked mark; say what and why.
  const clear = (texts: string[], what: string): boolean => {
    const hits = checkTexts(texts.filter(Boolean), team.sport!);
    if (!hits.length) return true;
    blocked.push(...hits);
    warnings.push(`${what} was left out. ${hitMessage(hits[0])}`);
    return false;
  };

  if (vis.results) {
    for (const m of matches) {
      const catchUp = opts.mode !== "weekly" && isCatchUp(m.date, opts.today);
      const opp = m.ourSide === "home" ? m.away : m.home;
      const base = `${m.date}-${slug(opp)}`;
      const s = packSponsors(l, club.id, m.date, "feed");
      // The match-ball sponsor is thanked for home matches (where the club supplies the ball).
      const matchBall = m.ourSide === "home" ? (s.matchBall?.name ?? null) : null;
      const caption = adapter.resultCaption(m, { team: club.name, individuals: vis.individuals, sponsorWording: s.main ? stripText(s, locale) : null, poweredBy: s.poweredBy?.name ?? null, matchBall, catchUp, hashtag: null, locale });
      const what = `The result v ${opp} on ${m.date}`;
      if (!adapter.hasResultGraphic(m)) {
        if (clear([caption, opp], what)) captions.push({ file: "", date: m.date, type: t("pack.kind.feed", {}, locale), caption: withNotice(caption), postedNow: catchUp });
        continue;
      }
      if (posted.has(m.date)) {
        alreadyPosted.push(m.id);
        continue;
      }
      const marks = marksFor(s, "result", locale);
      const ids = sponsorIdsOn(s, "feed");
      if (m.sport === "football") {
        const brief = footballBrief(m, club, s, vis.individuals, demo, locale);
        if (!clear([caption, brief.opponent, brief.venue, ...brief.notes, brief.sponsorName, brief.sponsorWording], what)) continue;
        for (const format of ["feed", "story"] as const) {
          const path = `results/${base}-${format}.png`;
          jobs.push({ kind: "result", path, format, spec: { brief, photo: null, fictional: demo, layout: opts.style, pack: { omitNext: true, tag: catchUp ? tagText : null }, ...(notice ? { notice } : {}) }, marks, sponsorIds: ids, matchId: m.id, catchUp });
          captions.push({ file: path, date: m.date, type: t(format === "feed" ? "pack.kind.feed" : "pack.kind.story", {}, locale), caption: withNotice(caption), postedNow: catchUp });
        }
      } else {
        const result = { ...cricketResult(m, club, s, vis.individuals, demo, catchUp ? tagText : null, locale), ...(notice ? { notice } : {}) };
        if (!clear([caption, opp, result.venue, ...result.rows.map((r) => r.team), ...result.performers.map((p) => p.name), result.strip.text], what)) continue;
        for (const format of ["feed", "story"] as const) {
          const path = `results/${base}-${format}.png`;
          jobs.push({ kind: "cricket", path, format, spec: { result, format, layout: opts.style }, marks, sponsorIds: ids, matchId: m.id, matchDate: m.date, catchUp });
          captions.push({ file: path, date: m.date, type: t(format === "feed" ? "pack.kind.feed" : "pack.kind.story", {}, locale), caption: withNotice(caption), postedNow: catchUp });
        }
      }
      // Player of the match.
      if (vis.individuals && m.playerOfMatch) {
        const ps = packSponsors(l, club.id, m.date, "potm");
        const line = adapter.potmLine(m, m.playerOfMatch, locale);
        const potmCaption = ps.potm ? t("potm.caption.sponsored", { sponsor: ps.potm.name, name: m.playerOfMatch, line }, locale) : t("potm.caption", { name: m.playerOfMatch, line }, locale);
        const card: Card = {
          card: "potm",
          colours: club.colours,
          kicker: t("graphic.potm", {}, locale),
          subline: `${club.name} · ${dateWords(m.date, locale)}`,
          strip: ps.main ? { text: stripText(ps, locale), marks: null } : null,
          fictional: demo,
          tag: catchUp ? tagText : null,
          ...(notice ? { notice } : {}),
          name: m.playerOfMatch,
          line,
          match: adapter.matchLine(m, locale),
          sponsoredBy: ps.potm ? t("graphic.potm.sponsored", { sponsor: ps.potm.name }, locale) : null,
        };
        if (clear([card.name, card.line, card.match, card.sponsoredBy ?? "", potmCaption, ps.main?.name ?? ""], `The player of the match card for ${m.date}`)) {
          const path = `players/${m.date}-potm-${slug(m.playerOfMatch)}.png`;
          jobs.push({ kind: "card", path, card, marks: marksFor(ps, "card", locale), sponsorIds: sponsorIdsOn(ps, "potm"), matchId: m.id, catchUp });
          captions.push({ file: path, date: m.date, type: t("pack.kind.potm", {}, locale), caption: withNotice(potmCaption), postedNow: catchUp });
        }
      }
    }
  }

  // The season so far (or finished season): numbers, leaders, milestones. A weekly pack's season cards
  // cover the season to date, not just the week.
  const seasonFrom = opts.mode === "weekly" ? seasonRange(team.sport, seasonLabel(team.sport, opts.to)).from : opts.from;
  const seasonMatches = l.matches.filter((m) => m.teamId === team.id && m.reviewed && m.date >= seasonFrom && m.date <= opts.to);
  const view = adapter.season(seasonMatches, { players: l.players.filter((p) => p.teamId === team.id), individuals: vis.individuals, locale });
  const range = rangeWords(seasonFrom, opts.to, locale);
  const ss = packSponsors(l, club.id, opts.to, "season");
  const seasonStrip = ss.main ? { text: stripText(ss, locale), marks: null } : null;
  const seasonMarks = marksFor(ss, "card", locale);
  const seasonIds = sponsorIdsOn(ss, "season");
  const frame = { colours: club.colours, strip: seasonStrip, fictional: demo, tag: null, subline: `${team.name} · ${range}`, ...(notice ? { notice } : {}) };
  if (vis.results && seasonMatches.some((m) => adapter.counts(m))) {
    const cards: Array<[string, Card, string]> = [
      ["season/season-in-numbers.png", { ...frame, card: "numbers", kicker: t("graphic.season", {}, locale), team: club.name, numbers: view.numbers, formLabel: t("graphic.form", {}, locale), form: view.form }, view.recordCaption],
      ...view.leaders.map((ld): [string, Card, string] => [`season/${ld.slug}.png`, { ...frame, card: "leader", kicker: ld.title, name: ld.name, value: ld.value, unit: ld.unit, detail: ld.detail }, ld.caption]),
    ];
    if (view.milestones.length) cards.push(["season/milestones.png", { ...frame, card: "milestones", kicker: t("graphic.milestones", {}, locale), items: view.milestones.map((x) => ({ date: dateWords(x.date, locale, "short"), text: x.text })), empty: t("graphic.noMilestones", {}, locale) }, t("season.milestones.caption", { count: view.milestones.length, list: view.milestones.map((x) => x.text).join(" ") }, locale)]);
    for (const [path, card, caption] of cards) {
      if (!clear([JSON.stringify(card), caption], `The season card ${path}`)) continue;
      jobs.push({ kind: "card", path, card, marks: seasonMarks, sponsorIds: seasonIds, matchId: null, catchUp: false });
      captions.push({ file: path, date: opts.to, type: t("pack.kind.season", {}, locale), caption: withNotice(caption), postedNow: false });
    }
  }
  if (view.playerTable.rows.length) {
    jobs.push({ kind: "text", path: "players/stats.csv", content: [view.playerTable.columns, ...view.playerTable.rows, ...(notice ? [[notice]] : [])].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n", mime: "text/csv" });
  }

  // Sponsors: what they received (checked posts), what's in this pack, and what they'd have had.
  const tallies = new Map<string, SponsorTally>();
  const tally = (id: string) => {
    if (!tallies.has(id)) tallies.set(id, { sponsorId: id, name: l.sponsors.find((s) => s.id === id)?.name ?? "Sponsor", received: 0, inPack: 0, wouldHave: 0 });
    return tallies.get(id)!;
  };
  for (const j of jobs) if (j.kind !== "text") for (const id of j.sponsorIds) {
    const x = tally(id);
    x.inPack++;
    if (j.catchUp) x.wouldHave++;
  }
  const clubAndLeague = new Set([club.id, club.parentId]);
  for (const d of l.deals.filter((d) => clubAndLeague.has(d.orgId) && d.termStart <= opts.to && d.termEnd >= opts.from)) {
    const x = tally(d.sponsorId);
    const dels = new Set(l.deliverables.filter((v) => v.dealId === d.id).map((v) => v.id));
    const placements = new Set(l.placements.filter((p) => dels.has(p.deliverableId)).map((p) => p.id));
    x.received += new Set(l.evidence.filter((e) => placements.has(e.placementId) && e.review.status === "confirmed" && e.postedAt >= opts.from && e.postedAt <= opts.to).map((e) => e.url)).size;
  }
  const sponsors = [...tallies.values()].sort((a, b) => a.name.localeCompare(b.name));
  for (const sp of sponsors) {
    const files = jobs.filter((j) => j.kind !== "text" && j.sponsorIds.includes(sp.sponsorId)).map((j) => [j.path, j.kind === "text" ? "" : j.catchUp ? "yes" : "no"]);
    jobs.push({ kind: "text", path: `sponsors/${slug(sp.name)}-in-this-pack.csv`, content: [["file", "posted_now"], ...files, ...(notice ? [[notice]] : [])].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n", mime: "text/csv" });
    if (l.deals.some((d) => d.sponsorId === sp.sponsorId && l.deliverables.some((v) => v.dealId === d.id))) {
      jobs.push({ kind: "text", path: `sponsors/${slug(sp.name)}-report.html`, content: reportToHtml(buildReport(l, sp.sponsorId, opts.to), null, opts.today), mime: "text/html" });
    }
  }

  const plan: PackPlan = { team, club, sport: team.sport, from: opts.from, to: opts.to, mode: opts.mode, jobs, captions, sponsors, alreadyPosted, warnings, blocked };
  jobs.push({ kind: "text", path: "captions.csv", content: [t("pack.captions.header", {}, locale), ...captions.map((c) => [c.file, c.date, c.type, c.caption, c.postedNow ? "yes" : "no"].map(csvCell).join(","))].join("\r\n") + "\r\n", mime: "text/csv" });
  jobs.push({ kind: "text", path: "summary.html", content: buildSummary(l, plan, view, locale, opts.today), mime: "text/html" });
  jobs.push({ kind: "text", path: "README.txt", content: [...(notice ? [notice] : []), t("pack.readme", { team: `${club.name} ${team.name}`, range, made: dateWords(opts.today, locale) }, locale), ...(vis.reason ? [vis.reason] : []), ...warnings.filter((w) => w !== vis.reason)].join("\r\n\r\n") + "\r\n", mime: "text/plain" });
  return { ok: true, plan };
}

/**
 * One result's graphic, as the pack would draw it (for a preview with the
 * build animation). Null when the match has no result graphic or the team
 * may not publish results.
 */
export function resultGraphic(l: Ledger, matchId: string, style: Layout, today: string, locale: Locale = DEFAULT_LOCALE): { sport: "football"; spec: GraphicSpec; marks: MarkRefs | null } | { sport: "cricket"; spec: CricketSpec; marks: MarkRefs | null } | null {
  const m = l.matches.find((x) => x.id === matchId);
  const team = m ? l.organisations.find((o) => o.id === m.teamId) : null;
  const club = team ? l.organisations.find((o) => o.id === team.parentId) : null;
  if (!m || !team || !club || !m.ourSide || !adapterFor(m.sport).hasResultGraphic(m) || !visibilityFor(team).results) return null;
  const vis = visibilityFor(team);
  const s = packSponsors(l, club.id, m.date, "feed");
  const tag = isCatchUp(m.date, today) ? t("graphic.catchUp", {}, locale) : null;
  const marks = marksFor(s, "result", locale);
  const notice = l.settings.fanMade ? { notice: l.settings.fanMade } : {};
  if (m.sport === "football") return { sport: "football", spec: { brief: footballBrief(m, club, s, vis.individuals, l.settings.demo, locale), photo: null, fictional: l.settings.demo, layout: style, pack: { omitNext: true, tag }, ...notice }, marks };
  return { sport: "cricket", spec: { result: { ...cricketResult(m, club, s, vis.individuals, l.settings.demo, tag, locale), ...notice }, format: "feed", layout: style }, marks };
}

/** The file name for the ZIP. */
export function packFileName(plan: PackPlan): string {
  return `${slug(plan.club.name)}-${slug(plan.team.name)}-${plan.mode === "weekly" ? "week" : "season"}-pack-${plan.from}-to-${plan.to}.zip`;
}
