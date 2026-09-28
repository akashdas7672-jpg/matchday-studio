import { describe, expect, it } from "vitest";
import { suggestPromises } from "@/lib/contract/suggest";
import { buildCopyPackText } from "@/lib/copyPack";
import { reviewLink } from "@/lib/ledger/actions";
import { checkLink } from "@/lib/ledger/links";
import { readDate } from "@/lib/season/dates";
import { planPack } from "@/lib/season/pack";
import { pacing } from "@/lib/sponsors/gaps";
import { SHEETS, importWorkbook, sheetForCsv, workbookFromCsv, type SheetRows } from "@/lib/sponsors/importSheet";
import { buildReport, reportToHtml, reportToMarkdown } from "@/lib/sponsors/report";
import { checkList } from "@/lib/sponsors/work";
import { readFootballPaste } from "@/lib/sport/football/read";
import { makeBrief } from "../helpers";
import { CONTRACT, PASTE, TODAY, clockAt, withContract, withResults, workbook } from "../season/fanDemo";

/**
 * The fan-made demo pack supplied with the brief (tests/fixtures/fan-demo):
 * the paste file, Halden Bank's contract and the club's workbook, through
 * the same actions the screens use.
 */

const NOTICE = "Fan-made demo — sponsors and figures are fictional; not affiliated with Arsenal FC";
const imported = async () => {
  const l = await withContract(withResults());
  const r = importWorkbook(l, await workbook(), { reviewer: "Demo reviewer", today: TODAY, clock: clockAt("2026-09-28T09:20:00.000Z") });
  if (!r.ok) throw new Error(r.error);
  return r;
};
const deliverable = (l: Awaited<ReturnType<typeof imported>>["ledger"], ext: string) => l.deliverables.find((d) => d.externalId === ext)!;

describe("the paste file reads cleanly", () => {
  it("five results, nothing to check, names with Ø and ã kept, the penalty marked", () => {
    const r = readFootballPaste(PASTE, { clubName: "Arsenal", teamName: "First Team", aliases: [], seasonLabel: "2026/27", today: TODAY });
    expect(r.unread).toEqual([]);
    expect(r.drafts.map((d) => [d.date, d.home, d.away, d.football.homeGoals, d.football.awayGoals])).toEqual([
      ["2026-08-21", "Arsenal", "Coventry City", 3, 0],
      ["2026-08-31", "Aston Villa", "Arsenal", 0, 1],
      ["2026-09-06", "Arsenal", "Chelsea", 2, 1],
      ["2026-09-12", "Sunderland", "Arsenal", 0, 2],
      ["2026-09-19", "Brighton & Hove Albion", "Arsenal", 3, 0],
    ]);
    expect(r.drafts.flatMap((d) => d.flags)).toEqual([]);
    expect(r.drafts.flatMap((d) => d.football.goals.map((g) => `${g.scorer}${g.penalty ? " (pen)" : ""}`))).toEqual(["Havertz", "Saka", "Ødegaard", "Saka", "Havertz", "Ødegaard", "Guimarães", "Saka (pen)"]);
  });

  it("a weekday that matches the season's year confirms it; one that doesn't is still flagged", () => {
    expect(readDate("Fri 21 Aug", "2026/27")).toMatchObject({ date: "2026-08-21", notes: [] });
    expect(readDate("21 Aug", "2026/27").notes.join(" ")).toMatch(/No year given/);
    expect(readDate("Sat 21 Aug", "2026/27").notes.join(" ")).toMatch(/No year given.*says Saturday, but 2026-08-21 is a Friday/);
  });
});

describe("the contract gives Halden Bank's three promises", () => {
  it("clauses 2.1, 2.2 and 2.3, word for word, and nothing from 1.1, 3 or 4", () => {
    const s = suggestPromises(CONTRACT);
    expect(s.map((p) => [p.clause.ref, p.what, p.quantity, p.channel])).toEqual([
      ["2.1", "Logo on every result graphic", 38, "matchday_graphics"],
      ["2.2", "Dedicated Instagram posts", 10, "instagram"],
      ["2.3", "“Full-time, presented by Halden Bank” in every result caption", null, "matchday_graphics"],
    ]);
    for (const p of s) expect(CONTRACT).toContain(p.clause.quote);
    expect(s[0].counts).toEqual(["feed"]);
  });
});

