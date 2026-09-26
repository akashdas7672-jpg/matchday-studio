// Ported from Sponsor Proof (akashdas-dasnogood/sponsor-proof-with-git@d6f5cf3, lib/report.ts). Logic unchanged.
/**
 * Sponsor recap: default editable content, Markdown export and a print-first
 * HTML document. All numbers come from the calculation result; nothing is
 * estimated. Facts (schedule, evidence, gaps) are kept apart from
 * recommendations (discussion questions).
 */
import type { CalcResult, CommitmentResult, EvidenceAssessment } from "./calc";
import { formatDate } from "./dates";
import { formatInteger, formatQuantity } from "./decimal";
import type { Dataset, RecapEdits } from "./types";

export const SYNTHETIC_LABEL = "Sample data: fictional club, fictional sponsor, invented figures. Not a real report.";

export function suggestedRenewalQuestions(ds: Dataset, calc: CalcResult): string[] {
  const q: string[] = [];
  for (const r of calc.commitments) {
    const c = r.commitment;
    const label = `${c.commitment_id} (${c.description})`;
    if (r.status === "Missing Evidence") {
      q.push(`${label} was due ${formatDate(c.due_date)} and has no verified evidence as of ${formatDate(calc.as_of)}. Did it happen? If so, what record can be added; if not, should it be rescheduled, substituted or credited?`);
    } else if (r.status === "Partial") {
      q.push(`${label} shows ${formatQuantity(r.verified_quantity)} of ${formatQuantity(c.quantity_promised)} ${c.unit} verified. What caused the shortfall, and how should the remaining ${formatQuantity(c.quantity_promised - r.verified_quantity)} ${c.unit} be handled?`);
    } else if (r.status === "Not Yet Due") {
      q.push(`${label} is due ${formatDate(c.due_date)}. What is the plan to deliver it and to capture evidence at the time?`);
    }
    if (r.overdelivery > 0) {
      q.push(`${label} was delivered ${formatQuantity(r.overdelivery)} ${c.unit} above the promise. Should the extra delivery be recognised in the next agreement?`);
    }
  }
  if (calc.summary.unverified_evidence > 0) {
    q.push(`${calc.summary.unverified_evidence} evidence row${calc.summary.unverified_evidence === 1 ? "" : "s"} are still unverified. Who will review them before the renewal conversation, and what would make verification quicker next season?`);
  }
  if (calc.flags.some((f) => f.code === "UNIT_MISMATCH")) {
    q.push("Some evidence was recorded in different units from the commitment. Should the next agreement define each unit of delivery precisely?");
  }
  if (calc.platforms.length > 0) {
    q.push("Which platform metrics matter most to you for next season? Impressions here are non-unique exposures, not unique people.");
  }
  q.push("Which forms of evidence (photos, screenshots, printed copies, attendance notes) would you like the club to collect as standard next season?");
  return q;
}

/** Short fingerprint of the figures a recap depends on. */
export function resultsFingerprint(calc: CalcResult): string {
  const s = calc.summary;
  const rows = calc.commitments.map((r) => `${r.commitment.commitment_id}:${r.status}:${r.verified_quantity}/${r.commitment.quantity_promised}`).join(",");
  return `${calc.as_of}|${calc.period_start}|${calc.period_end}|${s.met}/${s.partial}/${s.missing_evidence}/${s.not_yet_due}|${rows}`.slice(0, 200);
}

