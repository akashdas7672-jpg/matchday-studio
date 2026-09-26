import { describe, expect, it } from "vitest";
import { logByHand, recordDownload, recordLink, reviewLink } from "@/lib/ledger/actions";
import { LedgerSchema, EvidenceSchema, integrityProblems } from "@/lib/ledger/schema";
import { deliverableProgress, deliverableStage, dealsCovering, linksToCheck, placementState, sponsorsFor, waitingForLinks } from "@/lib/ledger/status";
import { must, smallSeason } from "./fixture";

const hash = (n: number) => n.toString(16).padStart(64, "0");

function madeFeed(n: number, date = "2026-04-11") {
  const s = smallSeason();
  const out = must(recordDownload(s.ledger, { kind: "feed", contentHash: hash(n), style: "scoreline", clubId: s.club.id, matchDate: date, label: `Riverside Athletic 2–1 Opponent ${n}`, sponsorIds: [s.sponsor.id] }, s.clock));
  return { ...s, ledger: out.ledger, asset: out.value.asset, placements: out.value.placements };
}

describe("derived stages: Promised -> Made -> Posted -> Checked", () => {
  it("a promise with nothing made is Promised", () => {
    const s = smallSeason();
    const p = deliverableProgress(s.ledger, s.deliverables[0]);
    expect(p).toMatchObject({ target: 8, made: 0, posted: 0, proven: 0 });
    expect(p.bar).toEqual({ promised: 8, planned: 0, posted: 0, proven: 0 });
    expect(deliverableStage(p)).toBe("promised");
  });

  it("a download that shows the sponsor is Made (planned) for each promise it counts towards", () => {
    const s = madeFeed(1);
    expect(s.placements.map((p) => s.ledger.deliverables.find((d) => d.id === p.deliverableId)!.what)).toEqual(["Instagram posts featuring the sponsor", "Logo on all matchday graphics"]);
    for (const p of s.placements) expect(placementState(s.ledger, p).stage).toBe("planned");
    expect(deliverableProgress(s.ledger, s.deliverables[0]).bar).toEqual({ promised: 7, planned: 1, posted: 0, proven: 0 });
  });

  it("a live link makes it Posted; a named person confirming it makes it Checked (proven)", () => {
    const s = madeFeed(1);
    const posted = must(recordLink(s.ledger, s.placements.map((p) => p.id), "https://www.instagram.com/p/Cx1abcDEF/", "2026-04-11", s.clock));
    expect(posted.value.created).toHaveLength(2); // one link serves both promises
    for (const p of s.placements) expect(placementState(posted.ledger, p).stage).toBe("posted");
    const checked = must(reviewLink(posted.ledger, posted.value.created[0].id, "confirmed", "Sam Rivera", s.clock));
    expect(checked.value).toHaveLength(2); // the same link is confirmed for both promises in one tap
    for (const p of s.placements) expect(placementState(checked.ledger, p).stage).toBe("proven");
    const progress = deliverableProgress(checked.ledger, s.deliverables[0]);
    expect(progress.bar).toEqual({ promised: 7, planned: 0, posted: 0, proven: 1 });
    // "Every one" promise: one graphic made, one checked, so it is fully proven so far.
    expect(deliverableStage(deliverableProgress(checked.ledger, s.deliverables[1]))).toBe("proven");
  });

  it("a turned-down link sends the post back to waiting for a link", () => {
    const s = madeFeed(1);
    const posted = must(recordLink(s.ledger, [s.placements[0].id], "https://www.instagram.com/p/Cx1abcDEF/", "2026-04-11", s.clock));
    const rejected = must(reviewLink(posted.ledger, posted.value.created[0].id, "rejected", "Sam Rivera", s.clock, "Wrong post"));
    const state = placementState(rejected.ledger, s.placements[0]);
    expect(state.stage).toBe("planned");
    expect(state.rejected).toHaveLength(1);
    expect(waitingForLinks(rejected.ledger).map((w) => w.assetId)).toContain(s.asset.id);
  });

  it("as of a date, links posted or checked later don't count yet", () => {
    const s = madeFeed(1);
    const posted = must(recordLink(s.ledger, [s.placements[0].id], "https://www.instagram.com/p/Cx1abcDEF/", "2026-04-20", s.clock));
    expect(placementState(posted.ledger, s.placements[0], "2026-04-19").stage).toBe("planned");
    expect(placementState(posted.ledger, s.placements[0], "2026-04-20").stage).toBe("posted");
  });
});

