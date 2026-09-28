import type { Brief, Pack, PackCopy } from "./schemas";
import { fixtureLine, longDate, scoreline } from "./format";

/** Plain-text export of the whole pack, with provenance up front. */
export function buildCopyPackText(
  brief: Brief,
  pack: Pack,
  copy: PackCopy,
  edited: boolean,
  currentCheckProblems: string[] = [],
  /** A fan-made demo's notice: it leads the file and follows the caption. */
  notice: string | null = null,
): string {
  const source =
    pack.source === "live-ai"
      ? `AI (Anthropic model ${pack.model ?? "unknown"})`
      : "Built-in templates, no AI used";
  const lines = [
    "MATCHDAY STUDIO: CAPTION & SCRIPT",
    "=================================",
    `Written by: ${source}${edited ? ", edited by hand before export" : ""}`,
    `Written at: ${pack.generatedAt}`,
    edited
      ? currentCheckProblems.length
        ? `Automatic checks on your edited text: ${currentCheckProblems.length} issue(s): ${currentCheckProblems.join(" ")}`
        : "Automatic checks on your edited text: passed (they compare numbers, quotes, statistics words and spelling with your facts; passing does not confirm the copy is true)"
      : "Automatic checks: passed (passing does not confirm the copy is true)",
    brief.demo ? "NOTE: This pack uses FICTIONAL example data (Riverside Athletic). No real people, clubs, sponsors or results." : "",
    notice ? `NOTE: ${notice}.` : "",
    "",
    "FACTS (as checked)",
    "------------------",
    `${brief.clubName} ${scoreline(brief)} ${brief.opponent} (${brief.homeAway})`,
    `${longDate(brief.matchDate)} · ${brief.venue}`,
    ...brief.notes.map((n, i) => `Moment ${i + 1}: ${n}`),
    `Next game: ${fixtureLine(brief)}`,
    brief.sponsorName ? `Sponsor: ${brief.sponsorName}` : "Sponsor: none",
    brief.sponsorWording ? `Sponsor wording: ${brief.sponsorWording}` : "",
    "",
    "CAPTION",
    "-------",
    notice ? `${copy.caption}\n\n${notice}` : copy.caption,
    "",
    "VOICEOVER SCRIPT (~30s)",
    "-----------------------",
    copy.voiceover,
    "",
    "NEXT GAME POST",
    "--------------",
    copy.cta,
    "",
    "IMAGES",
    "--------",
    "Feed post image: 1080 x 1350 PNG (download separately)",
    "Story image: 1080 x 1920 PNG (download separately)",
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
