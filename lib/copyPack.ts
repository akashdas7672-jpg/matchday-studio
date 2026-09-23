import type { Brief, Pack, PackCopy } from "./schemas";
import { fixtureLine, longDate, scoreline } from "./format";

/** Plain-text export of the whole pack, with provenance up front. */
export function buildCopyPackText(
  brief: Brief,
  pack: Pack,
  copy: PackCopy,
  edited: boolean,
  currentCheckProblems: string[] = [],
): string {
  const source =
    pack.source === "live-ai"
      ? `Live AI output (Anthropic model: ${pack.model ?? "unknown"})`
      : "Sample mode: deterministic template output (no AI used)";
  const lines = [
    "MATCHDAY STUDIO: COPY PACK",
    "===========================",
    `Source: ${source}${edited ? ", edited by hand before export" : ""}`,
    `Generated: ${pack.generatedAt}`,
    edited
      ? currentCheckProblems.length
        ? `Consistency check on this edited text: ${currentCheckProblems.length} issue(s): ${currentCheckProblems.join(" ")}`
        : "Consistency check on this edited text: passed (heuristic: checks numbers, quotes, stats words and spelling against the brief; does not confirm the copy is true)"
      : "Consistency check: generated output passed (heuristic: does not confirm the copy is true)",
    brief.demo ? "NOTE: This pack uses FICTIONAL example data (Riverside Athletic). No real people, clubs, sponsors or results." : "",
    "",
    "FACTS (as validated)",
    "--------------------",
    `${brief.clubName} ${scoreline(brief)} ${brief.opponent} (${brief.homeAway})`,
    `${longDate(brief.matchDate)} · ${brief.venue}`,
    ...brief.notes.map((n, i) => `Note ${i + 1}: ${n}`),
    `Next fixture: ${fixtureLine(brief)}`,
    brief.sponsorName ? `Sponsor: ${brief.sponsorName}` : "Sponsor: none",
    brief.sponsorWording ? `Sponsor wording: ${brief.sponsorWording}` : "",
    "",
    "CAPTION",
    "-------",
    copy.caption,
    "",
    "VOICEOVER (~30s)",
    "----------------",
    copy.voiceover,
    "",
    "NEXT FIXTURE CALL TO ACTION",
    "---------------------------",
    copy.cta,
    "",
    "GRAPHICS",
    "--------",
    "Result graphic: 1080 x 1350 PNG (download separately)",
    "Story graphic: 1080 x 1920 PNG (download separately)",
    "",
  ];
  return lines.filter((l) => l !== undefined).join("\n").replace(/\n{3,}/g, "\n\n");
}

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Rough spoken duration at ~2.6 words per second. */
export function spokenSeconds(text: string): number {
  return Math.round(wordCount(text) / 2.6);
}
