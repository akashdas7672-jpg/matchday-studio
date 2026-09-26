// Ported from Club Desk (club-desk@c5a1407, tests/chunking.test.ts). Assertions unchanged; the sample documents differ.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { chunkDocument, chunkDocuments } from "@/lib/contract/chunking";
import type { ClubDocument } from "@/lib/contract/types";
import { DEMO_CONTRACT } from "@/lib/demo/contract";

// Club Desk read its sample documents from disk; here the samples are the demo contract and
// Club Desk's own (fictional) sponsorship policy, with its frontmatter removed.
function loadSampleDocuments(): ClubDocument[] {
  const policy = readFileSync(path.join(__dirname, "fixtures/RA-SPON-2026.md"), "utf8").replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  return [
    { id: "BRAMLEYS", title: "Bramley's Bakery contract", versionDate: "2026-07-01", status: "active", source: "sample", text: DEMO_CONTRACT },
    { id: "RA-SPON-2026", title: "Sponsorship Policy", versionDate: "2026-01-20", status: "active", source: "sample", text: policy },
  ];
}

const doc: ClubDocument = {
  id: "T1",
  title: "Test",
  versionDate: "2026-01-01",
  status: "active",
  source: "upload",
  text: "Intro paragraph.\n\n## Heading A\n\nPara one.\n\nPara two.\n\n## Heading B\n\nPara three.",
};

describe("chunking", () => {
  it("produces deterministic ids and keeps headings", () => {
    const a = chunkDocument(doc);
    const b = chunkDocument(doc);
    expect(a).toEqual(b);
    expect(a.map((c) => c.id)).toEqual(["T1#00", "T1#01", "T1#02"]);
    expect(a[0].heading).toBeNull();
    expect(a[1].heading).toBe("Heading A");
    expect(a[1].text).toBe("Para one.\n\nPara two.");
  });

  it("covers every non-empty paragraph of the sample documents", () => {
    const docs = loadSampleDocuments();
    const chunks = chunkDocuments(docs);
    expect(new Set(chunks.map((c) => c.id)).size).toBe(chunks.length);
    for (const d of docs) {
      const joined = chunks.filter((c) => c.docId === d.id).map((c) => c.text).join("\n");
      for (const para of d.text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !p.startsWith("#"))) {
        expect(joined).toContain(para);
      }
    }
  });
});
