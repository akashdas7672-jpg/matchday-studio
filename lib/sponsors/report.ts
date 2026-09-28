import { CHANNEL_NAMES, PLATFORM_NAMES, type Platform } from "../ledger/links";
import { toProofDataset } from "../ledger/proof";
import type { Ledger } from "../ledger/schema";
import { deliverableProgress } from "../ledger/status";
import { calculate, citableIds, type CalcResult } from "../proof/calc";
import type { Dataset } from "../proof/types";
import { escapeHtml } from "../proof/report";
import { forbiddenClaims, validateNarrative } from "../proof/narrative";
import { coversLine, dayMonthYear, money, termLine } from "./format";
import { gapWords, pacing, placementLabel } from "./gaps";

/**
 * The sponsor report and renewal pack. Read-only, one sponsor, as of a date.
 * Every figure comes from the season: stages from lib/ledger/status.ts and
 * the checked totals and statuses from Sponsor Proof's calculation (via the
 * bridge), so the two can't disagree. Nothing is estimated. Exports are a
 * self-contained HTML file (no scripts, no fonts or images from elsewhere)
 * and Markdown, both with the methodology at the foot.
 */

export type RowStatus = "delivered" | "part" | "nothing" | "in_progress";

export const STATUS_WORDS: Record<RowStatus, string> = {
  delivered: "Delivered",
  part: "Part delivered",
  nothing: "Nothing checked",
  in_progress: "In progress",
};

export interface ReportPost {
  ref: string;
  label: string;
  platform: Platform;
  url: string;
  postedAt: string;
  state: "checked" | "waiting" | "turned_down";
  by: string | null;
  at: string | null;
  note: string;
}

export interface ReportRow {
  ref: string;
  sponsorDeal: string;
  what: string;
  where: string;
  clauseRef: string;
  clauseQuote: string;
  confirmedBy: string;
  /** null: every one of them. */
  promised: number | null;
  unit: string;
  made: number;
  posted: number;
  /** Exact, from the calculation; never more than promised for the bar, but the full count is kept. */
  checked: number;
  target: number;
  overdelivery: number;
  dueDate: string;
  status: RowStatus;
  posts: ReportPost[];
  /** For a paced promise: what's due so far and which matches have no post that counts. */
  pacing: { words: string; gaps: string[] } | null;
}

export interface ReportDeal {
  title: string;
  covers: string;
  term: string;
  value: string | null;
  contractName: string | null;
  contractSha256: string | null;
  result: { label: string; value: number; unit: string; source: string; recordedAt: string } | null;
}

export interface SponsorReport {
  sponsor: string;
  club: string;
  asOf: string;
  periodStart: string;
  periodEnd: string;
  demo: boolean;
  /** A fan-made demo's notice, shown at the top and foot. */
  fanMade: string | null;
  deals: ReportDeal[];
  rows: ReportRow[];
  totals: { promises: number; target: number; made: number; posted: number; checked: number; waiting: number };
  checkers: string[];
  confirmers: string[];
  summary: string;
  questions: string[];
  /** For a claim-checked AI summary: the calculation it may cite. */
  proof: { dataset: Dataset; calc: CalcResult };
}