describe("Import from spreadsheet", () => {
  it("reads the four sheets, matches Halden to its contract, and says what it did", async () => {
    const { report } = await imported();
    expect(report.sheets.map((s) => [s.sheet, s.rowsRead, s.added, s.matched, s.skipped.length])).toEqual([
      ["Sponsors", 4, 3, 1, 0],
      ["Deliverables", 9, 6, 3, 0],
      ["Posts", 22, 22, 0, 0],
      ["Outcomes", 4, 4, 0, 0],
    ]);
    expect(report.otherSheets).toEqual(["README", "Summary", "Goals"]);
    expect(report.sheets[1].notes.join(" ")).toMatch(/D-01 is the promise already confirmed from the contract, clause 2\.1/);
    expect(report.fanMade).toBe(NOTICE);
  });

  it("sponsors, tiers, fees, promises and measured results land where they belong", async () => {
    const { ledger: l } = await imported();
    const deal = (name: string) => l.deals.find((d) => l.sponsors.find((s) => s.id === d.sponsorId)?.name === name)!;
    expect(["Halden Bank", "Voltrix EV", "Stride Health", "Maple & Rye Coffee"].map((n) => deal(n).tier)).toEqual(["title", "powered_by", "official_partner", "associate"]);
    expect(deal("Voltrix EV").valuePence).toBe(65_000_000);
    expect(l.sponsors.find((s) => s.name === "Voltrix EV")!.wording).toBe("Stats powered by Voltrix");
    expect(deal("Halden Bank").contract?.name).toBe("halden-bank-contract-DEMO.txt");
    expect(l.deliverables.filter((d) => d.dealId === deal("Halden Bank").id)).toHaveLength(3);
    expect(deliverable(l, "D-06")).toMatchObject({ pace: "per_match", quantity: 38, clause: { ref: "Sch. 3, cl. 1" }, confirmedBy: "Demo reviewer" });
    expect(deal("Stride Health").result).toEqual({ label: "App downloads with code POTM26", value: 512, unit: "downloads", source: "App store attribution (fictional)", recordedAt: "2026-09-26" });
    expect(deal("Halden Bank").result?.unit).toBe("clicks");
  });

  it("a post counts toward a promise only if deliverables_covered lists it", async () => {
    const { ledger: l } = await imported();
    const posts = (ext: string) => l.placements.filter((p) => p.deliverableId === deliverable(l, ext).id).map((p) => p.postRef);
    // P-019 (Brighton's result graphic, posted without the logo) covers the caption credit, not the logo.
    expect(posts("D-01")).toEqual(["P-001", "P-007", "P-011", "P-016"]);
    expect(posts("D-03")).toContain("P-019");
    expect(posts("D-06")).toEqual(["P-003", "P-009", "P-013", "P-021"]);
  });

  it("a post counts as proven only with checked_by; the rest wait for a check", async () => {
    const { ledger: l } = await imported();
    const byPost = new Map(l.placements.map((p) => [p.id, p.postRef]));
    const state = (ref: string) => [...new Set(l.evidence.filter((e) => byPost.get(e.placementId) === ref).map((e) => (e.review.status === "confirmed" ? `${e.review.by}@${e.review.at.slice(0, 10)}` : e.review.status)))];
    expect(state("P-001")).toEqual(["Demo reviewer@2026-08-22"]);
    for (const ref of ["P-019", "P-020", "P-021", "P-022"]) expect(state(ref)).toEqual(["pending"]);
  });

  it("the sponsor view: Brighton's logo gap, the missing Sunderland POTM card and the unchecked Brighton posts", async () => {
    const { ledger: l } = await imported();
    const halden = pacing(l, deliverable(l, "D-01"), TODAY)!;
    expect(halden).toMatchObject({ due: 5, posted: 4, checked: 4 });
    expect(halden.gaps).toEqual([{ date: "2026-09-19", match: "Brighton & Hove Albion 3–0 Arsenal", why: "P-019 (result graphic) was posted but doesn't count toward this: Logo missing from the graphic; caption credit only" }]);
    const potm = pacing(l, deliverable(l, "D-06"), TODAY)!;
    expect(potm).toMatchObject({ due: 5, posted: 4, checked: 3, waiting: 1 });
    expect(potm.gaps).toEqual([{ date: "2026-09-12", match: "Sunderland 0–2 Arsenal", why: null }]);
    expect(pacing(l, deliverable(l, "D-02"), TODAY)).toMatchObject({ due: 1, posted: 1 }); // September's partner post isn't due until the month ends
    // Links to check: the four unchecked posts, one row each (P-021 covers two promises).
    const checks = checkList(l);
    expect(checks.map((c) => c.label.split(" · ")[0])).toEqual(["P-019", "P-020", "P-021", "P-022"]);
    expect(checks[2].counts.map((c) => c.what)).toHaveLength(2);
    // Confirming P-021 once checks it for both promises.
    const done = reviewLink(l, checks[2].evidenceId, "confirmed", "Priya Nair", clockAt("2026-09-28T10:00:00.000Z"));
    expect(done.ok && done.value).toHaveLength(2);
  });

  it("the report shows what's due, the gap and who checked each post", async () => {
    const { ledger: l } = await imported();
    const r = buildReport(l, l.sponsors.find((s) => s.name === "Halden Bank")!.id, TODAY);
    expect(r.rows.map((x) => x.clauseRef)).toEqual(["2.1", "2.2", "2.3"]);
    expect(r.rows[0].pacing?.gaps).toEqual(["Brighton & Hove Albion 3–0 Arsenal, 19 Sep: P-019 (result graphic) was posted but doesn't count toward this: Logo missing from the graphic; caption credit only"]);
    const md = reportToMarkdown(r, null, TODAY);
    expect(md).toContain("No post that counts");
    expect(md).toContain("P-001 · result graphic · Arsenal 3–0 Coventry City");
    expect(md).toContain("(made up)");
    expect(r.questions[0]).toMatch(/no post that counts/);
  });

  it("importing again adds nothing twice", async () => {
    const first = await imported();
    const again = importWorkbook(first.ledger, await workbook(), { reviewer: "Demo reviewer", today: TODAY, clock: clockAt("2026-09-28T09:40:00.000Z") });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.report.sheets.map((s) => s.added)).toEqual([0, 0, 0, 0]);
    for (const k of ["sponsors", "deals", "deliverables", "placements", "evidence"] as const) expect(again.ledger[k]).toHaveLength(first.ledger[k].length);
  });

  it("CSV files, one per sheet, import exactly as the workbook does", async () => {
    const book = await workbook();
    const csv = (rows: SheetRows["rows"]) => rows.map((r) => r.map((c) => (c === null || c === undefined ? "" : `"${String(c instanceof Date ? c.toISOString().slice(0, 10) : c).replace(/"/g, '""')}"`)).join(",")).join("\r\n");
    const files = ["Sponsors", "Deliverables", "Posts", "Outcomes", "Results"].map((n) => ({ name: `arsenal-demo - ${n}.csv`, text: csv(book.find((s) => s.name === n)!.rows) }));
    const { sheets, unknown } = workbookFromCsv(files);
    expect(sheets.map((s) => s.name)).toEqual(["Sponsors", "Deliverables", "Posts", "Outcomes"]);
    expect(unknown).toEqual(["arsenal-demo - Results.csv"]);
    const l = await withContract(withResults());
    const r = importWorkbook(l, sheets, { reviewer: "Demo reviewer", today: TODAY, clock: clockAt("2026-09-28T09:20:00.000Z") });
    expect(r.ok && r.report.sheets.map((s) => [s.added, s.matched, s.skipped.length])).toEqual([[3, 1, 0], [6, 3, 0], [22, 0, 0], [4, 0, 0]]);
    expect(sheetForCsv("export.csv", ["post_id", "posted_on", "post_url", "deliverables_covered"])).toBe("Posts");
  });

  it("every skipped row says why; a sheet missing a column isn't read", async () => {
    const l = await withContract(withResults());
    const book = await workbook();
    const edit = (name: string, fn: (rows: SheetRows["rows"]) => SheetRows["rows"]) => book.map((s) => (s.name === name ? { ...s, rows: fn(s.rows.map((r) => [...r])) } : s));
    let b = edit("Sponsors", (rows) => [...rows, ["SP-BAD", "Bad Tier Ltd", "", "gold", "", "2026-08-01", "2027-05-31", "", ""], ["SP-HAL", "Halden Bank", "", "title", "", "2026-08-01", "2027-05-31", "", ""]]);
    b = b.map((s) => (s.name === "Deliverables" ? { ...s, rows: [...s.rows, ["D-99", "SP-NONE", "A promise", "Instagram feed", "", 1, "", ""], ["D-10", "SP-HAL", "Something extra", "Instagram feed", "", 1, "", "Sch. 1, cl. 2.9"]] } : s));
    b = b.map((s) =>
      s.name === "Posts"
        ? {
            ...s,
            rows: [
              ...s.rows,
              ["P-900", "2026-09-20", null, "result graphic", "Instagram feed", "https://www.instagram.com/demo.club/", "", "D-01", "", "", "", ""],
              ["P-901", "2026-09-20", null, "result graphic", "Instagram feed", "https://www.instagram.com/p/DEMO-ARS-0901/", "", "", "", "", "", ""],
              ["P-902", "2026-09-20", null, "result graphic", "Instagram feed", "https://www.instagram.com/p/DEMO-ARS-0902/", "", "D-77", "", "", "", ""],
              ["P-903", "2026-10-20", null, "result graphic", "Instagram feed", "https://www.instagram.com/p/DEMO-ARS-0903/", "", "D-01", "", "", "", ""],
            ],
          }
        : s,
    );
    b = b.map((s) => (s.name === "Outcomes" ? { ...s, rows: [...s.rows.map((r) => (r[0] === "SP-MRC" ? [r[0], r[1], r[2], "lots", r[4], r[5]] : r)), ["SP-VOL", "Second metric", "", 5, "2026-09-26", "CRM"]] } : s));
    const r = importWorkbook(l, b, { reviewer: "Demo reviewer", today: TODAY, clock: clockAt("2026-09-28T09:20:00.000Z") });
    if (!r.ok) throw new Error(r.error);
    const why = (sheet: string) => r.report.sheets.find((s) => s.sheet === sheet)!.skipped.map((k) => `${k.id}: ${k.reason}`);
    expect(why("Sponsors")).toEqual(["SP-BAD: Tier “gold” isn't one of: title, powered by, associate, official partner.", "SP-HAL: SP-HAL appears twice; the first row was used."]);
    expect(why("Deliverables")).toEqual([
      "D-99: Its sponsor SP-NONE isn't in Sponsors or the season.",
      "D-10: This sponsor's promises come from its contract, and clause “Sch. 1, cl. 2.9” isn't one confirmed from it. Confirm it from the contract instead.",
    ]);
    expect(why("Posts")).toEqual([
      expect.stringMatching(/^P-900: Its link: That looks like an Instagram page, not a single post/),
      "P-901: deliverables_covered is empty, so it counts toward nothing.",
      "P-902: D-77 isn't a promise in Deliverables, so it counts toward nothing.",
      "P-903: posted_on is after today.",
    ]);
    expect(why("Outcomes")).toEqual(["SP-MRC: It needs a metric, a value (a number), an as_of date and a source.", "SP-VOL: One measured result per deal: the first row was used."]);

    const renamed = book.map((s) => (s.name === "Posts" ? { ...s, rows: [s.rows[0].map((h) => (h === "deliverables_covered" ? "Deliverables Covered" : h)), ...s.rows.slice(1)] } : s));
    const r2 = importWorkbook(l, renamed, { reviewer: "Demo reviewer", today: TODAY, clock: clockAt("2026-09-28T09:20:00.000Z") });
    const posts = r2.ok ? r2.report.sheets.find((s) => s.sheet === "Posts")! : null;
    expect(posts?.missingColumns).toEqual(["deliverables_covered"]);
    expect(posts?.ignoredColumns).toContain("Deliverables Covered");
    expect(posts?.added).toBe(0);
  });

  it("needs a named person and a club first", async () => {
    expect(importWorkbook(withResults(), await workbook(), { reviewer: " ", today: TODAY, clock: clockAt("2026-09-28T09:20:00.000Z") })).toMatchObject({ ok: false, error: expect.stringMatching(/Add your name/) });
    expect(Object.keys(SHEETS)).toEqual(["Sponsors", "Deliverables", "Posts", "Outcomes"]);
  });
});

