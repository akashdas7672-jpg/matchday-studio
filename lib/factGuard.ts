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
    problems.push(`The caption doesn't include the score ${score}.`);
  }
  // Reversed scoreline (opponent first) is a classic slip.
  if (brief.clubScore !== brief.opponentScore) {
    const reversed = `${brief.opponentScore}-${brief.clubScore}`;
    const reversedVariants = [reversed, reversed.replace("-", "–")];
    if (reversedVariants.some((v) => all.includes(v))) {
      problems.push(`The text has the score reversed as ${reversed}. Put your club's score first.`);
    }
  }

  // 2. Every number in the output must exist somewhere in the brief.
  const allowed = allowedNumbers(brief);
  const unexpected = [...numberTokens(all)].filter((n) => !allowed.has(n));
  if (unexpected.length) {
    problems.push(
      `The text includes numbers that aren't in your match details: ${unexpected.join(", ")}. Any figures must come from your moments.`,
    );
  }

  // 3. No quotations.
  if (QUOTE.test(all)) {
    problems.push("The text contains a quotation. Only use quotes you have permission for, and add them to a moment.");
  }

  // 4. Statistics vocabulary must originate in the brief.
  for (const term of STATS_VOCAB) {
    if (allLower.includes(term) && !inputLower.includes(term)) {
      problems.push(`The text mentions "${term}", which isn't in your match details.`);
    }
  }

  // 5. Sponsor spelling and wording are tied to inputs.
  if (brief.sponsorName && !copy.caption.includes(brief.sponsorName)) {
    problems.push(`The sponsor "${brief.sponsorName}" is missing or misspelt in the caption.`);
  }
  if (brief.sponsorWording && !copy.caption.includes(brief.sponsorWording)) {
    problems.push("The caption doesn't include the sponsor wording exactly as required.");
  }
  if (!brief.sponsorName && /\b(sponsor|sponsored|proudly supported)\b/i.test(all)) {
    problems.push("The text mentions a sponsor, but you haven't added one.");
  }

  // 6. Names: club and opponent must be spelt as entered.
  if (!all.includes(brief.clubName)) problems.push(`Your club name "${brief.clubName}" is missing or changed.`);
  if (!all.includes(brief.opponent)) problems.push(`The opponent "${brief.opponent}" is missing or changed.`);

  return { ok: problems.length === 0, problems };
}