export const FICTIONAL_LABEL = "Fictional example: the club, sponsors, people, posts and links are invented. Not a real report.";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function buildReport(l: Ledger, sponsorId: string, asOf: string): SponsorReport {
  const sponsor = l.sponsors.find((s) => s.id === sponsorId);
  const deals = l.deals.filter((d) => d.sponsorId === sponsorId).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const periodStart = deals.reduce((m, d) => (d.termStart < m ? d.termStart : m), deals[0]?.termStart ?? asOf);
  const periodEnd = deals.reduce((m, d) => (d.termEnd > m ? d.termEnd : m), deals[0]?.termEnd ?? asOf);
  const club = l.organisations.find((o) => o.id === l.settings.clubId)?.name ?? l.organisations.find((o) => o.kind === "club")?.name ?? "";
  const bridge = toProofDataset(l, sponsorId, { asOf, periodStart, periodEnd, reviewerName: l.settings.reviewerName });
  const calc = calculate(bridge.dataset);
  const byRef = new Map(calc.commitments.map((r) => [r.commitment.commitment_id, r]));
  const refOfLink = new Map([...bridge.linkRef.entries()]);

  const rows: ReportRow[] = bridge.deliverables.map((d) => {
    const ref = bridge.promiseRef.get(d.id)!;
    const r = byRef.get(ref)!;
    const p = deliverableProgress(l, d, asOf);
    const deal = deals.find((x) => x.id === d.dealId)!;
    const status: RowStatus = r.status === "Met" ? "delivered" : r.status === "Partial" ? "part" : r.status === "Missing Evidence" ? "nothing" : "in_progress";
    const posts: ReportPost[] = p.placements
      .flatMap((s) => {
        const label = placementLabel(l, s.placement, d.what);
        const links = l.evidence.filter((e) => e.placementId === s.placement.id && refOfLink.has(e.id) && e.postedAt <= asOf);
        return links.map((e): ReportPost => {
          const decided = e.review.status !== "pending" && e.review.at <= `${asOf}T23:59:59.999Z` ? e.review : null;
          return {
            ref: refOfLink.get(e.id)!,
            label,
            platform: e.platform,
            url: e.url,
            postedAt: e.postedAt,
            state: decided?.status === "confirmed" ? "checked" : decided?.status === "rejected" ? "turned_down" : "waiting",
            by: decided ? decided.by : null,
            at: decided ? decided.at.slice(0, 10) : null,
            note: decided ? decided.note : "",
          };
        });
      })
      .sort((a, b) => a.postedAt.localeCompare(b.postedAt) || Number(a.ref.slice(1)) - Number(b.ref.slice(1)));
    return {
      ref,
      sponsorDeal: deal.title,
      what: d.what,
      where: CHANNEL_NAMES[d.channel],
      clauseRef: d.clause.ref,
      clauseQuote: d.clause.quote.replace(/\s+/g, " ").trim(),
      confirmedBy: d.confirmedBy,
      promised: d.quantity,
      unit: d.unit,
      made: p.made,
      posted: p.posted,
      checked: r.verified_quantity,
      target: r.commitment.quantity_promised,
      overdelivery: r.overdelivery,
      dueDate: d.periodEnd,
      status,
      posts,
      pacing: (() => {
        const pc = pacing(l, d, asOf);
        return pc ? { words: pc.words, gaps: pc.gaps.map(gapWords) } : null;
      })(),
    };
  });

  const totals = {
    promises: rows.length,
    target: rows.reduce((n, r) => n + r.target, 0),
    made: rows.reduce((n, r) => n + Math.min(r.made, r.target), 0),
    posted: rows.reduce((n, r) => n + Math.min(r.posted, r.target), 0),
    checked: rows.reduce((n, r) => n + Math.min(r.checked, r.target), 0),
    waiting: new Set(rows.flatMap((r) => r.posts.filter((p) => p.state === "waiting").map((p) => p.url))).size,
  };
  const checkers = [...new Set(rows.flatMap((r) => r.posts.filter((p) => p.state === "checked").map((p) => p.by!)))].sort();
  const confirmers = [...new Set(rows.map((r) => r.confirmedBy))].sort();
  const reportDeals: ReportDeal[] = deals.map((d) => ({
    title: d.title,
    covers: coversLine(l, d),
    term: termLine(d),
    value: d.valuePence !== null ? money(d.valuePence) : null,
    contractName: d.contract?.name ?? null,
    contractSha256: d.contract?.sha256 ?? null,
    result: d.result,
  }));

  const sponsorName = sponsor?.name ?? "the sponsor";
  const clubName = club || "The club";
  const summary = [
    `As of ${dayMonthYear(asOf)}, ${clubName} has delivered ${totals.checked} of the ${totals.target} things promised to ${sponsorName} across ${plural(totals.promises, "promise")}, each one live and checked by a named person.`,
    totals.posted > totals.checked ? `${plural(totals.posted - totals.checked, "more is", "more are")} live and waiting for a check.` : "",
    periodEnd >= asOf ? `The deal runs until ${dayMonthYear(periodEnd)}.` : `The deal ended on ${dayMonthYear(periodEnd)}.`,
  ]
    .filter(Boolean)
    .join(" ");

  const questions: string[] = [];
  for (const r of rows) {
    if (r.overdelivery > 0) questions.push(`${r.what}: ${r.checked} checked against ${r.target} promised. Should the next deal recognise the extra ${r.overdelivery}?`);
    else if (r.status === "part" || r.status === "nothing") questions.push(`${r.what}: ${r.checked} of ${r.target} checked by the end of the deal. What happened, and should the rest be made up, swapped or credited?`);
  }
  if (totals.waiting > 0) questions.push(`${plural(totals.waiting, "link is", "links are")} still waiting for a check. Who will check them before you meet?`);
  for (const d of reportDeals) if (d.result) questions.push(`${d.result.label}: ${d.result.value} ${d.result.unit}. Is this the measure you'd like to track next season, and is anything else worth recording?`);
  questions.push("Which platforms and which kinds of post matter most to you next season?");

  for (const r of rows) if (r.pacing?.gaps.length) questions.unshift(`${r.what}: ${r.pacing.gaps.length === 1 ? "one match has" : `${r.pacing.gaps.length} matches have`} no post that counts (${r.pacing.gaps.join("; ")}). How should it be made good?`);
  return { sponsor: sponsorName, club: clubName, asOf, periodStart, periodEnd, demo: l.settings.demo, fanMade: l.settings.fanMade, deals: reportDeals, rows, totals, checkers, confirmers, summary, questions, proof: { dataset: bridge.dataset, calc } };
}

