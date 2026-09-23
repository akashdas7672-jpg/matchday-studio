import type { Brief, PackCopy } from "./schemas";
import { friendlyTime, longDate, scoreline, shortDate } from "./format";

/**
 * Post-generation guard. Live AI output must pass this before it is shown.
 * It cannot prove the copy is true, but it rejects the common failure modes:
 * numbers that were never in the brief, invented quotations, statistics
 * vocabulary, a missing or altered scoreline, and misspelt sponsors.
 */

const NUMBER_TOKEN = /\d+/g;

function numberTokens(text: string): Set<string> {
  const set = new Set<string>();
  for (const m of text.matchAll(NUMBER_TOKEN)) set.add(String(Number(m[0])));
  return set;
}

export function allowedNumbers(brief: Brief): Set<string> {
  const sources = [
    brief.clubName,
    brief.opponent,
    brief.venue,
    brief.matchDate,
    longDate(brief.matchDate),
    shortDate(brief.matchDate),
    ...brief.notes,
    brief.nextFixture.opponent,
    brief.nextFixture.venue,
    brief.nextFixture.date,
    longDate(brief.nextFixture.date),
    brief.nextFixture.time,
    friendlyTime(brief.nextFixture.time),
    brief.sponsorName,
    brief.sponsorWording,
  ];
  const set = numberTokens(sources.join(" "));
  set.add(String(brief.clubScore));
  set.add(String(brief.opponentScore));
  // 12-hour clock variants of the kick-off time.
  const t = /^(\d{2}):(\d{2})$/.exec(brief.nextFixture.time);
  if (t) {
    const h = Number(t[1]);
    set.add(String(h % 12 === 0 ? 12 : h % 12));
    set.add(String(Number(t[2])));
  }
  return set;
}

const STATS_VOCAB = [
  "attendance",
  "crowd of",
  "spectators",
  "possession",
  "shots on target",
  "xg",
  "man of the match",
  "player of the match",
  "clean sheet",
  "hat-trick",
  "penalty",
  "red card",
  "yellow card",
  "sent off",
  "assist",
];

const QUOTE = /["“”«»][^"“”«»\n]{12,}["“”«»]/;

export interface GuardResult {
  ok: boolean;
  problems: string[];
}

export function factGuard(brief: Brief, copy: PackCopy): GuardResult {
  const problems: string[] = [];
  const all = `${copy.caption}\n${copy.voiceover}\n${copy.cta}`;
  const allLower = all.toLowerCase();
  const inputLower = [
    ...brief.notes,
    brief.sponsorWording,
    brief.sponsorName,
    brief.venue,
    brief.opponent,
    brief.clubName,
    brief.nextFixture.opponent,
    brief.nextFixture.venue,
  ]
    .join(" ")
    .toLowerCase();

  // 1. Scoreline must appear in the caption exactly (club score first).
  const score = scoreline(brief);
  const scoreVariants = [score, score.replace("-", "–"), score.replace("-", " - "), score.replace("-", " – ")];
  if (!scoreVariants.some((v) => copy.caption.includes(v))) {
    problems.push(`Caption does not contain the scoreline ${score}.`);
  }
  // Reversed scoreline (opponent first) is a classic slip.
  if (brief.clubScore !== brief.opponentScore) {
    const reversed = `${brief.opponentScore}-${brief.clubScore}`;
    const reversedVariants = [reversed, reversed.replace("-", "–")];
    if (reversedVariants.some((v) => all.includes(v))) {
      problems.push(`Copy contains the reversed scoreline ${reversed}; the club score must come first.`);
    }
  }

  // 2. Every number in the output must exist somewhere in the brief.
  const allowed = allowedNumbers(brief);
  const unexpected = [...numberTokens(all)].filter((n) => !allowed.has(n));
  if (unexpected.length) {
    problems.push(
      `Copy includes numbers that are not in the brief: ${unexpected.join(", ")}. Statistics and figures must come from your notes.`,
    );
  }

  // 3. No quotations.
  if (QUOTE.test(all)) {
    problems.push("Copy contains a quotation. Quotes are never generated; add one to a note if you have permission to use it.");
  }

  // 4. Statistics vocabulary must originate in the brief.
  for (const term of STATS_VOCAB) {
    if (allLower.includes(term) && !inputLower.includes(term)) {
      problems.push(`Copy mentions "${term}" but your brief does not.`);
    }
  }

  // 5. Sponsor spelling and wording are tied to inputs.
  if (brief.sponsorName && !copy.caption.includes(brief.sponsorName)) {
    problems.push(`Sponsor "${brief.sponsorName}" is missing or misspelt in the caption.`);
  }
  if (brief.sponsorWording && !copy.caption.includes(brief.sponsorWording)) {
    problems.push("The required sponsor wording does not appear verbatim in the caption.");
  }
  if (!brief.sponsorName && /\b(sponsor|sponsored|proudly supported)\b/i.test(all)) {
    problems.push("Copy mentions a sponsor but no approved sponsor was supplied.");
  }

  // 6. Names: club and opponent must be spelt as entered.
  if (!all.includes(brief.clubName)) problems.push(`Club name "${brief.clubName}" is missing or altered.`);
  if (!all.includes(brief.opponent)) problems.push(`Opponent "${brief.opponent}" is missing or altered.`);

  return { ok: problems.length === 0, problems };
}
