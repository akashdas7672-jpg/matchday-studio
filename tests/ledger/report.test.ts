import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDemoSeason } from "@/lib/demo/season";
import { saveResult } from "@/lib/ledger/actions";
import { deliverableProgress } from "@/lib/ledger/status";
import { buildNarrativeRequest } from "@/lib/proof/narrative";
import { buildReport, checkSummary, FICTIONAL_LABEL, readableCitations, reportFileName, reportToHtml, reportToMarkdown } from "@/lib/sponsors/report";

const bramleys = async () => {
  const l = await buildDemoSeason();
  return { l, id: l.sponsors.find((s) => s.name === "Bramley's Bakery")!.id };
};

describe("the sponsor report", () => {
  it("counts exactly what the season shows, promise by promise", async () => {
    const { l, id } = await bramleys();
    const r = buildReport(l, id, "2026-09-26");
    expect(r.rows.map((x) => [x.ref, x.what, x.promised, x.made, x.posted, x.checked, x.status])).toEqual([
      ["P1", "Instagram posts", 16, 8, 7, 5, "in_progress"],
      ["P2", "Logo on all matchday graphics", null, 8, 7, 5, "in_progress"],
      ["P3", "Facebook posts", 8, 8, 4, 3, "in_progress"],
      ["P4", "X posts", 4, 8, 2, 2, "in_progress"],
      ["P5", "Name on the LED board at home games", 12, 4, 3, 2, "in_progress"],
      ["P6", "Advert in the matchday programme", 12, 3, 3, 2, "in_progress"],
      ["P7", "Logo and link on the club website", 1, 1, 1, 1, "delivered"],
    ]);
    // Sponsor Proof's checked totals and the app's own stages agree.
    const deal = l.deals.find((d) => d.sponsorId === id)!;
    for (const d of l.deliverables.filter((x) => x.dealId === deal.id)) {
      expect(r.rows.find((row) => row.what === d.what)!.checked).toBe(deliverableProgress(l, d, "2026-09-26").proven);
    }
    expect(r.summary).toBe("As of 26 Sep 2026, Riverside Athletic has delivered 20 of the 61 things promised to Bramley's Bakery across 7 promises, each one live and checked by a named person. 7 more are live and waiting for a check. The deal runs until 30 Jun 2027.");
  });

  it("as of an earlier date, later posts and later checks don't count", async () => {
    const { l, id } = await bramleys();
    const early = buildReport(l, id, "2026-08-09");
    const insta = early.rows.find((x) => x.what === "Instagram posts")!;
    expect([insta.made, insta.posted]).toEqual([4, 4]);
    // The 8 Aug post was checked on 10 Aug, so on 9 Aug it was still waiting.
    expect(insta.posts.find((p) => p.postedAt === "2026-08-08")!.state).toBe("waiting");
    expect(insta.checked).toBe(3);
  });

  it("lists every post with its link, who checked it, and turned-down links as not counted", async () => {
    const { l, id } = await bramleys();
    const fb = buildReport(l, id, "2026-09-26").rows.find((x) => x.what === "Facebook posts")!;
    expect(fb.posts.map((p) => p.state)).toEqual(["checked", "checked", "checked", "turned_down", "waiting"]);
    expect(fb.posts[3].note).toMatch(/line-up post/);
    expect(fb.posts[0]).toMatchObject({ by: "Priya Shah", platform: "facebook" });
  });

  it("asks renewal questions from the facts, and never claims a return", async () => {
    const { l, id } = await bramleys();
    const q = buildReport(l, id, "2026-09-26").questions.join(" ");
    expect(q).toMatch(/5 links are still waiting for a check/);
    expect(q).toMatch(/Discount code RIVERSIDE10 redemptions: 37 redemptions/);
    expect(q).not.toMatch(/ROI|return on investment|likely to renew/i);
  });

  it("the end-of-deal view shows gaps plainly", async () => {
    const { l, id } = await bramleys();
    const end = buildReport(l, id, "2027-07-01");
    expect(end.rows.find((x) => x.what === "X posts")!.status).toBe("part");
    expect(end.summary).toMatch(/The deal ended on 30 Jun 2027\./);
  });
});