/* ---------------- A claim-checked AI summary (optional) ---------------- */

export interface CheckedSummary {
  text: string;
  ok: boolean;
  problems: string[];
}

/** Sponsor Proof's rules: every factual sentence cites a figure or link that exists, and no ROI or renewal-odds claims. */
export function checkSummary(report: SponsorReport, text: string): CheckedSummary {
  const v = validateNarrative(text, citableIds(report.proof.dataset, report.proof.calc));
  const forbidden = forbiddenClaims(text);
  const problems = [
    ...v.checks.filter((c) => c.status === "uncited").map((c) => `No source for: “${c.sentence}”`),
    ...v.checks.filter((c) => c.status === "unknown_id").map((c) => `Cites something that isn't in the report: “${c.sentence}”`),
    ...forbidden.map((s) => `Makes a claim this report never makes: “${s}”`),
  ];
  return { text, ok: v.ok && forbidden.length === 0, problems };
}

/** Citations like [M-P1-VERIFIED] or [L4] become the report's own refs: (P1), (L4). */
export function readableCitations(text: string): string {
  return text.replace(/\[([A-Za-z0-9._:/-]+)\]/g, (_, id: string) => {
    const m = /^M-(P\d+)-/.exec(id);
    return `(${m ? m[1] : id})`;
  });
}

/* ---------------- Methodology ---------------- */

export function methodology(r: SponsorReport, aiSummary: boolean): string[] {
  return [
    `Figures as of ${dayMonthYear(r.asOf)}. Only posts live on or before that date, and checks made on or before it, are counted.`,
    `Each promise was confirmed against the contract's own words${r.confirmers.length ? ` by ${r.confirmers.join(", ")}` : ""}, and quotes its clause.`,
    "Made: graphics made in Matchday Studio showing the sponsor, plus things logged by hand, such as an LED board. Made alone never counts as delivered.",
    "Posted: a link to the live post was recorded. Each link was checked only for the right shape for its platform; the app never visits, reads or scrapes the posts.",
    `Checked: a named person opened the link and confirmed the post${r.checkers.length ? ` (${r.checkers.join(", ")})` : ""}. Only checked posts count as delivered. Turned-down links are listed but not counted.`,
    "One post can count for more than one promise. For example, a result graphic on Instagram with the logo counts for Instagram posts and for the logo on matchday graphics. A link from one platform never proves a promise on another.",
    "Counts are exact and each promise is counted separately, using Sponsor Proof's method: no estimates, no overall score, and delivery above a promise is shown rather than added elsewhere.",
    "A measured result, where shown, was entered by the club with its source. It is reported, not calculated. This report does not claim a return on investment, sales caused by the sponsorship, or how likely renewal is.",
    ...(aiSummary ? ["The AI summary was written from these figures and checked before it was included: every sentence with a figure cites a row of this report."] : []),
  ];
}

/* ---------------- Markdown ---------------- */

const mdCell = (v: string | number) => String(v).replace(/\|/g, "\\|").replace(/\n/g, " ");
const mdTable = (head: string[], rows: Array<Array<string | number>>) => [`| ${head.map(mdCell).join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(mdCell).join(" | ")} |`)].join("\n");
const promisedText = (r: ReportRow) => (r.promised === null ? `All (${r.target} made)` : `${r.promised} ${r.unit}`);
const postState = (p: ReportPost) => (p.state === "checked" ? `Checked by ${p.by}, ${dayMonthYear(p.at!)}` : p.state === "turned_down" ? `Turned down by ${p.by}${p.note ? `: ${p.note}` : ""} (not counted)` : "Live, waiting for a check (not counted)");

