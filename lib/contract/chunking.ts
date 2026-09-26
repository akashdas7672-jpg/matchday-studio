// Ported from Club Desk (akashdas-dasnogood/club-desk@c5a1407, lib/chunking.ts). Logic unchanged.
import type { Chunk, ClubDocument } from "./types";

export const CHUNK_TARGET_CHARS = 700;

/**
 * Deterministic chunking:
 * 1. Split the Markdown body into sections at `#`-style headings.
 * 2. Split each section into paragraphs (blank-line separated).
 * 3. Pack consecutive paragraphs into chunks of roughly CHUNK_TARGET_CHARS.
 * The chunk ID is `${docId}#${index}` so the same input always yields the same IDs.
 */
export function chunkDocument(doc: ClubDocument): Chunk[] {
  const lines = doc.text.replace(/\r\n/g, "\n").split("\n");
  const sections: { heading: string | null; paragraphs: string[] }[] = [];
  let current: { heading: string | null; paragraphs: string[] } = { heading: null, paragraphs: [] };
  let buffer: string[] = [];

  const flushParagraph = () => {
    const para = buffer.join("\n").trim();
    if (para) current.paragraphs.push(para);
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flushParagraph();
      if (current.heading !== null || current.paragraphs.length) sections.push(current);
      current = { heading: headingMatch[2].trim(), paragraphs: [] };
      continue;
    }
    if (line.trim() === "") {
      flushParagraph();
      continue;
    }
    buffer.push(line);
  }
  flushParagraph();
  if (current.heading !== null || current.paragraphs.length) sections.push(current);

  const chunks: Chunk[] = [];
  let index = 0;
  const push = (heading: string | null, paragraphs: string[]) => {
    const text = paragraphs.join("\n\n").trim();
    if (!text) return;
    chunks.push({
      id: `${doc.id}#${String(index).padStart(2, "0")}`,
      docId: doc.id,
      index,
      heading,
      text,
    });
    index += 1;
  };

  for (const section of sections) {
    let pack: string[] = [];
    let size = 0;
    for (const para of section.paragraphs) {
      if (pack.length && size + para.length > CHUNK_TARGET_CHARS) {
        push(section.heading, pack);
        pack = [];
        size = 0;
      }
      pack.push(para);
      size += para.length + 2;
    }
    if (pack.length) push(section.heading, pack);
  }
  return chunks;
}

export function chunkDocuments(docs: ClubDocument[]): Chunk[] {
  return docs.flatMap(chunkDocument);
}
