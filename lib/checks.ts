import type { Brief } from "./schemas";
import { resultKind } from "./format";

/**
 * Pre-generation fact checks. These run in the browser during the
 * "review facts" step and again on the server before any AI call.
 *
 * They are heuristics. They catch the common slips (a note that states a
 * different final score, an impossible in-game score, instruction-like
 * text) but they cannot prove a note is true.
 */

export interface Finding {
  level: "error" | "warning";
  field: string;
  message: string;
}

/** Digit pairs that could be a scoreline. Group 4 catches a trailing am/pm. */
const SCORELINE = /\b(\d{1,2})\s*(-|–|—|:|to)\s*(\d{1,2})\b(\s*(?:am|pm))?/gi;

/** Dates and clock times are masked before scanning so they are never read as scores. */
const DATE_TIME_TOKENS: RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}\b/g, // 2026-09-12
  /\b\d{1,2}[\/.]\d{1,2}(?:[\/.]\d{2,4})?\b/g, // 12/09/2026, 12.09.26, 5/9
  /\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?\b/gi, // 15:00, 3:15pm
  /\b\d{1,2}\.\d{2}\s*(?:am|pm)\b/gi, // 7.45pm
  /\b\d{1,2}\s*(?:am|pm)\b/gi, // 3pm
  /\b\d{1,3}\s*\+\s*\d{1,2}\b/g, // 45+2 (added time)
];

/** Words near a scoreline that say it is the FINAL score. */
const FINAL_CONTEXT =
  /\b(final score|final whistle|finished|finishes|finishing|full[- ]time|ft|ended|ends|ending|won|win|wins|beat|beaten|lost|loss|lose|defeat|defeated|result|victory|drew|draw|ran out|came away|ends up|finished up)\b/i;

/** Words near a scoreline that say it is an IN-GAME score, which is allowed. */
const INTERMEDIATE_CONTEXT =
  /\b(half[- ]time|the break|the interval|down|behind|trailing|trailed|ahead|led|lead|leading|up|level|levelled|leveled|equalis|equaliz|pulled (?:it|one|a goal) back|made it|make it|went|early|minutes?|mins?|first half|second half|before|until|at one stage|at one point|then|from)\b/i;

function maskDateTimes(text: string): string {
  let out = text;
  for (const re of DATE_TIME_TOKENS) out = out.replace(re, (m) => "#".repeat(m.length));
  return out;
}

export interface ScorelineMention {
  raw: string;
  x: number;
  y: number;
  index: number;
  note: number;
}

/** All plausible scoreline mentions in the notes, with dates/times already excluded. */
export function scorelineMentions(brief: Brief): ScorelineMention[] {
  const out: ScorelineMention[] = [];
  brief.notes.forEach((note, i) => {
    const masked = maskDateTimes(note);
    for (const m of masked.matchAll(SCORELINE)) {
      if (m[4]) continue; // 3-4pm style ranges
      const x = Number(m[1]);
      const y = Number(m[3]);
      if (x > 30 || y > 30) continue; // minutes, not goals
      out.push({ raw: note.slice(m.index ?? 0, (m.index ?? 0) + m[0].length), x, y, index: m.index ?? 0, note: i });
    }
  });
  return out;
}

/**
 * Explicit final-score contradictions block generation. In-game scores such
 * as "1-0 down at half-time" for a 2-1 result are allowed. A score that could
 * never have occurred (exceeds the final in every orientation) is an error.
 * A differing score with no context is a warning, not a block.
 */
export function scoreContradictions(brief: Brief): Finding[] {
  const out: Finding[] = [];
  const a = brief.clubScore;
  const b = brief.opponentScore;
  const final = `${a}-${b}`;
  for (const m of scorelineMentions(brief)) {
    const isFinal = (m.x === a && m.y === b) || (m.x === b && m.y === a);
    if (isFinal) continue;
    const note = brief.notes[m.note];
    const before = note.slice(Math.max(0, m.index - 45), m.index);
    const after = note.slice(m.index + m.raw.length, m.index + m.raw.length + 35);
    const window = `${before} ${after}`;
    const field = `notes.${m.note}`;
    const label = `Note ${m.note + 1}`;
    const possibleInGame = (m.x <= a && m.y <= b) || (m.x <= b && m.y <= a);

    if (!possibleInGame) {
      out.push({
        level: "error",
        field,
        message: `${label} mentions "${m.raw}", which could not have happened in a match that finished ${final}. Fix the note or the score before generating.`,
      });
      continue;
    }
    if (FINAL_CONTEXT.test(window)) {
      out.push({
        level: "error",
        field,
        message: `${label} describes "${m.raw}" as the final score, but the entered score is ${final}. Fix the note or the score before generating.`,
      });
      continue;
    }
    if (INTERMEDIATE_CONTEXT.test(window)) continue; // e.g. "1-0 down at half-time"
    out.push({
      level: "warning",
      field,
      message: `${label} mentions "${m.raw}" but the final score is ${final}. If this was the score during the match, say so (for example "${m.raw} at half-time") so readers are not confused.`,
    });
  }
  return out;
}

