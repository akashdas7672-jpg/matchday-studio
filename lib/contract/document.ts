import { chunkDocument } from "./chunking";
import type { Chunk } from "./types";

/**
 * The contract as plain text. It is read, never rewritten: every promise
 * quotes it word for word, so the report can point back at the exact clause.
 * Contract text is untrusted data (see guards.ts); it is never followed as
 * instructions.
 */

export const MAX_CONTRACT_CHARS = 200_000;

/** Line endings and a byte-order mark are the only things changed. */
export function cleanContractText(raw: string): string {
  return raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

export type FileVerdict = { ok: true } | { ok: false; reason: string };

/**
 * Plain text and Markdown are read directly. PDFs are not: a reliable PDF
 * text reader is about 2 MB, and scanned PDFs would need OCR, which this app
 * never does. Copy and paste works for both.
 */
export function readableContractFile(name: string, size: number): FileVerdict {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  if (ext === "pdf") return { ok: false, reason: "PDFs can't be read here. Open the PDF, select all the text, copy it and paste it into the box." };
  if (ext === "doc" || ext === "docx" || ext === "pages" || ext === "odt") return { ok: false, reason: "Word documents can't be read here. Save it as plain text (.txt), or copy and paste the text." };
  if (["png", "jpg", "jpeg", "heic", "webp", "gif"].includes(ext)) return { ok: false, reason: "That's a picture. This reads the words of a contract, not photos of it: paste the text instead." };
  if (ext !== "txt" && ext !== "md") return { ok: false, reason: "Use a plain text (.txt) or Markdown (.md) file, or paste the text." };
  if (size > MAX_CONTRACT_CHARS * 4) return { ok: false, reason: "That file is too big to be a sponsorship contract." };
  return { ok: true };
}

/** Club Desk's chunker, applied to one contract, so a model can cite passages by id. */
export function contractChunks(text: string, id = "contract"): Chunk[] {
  return chunkDocument({ id, title: "Contract", versionDate: "2026-01-01", status: "active", source: "upload", text });
}

/** "3.1", "4.", "4)", "## 2. Fee" or "Clause 7" at the start of a line. A bare "8 " is a count, not a clause. */
const CLAUSE_LINE = /^[ \t]*(?:#{1,6}[ \t]*)?(?:(?:clause|section|schedule|part)[ \t]+(\d{1,2}(?:\.\d{1,2}){0,3})[.)]?|(\d{1,2}(?:\.\d{1,2}){1,3})[.)]?|(\d{1,2})[.)])(?=[ \t]+\S)/gim;

/** The clause number in force at a point in the text (the nearest numbered line above it), or "". */
export function clauseRefAt(text: string, offset: number): string {
  let ref = "";
  CLAUSE_LINE.lastIndex = 0;
  for (let m = CLAUSE_LINE.exec(text); m && m.index <= offset; m = CLAUSE_LINE.exec(text)) ref = m[1] ?? m[2] ?? m[3];
  return ref;
}

/**
 * Finds a quote in the text using the same normalisation as Club Desk's
 * quoteOccursIn (curly quotes, dashes, spacing and case don't matter) and
 * returns the exact original span, so what's stored is the contract's own
 * wording rather than the quoter's copy of it.
 */
export function locateQuote(quote: string, text: string): { start: number; end: number; exact: string } | null {
  const q = normalise(quote).out.trim();
  if (q.length < 8) return null;
  const { out, map } = normalise(text);
  const at = out.indexOf(q);
  if (at === -1) return null;
  const start = map[at];
  const end = map[at + q.length - 1] + 1;
  return { start, end, exact: text.slice(start, end) };
}

function normalise(s: string): { out: string; map: number[] } {
  let out = "";
  const map: number[] = [];
  let space = true;
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (/\s/.test(c)) {
      if (!space) {
        out += " ";
        map.push(i);
        space = true;
      }
      continue;
    }
    if (/[‘’‚]/.test(c)) c = "'";
    else if (/[“”„]/.test(c)) c = '"';
    else if (c === "–" || c === "—") c = "-";
    for (const ch of c.toLowerCase()) {
      out += ch;
      map.push(i);
    }
    space = false;
  }
  return { out, map };
}

/** Trims a selection to whole words of the text, returning the exact span. */
export function trimSpan(text: string, start: number, end: number): { start: number; end: number } {
  let a = Math.max(0, Math.min(start, end));
  let b = Math.min(text.length, Math.max(start, end));
  while (a < b && /\s/.test(text[a])) a++;
  while (b > a && /\s/.test(text[b - 1])) b--;
  return { start: a, end: b };
}
