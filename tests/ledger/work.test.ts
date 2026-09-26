import { describe, expect, it } from "vitest";
import { buildDemoSeason, DEMO_REVIEWER } from "@/lib/demo/season";
import { logByHand, recordLink, reopenLink, reviewLink } from "@/lib/ledger/actions";
import { deliverableProgress } from "@/lib/ledger/status";
import { checkList, plannedIds, waitingList } from "@/lib/sponsors/work";
import { testClock } from "./fixture";

describe("links to check", () => {
  it("shows one row per link, however many promises it counts for", async () => {
    const l = await buildDemoSeason();
    const rows = checkList(l);
    const pendingEvidence = l.evidence.filter((e) => e.review.status === "pending").length;
    expect(rows.length).toBeLessThan(pendingEvidence);
    const brookside = rows.find((r) => r.label.startsWith("Riverside Athletic 2–1 Brookside") && r.platform === "instagram")!;
    expect(brookside.counts).toEqual([
      { sponsor: "Bramley's Bakery", what: "Instagram posts" },
      { sponsor: "Bramley's Bakery", what: "Logo on all matchday graphics" },
      { sponsor: "Millbrook Hardware Co.", what: "Logo on all matchday graphics" },
    ]);
  });

  it("confirming one row checks the link for every promise it counts for, by name", async () => {
    const l = await buildDemoSeason();
    const row = checkList(l).find((r) => r.label.startsWith("Riverside Athletic 4–2 Millford Albion"))!;
    const r = reviewLink(l, row.evidenceId, "confirmed", DEMO_REVIEWER, testClock("2026-09-20T10:00:00.000Z"));
    expect(r.ok && r.value.length).toBe(3);
    expect(r.ok && r.value.every((e) => e.review.status === "confirmed" && e.review.by === DEMO_REVIEWER)).toBe(true);
    expect(r.ok && checkList(r.ledger).some((x) => x.key === row.key)).toBe(false);
  });

  it("Undo puts the whole link back to be checked, and nothing else", async () => {
    const l = await buildDemoSeason();
    const row = checkList(l)[0];
    const confirmed = reviewLink(l, row.evidenceId, "confirmed", DEMO_REVIEWER, testClock("2026-09-20T10:00:00.000Z"));
    if (!confirmed.ok) throw new Error(confirmed.error);
    const undone = reopenLink(confirmed.ledger, row.evidenceId);
    expect(undone.ok && undone.ledger.evidence).toEqual(l.evidence);
    expect(reopenLink(l, row.evidenceId).ok).toBe(false); // nothing to undo
  });
});

describe("waiting for links", () => {
  it("lists things with nothing live, not things live on one platform but not another", async () => {
    const l = await buildDemoSeason();
    const labels = waitingList(l).map((w) => w.label);
    expect(labels).toContain("Castleview 2–1 Riverside Athletic · feed post");
    expect(labels).toContain("LED board v Millford Albion");
    expect(labels.some((x) => x.startsWith("Riverside Athletic 2–0 Westmoor Wanderers"))).toBe(false); // live on Instagram and Facebook
  });

  it("one pasted link clears the thing from the list and moves its promises to Posted", async () => {
    const l = await buildDemoSeason();
    const item = waitingList(l).find((w) => w.label.startsWith("Castleview"))!;
    const insta = l.deliverables.find((d) => d.what === "Instagram posts")!;
    const before = deliverableProgress(l, insta);
    const r = recordLink(l, plannedIds(l, item.target), "https://www.instagram.com/p/RA-demo-0829/", "2026-08-30", testClock("2026-08-30T09:00:00.000Z"));
    if (!r.ok) throw new Error(r.error);
    expect(r.value.skipped.join(" ")).toMatch(/Facebook link, not Instagram/);
    expect(waitingList(r.ledger).some((w) => w.key === item.key)).toBe(false);
    expect(deliverableProgress(r.ledger, insta).posted).toBe(before.posted + 1);
    expect(deliverableProgress(r.ledger, insta).proven).toBe(before.proven); // posted is not proven: a person must check it
  });

  it("a turned-down link sends the thing back to waiting, marked", async () => {
    const l = await buildDemoSeason();
    const board = l.deliverables.find((d) => d.channel === "led_board")!;
    const logged = logByHand(l, board.id, "LED board v Castleview", testClock("2026-08-29T21:00:00.000Z"));
    if (!logged.ok) throw new Error(logged.error);
    const linked = recordLink(logged.ledger, [logged.value.id], "https://www.instagram.com/p/RA-demo-led-0829/", "2026-08-29", testClock("2026-08-29T21:05:00.000Z"));
    if (!linked.ok) throw new Error(linked.error);
    expect(waitingList(linked.ledger).some((w) => w.label === "LED board v Castleview")).toBe(false);
    const turned = reviewLink(linked.ledger, linked.value.created[0].id, "rejected", DEMO_REVIEWER, testClock("2026-08-31T09:00:00.000Z"), "The board isn't in the photo.");
    if (!turned.ok) throw new Error(turned.error);
    const back = waitingList(turned.ledger).find((w) => w.label === "LED board v Castleview")!;
    expect(back.turnedDown).toBe(true);
  });
});
