import { describe, expect, it } from "vitest";
import { buildDemoSeason } from "@/lib/demo/season";
import { LOCALES, placeholders, withCatalog, type Catalog } from "@/lib/i18n";
import { EN_GB } from "@/lib/i18n/en-GB";
import type { FootballMatch } from "@/lib/ledger/schema";
import { nextRun, seasonLabel, seasonRange, seasonSoFar, seasonToShow, weekBefore, inSeason } from "@/lib/sport/calendar";
import { footballResultCaption } from "@/lib/sport/football/captions";
import { canUseMark, checkText, rulesFor, visibilityFor } from "@/lib/sport/rights";
import { PLACEMENT, dealTier, INVENTORY } from "@/lib/sport/sponsorship";
import { planPack } from "@/lib/season/pack";

describe("the season calendar", () => {
  it("football runs August to May, across the new year", () => {
    expect(seasonLabel("football", "2026-09-26")).toBe("2026/27");
    expect(seasonLabel("football", "2027-03-01")).toBe("2026/27");
    expect(seasonLabel("football", "2027-07-01")).toBe("2027/28");
    expect(seasonRange("football", "2026/27")).toEqual({ from: "2026-08-01", to: "2027-05-31" });
    expect([inSeason("football", "2026-12-25"), inSeason("football", "2026-06-15")]).toEqual([true, false]);
  });

  it("the weekly pack runs on the team's day, inside the season, and covers the week before", () => {
    expect(nextRun("football", null, "2026-09-26")).toBe("2026-09-28"); // Monday by default
    expect(nextRun("football", 0, "2026-09-26")).toBe("2026-09-27"); // Sunday
    expect(nextRun("football", null, "2026-09-28")).toBe("2026-09-28"); // today counts
    expect(nextRun("football", null, "2026-06-10")).toBe("2026-08-03"); // the first Monday a week into the season
    expect(weekBefore("2026-09-28")).toEqual({ from: "2026-09-21", to: "2026-09-27" });
    expect(seasonSoFar("football", "2026-09-26")).toEqual({ from: "2026-08-01", to: "2026-09-26", label: "2026/27" });
  });
});

describe("which season a screen opens on", () => {
  it("the one in progress if it has results; between seasons, the latest one with results", () => {
    const cricket2026 = ["2026-04-25", "2026-09-05"];
    expect(seasonToShow("cricket", "2026-06-01", cricket2026)).toBe("2026");
    // October: the 2026 window is over and 2027 hasn't started, so the finished season shows, not an empty one.
    expect(seasonToShow("cricket", "2026-10-13", cricket2026)).toBe("2026");
    expect(seasonToShow("cricket", "2027-04-20", [...cricket2026, "2027-04-18"])).toBe("2027");
    // Before the first result of a new football season, last season is still the one with results.
    expect(seasonToShow("football", "2026-08-03", ["2026-05-02"])).toBe("2025/26");
    expect(seasonToShow("football", "2026-09-26", [])).toBe("2026/27");
  });
});

describe("the rights rulebook", () => {
  it("hard-blocks Formula 1 and WWE marks in any spelling or case", () => {
    for (const bad of ["Riverside Grand Prix", "grand-prix night", "Our F1 quiz", "Formula One Legends XI", "WWE", "wrestlemania party", "SmackDown Sunday"]) expect(checkText(bad)).not.toEqual([]);
  });

  it("doesn't block ordinary words that only look close", () => {
    for (const ok of ["F10 Bakery", "Formula Fitness", "Prix fixe menu", "Rawlings", "Grand Park Rovers"]) expect(checkText(ok)).toEqual([]);
  });

  it("marks: a sponsor's logo with its deal; a club's only if the club is the customer; governing bodies only with written permission", () => {
    expect(canUseMark("sponsor", {})).toBe(true);
    expect([canUseMark("club", { clubIsCustomer: false }), canUseMark("club", { clubIsCustomer: true })]).toEqual([false, true]);
    expect([canUseMark("governing-body", {}), canUseMark("league", { writtenPermission: { by: "League Secretary", date: "2026-08-01" } })]).toEqual([false, true]);
    expect(rulesFor("football").map((r) => r.id)).toEqual(expect.arrayContaining(["data-only", "no-footage", "hard-blocks", "fa-youth-u7-u11", "fa-awarded"]));
  });

  it("junior teams: consent unlocks names and photos; FA U7–U11 results are never published", () => {
    const junior = { sport: "football" as const, youth: true, ageGroup: "U14", consent: null, name: "Under-14s" };
    expect(visibilityFor(junior)).toMatchObject({ individuals: false, photos: false, results: true });
    expect(visibilityFor({ ...junior, consent: { photos: false, individualStats: true } })).toMatchObject({ individuals: true, photos: false });
    expect(visibilityFor({ ...junior, ageGroup: "U9", consent: { photos: true, individualStats: true } })).toMatchObject({ individuals: false, results: false });
    expect(visibilityFor({ ...junior, youth: false, ageGroup: null })).toMatchObject({ individuals: true, photos: true, results: true });
  });

  it("no catalog message carries a blocked mark", () => {
    for (const [locale, catalog] of Object.entries(LOCALES)) for (const [key, msg] of Object.entries(catalog)) expect(checkText(typeof msg === "string" ? msg : `${msg.one} ${msg.other}`), `${locale} ${key}`).toEqual([]);
  });
});

