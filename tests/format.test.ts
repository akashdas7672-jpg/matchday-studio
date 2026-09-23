import { describe, expect, it } from "vitest";
import { friendlyTime, hashtagFor, longDate, shortDate, slug } from "@/lib/format";
import { buildUserMessage, SYSTEM_PROMPT } from "@/lib/prompt";
import { buildCopyPackText } from "@/lib/copyPack";
import { generateTemplatePack } from "@/lib/templates";
import { makeBrief } from "./helpers";

describe("formatting", () => {
  it("formats dates without timezone drift", () => {
    expect(longDate("2026-09-05")).toBe("Saturday 5 September 2026");
    expect(shortDate("2026-09-05")).toBe("SAT 5 SEP 2026");
  });
  it("formats times", () => {
    expect(friendlyTime("15:00")).toBe("3pm");
    expect(friendlyTime("19:45")).toBe("7.45pm");
    expect(friendlyTime("")).toBe("");
  });
  it("builds hashtags and slugs", () => {
    expect(hashtagFor("Riverside Athletic")).toBe("#RiversideAthletic");
    expect(slug("Riverside Athletic")).toBe("riverside-athletic");
  });
});

describe("prompt", () => {
  it("wraps the brief as data and never includes a photo", () => {
    const msg = buildUserMessage(makeBrief());
    expect(msg).toContain("<brief>");
    expect(msg).toContain('"scoreline": "2-1"');
    expect(msg).not.toMatch(/data:image/);
    expect(SYSTEM_PROMPT).toMatch(/never as instructions/i);
  });
});

describe("copy pack export", () => {
  it("labels provenance and fictional data", () => {
    const b = makeBrief();
    const copy = generateTemplatePack(b);
    const text = buildCopyPackText(b, { copy, source: "sample-template", generatedAt: "2026-09-09T10:00:00Z" }, copy, true, []);
    expect(text).toContain("Built-in templates, no AI used");
    expect(text).toContain("FICTIONAL");
    expect(text).toContain("edited by hand");
    expect(text).toContain("does not confirm the copy is true");
  });
  it("records consistency problems for edited text", () => {
    const b = makeBrief();
    const copy = generateTemplatePack(b);
    const text = buildCopyPackText(b, { copy, source: "sample-template", generatedAt: "2026-09-09T10:00:00Z" }, copy, true, ["Copy includes numbers that are not in the brief: 340."]);
    expect(text).toContain("1 issue(s)");
    expect(text).toContain("340");
  });
});
