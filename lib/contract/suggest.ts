import type { AssetKind } from "../ledger/schema";
import type { Channel } from "../ledger/links";
import { clauseRefAt, trimSpan } from "./document";

/**
 * Deterministic suggestions: common sponsorship phrasing, found without any
 * AI. Each suggestion quotes the contract's own sentence, word for word, and
 * a person confirms every line before it becomes a promise. Anything these
 * rules don't recognise can still be highlighted by hand.
 */

export interface PromiseDraft {
  what: string;
  channel: Channel;
  /** null: every one of them (e.g. "all matchday graphics"). */
  quantity: number | null;
  unit: string;
  /** Which things the app makes count towards it. Empty: logged by hand. */
  counts: AssetKind[];
  clause: { ref: string; quote: string };
  /** Where the quote sits in the contract text. */
  start: number;
  end: number;
  source: "suggested" | "highlighted" | "ai";
  /** Something the person should look at before confirming, in plain English. */
  check: string | null;
}

export interface Span {
  start: number;
  end: number;
}

const ABBREVIATIONS = /\b(co|ltd|plc|inc|st|no|nos|mr|mrs|ms|dr|approx|e\.g|i\.e|etc|vs|v)$/i;
/** A line that always starts a new block: a bullet, heading, "Clause 7", "3.1", "4." or "(a)". */
const BLOCK_START = /^[ \t]*(?:[-*•][ \t]|#{1,6}[ \t]|(?:clause|section)[ \t]+\d|\d{1,2}(?:\.\d{1,2}){1,3}[.)]?[ \t]|\d{1,2}[.)][ \t]|\([a-z0-9]{1,4}\)[ \t])/i;
/** The clause number or bullet in front of a block, left out of quotes. A bare "8 " is a count, not a clause. */
const LEAD = /^[ \t]*(?:[-*•][ \t]+)?(?:#{1,6}[ \t]*)?(?:(?:(?:clause|section)[ \t]+\d{1,2}(?:\.\d{1,2}){0,3}[.)]?|\d{1,2}(?:\.\d{1,2}){1,3}[.)]?|\d{1,2}[.)])[ \t]+)?(?:\([a-z0-9]{1,4}\)[ \t]+)?/i;

/**
 * Sentences of the contract with their exact positions. A block starts at a
 * blank line, a bullet, a heading or a numbered clause, so hard-wrapped text
 * files still give whole sentences. Clause numbers are left out of the span.
 */
export function sentences(text: string): Span[] {
  const lines: Span[] = [];
  let at = 0;
  for (const line of text.split("\n")) {
    lines.push({ start: at, end: at + line.length });
    at += line.length + 1;
  }
  const blocks: Span[] = [];
  for (const ln of lines) {
    const line = text.slice(ln.start, ln.end);
    if (!line.trim()) continue;
    const lead = LEAD.exec(line)?.[0].length ?? 0;
    const prev = blocks.at(-1);
    const joins = prev && prev.end === ln.start - 1 && !BLOCK_START.test(line);
    if (joins) prev.end = ln.end;
    else blocks.push({ start: ln.start + lead, end: ln.end });
  }
  const out: Span[] = [];
  for (const b of blocks) {
    let s = b.start;
    for (let i = b.start; i < b.end; i++) {
      const c = text[i];
      if (!".!?;".includes(c)) continue;
      const rest = text.slice(i + 1, b.end);
      const next = /^\s+(["'“‘(]?[A-Z0-9])/.exec(rest);
      if (!next && rest.trim()) continue;
      if (c === "." && ABBREVIATIONS.test(text.slice(s, i))) continue;
      const t = trimSpan(text, s, i + 1);
      if (t.end > t.start) out.push(t);
      s = i + 1;
    }
    const t = trimSpan(text, s, b.end);
    if (t.end > t.start) out.push(t);
  }
  return out;
}

const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  "twenty-four": 24, thirty: 30, forty: 40, fifty: 50, "a dozen": 12,
};
const NUM = `(?:(?:${Object.keys(WORDS).join("|")})(?:\\s*\\(\\d{1,3}\\))?|\\d{1,3})`;
const toNumber = (raw: string): number => {
  const digits = raw.match(/\d{1,3}/);
  return digits ? Number(digits[0]) : WORDS[raw.toLowerCase().trim()];
};

const PLATFORM = "(Instagram|Facebook|TikTok|YouTube|LinkedIn|Threads|Twitter|X)";
const POSTS = "(posts?|stories|story|reels?|videos?|tweets?|shorts?)";
const PLATFORM_CHANNEL: Record<string, Channel> = { instagram: "instagram", facebook: "facebook", tiktok: "tiktok", youtube: "youtube", linkedin: "other", threads: "other", twitter: "x", x: "x" };
const PLATFORM_LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn", threads: "Threads", twitter: "X", x: "X" };
const RATE = /\b(?:per|a|each|every)\s+(week|month|match|game|fixture|matchday)\b/i;

type Rule = (sentence: string) => Omit<PromiseDraft, "clause" | "start" | "end" | "source"> | null;

const unitOf = (raw: string): { unit: string; counts: AssetKind[] } => {
  const w = raw.toLowerCase();
  if (w.startsWith("stor")) return { unit: "stories", counts: ["story"] };
  if (w.startsWith("reel")) return { unit: "reels", counts: [] };
  if (w.startsWith("video") || w.startsWith("short")) return { unit: "videos", counts: [] };
  return { unit: "posts", counts: ["feed"] };
};

const RULES: Rule[] = [
  // "8 Instagram posts", "sixteen (16) Facebook posts", "4 posts on X"
  (s) => {
    const a = new RegExp(`\\b(${NUM})\\s+(?:[A-Za-z-]+\\s+){0,2}?${PLATFORM}\\s+${POSTS}\\b`, "i").exec(s);
    const b = a ? null : new RegExp(`\\b(${NUM})\\s+(?:[A-Za-z-]+\\s+){0,2}?${POSTS}\\s+on\\s+(?:(?:its|their|the(?:\\s+club'?s)?)\\s+)?(?:main\\s+|official\\s+)?${PLATFORM}\\b`, "i").exec(s);
    const m = a ?? b;
    if (!m) return null;
    const platformRaw = a ? a[2] : b![3];
    const postsRaw = a ? a[3] : b![2];
    if (platformRaw.toLowerCase() === "x" && platformRaw !== "X") return null; // "6 x posts" is not the platform
    const key = platformRaw.toLowerCase();
    const { unit, counts } = unitOf(postsRaw);
    const rate = RATE.exec(s.slice(m.index)) ?? /\b(?:in\s+)?(?:each|every)\s+(?:calendar\s+)?month\b/i.exec(s.slice(m.index));
    // A total the contract states in brackets ("one post in each calendar month of the Term (10 posts)") is the promise.
    const total = new RegExp(`\\((\\d{1,3})\\s+${POSTS}\\)`, "i").exec(s);
    return {
      what: `${/\bdedicated\b/i.test(s) ? "Dedicated " : ""}${PLATFORM_LABEL[key]} ${unit}`,
      channel: PLATFORM_CHANNEL[key],
      quantity: total ? Number(total[1]) : toNumber(m[1]),
      unit,
      counts: PLATFORM_CHANNEL[key] === "other" ? [] : counts,
      check: total ? null : rate ? `The contract says "${rate[0]}": check the total for the whole deal.` : null,
    };
  },
  // "logo on all matchday graphics", "on every match-day graphic"
  (s) => {
    const graphics = /\b(?:all|every|each)\s+(?:of\s+the\s+club'?s\s+)?(?:[A-Za-z'-]+\s+){0,3}?(?:full[- ]time\s+)?(?:match[- ]?day|result|fixture|score)\s+graphics?\b/i;
    if (!/\blogo\b/i.test(s) || !graphics.test(s)) return null;
    // "(38 matches)": the contract counts them for you.
    const n = /\((\d{1,3})\s+(?:matches|games|fixtures)\)/i.exec(s);
    const feedOnly = /\bfeed\b/i.test(s) && !/\bstor(?:y|ies)\b/i.test(s);
    return { what: /\bresult graphics?\b/i.test(s) ? "Logo on every result graphic" : "Logo on all matchday graphics", channel: "matchday_graphics", quantity: n ? Number(n[1]) : null, unit: "graphics", counts: feedOnly ? ["feed"] : ["feed", "story"], check: null };
  },
  // 'Every result post caption shall include the line "Full-time, presented by …"'
  (s) => {
    if (!/\bcaptions?\b/i.test(s) || !/\b(?:all|every|each)\b/i.test(s) || !/\b(?:include|carry|feature|mention|credit|tag)s?\b/i.test(s)) return null;
    const line = /["“]([^"”]{3,80})["”]/.exec(s);
    return { what: line ? `“${line[1]}” in every result caption` : "Credit in every result caption", channel: "matchday_graphics", quantity: null, unit: "captions", counts: ["caption"], check: /\b(?:tracked|tracking)\s+link\b/i.test(s) ? "The caption needs the tracked link too: check it's in each post." : null };
  },
  // "LED board at all home games", "pitchside LED advertising at 12 home matches"
  (s) => {
    if (!/\bLED\b/.test(s)) return null;
    const n = new RegExp(`\\b(${NUM})\\s+home\\s+(?:league\\s+)?(?:games|matches|fixtures)\\b`, "i").exec(s);
    return {
      what: "Name on the LED board at home games",
      channel: "led_board",
      quantity: n ? toNumber(n[1]) : null,
      unit: "home games",
      counts: [],
      check: n ? null : "How many home games? Add the number so the report can count them.",
    };
  },
  // "a half-page advert in the matchday programme"
  (s) => {
    if (!/\bprogramme\b/i.test(s) || !/\b(advert|advertisement|ad|page|feature)\b/i.test(s)) return null;
    const n = new RegExp(`\\b(${NUM})\\s+(?:home\\s+)?(?:issues|editions|programmes|games|matches|fixtures)\\b`, "i").exec(s);
    return {
      what: "Advert in the matchday programme",
      channel: "programme",
      quantity: n ? toNumber(n[1]) : null,
      unit: "programmes",
      counts: [],
      check: n ? null : "How many programmes? Add the number so the report can count them.",
    };
  },
  // "logo and link on the club website"
  (s) => {
    if (!/\bwebsite\b/i.test(s) || !/\b(logo|link|banner|listing|listed)\b/i.test(s)) return null;
    return { what: "Logo and link on the club website", channel: "website", quantity: 1, unit: "listing", counts: [], check: null };
  },
  // "4 mentions in the club newsletter"
  (s) => {
    if (!/\bnewsletters?\b/i.test(s)) return null;
    const n = new RegExp(`\\b(${NUM})\\s+(?:[A-Za-z-]+\\s+)?(?:mentions?|features?|items?|articles?|editions?|issues?)\\b`, "i").exec(s);
    return {
      what: "Mentions in the newsletter",
      channel: "newsletter",
      quantity: n ? toNumber(n[1]) : null,
      unit: "mentions",
      counts: [],
      check: n ? null : "How many mentions? Add the number so the report can count them.",
    };
  },
  // "logo on the front of the first-team shirt"
  (s) => {
    if (!/\blogo\b/i.test(s) || !/\b(shirts?|kit|shorts|training (?:tops?|wear))\b/i.test(s)) return null;
    return { what: "Logo on the kit", channel: "kit", quantity: 1, unit: "season", counts: [], check: null };
  },
];

/** Obligations on the sponsor, payment and legal boilerplate never become promises. */
const NOT_A_DELIVERABLE = /\b(the sponsor (?:shall|will|must) pay|invoice|payable|terminat|governing law|jurisdiction|confidential|indemn)\b/i;

function draftsFor(text: string, span: Span, source: PromiseDraft["source"]): PromiseDraft[] {
  const sentence = text.slice(span.start, span.end);
  const flat = sentence.replace(/\s+/g, " ");
  const ref = clauseRefAt(text, span.start);
  const found: PromiseDraft[] = [];
  for (const rule of RULES) {
    const hit = rule(flat);
    if (hit && !found.some((f) => f.channel === hit.channel)) found.push({ ...hit, clause: { ref, quote: sentence }, start: span.start, end: span.end, source });
  }
  return found;
}

/** Suggested promises for a whole contract, in the order they appear. */
export function suggestPromises(text: string): PromiseDraft[] {
  return sentences(text)
    .filter((s) => !NOT_A_DELIVERABLE.test(text.slice(s.start, s.end)))
    .flatMap((s) => draftsFor(text, s, "suggested"));
}

/**
 * A promise from words the person highlighted. The quote is their exact
 * selection; the rules only pre-fill what they can recognise, and the
 * person fills in the rest.
 */
export function draftFromSelection(text: string, start: number, end: number): PromiseDraft | null {
  const span = trimSpan(text, start, end);
  const quote = text.slice(span.start, span.end);
  if (quote.replace(/\s+/g, " ").length < 8) return null;
  const known = draftsFor(text, span, "highlighted")[0];
  if (known) return known;
  const flat = quote.replace(/\s+/g, " ");
  const n = new RegExp(`\\b(${NUM})\\b`, "i").exec(flat);
  return {
    what: flat.length > 60 ? `${flat.slice(0, 57).trimEnd()}…` : flat,
    channel: "other",
    quantity: n ? toNumber(n[1]) : null,
    unit: "times",
    counts: [],
    clause: { ref: clauseRefAt(text, span.start), quote },
    start: span.start,
    end: span.end,
    source: "highlighted",
    check: "Say where this appears and how many, so the report can count it.",
  };
}