describe("words come from the catalog", () => {
  it("every catalog has the same keys and placeholders as en-GB", () => {
    for (const catalog of Object.values(LOCALES) as Catalog[]) {
      expect(Object.keys(catalog).sort()).toEqual(Object.keys(EN_GB).sort());
      for (const key of Object.keys(EN_GB)) expect(placeholders(catalog[key]), key).toEqual(placeholders((EN_GB as Catalog)[key]));
    }
  });

  it("captions and the committee summary use no words outside the catalog (a pseudo-locale wraps every message)", async () => {
    const l = await buildDemoSeason();
    const pseudo: Catalog = Object.fromEntries(Object.entries(EN_GB).map(([k, v]) => [k, typeof v === "string" ? `⟦${v}⟧` : { one: `⟦${v.one}⟧`, other: `⟦${v.other}⟧` }]));
    const ours = l.matches.filter((m): m is FootballMatch => m.sport === "football" && m.teamId !== null);
    withCatalog(pseudo, () => {
      for (const m of ours) {
        const caption = footballResultCaption(m, { team: "Riverside Athletic", individuals: true, sponsorWording: "Proudly supported by Bramley's Bakery", poweredBy: null, catchUp: true, hashtag: "RiversideAthletic" });
        // Remove everything inside the markers (catalog text, with names and numbers filled in): only spacing may remain.
        let rest = caption;
        while (/⟦[^⟦⟧]*⟧/.test(rest)) rest = rest.replace(/⟦[^⟦⟧]*⟧/g, "");
        expect(rest.trim(), caption).toBe("");
      }
    });
    const plan = withCatalog(pseudo, () => planPack(l, { teamId: l.settings.teamId!, from: "2026-08-01", to: "2026-09-26", mode: "catch_up", style: "scoreline", today: "2026-09-26", madeAt: "2026-09-26T09:00:00.000Z" }));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    for (const c of plan.plan.captions) {
      let rest = c.caption;
      while (/⟦[^⟦⟧]*⟧/.test(rest)) rest = rest.replace(/⟦[^⟦⟧]*⟧/g, "");
      expect(rest.trim(), c.caption).toBe("");
    }
  });
});

describe("sponsorship tiers and inventory", () => {
  it("deals from before tiers: the main sponsor is the title sponsor", () => {
    expect([dealTier({ tier: null, primary: true }), dealTier({ tier: null, primary: false }), dealTier({ tier: "powered_by", primary: false })]).toEqual(["title", "associate", "powered_by"]);
  });

  it("placement rules per asset", () => {
    expect(PLACEMENT.feed).toEqual({ title: "main", powered_by: "powered_by", associate: "partner", official_partner: "none" });
    expect(PLACEMENT.potm.associate).toBe("none");
    expect(PLACEMENT.season.official_partner).toBe("partner");
  });

  it("football inventory: pitchside boards, shirt sleeve, player-of-the-match sponsor", () => {
    expect(INVENTORY.football.map((i) => i.name)).toEqual(["Pitchside boards", "Shirt sleeve", "Player-of-the-match sponsor"]);
    expect(INVENTORY.football.find((i) => i.id === "player_of_match")?.counts).toEqual(["potm"]);
  });
});