export function defaultRecap(ds: Dataset, calc: CalcResult): RecapEdits {
  const s = calc.summary;
  const sponsor = ds.settings.sponsor_name || "our sponsor";
  return {
    headline: `${s.met} of ${s.total} commitments met, ${s.partial} partial, ${s.missing_evidence} missing evidence, ${s.not_yet_due} not yet due`,
    introduction: `This recap sets out what ${ds.settings.club_name || "the club"} promised ${sponsor} for the period ${formatDate(calc.period_start)} to ${formatDate(calc.period_end)}, what has been verified as delivered as of ${formatDate(calc.as_of)}, and where evidence is still missing. Only evidence checked by a reviewer counts toward delivery.`,
    renewal_questions: suggestedRenewalQuestions(ds, calc),
    closing_note: "Figures are verified delivery counts, not estimates of value. The club does not claim monetary return, attributable sales or renewal likelihood from this data.",
    narrative: "",
    narrative_source: "none",
    built_from: resultsFingerprint(calc),
    edited: false,
  };
}

export function methodologyLines(ds: Dataset, calc: CalcResult): string[] {
  return [
    `Reporting period: ${formatDate(calc.period_start)} to ${formatDate(calc.period_end)}. Results calculated as of ${formatDate(calc.as_of)}.`,
    "Only evidence explicitly marked verified by a reviewer, dated inside the reporting period and on or before the report date, and recorded in the commitment's unit counts toward verified delivery.",
    "Evidence is imported as unverified. A URL or file name is a reference to where proof lives, not confirmation that its content was checked.",
    "Each commitment is calculated separately. Quantities in different units are never added together and no overall score is produced.",
    "Fulfilment is shown capped at 100%. Delivery above the promise is reported separately as overdelivery.",
    "Rows that repeat another row's date, quantity, unit and reference for the same commitment are treated as the same delivery and counted once unless a reviewer confirms they are distinct.",
    "Duplicate evidence IDs and social post IDs are collapsed when identical and flagged for review when they conflict. The first row is kept unless a reviewer chooses the other version.",
    "Status rules: Met = verified quantity meets or exceeds the promise. Not Yet Due = below the promise and the due date has not passed. Partial = below the promise, due date passed, some verified delivery. Missing Evidence = due date passed and no verified delivery.",
    "Social metrics are reported per platform. Impressions are non-unique exposures and are never presented as unique people. No monetary return, attributable sales or renewal probability is estimated.",
    "All figures are calculated in the browser from the data above. Any written summary restates these figures and cites the evidence or figure IDs it draws on; sentences without a source are flagged for review.",
  ];
}

export function provenanceLine(ds: Dataset): string {
  if (ds.synthetic) return "Sample data for a fictional club and sponsor.";
  return `Data entered and reviewed in a Sponsor Proof browser session${ds.settings.reviewer_name ? ` by ${ds.settings.reviewer_name}` : ""}. Nothing was fetched from external systems.`;
}

function evidenceStatusLabel(a: EvidenceAssessment): string {
  const s = a.evidence.status;
  if (s === "verified") return a.counted ? "Verified, counted" : "Verified, not counted";
  if (s === "rejected") return "Rejected";
  return "Unverified";
}

function evidenceNotes(a: EvidenceAssessment): string {
  return [a.evidence.reviewer_note, ...a.exclusion_reasons.filter((x) => !x.startsWith("not yet verified") && !x.startsWith("rejected"))].filter(Boolean).join("; ");
}

function gapLine(r: CommitmentResult): string {
  return `${r.commitment.description}. Verified ${formatQuantity(r.verified_quantity)} of ${formatQuantity(r.commitment.quantity_promised)} ${r.commitment.unit}, due ${formatDate(r.commitment.due_date)}.${r.unverified_quantity > 0 ? ` ${formatQuantity(r.unverified_quantity)} ${r.commitment.unit} await review.` : ""}`;
}

/* ---------------- Markdown ---------------- */

function mdCell(v: string | number): string {
  return String(v).replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function mdTable(headers: string[], rows: Array<Array<string | number>>): string {
  const head = `| ${headers.map(mdCell).join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.map(mdCell).join(" | ")} |`);
  return [head, sep, ...body].join("\n");
}

