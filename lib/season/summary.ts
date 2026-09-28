import { t, type Locale } from "../i18n";
import type { FootballMatch, Ledger } from "../ledger/schema";
import { escapeHtml as e } from "../proof/report";
import type { SeasonView } from "../sport/adapter";
import { footballTable } from "../sport/football/table";
import { OUTCOME_LETTER } from "../sport/types";
import { adapterFor } from "../sport/registry";
import type { PackPlan } from "./pack";
import { dateWords, rangeWords } from "./words";

/**
 * One page for the committee: the record, leaders, milestones, what each
 * sponsor received (or would have, had every result been posted), the
 * results in the pack, and a league table only when the results are
 * complete. Self-contained HTML: no scripts, nothing loaded from elsewhere.
 */
export function buildSummary(l: Ledger, plan: PackPlan, view: SeasonView, locale: Locale, today: string): string {
  const L = locale;
  const adapter = adapterFor(plan.sport);
  const inPack = new Map(plan.jobs.flatMap((j) => (j.kind === "result" || j.kind === "cricket" ? [[j.matchId, j.catchUp] as const] : [])));
  const matches = l.matches.filter((m) => m.teamId === plan.team.id && m.reviewed && m.date >= plan.from && m.date <= plan.to).sort((a, b) => a.date.localeCompare(b.date));
  const resultWord = (m: (typeof matches)[number]) => {
    if (m.sport === "football") {
      const d = m.football;
      if (d.status === "postponed") return t("summary.status.postponed", {}, L);
      if (d.status === "abandoned") return t("summary.status.abandoned", {}, L);
      if (d.status === "awarded") return t("summary.status.awarded", { winner: d.awardedTo === "home" ? m.home : m.away }, L);
    } else {
      const d = m.cricket;
      if (d.result === "abandoned") return t("summary.status.abandonedNoPlay", {}, L);
      if (d.result === "conceded") return t("summary.status.conceded", { winner: d.winner === "home" ? m.home : m.away }, L);
      if (!adapter.scoreText(m)) return t("summary.status.noResult", {}, L);
    }
    return `${OUTCOME_LETTER[adapter.outcome(m)]} · ${adapter.scoreText(m)}`;
  };
  const note = (m: (typeof matches)[number]) => {
    if (plan.alreadyPosted.includes(m.id)) return t("summary.note.alreadyPosted", {}, L);
    if (inPack.has(m.id)) return inPack.get(m.id) ? t("summary.note.postedNow", {}, L) : t("summary.note.new", {}, L);
    if (!adapter.hasResultGraphic(m)) return t("summary.note.textOnly", {}, L);
    return t("summary.note.left", {}, L);
  };

  const resultsRows = matches.map((m) => `<tr><td class="date">${e(dateWords(m.date, L, "short"))}</td><td>${e(m.home)} v ${e(m.away)}</td><td class="res">${e(resultWord(m))}</td><td class="${inPack.get(m.id) ? "now" : ""}">${e(note(m))}</td></tr>`).join("");

  let table = "";
  if (plan.sport === "football") {
    const comps = l.competitions.filter((c): c is Extract<typeof c, { sport: "football" }> => c.sport === "football" && c.kind === "league" && matches.some((m) => m.competitionId === c.id));
    const tables = comps.map((c) => ({ c, r: footballTable(c, l.matches.filter((m): m is FootballMatch => m.sport === "football")) }));
    const ok = tables.find((x) => x.r.ok);
    if (ok && ok.r.ok) {
      table = `<section><h2>${e(t("summary.table", {}, L))} · ${e(ok.c.name)}</h2><table><thead><tr>${["summary.col.team", "summary.col.p", "summary.col.w", "summary.col.d", "summary.col.l", "summary.col.gd", "summary.col.pts"].map((k) => `<th>${e(t(k as Parameters<typeof t>[0], {}, L))}</th>`).join("")}</tr></thead><tbody>${ok.r.rows.map((r) => `<tr class="${r.team === plan.club.name ? "us" : ""}"><td>${e(r.team)}${r.level ? " *" : ""}</td><td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td><td>${r.goalDifference}</td><td><b>${r.points}</b></td></tr>`).join("")}</tbody></table>${ok.r.rows.some((r) => r.level) ? `<p class="muted">* ${e(t("summary.level", {}, L))}</p>` : ""}</section>`;
    } else {
      table = `<section><h2>${e(t("summary.table", {}, L))}</h2><p class="muted">${e(t("summary.noTable", { team: plan.club.name }, L))}</p></section>`;
    }
  }

  if (plan.sport === "cricket") table = `<section><h2>${e(t("summary.table", {}, L))}</h2><p class="muted">${e(t("summary.noTableCricket", {}, L))}</p></section>`;

  const sponsorRows = plan.sponsors.map((s) => `<tr><td>${e(s.name)}</td><td>${s.received}</td><td>${s.inPack}</td><td>${s.wouldHave}</td></tr>`).join("");

  return `<!DOCTYPE html>
<html lang="${e(L)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>${e(t("summary.kicker", { team: `${plan.club.name} ${plan.team.name}` }, L))}</title>
<style>
  :root { --ink:#0e1512; --ink-2:#4a5a52; --rule:#d6ded9; --ok:#1b7f4c; --night:#0a110e; --volt:#d7ff3f; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f1f4f2; color: var(--ink); font: 14px/1.45 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; font-variant-numeric: tabular-nums; }
  .doc { max-width: 820px; margin: 0 auto; background: #fff; }
  header { background: var(--night); color: #edf2ee; padding: 28px 36px 24px; position: relative; }
  header::before { content: ""; position: absolute; left: 36px; top: 0; width: 56px; height: 5px; background: var(--volt); }
  .kicker { margin: 0; font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: #a7b7ae; }
  h1 { margin: 6px 0 0; font: 800 38px/1 "Barlow Condensed", "Arial Narrow", Impact, sans-serif; text-transform: uppercase; }
  .fict { margin: 10px 0 0; font-size: 12px; font-weight: 600; color: #a7b7ae; }
  main { padding: 20px 36px 28px; }
  section { margin: 0 0 22px; }
  h2 { font: 800 20px/1.1 "Barlow Condensed", "Arial Narrow", Impact, sans-serif; text-transform: uppercase; letter-spacing: .02em; margin: 0 0 8px; padding-top: 8px; border-top: 2px solid var(--ink); }
  .nums { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 8px; }
  .nums div { border: 1px solid var(--rule); border-radius: 6px; padding: 8px 10px; }
  .nums b { display: block; font: 800 30px/1 "Barlow Condensed", "Arial Narrow", Impact, sans-serif; }
  .nums span { font-size: 11px; color: var(--ink-2); letter-spacing: .06em; }
  .form { margin-top: 8px; font-weight: 700; letter-spacing: .3em; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--rule); vertical-align: top; }
  th { font-size: 11px; color: var(--ink-2); border-bottom: 1.5px solid var(--ink); }
  td.date { white-space: nowrap; }
  td.res { white-space: nowrap; font-weight: 700; }
  td.now { color: var(--ok); font-weight: 700; }
  tr.us td { font-weight: 700; }
  ul { margin: 0; padding-left: 18px; }
  .muted { color: var(--ink-2); }
  footer { border-top: 1px solid var(--rule); padding: 12px 36px 24px; font-size: 12px; color: var(--ink-2); }
  @page { size: A4; margin: 12mm; }
  @media print { body { background: #fff; } header { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body>
<div class="doc">
<header>
  <p class="kicker">${e(t("summary.kicker", { team: `${plan.club.name} ${plan.team.name}` }, L))}</p>
  <h1>${e(rangeWords(plan.from, plan.to, L))}</h1>
  ${l.settings.demo ? `<p class="fict">${e(t("summary.fictional", {}, L))}</p>` : ""}
  ${l.settings.fanMade ? `<p class="fict">${e(l.settings.fanMade)}</p>` : ""}
</header>
<main>
<section><h2>${e(t("summary.record", {}, L))}</h2>
  <div class="nums">${view.numbers.map((n) => `<div><b>${e(n.value)}</b><span>${e(n.label)}</span></div>`).join("")}</div>
  ${view.form.length ? `<p class="form">${e(t("graphic.form", {}, L))} ${view.form.map((o) => e(OUTCOME_LETTER[o])).join(" ")}</p>` : ""}
</section>
${view.leaders.length ? `<section><h2>${e(t("summary.leaders", {}, L))}</h2><ul>${view.leaders.map((x) => `<li><b>${e(x.title)}</b>: ${e(x.name)}, ${x.value} ${e(x.unit)} <span class="muted">(${e(x.detail)})</span></li>`).join("")}</ul></section>` : ""}
<section><h2>${e(t("summary.milestones", {}, L))}</h2>${view.milestones.length ? `<ul>${view.milestones.map((x) => `<li>${e(x.text)}</li>`).join("")}</ul>` : `<p class="muted">${e(t("summary.noMilestones", {}, L))}</p>`}</section>
<section><h2>${e(t("summary.sponsors", {}, L))}</h2>${plan.sponsors.length ? `<table><thead><tr><th>${e(t("summary.col.sponsor", {}, L))}</th><th>${e(t("summary.col.received", {}, L))}</th><th>${e(t("summary.col.inPack", {}, L))}</th><th>${e(t("summary.col.wouldHave", {}, L))}</th></tr></thead><tbody>${sponsorRows}</tbody></table>` : `<p class="muted">${e(t("summary.noSponsors", {}, L))}</p>`}</section>
<section><h2>${e(t("summary.results", {}, L))}</h2>${matches.length ? `<table><thead><tr><th>${e(t("summary.col.date", {}, L))}</th><th>${e(t("summary.col.match", {}, L))}</th><th>${e(t("summary.col.result", {}, L))}</th><th>${e(t("summary.col.note", {}, L))}</th></tr></thead><tbody>${resultsRows}</tbody></table>` : `<p class="muted">${e(t("summary.noResults", {}, L))}</p>`}</section>
${table}
${plan.warnings.length ? `<section><h2>${e(t("summary.warnings", {}, L))}</h2><ul>${plan.warnings.map((w) => `<li>${e(w)}</li>`).join("")}</ul></section>` : ""}
</main>
<footer>${e(t("summary.method", { made: dateWords(today, L) }, L))}${l.settings.fanMade ? ` ${e(l.settings.fanMade)}.` : ""}</footer>
</div>
</body>
</html>
`;
}
