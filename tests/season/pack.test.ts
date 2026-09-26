import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildDemoSeason } from "@/lib/demo/season";
import { drawCard } from "@/lib/graphics/cards";
import { drawResultGraphic } from "@/lib/graphics/result";
import { drawStoryGraphic } from "@/lib/graphics/story";
import type { FootballMatch, Ledger } from "@/lib/ledger/schema";
import { updateTeam } from "@/lib/season/actions";
import { packFileName, planPack, type PackOptions } from "@/lib/season/pack";
import { listZip, zip } from "@/lib/season/zip";
import { footballSeason } from "@/lib/sport/football/stats";
import { adapterFor } from "@/lib/sport/registry";
import { numbersDrawn, tracingContext } from "../graphics/trace";

const opts = (l: Ledger, over: Partial<PackOptions> = {}): PackOptions => ({ teamId: l.settings.teamId!, from: "2026-08-01", to: "2026-09-26", mode: "catch_up", style: "scoreline", today: "2026-09-26", madeAt: "2026-09-26T09:00:00.000Z", ...over });
const plan = (l: Ledger, over: Partial<PackOptions> = {}) => {
  const r = planPack(l, opts(l, over));
  if (!r.ok) throw new Error(r.error);
  return r.plan;
};
const paths = (p: ReturnType<typeof plan>) => p.jobs.map((j) => j.path);