export function reportToMarkdown(r: SponsorReport, aiSummary: string | null, generatedAt: string): string {
  const out: string[] = [];
  out.push(`# ${r.sponsor}: sponsorship report`);
  out.push(`${r.club} · ${dayMonthYear(r.periodStart)} to ${dayMonthYear(r.periodEnd)} · figures as of ${dayMonthYear(r.asOf)}`);
  if (r.demo) out.push(`> **${FICTIONAL_LABEL}**`);
  if (r.fanMade) out.push(`> **${r.fanMade}**`);
  out.push(`**Delivered and checked:** ${r.totals.checked} of ${r.totals.target}  \n**Posted:** ${r.totals.posted}  \n**Made:** ${r.totals.made}`);
  out.push(r.summary);
  if (aiSummary) out.push(`### Summary (written by AI, checked against the figures)\n\n${readableCitations(aiSummary)}`);
  const results = r.deals.filter((d) => d.result);
  if (results.length) {
    out.push("## Measured result");
    out.push(results.map((d) => `- **${d.result!.label}: ${d.result!.value} ${d.result!.unit}.** Source: ${d.result!.source}, recorded ${dayMonthYear(d.result!.recordedAt)}. Reported by the club, not calculated.`).join("\n"));
  }
  out.push("## Promised and delivered");
  out.push(mdTable(["Ref", "Promise", "Promised", "Made", "Posted", "Checked", "Status", "Clause"], r.rows.map((x) => [x.ref, `${x.what} (${x.where})`, promisedText(x), x.made, x.posted, x.checked, STATUS_WORDS[x.status], x.clauseRef ? `${x.clauseRef}: “${x.clauseQuote}”` : `“${x.clauseQuote}”`])));
  out.push("## The posts");
  for (const x of r.rows) {
    out.push(`### ${x.ref} ${x.what}`);
    if (x.pacing) out.push(`**So far:** ${x.pacing.words}.${x.pacing.gaps.length ? `\n\n**No post that counts:**\n${x.pacing.gaps.map((g) => `- ${g}`).join("\n")}` : ""}`);
    out.push(x.posts.length ? mdTable(["Ref", "Posted", "What", "Where", "Link", "Checked"], x.posts.map((p) => [p.ref, dayMonthYear(p.postedAt), p.label, PLATFORM_NAMES[p.platform], r.demo || r.fanMade ? `${p.url} (made up)` : p.url, postState(p)])) : "_No posts yet._");
  }
  out.push("## For the renewal conversation");
  out.push("_Questions to discuss, not findings._");
  out.push(r.questions.map((q, i) => `${i + 1}. ${q}`).join("\n"));
  out.push("## The deal");
  out.push(r.deals.map((d) => `- **${d.title}**: ${d.covers}, ${d.term}${d.value ? `, ${d.value}` : ""}.${d.contractName ? ` Measured against “${d.contractName}” (SHA-256 ${d.contractSha256!.slice(0, 16)}…).` : ""}`).join("\n"));
  out.push("## How this report was made");
  out.push(methodology(r, Boolean(aiSummary)).map((m) => `- ${m}`).join("\n"));
  out.push(`_Prepared with Matchday Studio on ${dayMonthYear(generatedAt)}. Nothing in this report was posted, fetched or estimated by the app._`);
  if (r.demo) out.push(`> ${FICTIONAL_LABEL}`);
  if (r.fanMade) out.push(`> ${r.fanMade}`);
  return out.join("\n\n") + "\n";
}

/* ---------------- HTML (self-contained, print-ready) ---------------- */

const e = escapeHtml;

function bar(x: ReportRow): string {
  const scale = Math.max(x.target, x.posted, 1);
  const pct = (n: number) => `${((Math.max(0, n) / scale) * 100).toFixed(1)}%`;
  const checked = Math.min(x.checked, scale);
  const waiting = Math.max(0, Math.min(x.posted, scale) - checked);
  const made = Math.max(0, Math.min(x.made, scale) - checked - waiting);
  return `<span class="bar" aria-hidden="true"><span class="bar__c" style="width:${pct(checked)}"></span><span class="bar__p" style="width:${pct(waiting)}"></span><span class="bar__m" style="width:${pct(made)}"></span></span>`;
}

