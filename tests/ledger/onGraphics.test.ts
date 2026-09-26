import { describe, expect, it } from "vitest";
import { buildDemoSeason } from "@/lib/demo/season";
import { recordDownload, setSponsorLogo } from "@/lib/ledger/actions";
import { assetLabel, sponsorsOnGraphic, suggestedSponsor } from "@/lib/sponsors/onGraphics";

const names = (l: Awaited<ReturnType<typeof buildDemoSeason>>, ids: string[]) => ids.map((id) => l.sponsors.find((s) => s.id === id)?.name);

describe("sponsors on a graphic", () => {
  it("keeps the form's sponsor as the text line and adds every other covering sponsor as a partner", async () => {
    const l = await buildDemoSeason();
    const g = sponsorsOnGraphic(l, { clubName: "Riverside Athletic", matchDate: "2026-09-05", sponsorName: "Bramley's Bakery" }, "feed");
    expect(g.primary?.name).toBe("Bramley's Bakery");
    expect(g.partners.map((p) => p.name)).toEqual(["Millbrook Hardware Co."]);
    expect(names(l, g.sponsorIds)).toEqual(["Bramley's Bakery", "Millbrook Hardware Co."]);
    expect(g.partners[0].logo?.dataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it("follows each deal's dates: the league deal starts in August", async () => {
    const l = await buildDemoSeason();
    const july = sponsorsOnGraphic(l, { clubName: "Riverside Athletic", matchDate: "2026-07-20", sponsorName: "Bramley's Bakery" }, "feed");
    expect(july.partners).toEqual([]);
  });

  it("a league deal covers every club in the league", async () => {
    const l = await buildDemoSeason();
    const g = sponsorsOnGraphic(l, { clubName: "oakfield town", matchDate: "2026-09-05", sponsorName: "" }, "feed");
    expect(g.partners.map((p) => p.name)).toEqual(["Millbrook Hardware Co."]);
  });

  it("does nothing for a club the season doesn't know, or a match with no date", async () => {
    const l = await buildDemoSeason();
    expect(sponsorsOnGraphic(l, { clubName: "Kingsbridge Town", matchDate: "2026-09-05", sponsorName: "Bramley's Bakery" }, "feed")).toEqual({ clubId: null, primary: null, partners: [], sponsorIds: [] });
    expect(sponsorsOnGraphic(l, { clubName: "Riverside Athletic", matchDate: "", sponsorName: "" }, "feed").sponsorIds).toEqual([]);
  });

  it("only counts kinds a promise counts: no promise counts captions in the example", async () => {
    const l = await buildDemoSeason();
    const g = sponsorsOnGraphic(l, { clubName: "Riverside Athletic", matchDate: "2026-09-05", sponsorName: "Bramley's Bakery" }, "caption");
    expect(g.partners).toEqual([]);
  });

  it("fills in the main sponsor when the form has none", async () => {
    const l = await buildDemoSeason();
    expect(suggestedSponsor(l, { clubName: "Riverside Athletic", matchDate: "2026-09-05" })).toEqual({ name: "Bramley's Bakery", wording: "Proudly supported by Bramley's Bakery" });
    expect(suggestedSponsor(l, { clubName: "Riverside Athletic", matchDate: "2028-01-01" })).toBeNull();
  });

  it("a download of the example match counts towards both sponsors' promises", async () => {
    const l = await buildDemoSeason();
    const g = sponsorsOnGraphic(l, { clubName: "Riverside Athletic", matchDate: "2026-09-05", sponsorName: "Bramley's Bakery" }, "feed");
    const r = recordDownload(l, { kind: "feed", contentHash: "b".repeat(64), style: "scoreline", clubId: g.clubId!, matchDate: "2026-09-05", label: "x", sponsorIds: g.sponsorIds });
    const promised = r.ok ? r.value.placements.map((p) => l.deliverables.find((d) => d.id === p.deliverableId)!.what) : [];
    expect(promised.sort()).toEqual(["Facebook posts", "Instagram posts", "Logo on all matchday graphics", "Logo on all matchday graphics", "X posts"]);
  });

  it("labels the home side first", () => {
    expect(assetLabel({ clubName: "Riverside Athletic", opponent: "Harbourside Rovers", clubScore: 2, opponentScore: 1, homeAway: "home" })).toBe("Riverside Athletic 2–1 Harbourside Rovers");
    expect(assetLabel({ clubName: "Riverside Athletic", opponent: "Castleview", clubScore: 1, opponentScore: 2, homeAway: "away" })).toBe("Castleview 2–1 Riverside Athletic");
  });
});

describe("sponsor logos", () => {
  it("keeps image logos and refuses anything else", async () => {
    const l = await buildDemoSeason();
    const id = l.sponsors[0].id;
    const ok = setSponsorLogo(l, id, { dataUrl: "data:image/png;base64,iVBORw0KGgo=", alt: "Logo" });
    expect(ok.ok && ok.value.logo?.alt).toBe("Logo");
    const bad = setSponsorLogo(l, id, { dataUrl: "data:text/html;base64,PHNjcmlwdD4=", alt: "Logo" });
    expect(!bad.ok && bad.error).toMatch(/PNG, JPEG, WebP or SVG/);
    const removed = setSponsorLogo(l, l.sponsors[1].id, null);
    expect(removed.ok && removed.value.logo).toBeNull();
  });
});
