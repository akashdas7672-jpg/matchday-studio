// Ported from Club Desk (club-desk@c5a1407, tests/validate.test.ts). Assertions unchanged.
import { describe, expect, it } from "vitest";
import { validateAnswer } from "@/lib/contract/validate";
import type { AiAnswer, RetrievedPassage } from "@/lib/contract/types";

const passage: RetrievedPassage = {
  id: "D#01",
  docId: "D",
  index: 1,
  heading: "Deadline",
  text: "Forms must be received by\n5pm on Friday 15 August 2026. Questions go to the Registration Secretary.",
  rank: 1,
  score: 3,
  matchedTerms: ["deadli"],
  docTitle: "Doc",
  versionDate: "2026-06-01",
  status: "active",
};

const base: AiAnswer = {
  status: "answered",
  answer: "15 August 2026.",
  citations: [{ chunkId: "D#01", quote: "received by 5pm on Friday 15 August 2026" }],
  conflicts: [],
  missing: [],
  contact: null,
};

describe("validateAnswer", () => {
  it("accepts citations whose quote occurs in the retrieved passage (whitespace-insensitive)", () => {
    const v = validateAnswer(base, [passage]);
    expect(v.citations[0].valid).toBe(true);
    expect(v.supportedByEvidence).toBe(true);
    expect(v.warnings).toEqual([]);
  });

  it("rejects citations to passages that were not retrieved", () => {
    const v = validateAnswer({ ...base, citations: [{ chunkId: "D#99", quote: "anything at all here" }] }, [passage]);
    expect(v.citations[0].valid).toBe(false);
    expect(v.supportedByEvidence).toBe(false);
    expect(v.warnings.join(" ")).toMatch(/not among the retrieved/);
    expect(v.warnings.join(" ")).toMatch(/unverified/);
  });

  it("rejects quotes that do not occur in the source text", () => {
    const v = validateAnswer({ ...base, citations: [{ chunkId: "D#01", quote: "received by 6pm on 15 August" }] }, [passage]);
    expect(v.citations[0].valid).toBe(false);
    expect(v.citations[0].reason).toBe("quote not found in source");
  });

  it("drops unverifiable contacts and conflicts, and downgrades empty conflict status", () => {
    const v = validateAnswer(
      {
        ...base,
        status: "conflict",
        conflicts: [{ description: "x", chunkIds: ["nope"] }],
        contact: { role: "Treasurer", detail: "treasurer@example", chunkId: "D#01" },
      },
      [passage],
    );
    expect(v.conflicts).toEqual([]);
    expect(v.contact).toBeNull();
    expect(v.status).toBe("partial");
  });

  it("keeps a verified contact", () => {
    const v = validateAnswer(
      { ...base, contact: { role: "Registration Secretary", detail: "Questions go to the Registration Secretary.", chunkId: "D#01" } },
      [passage],
    );
    expect(v.contact?.role).toBe("Registration Secretary");
  });
});
