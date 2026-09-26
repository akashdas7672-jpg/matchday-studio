import { describe, expect, it } from "vitest";
import { idPattern, newId, seededRandom, ulid } from "@/lib/ledger/ids";
import { checkLink, platformFits } from "@/lib/ledger/links";
import { recordDownload, recordLink, reviewLink } from "@/lib/ledger/actions";
import { toProofDataset } from "@/lib/ledger/proof";
import { calculate } from "@/lib/proof/calc";
import { must, smallSeason } from "./fixture";

describe("live-link checks (never fetched)", () => {
  const good: Array<[string, string]> = [
    ["https://www.instagram.com/p/Cx1abcDEF/", "instagram"],
    ["instagram.com/reel/C9zyx12345", "instagram"],
    ["https://www.instagram.com/riversideathletic/p/Cx1abcDEF/", "instagram"],
    ["https://www.facebook.com/riversideathletic/posts/pfbid02abc123", "facebook"],
    ["https://www.facebook.com/photo/?fbid=1234567890", "facebook"],
    ["https://fb.watch/abc123XYZ/", "facebook"],
    ["https://x.com/riversideath/status/1834567890123456789", "x"],
    ["https://twitter.com/riversideath/status/1834567890123456789", "x"],
    ["https://www.tiktok.com/@riversideath/video/7412345678901234567", "tiktok"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube"],
    ["https://youtu.be/dQw4w9WgXcQ", "youtube"],
    ["https://www.threads.net/@riversideath/post/C9abcdEFG", "threads"],
    ["https://www.linkedin.com/posts/riverside-athletic_matchday-activity-7123", "linkedin"],
    ["https://riverside-athletic.example/news/2026/04/match-report", "website"],
  ];
  it.each(good)("%s is a single %s post", (url, platform) => {
    const c = checkLink(url);
    expect(c.ok).toBe(true);
    if (c.ok) expect(c.platform).toBe(platform);
  });

  const bad = [
    "",
    "hello",
    "https://www.instagram.com/riversideathletic/",
    "https://www.facebook.com/riversideathletic",
    "https://www.facebook.com/photo.php",
    "https://x.com/riversideath",
    "https://www.tiktok.com/@riversideath",
    "https://www.youtube.com/watch?v=short",
    "https://riverside-athletic.example/",
    "ftp://example.com/file",
    "javascript:alert(1)",
  ];
  it.each(bad)("%s is refused", (url) => expect(checkLink(url).ok).toBe(false));

  it("drops fragments and upgrades bare links to https", () => {
    const c = checkLink("instagram.com/p/Cx1abcDEF/#comments");
    expect(c.ok && c.url).toBe("https://instagram.com/p/Cx1abcDEF/");
  });

  it("social promises need their own platform; the rest accept any post that shows it", () => {
    expect(platformFits("instagram", "instagram")).toBe(true);
    expect(platformFits("instagram", "facebook")).toBe(false);
    expect(platformFits("led_board", "x")).toBe(true);
    expect(platformFits("website", "website")).toBe(true);
    expect(platformFits("website", "instagram")).toBe(false);
  });
});

describe("ids", () => {
  it("are prefixed, time-sortable ULIDs", () => {
    const a = newId("deal", Date.parse("2026-03-01T00:00:00Z"));
    const b = newId("deal", Date.parse("2026-03-02T00:00:00Z"));
    expect(a).toMatch(idPattern("deal"));
    expect(a < b).toBe(true);
    expect(newId("evidence")).toMatch(/^evd_/);
  });
  it("are reproducible with a seeded source (for fixtures and the demo)", () => {
    expect(ulid(1_700_000_000_000, seededRandom(3))).toBe(ulid(1_700_000_000_000, seededRandom(3)));
  });
});

describe("bridge to the Sponsor Proof calculation", () => {
  it("only checked links count; waiting and turned-down links are shown but not counted", () => {
    const s = smallSeason();
    let l = s.ledger;
    const links = ["Cx1abcDEF", "Cx2abcDEF", "Cx3abcDEF"];
    const posted: string[] = [];
    links.forEach((code, i) => {
      const made = must(recordDownload(l, { kind: "feed", contentHash: (i + 1).toString(16).padStart(64, "0"), style: "scoreline", clubId: s.club.id, matchDate: `2026-04-1${i}`, label: `Match ${i}`, sponsorIds: [s.sponsor.id] }, s.clock));
      l = made.ledger;
      const r = must(recordLink(l, made.value.placements.map((p) => p.id), `https://www.instagram.com/p/${code}/`, `2026-04-1${i}`, s.clock));
      l = r.ledger;
      posted.push(r.value.created[0].id);
    });
    l = must(reviewLink(l, posted[0], "confirmed", "Sam Rivera", s.clock)).ledger;
    l = must(reviewLink(l, posted[1], "rejected", "Sam Rivera", s.clock, "Sponsor not tagged")).ledger;

    const bridge = toProofDataset(l, s.sponsor.id, { asOf: "2026-05-01", periodStart: "2026-03-01", periodEnd: "2026-08-31", reviewerName: "Sam Rivera" });
    expect(bridge.dataset.commitments.map((c) => c.commitment_id)).toEqual(["P1", "P2", "P3"]);
    const calc = calculate(bridge.dataset);
    const insta = calc.commitments.find((r) => r.commitment.commitment_id === "P1")!;
    expect(insta.verified_quantity).toBe(1);
    expect(insta.unverified_quantity).toBe(1);
    expect(insta.rejected_count).toBe(1);
    expect(insta.status).toBe("Not Yet Due");
    // Every row points at its live link.
    expect(insta.evidence.every((a) => a.evidence.source_reference.startsWith("https://www.instagram.com/p/"))).toBe(true);
    // At the end of the season with only one checked, it is Partial; the LED board with no links is Missing Evidence.
    const end = calculate(toProofDataset(l, s.sponsor.id, { asOf: "2026-09-01", periodStart: "2026-03-01", periodEnd: "2026-08-31", reviewerName: "Sam Rivera" }).dataset);
    expect(end.commitments.find((r) => r.commitment.commitment_id === "P1")!.status).toBe("Partial");
    expect(end.commitments.find((r) => r.commitment.commitment_id === "P3")!.status).toBe("Missing Evidence");
  });
});