function link(p: ReportPost, demo: boolean): string {
  const short = p.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  return demo ? `<span class="url">${e(short)}</span> <span class="muted">(made up)</span>` : `<a class="url" href="${e(p.url)}" rel="noopener noreferrer">${e(short)}</a>`;
}

export function reportToHtml(r: SponsorReport, aiSummary: string | null, generatedAt: string): string {
  const title = `${r.sponsor}: sponsorship report`;
  const rows = r.rows
    .map(
      (x) => `<tr>
<td class="ref">${e(x.ref)}</td>
<td class="what"><strong>${e(x.what)}</strong><span class="muted">${e(x.where)}${x.clauseRef ? ` · clause ${e(x.clauseRef)}` : ""}</span>${bar(x)}</td>
<td class="num">${e(x.promised === null ? `All (${x.target})` : String(x.promised))}</td>
<td class="num">${x.made}</td>
<td class="num">${x.posted}</td>
<td class="num checked">${x.checked}</td>
<td class="status status--${x.status}">${e(STATUS_WORDS[x.status])}</td>
</tr>`,
    )
    .join("\n");
  const posts = r.rows
    .map((x) => {
      const items = x.posts.length
        ? `<table class="posts"><thead><tr><th scope="col">Ref</th><th scope="col">Posted</th><th scope="col">What</th><th scope="col">Link</th><th scope="col">Checked</th></tr></thead><tbody>${x.posts
            .map((p) => `<tr class="post--${p.state}"><td class="ref">${e(p.ref)}</td><td class="date">${e(dayMonthYear(p.postedAt))}</td><td>${e(p.label)} <span class="tag">${e(PLATFORM_NAMES[p.platform])}</span></td><td class="link">${link(p, r.demo || Boolean(r.fanMade))}</td><td>${e(postState(p))}</td></tr>`)
            .join("")}</tbody></table>`
        : `<p class="muted">No posts yet.</p>`;
      return `<div class="promise"><h3><span class="ref">${e(x.ref)}</span> ${e(x.what)}</h3><blockquote>${x.clauseRef ? `<span class="muted">Clause ${e(x.clauseRef)}:</span> ` : ""}“${e(x.clauseQuote)}”<span class="muted"> Confirmed by ${e(x.confirmedBy)}.</span></blockquote>${x.pacing ? `<p class="pace"><strong>So far:</strong> ${e(x.pacing.words)}.</p>${x.pacing.gaps.length ? `<p class="gap"><strong>No post that counts:</strong></p><ul class="gaps">${x.pacing.gaps.map((g) => `<li>${e(g)}</li>`).join("")}</ul>` : ""}` : ""}${items}</div>`;
    })
    .join("\n");
  const results = r.deals.filter((d) => d.result);

  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>${e(title)}</title>
<style>
  :root { --ink:#0e1512; --ink-2:#4a5a52; --rule:#d6ded9; --paper:#fff; --bg:#f1f4f2; --ok:#1b7f4c; --ok-soft:#cfe9da; --warn:#7a5d00; --danger:#b42318; --night:#0a110e; --volt:#d7ff3f; }
  * { box-sizing: border-box; }
  html { background: var(--bg); }
  body { margin: 0; color: var(--ink); font: 15px/1.5 -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; font-variant-numeric: tabular-nums; }
  .doc { max-width: 900px; margin: 0 auto; background: var(--paper); min-height: 100vh; }
  .cover { background: var(--night); color: #edf2ee; padding: 40px 48px 32px; position: relative; }
  .cover::before { content: ""; position: absolute; left: 48px; top: 0; width: 64px; height: 6px; background: var(--volt); }
  .kicker { margin: 0 0 8px; font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: #a7b7ae; }
  h1 { margin: 0; font-family: "Barlow Condensed", "Arial Narrow", "Helvetica Neue Condensed", Impact, sans-serif; font-weight: 800; font-size: 56px; line-height: .95; text-transform: uppercase; letter-spacing: .01em; }
  .sub { margin: 10px 0 0; color: #a7b7ae; }
  .pace { margin: 6px 0; font-size: 13px; }
  .gap { margin: 6px 0 2px; font-size: 13px; color: #9a3412; }
  ul.gaps { margin: 0 0 8px; padding-left: 18px; font-size: 13px; color: #9a3412; }
  .fictional { margin: 16px 0 0; display: inline-block; border: 1px solid #a7b7ae; border-radius: 4px; padding: 4px 8px; font-size: 12px; font-weight: 600; }
  .tally { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; margin: 28px 0 0; border-top: 1px solid rgba(237,242,238,.24); }
  .tally div { padding: 12px 0 0; }
  .tally dt { font-size: 12px; color: #a7b7ae; }
  .tally dd { margin: 0; font-family: "Barlow Condensed", "Arial Narrow", Impact, sans-serif; font-size: 48px; font-weight: 800; line-height: 1; }
  .tally dd small { font-size: 22px; color: #a7b7ae; font-weight: 700; }
  .tally .ok dd { color: #7ee2a0; }
  main { padding: 32px 48px 48px; }
  section { margin: 0 0 36px; }
  h2 { font-family: "Barlow Condensed", "Arial Narrow", Impact, sans-serif; text-transform: uppercase; font-size: 26px; font-weight: 800; letter-spacing: .02em; margin: 0 0 12px; padding-top: 12px; border-top: 2px solid var(--ink); }
  h3 { font-size: 16px; margin: 20px 0 6px; }
  p { margin: 0 0 10px; }
  .lead { font-size: 18px; }
  .muted { color: var(--ink-2); }
  .ai { border-left: 4px solid var(--ink); padding: 8px 14px; background: var(--bg); }
  .ai .muted { font-size: 13px; }
  .result { border: 1px solid var(--rule); border-radius: 8px; padding: 14px 16px; }
  .result strong { font-size: 20px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { text-align: left; vertical-align: top; padding: 10px 8px; border-bottom: 1px solid var(--rule); }
  th { font-size: 12px; color: var(--ink-2); font-weight: 600; border-bottom: 1.5px solid var(--ink); }
  td.num, th.num { text-align: right; white-space: nowrap; font-size: 16px; }
  td.checked { color: var(--ok); font-weight: 700; }
  td.what strong { display: block; }
  td.what .muted { display: block; font-size: 12px; margin: 2px 0 6px; }
  .ref { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; color: var(--ink-2); white-space: nowrap; }
  .bar { display: flex; height: 8px; background: #e6ebe8; border-radius: 2px; overflow: hidden; max-width: 320px; }
  .bar span { display: block; height: 100%; }
  .bar__c { background: var(--ok); }
  .bar__p { background: repeating-linear-gradient(135deg, var(--ok) 0 3px, transparent 3px 6px); }
  .bar__m { box-shadow: inset 0 0 0 1.5px #93a39a; }
  .status { font-weight: 700; white-space: nowrap; }
  .status--delivered { color: var(--ok); }
  .status--part, .status--nothing { color: var(--danger); }
  .key { font-size: 12px; color: var(--ink-2); margin-top: 8px; }
  blockquote { margin: 0 0 8px; padding: 0 0 0 12px; border-left: 3px solid var(--rule); color: var(--ink); font-size: 14px; }
  .posts { font-size: 13px; }
  .posts td.link { overflow-wrap: anywhere; word-break: break-word; max-width: 260px; }
  .posts .date { white-space: nowrap; }
  .url { color: var(--ink); }
  .tag { display: inline-block; font-size: 11px; font-weight: 600; border: 1px solid var(--rule); border-radius: 4px; padding: 0 5px; margin-left: 4px; color: var(--ink-2); }
  .post--turned_down td { color: var(--ink-2); }
  .post--turned_down td:last-child { color: var(--danger); }
  ol, ul { padding-left: 20px; margin: 0 0 10px; }
  li { margin-bottom: 6px; }
  .questions { border: 1px solid var(--rule); border-radius: 8px; padding: 16px 18px 8px; }
  .questions h2 { border-top: 0; padding-top: 0; }
  footer { border-top: 2px solid var(--ink); padding: 20px 48px 40px; font-size: 13px; color: var(--ink-2); }
  footer h2 { border: 0; padding: 0; font-size: 20px; color: var(--ink); }
  @page { size: A4; margin: 14mm 12mm 16mm; }
  @media print {
    html, body { background: #fff; }
    .doc { max-width: none; min-height: 0; }
    .cover { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    thead { display: table-header-group; }
    tr, .result, blockquote, li { break-inside: avoid; }
    h2, h3 { break-after: avoid; }
    .posts-section { break-before: page; }
    a { color: inherit; text-decoration: none; }
  }
  @media (max-width: 640px) {
    .cover, main, footer { padding-left: 16px; padding-right: 16px; }
    .cover::before { left: 16px; }
    h1 { font-size: 40px; }
    .tally dd { font-size: 36px; }
    table { display: block; overflow-x: auto; }
  }
</style>
</head>
<body>
<div class="doc">
<header class="cover">
  <p class="kicker">Sponsorship report · ${e(r.club)}</p>
  <h1>${e(r.sponsor)}</h1>
  <p class="sub">${e(dayMonthYear(r.periodStart))} to ${e(dayMonthYear(r.periodEnd))} · figures as of ${e(dayMonthYear(r.asOf))}</p>
  ${r.demo ? `<p class="fictional" role="note">${e(FICTIONAL_LABEL)}</p>` : ""}
  ${r.fanMade ? `<p class="fictional" role="note">${e(r.fanMade)}</p>` : ""}
  <dl class="tally">
    <div class="ok"><dt>Delivered and checked</dt><dd>${r.totals.checked} <small>of ${r.totals.target}</small></dd></div>
    <div><dt>Posted</dt><dd>${r.totals.posted}</dd></div>
    <div><dt>Made</dt><dd>${r.totals.made}</dd></div>
  </dl>
</header>
<main>
<section>
  <p class="lead">${e(r.summary)}</p>
  ${aiSummary ? `<div class="ai"><p class="muted">Summary written by AI from the figures below, and checked: every sentence with a figure cites a row.</p>${readableCitations(aiSummary).split(/\n{2,}/).map((p) => `<p>${e(p)}</p>`).join("")}</div>` : ""}
</section>
${
  results.length
    ? `<section><h2>Measured result</h2>${results.map((d) => `<div class="result"><strong>${e(d.result!.value)} ${e(d.result!.unit)}</strong> · ${e(d.result!.label)}<p class="muted">Source: ${e(d.result!.source)}, recorded ${e(dayMonthYear(d.result!.recordedAt))}. Reported by the club, not calculated.</p></div>`).join("")}</section>`
    : ""
}
<section>
  <h2>Promised and delivered</h2>
  <table>
    <thead><tr><th scope="col">Ref</th><th scope="col">Promise</th><th scope="col" class="num">Promised</th><th scope="col" class="num">Made</th><th scope="col" class="num">Posted</th><th scope="col" class="num">Checked</th><th scope="col">Status</th></tr></thead>
    <tbody>
${rows}
    </tbody>
  </table>
  <p class="key">Bars: solid is checked, striped is live and waiting for a check, outlined is made but not posted. Only checked posts count as delivered.</p>
</section>
<section class="posts-section">
  <h2>The posts</h2>
${posts}
</section>
<section class="questions">
  <h2>For the renewal conversation</h2>
  <p class="muted">Questions to discuss, not findings.</p>
  <ol>${r.questions.map((q) => `<li>${e(q)}</li>`).join("")}</ol>
</section>
<section>
  <h2>The deal</h2>
  <ul>${r.deals.map((d) => `<li><strong>${e(d.title)}</strong>: ${e(d.covers)}, ${e(d.term)}${d.value ? `, ${e(d.value)}` : ""}.${d.contractName ? ` Measured against “${e(d.contractName)}” <span class="ref">SHA-256 ${e(d.contractSha256!.slice(0, 16))}…</span>` : ""}</li>`).join("")}</ul>
</section>
</main>
<footer>
  <h2>How this report was made</h2>
  <ul>${methodology(r, Boolean(aiSummary)).map((m) => `<li>${e(m)}</li>`).join("")}</ul>
  <p>Prepared with Matchday Studio on ${e(dayMonthYear(generatedAt))}. Nothing in this report was posted, fetched or estimated by the app.${r.demo ? ` ${e(FICTIONAL_LABEL)}` : ""}${r.fanMade ? ` ${e(r.fanMade)}.` : ""}</p>
</footer>
</div>
</body>
</html>
`;
}

export function reportFileName(r: SponsorReport, ext: "html" | "md"): string {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug(r.sponsor) || "sponsor"}-report-${r.asOf}.${ext}`;
}