describe("Catch up this season so far (football)", () => {
  it("has every result graphic the club never posted, in both formats, marked posted now", async () => {
    const p = plan(await buildDemoSeason());
    const results = p.jobs.filter((j) => j.kind === "result");
    expect(results.map((j) => j.path)).toEqual([
      "results/2026-08-29-castleview-feed.png",
      "results/2026-08-29-castleview-story.png",
      "results/2026-09-05-harbourside-rovers-feed.png",
      "results/2026-09-05-harbourside-rovers-story.png",
    ]);
    expect(results.every((j) => j.kind === "result" && j.catchUp && j.spec.pack?.tag === "SEASON CATCH-UP · POSTED NOW" && j.spec.pack.omitNext)).toBe(true);
    // 8, 15 and 22 Aug already went live (the example's sponsor posts), so they aren't made again.
    expect(p.alreadyPosted).toHaveLength(3);
  });

  it("players, season cards, captions, sponsors, the summary and a README, in the four folders", async () => {
    const p = plan(await buildDemoSeason());
    expect(paths(p).filter((x) => !x.startsWith("results/"))).toEqual([
      "players/2026-08-29-potm-lee.png",
      "players/2026-09-05-potm-okafor.png",
      "season/season-in-numbers.png",
      "season/top-scorer.png",
      "season/milestones.png",
      "players/stats.csv",
      "sponsors/bramley-s-bakery-in-this-pack.csv",
      "sponsors/bramley-s-bakery-report.html",
      "sponsors/millbrook-hardware-co-in-this-pack.csv",
      "sponsors/millbrook-hardware-co-report.html",
      "captions.csv",
      "summary.html",
      "README.txt",
    ]);
  });

  it("captions: one row per file, the postponement as a caption only, catch-ups marked", async () => {
    const p = plan(await buildDemoSeason());
    expect(p.captions.map((c) => [c.file || "(text only)", c.postedNow])).toEqual([
      ["results/2026-08-29-castleview-feed.png", true],
      ["results/2026-08-29-castleview-story.png", true],
      ["players/2026-08-29-potm-lee.png", true],
      ["results/2026-09-05-harbourside-rovers-feed.png", true],
      ["results/2026-09-05-harbourside-rovers-story.png", true],
      ["players/2026-09-05-potm-okafor.png", true],
      ["(text only)", true],
      ["season/season-in-numbers.png", false],
      ["season/top-scorer.png", false],
      ["season/milestones.png", false],
    ]);
    expect(p.captions[0].caption).toBe("Season catch-up: this was on Saturday 29 August 2026, and we're posting it now.\n\nFull time: Castleview 2–1 Riverside Athletic. A defeat for Riverside Athletic.\n\nGoal: Lee.\n\nProudly supported by Bramley's Bakery");
    expect(p.captions[6].caption).toMatch(/Oakfield Town v Riverside Athletic on Saturday 12 September 2026 was postponed\./);
    const csv = p.jobs.find((j) => j.path === "captions.csv");
    expect(csv?.kind === "text" && csv.content.split("\r\n")[0]).toBe("file,date,type,caption,posted_now");
  });

  it("what each sponsor received, and what they'd have had if every result had been posted", async () => {
    const p = plan(await buildDemoSeason());
    const bramleys = p.sponsors.find((s) => s.name === "Bramley's Bakery")!;
    // In the pack: 4 result graphics + 2 player of the match cards + 3 season cards carry the title sponsor.
    expect([bramleys.inPack, bramleys.wouldHave]).toEqual([9, 6]);
    expect(bramleys.received).toBeGreaterThan(0);
    const millbrook = p.sponsors.find((s) => s.name === "Millbrook Hardware Co.")!;
    expect([millbrook.inPack, millbrook.wouldHave]).toEqual([7, 4]); // a partner on results and season cards, not player of the match
  });

  it("the committee summary is one self-contained page: record, leaders, milestones, sponsors, results, and no table from partial data", async () => {
    const p = plan(await buildDemoSeason());
    const html = p.jobs.find((j) => j.path === "summary.html");
    if (html?.kind !== "text") throw new Error("no summary");
    expect(html.content).not.toMatch(/<script|<link\b|src="https?:/i);
    expect(html.content).toContain("default-src 'none'");
    for (const s of ["Record", "Leaders", "Milestones", "What sponsors received", "Results", "Catch-up, posted now", "Already posted", "Caption only", "No league table: it needs every club"]) expect(html.content).toContain(s);
    expect(html.content).toContain("Fictional example");
  });

  it("the ZIP holds exactly the planned files", async () => {
    const p = plan(await buildDemoSeason());
    const enc = new TextEncoder();
    const bytes = zip(p.jobs.map((j) => ({ path: j.path, data: j.kind === "text" ? enc.encode(j.content) : new Uint8Array([137, 80, 78, 71]), modified: new Date("2026-09-26T09:00:00Z") })));
    expect(listZip(bytes).map((e) => e.path)).toEqual(paths(p));
    expect(packFileName(p)).toBe("riverside-athletic-first-team-season-pack-2026-08-01-to-2026-09-26.zip");
    try {
      const dir = mkdtempSync(path.join(tmpdir(), "pack-"));
      const file = path.join(dir, "pack.zip");
      writeFileSync(file, bytes);
      expect(execFileSync("unzip", ["-t", file]).toString()).toMatch(/No errors detected/);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; // no unzip on this machine: the structural check above still ran
    }
  });
});

describe("every number on a pack graphic traces to confirmed results", () => {
  it("results, player of the match and season cards", async () => {
    const l = await buildDemoSeason();
    const p = plan(l);
    const adapter = adapterFor("football");
    const ours = l.matches.filter((m): m is FootballMatch => m.sport === "football" && m.teamId === p.team.id && m.reviewed !== null);
    const s = footballSeason(ours, l.players);
    const dateParts = (d: string) => [String(Number(d.slice(0, 4))), String(Number(d.slice(5, 7))), String(Number(d.slice(8, 10)))];
    const seasonNumbers = new Set([
      ...Object.values(s.record).map(String),
      ...s.scorers.flatMap((x) => [x.goals, x.penalties, x.matches].map(String)),
      ...[s.streaks.longestUnbeaten?.count, s.streaks.longestWins?.count].filter(Boolean).map(String),
      ...dateParts(p.from),
      ...dateParts(p.to),
      ...ours.flatMap((m) => dateParts(m.date)),
    ]);
    for (const j of p.jobs) {
      if (j.kind === "text") continue;
      const { ctx, placed } = tracingContext();
      let allowed: Set<string>;
      if (j.kind === "result") {
        (j.format === "feed" ? drawResultGraphic : drawStoryGraphic)(ctx, j.spec);
        const m = ours.find((x) => x.id === j.matchId)!;
        allowed = new Set([...adapter.numbersIn(m), ...dateParts(m.date)]);
      } else if (j.kind === "card") {
        drawCard(ctx, j.card);
        const m = j.matchId ? ours.find((x) => x.id === j.matchId)! : null;
        allowed = m ? new Set([...adapter.numbersIn(m), ...dateParts(m.date)]) : seasonNumbers;
      } else throw new Error(`A football pack has no ${j.kind} job`);
      for (const n of numbersDrawn(placed)) expect(allowed.has(n), `${j.path} shows ${n}`).toBe(true);
    }
  });
});

describe("rules the pack obeys", () => {
  it("a junior team without consent: no names, no player of the match, no individual stats", async () => {
    let l = await buildDemoSeason();
    l = (updateTeam(l, l.settings.teamId!, { youth: true, ageGroup: "U14" }) as { ok: true; ledger: Ledger }).ledger;
    const p = plan(l);
    expect(paths(p).filter((x) => x.startsWith("players/") || x.includes("top-scorer") || x.includes("milestones"))).toEqual([]);
    expect(p.captions.map((c) => c.caption).join(" ")).not.toMatch(/Lee|Okafor|Elsworth|Patel/);
    for (const j of p.jobs) if (j.kind === "result") expect(j.spec.brief.notes.every((n) => n === "")).toBe(true);
    expect(p.warnings.join(" ")).toMatch(/junior team and the club hasn't confirmed consent/);
  });

  it("with consent confirmed, names come back", async () => {
    let l = await buildDemoSeason();
    l = (updateTeam(l, l.settings.teamId!, { youth: true, consent: { photos: false, individualStats: true, by: "Priya Shah", at: "2026-09-01T10:00:00.000Z" } }) as { ok: true; ledger: Ledger }).ledger;
    expect(paths(plan(l))).toContain("players/2026-09-05-potm-okafor.png");
  });

  it("FA U7–U11: no results, scores or tables in any form", async () => {
    let l = await buildDemoSeason();
    l = (updateTeam(l, l.settings.teamId!, { youth: true, ageGroup: "U9" }) as { ok: true; ledger: Ledger }).ledger;
    const p = plan(l);
    expect(paths(p).filter((x) => x.startsWith("results/") || x.startsWith("season/") || x.startsWith("players/"))).toEqual([]);
    expect(p.captions).toEqual([]);
    expect(p.warnings.join(" ")).toMatch(/Rule 21\(D\)/);
  });

  it("anything carrying a blocked mark is left out and listed; a blocked club name stops the pack", async () => {
    let l = await buildDemoSeason();
    l = { ...l, matches: l.matches.map((m) => (m.date === "2026-09-05" && m.teamId ? { ...m, away: "Grand Prix Rovers" } : m)) };
    const p = plan(l);
    expect(paths(p).some((x) => x.includes("2026-09-05") && x.startsWith("results/"))).toBe(false);
    expect(p.blocked[0]).toMatchObject({ term: "Grand Prix", owner: "Formula 1" });
    const renamed = { ...l, organisations: l.organisations.map((o) => (o.id === p.club.id ? { ...o, name: "WWE Athletic" } : o)) };
    const r = planPack(renamed, opts(renamed));
    expect(!r.ok && r.error).toMatch(/WWE/);
  });

  it("the weekly pack has the week's results and the season so far on its cards", async () => {
    const l = await buildDemoSeason();
    const p = plan(l, { mode: "weekly", from: "2026-08-31", to: "2026-09-06", today: "2026-09-07" });
    expect(paths(p).filter((x) => x.startsWith("results/"))).toEqual(["results/2026-09-05-harbourside-rovers-feed.png", "results/2026-09-05-harbourside-rovers-story.png"]);
    const r = p.jobs.find((j) => j.kind === "result");
    expect(r?.kind === "result" && r.catchUp).toBe(false);
    const numbers = p.jobs.find((j) => j.path === "season/season-in-numbers.png");
    expect(numbers?.kind === "card" && numbers.card.card === "numbers" && numbers.card.numbers[0]).toEqual({ label: "PLAYED", value: "5" });
  });
});