describe("report files", () => {
  it("HTML is self-contained: no scripts, nothing loaded from elsewhere, methodology in the footer", async () => {
    const { l, id } = await bramleys();
    const html = reportToHtml(buildReport(l, id, "2026-09-26"), null, "2026-09-26");
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link\b|src=["']https?:|@import|url\(\s*["']?https?:/i);
    expect(html).toContain(`Content-Security-Policy" content="default-src 'none'`);
    const footer = html.slice(html.indexOf("<footer>"));
    expect(footer).toContain("How this report was made");
    expect(footer).toContain("never visits, reads or scrapes");
    expect(html).toContain(FICTIONAL_LABEL);
    // Made-up links in the example are shown, never linked.
    expect(html).not.toMatch(/<a [^>]*href="https:\/\/www\.instagram\.com\/p\/RA-demo/);
    expect(html).toContain('<span class="url">instagram.com/p/RA-demo-0718</span> <span class="muted">(made up)</span>');
  });

  it("real links are clickable, and untrusted words are escaped", async () => {
    const { l, id } = await bramleys();
    const real = { ...l, settings: { ...l.settings, demo: false }, deliverables: l.deliverables.map((d, i) => (i === 0 ? { ...d, what: `<img src=x onerror=alert(1)> & "posts"` } : d)) };
    const html = reportToHtml(buildReport(real, id, "2026-09-26"), null, "2026-09-26");
    expect(html).toContain('<a class="url" href="https://www.instagram.com/p/RA-demo-0718/" rel="noopener noreferrer">');
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt; &amp; &quot;posts&quot;");
    expect(html).not.toContain(FICTIONAL_LABEL);
  });

  it("Markdown has the same figures, the posts and the methodology", async () => {
    const { l, id } = await bramleys();
    const r = buildReport(l, id, "2026-09-26");
    const md = reportToMarkdown(r, null, "2026-09-26");
    for (const h of ["## Measured result", "## Promised and delivered", "## The posts", "## For the renewal conversation", "## How this report was made"]) expect(md).toContain(h);
    expect(md).toContain("| P1 | Instagram posts (Instagram) | 16 posts | 8 | 7 | 5 | In progress |");
    expect(md).toContain("**Delivered and checked:** 20 of 61");
    expect(reportFileName(r, "md")).toBe("bramley-s-bakery-report-2026-09-26.md");
  });
});

describe("the optional AI summary", () => {
  it("is used only if every figure cites the report, and never claims a return", async () => {
    const { l, id } = await bramleys();
    const r = buildReport(l, id, "2026-09-26");
    expect(checkSummary(r, "Instagram posts are at 5 of 16 checked [M-P1-VERIFIED]. The website listing is done [M-P7-STATUS].").ok).toBe(true);
    const uncited = checkSummary(r, "Instagram posts are at 5 of 16 checked.");
    expect(uncited.ok).toBe(false);
    expect(uncited.problems[0]).toMatch(/No source/);
    expect(checkSummary(r, "Posts reached 90 people [M-P99-VERIFIED].").problems[0]).toMatch(/isn't in the report/);
    expect(checkSummary(r, "The ROI was strong [M-P1-VERIFIED].").ok).toBe(false);
    expect(readableCitations("Done [M-P1-VERIFIED] via [L4].")).toBe("Done (P1) via (L4).");
  });

  it("sends only figures, names and ids: no links, notes or contract text", async () => {
    const { l, id } = await bramleys();
    const r = buildReport(l, id, "2026-09-26");
    const body = JSON.stringify(buildNarrativeRequest(r.proof.dataset, r.proof.calc));
    expect(body).not.toMatch(/instagram\.com|facebook\.com|line-up post|FICTIONAL SAMPLE CONTRACT/);
  });
});

describe("the measured result", () => {
  it("is saved with its source, and refused in plain English when incomplete", async () => {
    const { l } = await bramleys();
    const dealId = l.deals[0].id;
    const bad = saveResult(l, dealId, { label: "Code uses", value: 12, unit: "uses", source: "", recordedAt: "2026-09-01" });
    expect(!bad.ok && bad.error).toMatch(/where the number came from/);
    const good = saveResult(l, dealId, { label: "Code uses", value: 12, unit: "uses", source: "Till report", recordedAt: "2026-09-01" });
    expect(good.ok && good.ledger.deals[0].result?.value).toBe(12);
  });
});

/* The summary route: no key, no call. */
const constructed = vi.fn();
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  class Anthropic {
    static APIError = APIError;
    static AuthenticationError = class extends APIError {};
    static RateLimitError = class extends APIError {};
    static APIConnectionError = class extends APIError {};
    messages = { create: vi.fn() };
    constructor(opts: unknown) {
      constructed(opts);
    }
  }
  return { default: Anthropic };
});

describe("POST /api/summary", () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  afterEach(() => {
    if (saved === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = saved;
  });
  it("without a key, answers 503 and never creates a client", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { l, id } = await bramleys();
    const r = buildReport(l, id, "2026-09-26");
    const { POST } = await import("@/app/api/summary/route");
    const res = await POST(new Request("http://localhost/api/summary", { method: "POST", body: JSON.stringify(buildNarrativeRequest(r.proof.dataset, r.proof.calc)) }));
    expect(res.status).toBe(503);
    expect((await res.json()).kind).toBe("template_mode");
    expect(constructed).not.toHaveBeenCalled();
  });
});