describe("Instagram story links", () => {
  it("one story is a single post; a highlights reel or a profile isn't", () => {
    expect(checkLink("https://www.instagram.com/stories/demo.matchday/3901001/")).toMatchObject({ ok: true, platform: "instagram" });
    expect(checkLink("https://www.instagram.com/stories/highlights/17912345678/").ok).toBe(false);
    expect(checkLink("https://www.instagram.com/stories/demo.matchday/").ok).toBe(false);
  });
});

describe("the fan-made notice, in the app and on every export", () => {
  it("is set by a professional club's name, by the contract's words, or by the workbook", async () => {
    expect(withResults().settings.fanMade).toBe(NOTICE);
    expect((await imported()).ledger.settings.fanMade).toBe(NOTICE);
  });

  it("on every pack graphic, caption, summary, README and CSV", async () => {
    const { ledger: l } = await imported();
    const r = planPack(l, { teamId: l.settings.teamId!, from: "2026-08-01", to: TODAY, mode: "catch_up", style: "scoreline", today: TODAY, madeAt: `${TODAY}T10:00:00.000Z` });
    if (!r.ok) throw new Error(r.error);
    for (const j of r.plan.jobs) {
      if (j.kind === "result") expect(j.spec.notice, j.path).toBe(NOTICE);
      else if (j.kind === "card") expect(j.card.notice, j.path).toBe(NOTICE);
      else if (j.kind === "text") expect(j.content, j.path).toContain(NOTICE);
    }
    expect(r.plan.captions.every((c) => c.caption.endsWith(NOTICE))).toBe(true);
  });

  it("on the sponsor report (HTML and Markdown) and the Matchday caption file", async () => {
    const { ledger: l } = await imported();
    const report = buildReport(l, l.sponsors[0].id, TODAY);
    expect(reportToHtml(report, null, TODAY).split(NOTICE).length - 1).toBeGreaterThanOrEqual(2);
    expect(reportToMarkdown(report, null, TODAY).split(NOTICE).length - 1).toBe(2);
    const brief = makeBrief();
    const pack = { source: "sample" as const, model: null, generatedAt: `${TODAY}T10:00:00.000Z`, caption: "Full time.", voiceover: "It finished.", cta: "Next up." };
    const text = buildCopyPackText(brief, pack as never, { caption: pack.caption, voiceover: pack.voiceover, cta: pack.cta }, false, [], NOTICE);
    expect(text).toContain(`NOTE: ${NOTICE}.`);
    expect(text).toContain(`Full time.\n\n${NOTICE}`);
  });

  it("no crests or club logos: nothing in the season can hold one", async () => {
    const { ledger: l } = await imported();
    expect(l.organisations.every((o) => !("logo" in o))).toBe(true);
    expect(l.sponsors.every((s) => s.logo === null)).toBe(true);
  });
});