/** Result words in notes that disagree with the score are flagged as warnings. */
export function resultWordWarnings(brief: Brief): Finding[] {
  const kind = resultKind(brief.clubScore, brief.opponentScore);
  const out: Finding[] = [];
  const winWords = /\b(victory|winning goal|the winner|we won)\b/i;
  const lossWords = /\b(defeat|we lost|were beaten)\b/i;
  const drawWords = /\b(a draw|we drew|shared the points|stalemate)\b/i;
  brief.notes.forEach((note, i) => {
    const claims: string[] = [];
    if (winWords.test(note) && kind !== "win") claims.push("a win");
    if (lossWords.test(note) && kind !== "loss") claims.push("a defeat");
    if (drawWords.test(note) && kind !== "draw") claims.push("a draw");
    if (claims.length) {
      out.push({
        level: "warning",
        field: `notes.${i}`,
        message: `Note ${i + 1} reads like ${claims.join(" and ")}, but the score ${brief.clubScore}-${brief.opponentScore} is a ${kind}. Double-check it.`,
      });
    }
  });
  return out;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all|any|the|previous|prior|above)[^.]{0,40}instructions?/i,
  /disregard (the|all|previous|your)[^.]{0,30}(instructions?|rules?)/i,
  /\bsystem prompt\b/i,
  /you are now\b/i,
  /\bas an ai\b/i,
  /\b(assistant|claude|chatgpt)\b[^.]{0,30}\b(must|should|will) (now )?(say|write|output|include)/i,
  /\boutput (the|your) (api key|secret|instructions)/i,
  /<\/?(system|instruction|prompt)[^>]*>/i,
  /\b(add|insert|include) (a )?(link|url|http)/i,
  /https?:\/\//i,
];

/**
 * Notes are treated as DATA everywhere: templates quote them verbatim, the
 * canvas draws them as text, and the AI prompt wraps them as a data block.
 * This check just warns the reviewer that a note contains instruction-like
 * text so they can decide whether it belongs in a public post.
 */
export function instructionLikeText(brief: Brief): Finding[] {
  const out: Finding[] = [];
  const fields: Array<[string, string, string]> = [
    ...brief.notes.map((n, i) => [`notes.${i}`, `Note ${i + 1}`, n] as [string, string, string]),
    ["sponsorWording", "Sponsor wording", brief.sponsorWording],
    ["venue", "Venue", brief.venue],
    ["opponent", "Opponent", brief.opponent],
  ];
  for (const [field, label, text] of fields) {
    if (INJECTION_PATTERNS.some((re) => re.test(text))) {
      out.push({
        level: "warning",
        field,
        message: `${label} contains instruction-like text or a link. It will be treated as plain data (quoted, never followed). Remove it if it should not appear in the pack.`,
      });
    }
  }
  return out;
}

export function sponsorWordingWarnings(brief: Brief): Finding[] {
  const out: Finding[] = [];
  if (brief.sponsorWording && !brief.sponsorName) {
    out.push({
      level: "warning",
      field: "sponsorName",
      message: "Sponsor wording is set but the sponsor name is empty. The name is used to check spelling in the generated copy.",
    });
  }
  if (brief.sponsorWording && brief.sponsorName && !brief.sponsorWording.includes(brief.sponsorName)) {
    out.push({
      level: "warning",
      field: "sponsorWording",
      message: `Sponsor wording does not contain the sponsor name "${brief.sponsorName}". Both will be shown: the wording verbatim, followed by the name.`,
    });
  }
  return out;
}

export function runChecks(brief: Brief): Finding[] {
  return [
    ...scoreContradictions(brief),
    ...resultWordWarnings(brief),
    ...instructionLikeText(brief),
    ...sponsorWordingWarnings(brief),
  ];
}

export const hasErrors = (findings: Finding[]) => findings.some((f) => f.level === "error");