export function recapToMarkdown(ds: Dataset, calc: CalcResult, recap: RecapEdits): string {
  const { settings } = ds;
  const out: string[] = [];
  out.push(`# Sponsorship delivery recap: ${settings.sponsor_name || "Sponsor"}`);
  out.push(`${settings.club_name || "Club"} · ${formatDate(calc.period_start)} to ${formatDate(calc.period_end)}`);
  if (ds.synthetic) out.push(`> **${SYNTHETIC_LABEL}**`);
  out.push(`**Figures as of:** ${formatDate(calc.as_of)}  \n**Checked by:** ${settings.reviewer_name || "not recorded"}  \n**Data source:** ${provenanceLine(ds)}`);
  out.push(`## ${recap.headline}`);
  out.push(recap.introduction);

  if (recap.narrative.trim()) {
    out.push(`## Narrative summary`);
    out.push(`_${recap.narrative_source === "ai" ? `AI-generated with ${recap.narrative_model ?? "model"} from validated figures and reviewed by the club.` : "Template text generated from validated figures; no AI involved."}_`);
    out.push(recap.narrative);
  }

  out.push("## Delivery schedule");
  out.push(
    mdTable(
      ["ID", "Commitment", "Promised", "Verified", "Overdelivery", "Awaiting review (not counted)", "Deadline", "Status"],
      calc.commitments.map((r) => [
        r.commitment.commitment_id,
        r.commitment.description,
        `${formatQuantity(r.commitment.quantity_promised)} ${r.commitment.unit}`,
        `${formatQuantity(r.verified_quantity)} ${r.commitment.unit} (${formatQuantity(r.fulfillment_pct)}%)`,
        r.overdelivery > 0 ? `${formatQuantity(r.overdelivery)} ${r.commitment.unit}` : "none",
        `${formatQuantity(r.unverified_quantity)} ${r.commitment.unit}`,
        formatDate(r.commitment.due_date),
        r.status,
      ]),
    ),
  );
  out.push(
    mdTable(
      ["Count", "Met", "Partial", "Missing Evidence", "Not Yet Due", "Verified evidence rows", "Unverified rows (not counted)"],
      [[calc.summary.total, calc.summary.met, calc.summary.partial, calc.summary.missing_evidence, calc.summary.not_yet_due, calc.summary.verified_evidence, calc.summary.unverified_evidence]],
    ),
  );

  out.push("## Gaps and outstanding commitments");
  const outstanding = calc.commitments.filter((r) => r.status !== "Met");
  out.push(outstanding.length === 0 ? "_All commitments are met._" : outstanding.map((r) => `- **${r.commitment.commitment_id}**, ${r.status}: ${gapLine(r)}`).join("\n"));
  const open = calc.flags.filter((f) => f.severity !== "info");
  out.push("### Data problems still open");
  out.push(open.length === 0 ? "_None._" : open.map((f) => `- ${f.message}`).join("\n"));

  if (calc.platforms.length > 0) {
    out.push("## Platform metrics");
    out.push("Impressions are non-unique exposures, not unique people. Figures are reported per platform and are not combined into a reach total.");
    out.push(mdTable(["Platform", "Posts", "Impressions (non-unique exposures)", "Engagements", "Clicks", "Metric IDs"], calc.platforms.map((p) => [p.platform, p.posts, formatInteger(p.impressions), formatInteger(p.engagements), formatInteger(p.clicks), Object.values(p.metric_ids).join(", ")])));
  }

  out.push("## Discussion questions (recommendations, not findings)");
  out.push(recap.renewal_questions.filter((q) => q.trim()).map((q, i) => `${i + 1}. ${q}`).join("\n"));

  out.push("## Appendix: evidence references and reviewer status");
  for (const r of calc.commitments) {
    out.push(`### ${r.commitment.commitment_id}: ${r.commitment.description}`);
    if (r.evidence.length === 0) {
      out.push("_No evidence recorded._");
      continue;
    }
    out.push(
      mdTable(
        ["Evidence ID", "Date", "Quantity", "Reference", "Reviewer status", "Notes"],
        r.evidence.map((a) => [a.evidence.evidence_id, formatDate(a.evidence.date), `${formatQuantity(a.evidence.quantity)} ${a.evidence.unit}`, a.evidence.source_reference || "(missing reference)", evidenceStatusLabel(a), evidenceNotes(a)]),
      ),
    );
  }
  if (calc.orphan_evidence.length > 0) {
    out.push("### Evidence referencing unknown commitments (not counted)");
    out.push(mdTable(["Evidence ID", "Commitment ID", "Date", "Quantity", "Reference"], calc.orphan_evidence.map((a) => [a.evidence.evidence_id, a.evidence.commitment_id, formatDate(a.evidence.date), `${formatQuantity(a.evidence.quantity)} ${a.evidence.unit}`, a.evidence.source_reference || "(missing reference)"])));
  }

  out.push("## Methodology");
  out.push(methodologyLines(ds, calc).map((l) => `- ${l}`).join("\n"));
  if (recap.closing_note.trim()) {
    out.push("## Closing note");
    out.push(recap.closing_note);
  }
  out.push(`_Prepared with Sponsor Proof. ${provenanceLine(ds)}_`);
  if (ds.synthetic) out.push(`> ${SYNTHETIC_LABEL}`);
  return out.join("\n\n") + "\n";
}

