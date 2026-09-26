import { describe, expect, it } from "vitest";
import { buildExampleSeasons } from "@/lib/demo/season";
import { drawCard } from "@/lib/graphics/cards";
import { drawCricketResult } from "@/lib/graphics/cricket";
import type { CricketMatch, Ledger } from "@/lib/ledger/schema";
import { updateTeam } from "@/lib/season/actions";
import { planPack, type PackOptions } from "@/lib/season/pack";
import { listZip, zip } from "@/lib/season/zip";
import { cricketAdapter, fixed2 } from "@/lib/sport/cricket";
import { cricketSeason } from "@/lib/sport/cricket/stats";
import { seasonFinished } from "@/lib/sport/calendar";
import { numbersDrawn, tracingContext } from "../graphics/trace";

const cricketTeam = (l: Ledger) => l.organisations.find((o) => o.kind === "team" && o.sport === "cricket")!;
const opts = (l: Ledger, over: Partial<PackOptions> = {}): PackOptions => ({ teamId: cricketTeam(l).id, from: "2026-04-01", to: "2026-09-26", mode: "rebuild", style: "classic", today: "2026-09-26", madeAt: "2026-09-26T09:00:00.000Z", ...over });
const plan = (l: Ledger, over: Partial<PackOptions> = {}) => {
  const r = planPack(l, opts(l, over));
  if (!r.ok) throw new Error(r.error);
  return r.plan;
};

describe("Rebuild a finished season (cricket)", () => {
  it("the 2026 season counts as finished on 26 September: last month, last match three weeks ago", () => {
    expect(seasonFinished("cricket", "2026", "2026-09-05", "2026-09-26")).toBe(true);
    expect(seasonFinished("cricket", "2026", "2026-09-19", "2026-09-26")).toBe(false);
    expect(seasonFinished("cricket", "2026", "2026-09-05", "2026-10-02")).toBe(true);
  });

  it("every result with play, feed and story, all marked posted now; the washout is a caption only", async () => {
    const l = await buildExampleSeasons();
    const p = plan(l);
    const results = p.jobs.filter((j) => j.kind === "cricket");
    expect(results).toHaveLength(34);
    expect(results.every((j) => j.kind === "cricket" && j.catchUp && j.spec.result.tag === "SEASON CATCH-UP · POSTED NOW")).toBe(true);
    const wash = p.captions.find((c) => c.date === "2026-05-23")!;
    expect([wash.file, wash.caption]).toEqual(["", "Season catch-up: this was on Saturday 23 May 2026, and we're posting it now.\n\nRiverside CC v Millford CC on Saturday 23 May 2026 was abandoned without a ball bowled.\n\nRiverside CC, supported by Kingfisher Lane Dental"]);
  });

  it("the four folders: results, players, season, sponsors; plus captions, the summary and a README", async () => {
    const p = plan(await buildExampleSeasons());
    const paths = p.jobs.map((j) => j.path);
    expect(paths.filter((x) => x.startsWith("season/"))).toEqual(["season/season-in-numbers.png", "season/top-run-scorer.png", "season/top-wicket-taker.png", "season/milestones.png"]);
    // Eleven player of the match cards (the matches that had one) and the stats file.
    expect(paths.filter((x) => x.startsWith("players/"))).toHaveLength(12);
    expect(paths).toEqual(expect.arrayContaining(["players/stats.csv", "sponsors/kingfisher-lane-dental-in-this-pack.csv", "sponsors/the-ferryman-inn-in-this-pack.csv", "captions.csv", "summary.html", "README.txt"]));
    const z = listZip(zip(p.jobs.filter((j) => j.kind === "text").map((j) => ({ path: j.path, data: new TextEncoder().encode(j.kind === "text" ? j.content : "") }))));
    expect(z.map((e) => e.path)).toContain("summary.html");
  });

  it("captions: totals the UK way, the result, performers, the title sponsor, and the match-ball sponsor at home only", async () => {
    const p = plan(await buildExampleSeasons());
    const home = p.captions.find((c) => c.file === "results/2026-04-25-harbourside-cc-feed.png")!.caption;
    expect(home).toContain("Riverside CC 212/7 (45 ov). Harbourside CC 189 all out (43.1 ov). Riverside CC won by 23 runs.");
    expect(home).toContain("Thanks to The Ferryman Inn for the match ball.");
    const away = p.captions.find((c) => c.file === "results/2026-05-16-castleview-cc-feed.png")!.caption;
    expect(away).toContain("Riverside CC won by 5 wickets.");
    expect(away).toContain("Batting: Sam Patel 64*");
    expect(away).not.toContain("match ball");
    const dls = p.captions.find((c) => c.file === "results/2026-07-11-eastfield-cc-feed.png")!.caption;
    expect(dls).toContain("Riverside CC won (DLS).");
    expect(p.captions.find((c) => c.file === "players/2026-05-30-potm-sam-patel.png")!.caption).toBe("Player of the match: Sam Patel (112* off 121 balls).");
  });

  it("the summary: record, leaders, milestones, sponsors, results; and no league table (bonus points aren't here)", async () => {
    const p = plan(await buildExampleSeasons());
    const html = (p.jobs.find((j) => j.path === "summary.html") as { content: string }).content;
    expect(html).toContain("TOP RUN-SCORER");
    expect(html).toContain("A hundred for Sam Patel: 112* against Westmoor CC");
    expect(html).toContain("Hat-trick for Harry Nwosu against Eastfield CC");
    expect(html).toContain("Abandoned, no play");
    expect(html).toContain("cricket leagues add bonus points");
    expect(html).toContain("Kingfisher Lane Dental");
  });
});

