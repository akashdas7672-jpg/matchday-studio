// Ported from Sponsor Proof (sponsor-proof-with-git@d6f5cf3, tests/report.test.ts). Assertions unchanged.
import { describe, expect, it } from "vitest";
import { calculate } from "@/lib/proof/calc";
import { defaultRecap, recapToHtml, recapToMarkdown, SYNTHETIC_LABEL } from "@/lib/proof/report";
import type { Dataset } from "@/lib/proof/types";
import { sampleDataset } from "./sample";

describe("exports", () => {
  const ds = sampleDataset();
  const calc = calculate(ds);
  const recap = defaultRecap(ds, calc);

  it("markdown labels synthetic data and keeps facts apart from recommendations", () => {
    const md = recapToMarkdown(ds, calc, recap);
    expect(md).toContain(SYNTHETIC_LABEL);
    for (const h of ["## Delivery schedule", "## Gaps and outstanding commitments", "## Platform metrics", "## Discussion questions (recommendations, not findings)", "## Appendix: evidence references and reviewer status", "## Methodology"]) expect(md).toContain(h);
    expect(md.indexOf("## Delivery schedule")).toBeLessThan(md.indexOf("## Discussion questions"));
    expect(md).toContain("| C001 |");
    expect(md).toContain("non-unique exposures");
    expect(md).toContain("**Data source:**");
    expect(md).not.toMatch(/\bROI\b/);
  });

  it("html escapes untrusted text and is built for print", () => {
    const hostile = sampleDataset();
    hostile.commitments[0].description = '<script>alert("x")</script> & "quotes"';
    const html = recapToHtml(hostile, calculate(hostile), recap);
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &quot;quotes&quot;");
    expect(html).toContain(SYNTHETIC_LABEL);
    expect(html).not.toContain("<nav");
    expect(html).toContain("<thead>");
    expect(html).toMatch(/thead\s*\{\s*display:\s*table-header-group/);
    expect(html).toMatch(/\.appendix\s*\{\s*break-before:\s*page/);
    expect(html).toMatch(/@page\s*\{/);
  });

  it("keeps long names and references intact and wrappable", () => {
    const long = sampleDataset();
    const ref = "https://example.invalid/" + "a-very-long-path-segment/".repeat(12) + "final-file-name-that-should-never-be-clipped.pdf";
    long.evidence[0].source_reference = ref;
    long.commitments[0].description = "An unusually long commitment description that keeps going well past the width of any reasonable table column to check wrapping";
    const html = recapToHtml(long, calculate(long), recap);
    expect(html).toContain(ref);
    expect(html).toMatch(/td\.ref, td\.notes\s*\{[^}]*overflow-wrap: anywhere/);
    expect(recapToMarkdown(long, calculate(long), recap)).toContain(ref);
  });

  it("handles zero verified evidence honestly", () => {
    const none: Dataset = { ...sampleDataset(), evidence: sampleDataset().evidence.map((e) => ({ ...e, status: "unverified" as const })) };
    const calcNone = calculate(none);
    expect(calcNone.summary.met).toBe(0);
    const html = recapToHtml(none, calcNone, defaultRecap(none, calcNone));
    expect(html).toContain("0 matches (0%)");
    expect(html).not.toContain("Verified, counted");
    expect(html).toContain("Unverified");
    const md = recapToMarkdown(none, calcNone, defaultRecap(none, calcNone));
    expect(md).toContain("0 of 7 commitments met");
  });

  it("suggested questions never invent value claims", () => {
    const joined = recap.renewal_questions.join(" ");
    expect(recap.renewal_questions.length).toBeGreaterThan(3);
    expect(joined).not.toMatch(/ROI|sales|probability/i);
    expect(joined).toMatch(/C004/);
  });
});