/* ---------------- HTML (print-first) ---------------- */

export function escapeHtml(s: string | number): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

type Cell = { v: string | number; cls?: string };
const c = (v: string | number, cls?: string): Cell => ({ v, cls });

function htmlTable(headers: Array<string | { h: string; cls?: string }>, rows: Cell[][], caption?: string): string {
  const head = `<thead><tr>${headers.map((h) => (typeof h === "string" ? `<th scope="col">${escapeHtml(h)}</th>` : `<th scope="col" class="${h.cls ?? ""}">${escapeHtml(h.h)}</th>`)).join("")}</tr></thead>`;
  const body = rows.map((r) => `<tr>${r.map((cell) => `<td${cell.cls ? ` class="${cell.cls}"` : ""}>${escapeHtml(cell.v)}</td>`).join("")}</tr>`).join("");
  return `<table>${caption ? `<caption>${escapeHtml(caption)}</caption>` : ""}${head}<tbody>${body}</tbody></table>`;
}

function paragraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function statusClass(status: string): string {
  return `status status-${status.toLowerCase().replace(/\s+/g, "-")}`;
}

export function recapToHtml(ds: Dataset, calc: CalcResult, recap: RecapEdits): string {
  const { settings } = ds;
  const sponsor = settings.sponsor_name || "Sponsor";
  const title = `Sponsorship delivery recap: ${sponsor}`;
  const s = calc.summary;
  const sections: string[] = [];

  sections.push(`<section class="lead"><h2>${escapeHtml(recap.headline)}</h2>${paragraphs(recap.introduction)}</section>`);

  if (recap.narrative.trim()) {
    sections.push(`<section><h2>Narrative summary</h2><p class="source">${recap.narrative_source === "ai" ? `AI-generated with ${escapeHtml(recap.narrative_model ?? "model")} from validated figures and reviewed by the club.` : "Template text generated from validated figures; no AI involved."}</p>${paragraphs(recap.narrative)}</section>`);
  }

  sections.push(`<section><h2>Delivery schedule</h2>
${htmlTable(
    ["ID", "Commitment", { h: "Promised", cls: "num" }, { h: "Verified", cls: "num" }, { h: "Overdelivery", cls: "num" }, { h: "Awaiting review", cls: "num" }, "Deadline", "Status"],
    calc.commitments.map((r) => [
      c(r.commitment.commitment_id, "id"),
      c(r.commitment.description, "desc"),
      c(`${formatQuantity(r.commitment.quantity_promised)} ${r.commitment.unit}`, "num"),
      c(`${formatQuantity(r.verified_quantity)} ${r.commitment.unit} (${formatQuantity(r.fulfillment_pct)}%)`, "num verified"),
      c(r.overdelivery > 0 ? `${formatQuantity(r.overdelivery)} ${r.commitment.unit}` : "none", "num"),
      c(`${formatQuantity(r.unverified_quantity)} ${r.commitment.unit}`, "num"),
      c(formatDate(r.commitment.due_date), "date"),
      c(r.status, statusClass(r.status)),
    ]),
    "Promised versus reviewer-verified delivery, one row per commitment. Verified figures are green. Awaiting review is never counted.",
  )}
<dl class="counts"><div><dt>Commitments</dt><dd>${s.total}</dd></div><div><dt>Met</dt><dd class="verified">${s.met}</dd></div><div><dt>Partial</dt><dd>${s.partial}</dd></div><div><dt>Missing Evidence</dt><dd>${s.missing_evidence}</dd></div><div><dt>Not Yet Due</dt><dd>${s.not_yet_due}</dd></div><div><dt>Unverified rows</dt><dd>${s.unverified_evidence}</dd></div></dl>
</section>`);

  const outstanding = calc.commitments.filter((r) => r.status !== "Met");
  const open = calc.flags.filter((f) => f.severity !== "info");
  sections.push(`<section><h2>Gaps and outstanding commitments</h2>${
    outstanding.length === 0 ? "<p>All commitments are met.</p>" : `<ul class="gaps">${outstanding.map((r) => `<li><span class="id">${escapeHtml(r.commitment.commitment_id)}</span> <span class="${statusClass(r.status)}">${escapeHtml(r.status)}</span> ${escapeHtml(gapLine(r))}</li>`).join("")}</ul>`
  }<h3>Data problems still open</h3>${open.length === 0 ? "<p>None.</p>" : `<ul class="flags">${open.map((f) => `<li>${escapeHtml(f.message)}</li>`).join("")}</ul>`}</section>`);

  if (calc.platforms.length > 0) {
    sections.push(`<section><h2>Platform metrics</h2><p>Impressions are non-unique exposures, not unique people. Figures are reported per platform and are not combined into a reach total.</p>${htmlTable(
      ["Platform", { h: "Posts", cls: "num" }, { h: "Impressions (non-unique exposures)", cls: "num" }, { h: "Engagements", cls: "num" }, { h: "Clicks", cls: "num" }, "Metric IDs"],
      calc.platforms.map((p) => [c(p.platform), c(p.posts, "num"), c(formatInteger(p.impressions), "num"), c(formatInteger(p.engagements), "num"), c(formatInteger(p.clicks), "num"), c(Object.values(p.metric_ids).join(" "), "id")]),
    )}</section>`);
  }

  const questions = recap.renewal_questions.filter((q) => q.trim());
  sections.push(`<section class="recommendations"><h2>Discussion questions</h2><p class="source">Recommendations for the renewal conversation, not findings.</p>${questions.length === 0 ? "<p>None recorded.</p>" : `<ol>${questions.map((q) => `<li>${escapeHtml(q)}</li>`).join("")}</ol>`}</section>`);

  const appendixBlocks = calc.commitments
    .map((r) => {
      const table =
        r.evidence.length === 0
          ? `<p class="source">No evidence recorded.</p>`
          : htmlTable(
              ["Evidence ID", "Date", { h: "Quantity", cls: "num" }, "Reference", "Reviewer status", "Notes"],
              r.evidence.map((a) => [
                c(a.evidence.evidence_id, "id"),
                c(formatDate(a.evidence.date), "date"),
                c(`${formatQuantity(a.evidence.quantity)} ${a.evidence.unit}`, "num"),
                c(a.evidence.source_reference || "(missing reference)", "ref"),
                c(evidenceStatusLabel(a), a.evidence.status === "verified" ? "verified" : a.evidence.status === "rejected" ? "warn" : ""),
                c(evidenceNotes(a), "notes"),
              ]),
            );
      return `<div class="appendix-item"><h3><span class="id">${escapeHtml(r.commitment.commitment_id)}</span> ${escapeHtml(r.commitment.description)}</h3>${table}</div>`;
    })
    .join("");
  const orphans =
    calc.orphan_evidence.length > 0
      ? `<div class="appendix-item"><h3>Evidence referencing unknown commitments (not counted)</h3>${htmlTable(["Evidence ID", "Commitment ID", "Date", { h: "Quantity", cls: "num" }, "Reference"], calc.orphan_evidence.map((a) => [c(a.evidence.evidence_id, "id"), c(a.evidence.commitment_id, "id"), c(formatDate(a.evidence.date), "date"), c(`${formatQuantity(a.evidence.quantity)} ${a.evidence.unit}`, "num"), c(a.evidence.source_reference || "(missing reference)", "ref")]))}</div>`
      : "";
  sections.push(`<section class="appendix"><h2>Appendix: evidence references and reviewer status</h2><p class="source">A reference points to where proof lives. It confirms nothing on its own; only rows a reviewer verified count, and those are marked in green.</p>${appendixBlocks}${orphans}</section>`);

  sections.push(`<section class="methodology"><h2>Methodology</h2><ul>${methodologyLines(ds, calc).map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>${recap.closing_note.trim() ? `<h3>Closing note</h3>${paragraphs(recap.closing_note)}` : ""}</section>`);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&family=Barlow+Condensed:wght@600;700&display=swap" rel="stylesheet">
<style>
  :root { --ink:#10243A; --steel:#E8EDF2; --cobalt:#244BDB; --green:#226246; --rust:#A04320; --muted:#4A5A6B; --rule:#C9D2DC; }
  * { box-sizing: border-box; }
  html { background: var(--steel); }
  body { margin: 0; color: var(--ink); font-family: "IBM Plex Sans", "Segoe UI", Arial, sans-serif; font-size: 11pt; line-height: 1.45; font-variant-numeric: tabular-nums; }
  .doc { max-width: 210mm; margin: 0 auto; padding: 18mm 16mm 24mm; background: #fff; min-height: 100vh; }
  .cover { border-bottom: 2px solid var(--ink); padding-bottom: 6mm; margin-bottom: 8mm; }
  .kicker { font-size: 9pt; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); margin: 0 0 3mm; }
  h1 { font-family: "Barlow Condensed", "Arial Narrow", Impact, sans-serif; font-weight: 700; font-size: 34pt; line-height: 1; margin: 0 0 2mm; letter-spacing: .005em; }
  .sub { font-size: 13pt; margin: 0 0 4mm; }
  .meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(45mm, 1fr)); gap: 2mm 6mm; margin: 0; font-size: 9.5pt; }
  .meta dt { color: var(--muted); font-weight: 500; }
  .meta dd { margin: 0; font-weight: 600; }
  .synthetic { margin-top: 3mm; color: var(--rust); font-size: 9pt; }
  h2 { font-size: 15pt; font-weight: 700; margin: 0 0 3mm; padding-top: 2mm; border-top: 1px solid var(--rule); }
  section { margin: 0 0 8mm; }
  section.lead h2 { border-top: 0; padding-top: 0; font-size: 17pt; }
  h3 { font-size: 11.5pt; font-weight: 600; margin: 5mm 0 2mm; }
  p { margin: 0 0 2.5mm; }
  .source { color: var(--muted); font-size: 9.5pt; }
  table { border-collapse: collapse; width: 100%; font-size: 9.5pt; margin: 0 0 3mm; }
  caption { caption-side: bottom; text-align: left; color: var(--muted); font-size: 8.5pt; padding-top: 1.5mm; }
  th, td { text-align: left; vertical-align: top; padding: 1.8mm 2mm; border-bottom: 1px solid var(--rule); }
  th { font-weight: 600; border-bottom: 1.5px solid var(--ink); background: #fff; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  td.date { white-space: nowrap; }
  td.desc { min-width: 40mm; }
  .id, td.id { font-family: "IBM Plex Mono", ui-monospace, Menlo, monospace; font-size: 9pt; }
  td.ref, td.notes { overflow-wrap: anywhere; word-break: break-word; max-width: 60mm; }
  .verified, td.verified, dd.verified { color: var(--green); font-weight: 600; }
  .warn { color: var(--rust); font-weight: 600; }
  .status { font-weight: 600; white-space: nowrap; }
  .status-met { color: var(--green); }
  .status-partial, .status-missing-evidence { color: var(--rust); }
  .status-not-yet-due { color: var(--ink); }
  .counts { display: grid; grid-template-columns: repeat(6, 1fr); gap: 2mm; margin: 2mm 0 0; border-top: 1px solid var(--rule); padding-top: 2mm; }
  .counts dt { font-size: 8.5pt; color: var(--muted); }
  .counts dd { margin: 0; font-size: 16pt; font-weight: 600; line-height: 1.1; }
  ul, ol { margin: 0 0 3mm; padding-left: 5mm; }
  li { margin-bottom: 1.5mm; }
  .gaps li, .flags li { overflow-wrap: anywhere; }
  .code { font-family: "IBM Plex Mono", ui-monospace, Menlo, monospace; font-size: 8.5pt; color: var(--rust); }
  .recommendations { border: 1px solid var(--rule); padding: 4mm 5mm 2mm; }
  .recommendations h2 { border-top: 0; padding-top: 0; }
  .appendix-item { margin-bottom: 5mm; }
  footer { border-top: 1px solid var(--rule); margin-top: 8mm; padding-top: 3mm; color: var(--muted); font-size: 8.5pt; }
  @page { size: A4; margin: 16mm 14mm 18mm; }
  @media print {
    html, body { background: #fff; }
    .doc { max-width: none; padding: 0; min-height: 0; }
    thead { display: table-header-group; }
    tr, li, .appendix-item h3, .counts { break-inside: avoid; page-break-inside: avoid; }
    h1, h2, h3 { break-after: avoid; page-break-after: avoid; }
    section { break-inside: auto; }
    .appendix { break-before: page; page-break-before: always; }
    .recommendations { break-inside: avoid; }
    a { color: inherit; text-decoration: none; }
  }
  @media screen and (max-width: 640px) {
    .doc { padding: 20px 16px 40px; }
    h1 { font-size: 26pt; }
    .counts { grid-template-columns: repeat(3, 1fr); }
    table { display: block; overflow-x: auto; }
  }
</style>
</head>
<body>
<main class="doc">
  <header class="cover">
    <p class="kicker">Sponsorship delivery recap</p>
    <h1>${escapeHtml(sponsor)}</h1>
    <p class="sub">${escapeHtml(settings.club_name || "Club")} · ${escapeHtml(formatDate(calc.period_start))} to ${escapeHtml(formatDate(calc.period_end))}</p>
    <dl class="meta">
      <div><dt>Figures as of</dt><dd>${escapeHtml(formatDate(calc.as_of))}</dd></div>
      <div><dt>Checked by</dt><dd>${escapeHtml(settings.reviewer_name || "not recorded")}</dd></div>
      <div><dt>Data source</dt><dd>${escapeHtml(provenanceLine(ds))}</dd></div>
    </dl>
    ${ds.synthetic ? `<div class="synthetic" role="note">${escapeHtml(SYNTHETIC_LABEL)}</div>` : ""}
  </header>
  ${sections.join("\n")}
  <footer>Prepared with Sponsor Proof. Figures are calculated directly from the data; nothing in this document was estimated by AI. No monetary return, attributable sales or renewal probability is claimed. ${ds.synthetic ? escapeHtml(SYNTHETIC_LABEL) : escapeHtml(provenanceLine(ds))}</footer>
</main>
</body>
</html>
`;
}
