import { describe, expect, it } from "vitest";
import { buildDemoSeason, DEMO_REVIEWER } from "@/lib/demo/season";
import { setUpClub, startDeal, type NewDeal } from "@/lib/ledger/actions";
import { sha256Hex } from "@/lib/ledger/hash";
import { LedgerSchema, emptyLedger, integrityProblems } from "@/lib/ledger/schema";
import { deliverableProgress, linksToCheck, waitingForLinks } from "@/lib/ledger/status";
import { must, testClock } from "./fixture";

const deal = (over: Partial<NewDeal> = {}): NewDeal => ({
  sponsorName: "Bramley's Bakery",
  wording: "",
  covers: "club",
  title: "",
  termStart: "2026-07-01",
  termEnd: "2027-06-30",
  valuePence: 240_000,
  primary: true,
  contract: { name: "c.txt", text: "3.1 The Club will publish 8 Instagram posts.", sha256: "0".repeat(64) },
  ...over,
});

describe("setting up the club", () => {
  it("adds the league and club once, and remembers which club the season is for", () => {
    const clock = testClock();
    const a = must(setUpClub(emptyLedger(), "Riverside Athletic", "Riverside & District League", clock));
    expect(a.ledger.organisations.map((o) => [o.kind, o.name])).toEqual([
      ["league", "Riverside & District League"],
      ["club", "Riverside Athletic"],
    ]);
    expect(a.ledger.settings.clubId).toBe(a.value.clubId);
    const again = must(setUpClub(a.ledger, "riverside athletic", "RIVERSIDE & DISTRICT LEAGUE", clock));
    expect(again.ledger.organisations).toHaveLength(2);
  });

  it("asks for what's missing in plain English", () => {
    const r1 = setUpClub(emptyLedger(), "", "League");
    const r2 = setUpClub(emptyLedger(), "Club", " ");
    expect(!r1.ok && r1.error).toBe("Add your club's name.");
    expect(!r2.ok && r2.error).toMatch(/league's name/);
  });
});

describe("adding a deal", () => {
  const club = () => must(setUpClub(emptyLedger(), "Riverside Athletic", "Riverside & District League", testClock()));

  it("covers the club or the whole league, reuses the sponsor, and names itself", () => {
    const c = club();
    const a = must(startDeal(c.ledger, deal(), testClock("2026-06-01T09:00:00.000Z", 3)));
    expect(a.value.orgId).toBe(c.value.clubId);
    expect(a.value.title).toBe("Bramley's Bakery 2026/27");
    const b = must(startDeal(a.ledger, deal({ covers: "league", sponsorName: "bramley's bakery", termStart: "2026-08-01", termEnd: "2026-12-31", primary: false }), testClock("2026-06-02T09:00:00.000Z", 4)));
    expect(b.value.orgId).toBe(c.value.leagueId);
    expect(b.value.title).toBe("Bramley's Bakery 2026");
    expect(b.ledger.sponsors).toHaveLength(1);
  });

  it("won't add a deal without the contract's words or a sensible term", () => {
    const c = club();
    const noText = startDeal(c.ledger, deal({ contract: { name: "x", text: "  ", sha256: "0".repeat(64) } }));
    const backwards = startDeal(c.ledger, deal({ termStart: "2027-01-01", termEnd: "2026-01-01" }));
    const noClub = startDeal(emptyLedger(), deal());
    expect(!noText.ok && noText.error).toMatch(/Paste the contract/);
    expect(!backwards.ok && backwards.error).toMatch(/ends before it starts/);
    expect(!noClub.ok && noClub.error).toMatch(/club first/);
  });

  it("hashes contracts the same way in every browser", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("the example season", () => {
  it("is a valid season, the same every time, and says it's fictional", async () => {
    const a = await buildDemoSeason();
    const b = await buildDemoSeason();
    expect(a).toEqual(b);
    expect(LedgerSchema.safeParse(a).success).toBe(true);
    expect(integrityProblems(a)).toEqual([]);
    expect(a.settings.demo).toBe(true);
    expect(a.settings.reviewerName).toBe(DEMO_REVIEWER);
    expect(a.deals[0].contract?.text).toMatch(/^FICTIONAL SAMPLE CONTRACT/);
    expect(a.deals[1].contract?.text).toMatch(/^FICTIONAL SAMPLE/);
  });

  it("has two sponsors, seven contract promises plus the league's one, and every stage", async () => {
    const l = await buildDemoSeason();
    expect(l.sponsors.map((s) => s.name)).toEqual(["Bramley's Bakery", "Millbrook Hardware Co."]);
    expect(l.deliverables).toHaveLength(8);
    const stages = new Set(l.deliverables.flatMap((d) => deliverableProgress(l, d).placements.map((p) => p.stage)));
    expect(stages).toEqual(new Set(["planned", "posted", "proven"]));
    expect(l.evidence.some((e) => e.review.status === "rejected")).toBe(true);
    expect(waitingForLinks(l).length).toBeGreaterThan(0);
    expect(linksToCheck(l).length).toBeGreaterThan(0);
    expect(l.deals[0].result?.value).toBe(37);
  });

  it("leaves the Matchday example (5 Sep v Harbourside Rovers) for the loop, and keeps links off real sites' made-up pages", async () => {
    const l = await buildDemoSeason();
    expect(l.assets.every((a) => a.matchDate < "2026-09-05")).toBe(true);
    for (const e of l.evidence) expect(e.url).toMatch(/RA-demo|riversideathleticdemo|riverside_demo|riverside-athletic\.example/);
  });
});