describe("performers on a cricket result graphic", () => {
  it("our best two batters and two bowlers; someone who did both is one line, batting first", async () => {
    const p = plan(await buildExampleSeasons());
    const dls = p.jobs.find((j) => j.path === "results/2026-07-11-eastfield-cc-feed.png");
    expect(dls?.kind === "cricket" && dls.spec.result.performers).toEqual([
      { name: "Aisha Khan", figure: "45" },
      { name: "Josh Okoro", figure: "37" },
      { name: "Harry Nwosu", figure: "31* · 4-18" },
    ]);
    for (const j of p.jobs) if (j.kind === "cricket") expect(new Set(j.spec.result.performers.map((x) => x.name)).size).toBe(j.spec.result.performers.length);
  });
});

describe("every number on a cricket pack graphic traces to the confirmed scorecards", () => {
  it("results, player of the match and season cards", async () => {
    const l = await buildExampleSeasons();
    const p = plan(l);
    const ours = l.matches.filter((m): m is CricketMatch => m.sport === "cricket" && m.teamId === p.team.id);
    const s = cricketSeason(ours);
    const parts = (v: string | number | null | undefined) => (v === null || v === undefined ? [] : [...String(v).matchAll(/\d+/g)].map((m) => String(Number(m[0]))));
    const dateParts = (d: string) => [d.slice(0, 4), d.slice(5, 7), d.slice(8, 10)].map((x) => String(Number(x)));
    const seasonNumbers = new Set([
      ...Object.values(s.record).flatMap(parts),
      ...s.batting.flatMap((b) => [b.runs, b.innings, b.highest, b.notOuts, b.average === null ? null : fixed2(b.average)].flatMap(parts)),
      ...s.bowling.flatMap((b) => [b.wickets, b.overs, b.runs, b.economy === null ? null : fixed2(b.economy), b.best?.wickets, b.best?.runs].flatMap(parts)),
      ...s.milestones.flatMap((x) => ("runs" in x ? [x.runs] : []).concat("wickets" in x ? [x.wickets] : []).flatMap(parts)),
      ...[s.streaks.longestWins?.count, s.streaks.longestUnbeaten?.count].flatMap(parts),
      ...dateParts(p.from),
      ...dateParts(p.to),
      ...ours.flatMap((m) => dateParts(m.date)),
    ]);
    let checked = 0;
    for (const j of p.jobs) {
      if (j.kind === "text") continue;
      const { ctx, placed } = tracingContext();
      let allowed: Set<string>;
      if (j.kind === "cricket") {
        drawCricketResult(ctx, j.spec);
        const m = ours.find((x) => x.id === j.matchId)!;
        allowed = new Set([...cricketAdapter.numbersIn(m), ...dateParts(m.date)]);
      } else if (j.kind === "card") {
        drawCard(ctx, j.card);
        const m = j.matchId ? ours.find((x) => x.id === j.matchId)! : null;
        allowed = m ? new Set([...cricketAdapter.numbersIn(m), ...dateParts(m.date)]) : seasonNumbers;
      } else throw new Error(`A cricket pack has no ${j.kind} job`);
      for (const n of numbersDrawn(placed)) expect(allowed.has(n), `${j.path} shows ${n}`).toBe(true);
      checked++;
    }
    expect(checked).toBe(34 + 11 + 4);
  });
});

describe("rules a cricket pack obeys", () => {
  it("a junior team without consent: no names on results, no player cards, no individual stats", async () => {
    let l = await buildExampleSeasons();
    l = (updateTeam(l, cricketTeam(l).id, { youth: true, ageGroup: "U15" }) as { ok: true; ledger: Ledger }).ledger;
    const p = plan(l);
    expect(p.jobs.filter((j) => j.path.startsWith("players/") || /top-/.test(j.path))).toEqual([]);
    // The milestones card keeps the team's own streak and nothing about a player.
    const ms = p.jobs.find((j) => j.path === "season/milestones.png");
    expect(ms?.kind === "card" && ms.card.card === "milestones" && ms.card.items.map((x) => x.text)).toEqual(["4 matches unbeaten, from 13 Jun to 11 Jul."]);
    for (const j of p.jobs) if (j.kind === "cricket") expect(j.spec.result.performers).toEqual([]);
    expect(p.captions.map((c) => c.caption).join(" ")).not.toMatch(/Sam Patel|Priya Shah|Harry Nwosu/);
  });

  it("a blocked mark (Formula 1, WWE) is left out and listed, whichever match carries it", async () => {
    const l = await buildExampleSeasons();
    const renamed = { ...l, matches: l.matches.map((m) => (m.date === "2026-06-06" && m.sport === "cricket" ? { ...m, away: "Grand Prix CC" } : m)) };
    const p = plan(renamed);
    expect(p.jobs.some((j) => j.path.includes("grand-prix"))).toBe(false);
    expect(p.warnings.join(" ")).toMatch(/2026-06-06 was left out/);
  });

  it("a catch-up for this season so far, before the season is over: only matches more than a week old are 'posted now'", async () => {
    const l = await buildExampleSeasons();
    const p = plan(l, { mode: "catch_up", to: "2026-09-10", today: "2026-09-10" });
    const tagged = p.jobs.filter((j) => j.kind === "cricket" && j.catchUp).map((j) => (j.kind === "cricket" ? j.matchDate : ""));
    expect(tagged).not.toContain("2026-09-05");
    expect(tagged).toContain("2026-08-29");
  });
});