describe("no link, no delivery", () => {
  it("a post can't reach Posted without a link: recordLink refuses anything that isn't a single live post", () => {
    const s = madeFeed(1);
    for (const bad of ["", "not a link", "https://www.instagram.com/riversideathletic/", "https://www.instagram.com/"]) {
      const r = recordLink(s.ledger, [s.placements[0].id], bad, "2026-04-11", s.clock);
      expect(r.ok, bad).toBe(false);
    }
    expect(placementState(s.ledger, s.placements[0]).stage).toBe("planned");
  });

  it("the season file can't carry a link-less or malformed delivery", () => {
    const s = madeFeed(1);
    const row = { id: "evd_01J0000000000000000000000A", placementId: s.placements[0].id, url: "", platform: "instagram", postedAt: "2026-04-11", recordedAt: "2026-04-11T20:00:00.000Z", review: { status: "pending" } };
    expect(EvidenceSchema.safeParse(row).success).toBe(false);
    expect(EvidenceSchema.safeParse({ ...row, url: "https://www.instagram.com/p/Cx1abcDEF/", platform: "facebook" }).success).toBe(false);
    expect(EvidenceSchema.safeParse({ ...row, url: "https://www.instagram.com/p/Cx1abcDEF/" }).success).toBe(true);
  });

  it("a link that stops passing the check (edited season) no longer counts", () => {
    const s = madeFeed(1);
    const posted = must(recordLink(s.ledger, [s.placements[0].id], "https://www.instagram.com/p/Cx1abcDEF/", "2026-04-11", s.clock));
    const checked = must(reviewLink(posted.ledger, posted.value.created[0].id, "confirmed", "Sam Rivera", s.clock));
    const tampered = { ...checked.ledger, evidence: checked.ledger.evidence.map((e) => ({ ...e, url: "https://www.instagram.com/riversideathletic/" })) };
    expect(placementState(tampered, s.placements[0]).stage).toBe("planned");
    expect(linksToCheck(tampered)).toHaveLength(0);
  });

  it("an Instagram link can't prove a Facebook promise", () => {
    const s = madeFeed(1);
    const fb = { ...s.deliverables[0], channel: "facebook" as const };
    const l = { ...s.ledger, deliverables: s.ledger.deliverables.map((d) => (d.id === fb.id ? fb : d)) };
    const r = recordLink(l, [s.placements[0].id], "https://www.instagram.com/p/Cx1abcDEF/", "2026-04-11", s.clock);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Facebook link/);
  });

  it("hand-logged deliveries (an LED board) also need a link to count", () => {
    const s = smallSeason();
    const logged = must(logByHand(s.ledger, s.deliverables[2].id, "Home v Oakfield Town", s.clock));
    expect(placementState(logged.ledger, logged.value).stage).toBe("planned");
    const posted = must(recordLink(logged.ledger, [logged.value.id], "https://x.com/riversideath/status/1834567890123", "2026-04-11", s.clock));
    expect(placementState(posted.ledger, logged.value).stage).toBe("posted");
  });

  it("checking needs a named person, and each link is checked once", () => {
    const s = madeFeed(1);
    const posted = must(recordLink(s.ledger, [s.placements[0].id], "https://www.instagram.com/p/Cx1abcDEF/", "2026-04-11", s.clock));
    const id = posted.value.created[0].id;
    expect(reviewLink(posted.ledger, id, "confirmed", "  ", s.clock).ok).toBe(false);
    const done = must(reviewLink(posted.ledger, id, "confirmed", "Sam Rivera", s.clock));
    expect(reviewLink(done.ledger, id, "rejected", "Someone else", s.clock).ok).toBe(false);
  });
});

describe("who is covered", () => {
  it("a league deal covers every club in the league, within its term", () => {
    const s = smallSeason();
    const league = { ...s.deal, id: "deal_01J00000000000000000000LG0", orgId: s.league.id, primary: false, title: "League partner", createdAt: "2026-03-02T00:00:00.000Z" };
    const l = { ...s.ledger, deals: [...s.ledger.deals, league] };
    expect(dealsCovering(l, s.club.id, "2026-05-01").map((d) => d.title).sort()).toEqual(["League partner", "Main club partner 2026"]);
    expect(dealsCovering(l, s.club.id, "2026-09-15")).toEqual([]);
  });

  it("a download shows the primary sponsor first and only counts towards promises of sponsors it shows", () => {
    const s = smallSeason();
    expect(sponsorsFor(s.ledger, s.club.id, "2026-04-11", "feed")).toEqual({ primary: s.sponsor.id, partners: [] });
    const none = must(recordDownload(s.ledger, { kind: "feed", contentHash: hash(9), style: "classic", clubId: s.club.id, matchDate: "2026-04-11", label: "x", sponsorIds: [] }, s.clock));
    expect(none.value.placements).toEqual([]);
  });

  it("downloading the same bytes twice records one thing", () => {
    const s = madeFeed(1);
    const again = must(recordDownload(s.ledger, { kind: "feed", contentHash: hash(1), style: "scoreline", clubId: s.club.id, matchDate: "2026-04-11", label: "again", sponsorIds: [s.sponsor.id] }, s.clock));
    expect(again.ledger.assets).toHaveLength(1);
    expect(again.ledger.placements).toHaveLength(2);
  });
});

describe("the season hangs together", () => {
  it("a valid season passes the schema and the integrity check", () => {
    const s = madeFeed(1);
    expect(LedgerSchema.safeParse(s.ledger).success).toBe(true);
    expect(integrityProblems(s.ledger)).toEqual([]);
  });
  it("dangling references and wrong nesting are reported in plain English", () => {
    const s = madeFeed(1);
    const broken = { ...s.ledger, placements: s.ledger.placements.map((p) => ({ ...p, deliverableId: "dlv_01J0000000000000000000000Z" })) };
    expect(integrityProblems(broken)).toContain("A post counts towards a promise that isn't in the season.");
    const misnested = { ...s.ledger, organisations: s.ledger.organisations.map((o) => (o.kind === "team" ? { ...o, parentId: s.league.id } : o)) };
    expect(integrityProblems(misnested).join(" ")).toMatch(/team under a league/);
  });
  it("a promise must quote words that are really in the contract", async () => {
    const { confirmDeliverables } = await import("@/lib/ledger/actions");
    const s = smallSeason();
    const r = confirmDeliverables(s.ledger, s.deal.id, [{ ...s.deliverables[0], clause: { ref: "9.9", quote: "The Club will publish 50 Instagram posts." } }], s.clock);
    expect(r.ok).toBe(false);
  });
});
