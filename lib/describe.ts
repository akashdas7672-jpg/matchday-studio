import { toForm, type FormState } from "./form";
import { BLANK_BRIEF } from "./sample";
import { addDays, daysInMonth, isoFromParts, weekdayOf } from "./dates";

/**
 * "Describe your match": a deterministic reader for the one or two sentences
 * a volunteer types on the start screen. No AI, no network, no API key.
 *
 * Rules:
 * - Extract only what is clearly stated. Anything unclear, contradictory or
 *   ambiguous stays blank for the volunteer to fill in.
 * - Relative dates ("Saturday", "tomorrow"), inferred years, names re-cased
 *   from lowercase and anything else the reader had to interpret are listed
 *   in `check` so the form can highlight them.
 * - Scores are read from the club's point of view: "we lost 1-3" and
 *   "we lost 3-1" both mean club 1, opponent 3.
 *
 * The result only fills the form. It never bypasses Check the facts.
 */

export type HomeAway = "home" | "away";
export type ResultWord = "win" | "draw" | "loss";

export interface Scorer {
  name: string;
  goals: number;
}

export interface ParsedMatch {
  result?: ResultWord;
  clubScore?: number;
  opponentScore?: number;
  opponent?: string;
  homeAway?: HomeAway;
  matchDate?: string;
  scorers: Scorer[];
  ownGoals: number;
  next: { opponent?: string; date?: string; time?: string; homeAway?: HomeAway };
  sponsorName?: string;
  /** Form field keys the volunteer should double-check. */
  check: string[];
}

/* ------------------------------------------------------------------ */
/* Vocabulary                                                          */
/* ------------------------------------------------------------------ */

const WEEKDAY_INDEX: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, tues: 2, wednesday: 3, weds: 3, thursday: 4, thurs: 4, friday: 5, saturday: 6,
};
const WEEKDAY = "(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tues|weds|thurs)";

const MONTH_INDEX: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const NUMBER_WORDS: Record<string, number> = {
  nil: 0, zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
const NUM = "(\\d{1,2}|nil|zero|one|two|three|four|five|six|seven|eight|nine|ten)";
const toNum = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUMBER_WORDS[s.toLowerCase()]);

/** Words that never start or continue a name, whatever their case. */
const ALWAYS_STOP = new Set(
  `a an the and or but so as if then than with without at on in into onto to for from by of off out over under up down
  we us our ours they them their theirs he she him her his it its i me my you your who
  is are was were be been being am has have had do did does get got getting gets will would
  today tonight yesterday tomorrow last next this that these those week weekend morning afternoon evening night
  home away game match fixture fixtures kick ko
  monday tuesday wednesday thursday friday saturday sunday tues weds thurs
  january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec
  scored score scores scoring scorer scorers goal goals netted bagged grabbed struck notched own og
  won win wins lost lose loss losing drew draw drawn beat beaten battered hammered thrashed smashed defeated defeat victory tied
  v vs versus against played play playing host hosted hosting face faced facing visit visited visiting travel travelled
  sponsor sponsors sponsored supported thanks
  both all each also just eventually finally plus again
  one two three four five six seven eight nine ten nil twice once brace double hat-trick treble`.split(/\s+/),
);
/** Extra words that are never a name when written in lowercase. */
const LOWER_STOP = new Set(
  `great good well late early half time ht ft full final penalty pen header lads boys girls team side squad everyone nobody someone
  keeper goalkeeper defender striker player players sub fans crowd what really very lovely brilliant tough hard`.split(/\s+/),
);
const CONNECTORS = new Set(["of", "the", "de", "upon", "&"]);
const LIST_ADVERBS = new Set(["both", "all", "also", "then", "each", "eventually", "finally", "just", "later", "each"]);

/* ------------------------------------------------------------------ */
/* Text utilities                                                      */
/* ------------------------------------------------------------------ */

/** Dashes, quotes, spacing and spoken scores ("2 all", "three-nil", "goalless") normalised to "2-2" style. */
export function normalise(raw: string): string {
  let s = raw
    .replace(/[‒-―−]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[ \t]+/g, " ")
    .trim();
  s = s.replace(/\b(?:goalless|scoreless|nil[- ]nil|nil[- ]all)\b/gi, "0-0");
  s = s.replace(new RegExp(`\\b${NUM}(?:\\s*-\\s*|\\s+)(?:all|apiece|each)\\b`, "gi"), (_m, a: string) => `${toNum(a)}-${toNum(a)}`);
  s = s.replace(new RegExp(`\\b${NUM}(?:\\s*-\\s*|\\s+)nil\\b`, "gi"), (_m, a: string) => `${toNum(a)}-0`);
  s = s.replace(new RegExp(`\\b${NUM}\\s*-\\s*${NUM}\\b`, "gi"), (m, a: string, b: string) =>
    /^\d+$/.test(a) && /^\d+$/.test(b) ? m : `${toNum(a)}-${toNum(b)}`,
  );
  return s;
}

interface Tok {
  t: string;
  start: number;
  end: number;
  word: boolean;
}

function tokenize(s: string, offset = 0): Tok[] {
  const out: Tok[] = [];
  for (const m of s.matchAll(/[A-Za-z][A-Za-z'-]*|\d+(?:[-:./]\d+)*|[.,!?;:()&"\n]/g)) {
    const start = (m.index ?? 0) + offset;
    out.push({ t: m[0], start, end: start + m[0].length, word: /^[A-Za-z]/.test(m[0]) });
  }
  return out;
}

type Mode = "upper" | "lower";

function nameWord(tok: Tok | undefined, mode: Mode): boolean {
  if (!tok || !tok.word) return false;
  const lower = tok.t.toLowerCase();
  if (ALWAYS_STOP.has(lower)) return false;
  if (mode === "upper") return /^[A-Z]/.test(tok.t);
  return /^[a-z]/.test(tok.t) && tok.t.length > 1 && !LOWER_STOP.has(lower);
}

interface NameHit {
  name: string;
  start: number;
  end: number;
  lowercase: boolean;
}

const hit = (s: string, words: Tok[], mode: Mode): NameHit => ({
  name: s.slice(words[0].start, words[words.length - 1].end),
  start: words[0].start,
  end: words[words.length - 1].end,
  lowercase: mode === "lower",
});

/** A single name (club, sponsor) starting at `from`. Null if absent or too long to be sure where it ends. */
function readNameForward(s: string, from: number, maxWords = 4): NameHit | null {
  const toks = tokenize(s.slice(from), from);
  let i = 0;
  while (toks[i] && (toks[i].t === ":" || toks[i].t === ",")) i++;
  const first = toks[i];
  if (!first?.word) return null;
  const mode: Mode = /^[A-Z]/.test(first.t) ? "upper" : "lower";
  const limit = mode === "upper" ? maxWords : Math.min(maxWords, 3);
  const words: Tok[] = [];
  if (mode === "upper" && first.t === "The" && nameWord(toks[i + 1], "upper")) words.push(toks[i++]);
  while (toks[i] && words.length < limit) {
    const tok = toks[i];
    if (nameWord(tok, mode)) {
      words.push(tok);
      i++;
    } else if (mode === "upper" && words.length && CONNECTORS.has(tok.t) && nameWord(toks[i + 1], "upper")) {
      words.push(tok);
      i++;
    } else break;
  }
  if (!words.length) return null;
  if (words.length === limit && nameWord(toks[i], mode)) return null; // runs on: unclear where the name ends
  return hit(s, words, mode);
}

/** A single name ending just before `idx` ("Oakfield beat us"). */
function readNameBackward(s: string, idx: number, maxWords = 4): NameHit | null {
  const toks = tokenize(s.slice(0, idx));
  let i = toks.length - 1;
  const last = toks[i];
  if (!last?.word) return null;
  const mode: Mode = /^[A-Z]/.test(last.t) ? "upper" : "lower";
  const limit = mode === "upper" ? maxWords : Math.min(maxWords, 3);
  const words: Tok[] = [];
  while (i >= 0 && words.length < limit) {
    if (nameWord(toks[i], mode)) words.unshift(toks[i--]);
    else if (mode === "upper" && words.length && CONNECTORS.has(toks[i].t) && nameWord(toks[i - 1], "upper")) words.unshift(toks[i--]);
    else break;
  }
  if (toks[i]?.t === "The" && mode === "upper") words.unshift(toks[i--]);
  if (!words.length) return null;
  if (words.length >= limit && nameWord(toks[i], mode)) return null;
  return hit(s, words, mode);
}

interface NameList {
  names: NameHit[];
  counts: number[];
  /**
   * Whose player each name is, when the text says so: a team from a possessive
   * ("Oakfield's Jones" -> "Oakfield"), "their" for their/opposition, "our" for our.
   * Undefined when nothing is said, which reads as one of ours.
   */
  owners: Array<string | undefined>;
  start: number;
  end: number;
  ambiguous: boolean;
}

/** "Oakfield's", "Rovers'": a team or person that owns the name after it. */
const POSSESSIVE = /^[A-Za-z][A-Za-z-]*(?:'s|s')$/;
const NOT_POSSESSIVE = new Set(["it's", "that's", "there's", "what's", "who's", "he's", "she's", "let's", "here's"]);
const isPossessive = (tok: Tok | undefined) => Boolean(tok?.word && POSSESSIVE.test(tok.t) && !NOT_POSSESSIVE.has(tok.t.toLowerCase()));
/** A list name never includes a possessive: that word says whose player it is. */
const listWord = (tok: Tok | undefined, mode: Mode) => nameWord(tok, mode) && !isPossessive(tok);
const THEIR_WORDS = new Set(["their", "opposition", "opposition's", "opponents", "opponents'", "opposing", "visiting"]);
/** Role words that can sit between an owner and a player: "their striker Jones", "Oakfield's keeper Smith". */
const ROLE_WORDS = new Set(
  `striker keeper goalkeeper defender midfielder winger forward captain skipper sub substitute player lad man number no new signing star veteran young centre-back full-back left-back right-back centre-forward`.split(/\s+/),
);

/**
 * Walk back from `i` (the token before a player's name) over role words to a
 * possessive or "their"/"our". Returns the owner and the index before it, or
 * null when the name has no stated owner.
 */
function ownerBefore(s: string, toks: Tok[], i: number): { owner: string; next: number; start: number } | null {
  let j = i;
  for (let roles = 0; j >= 0 && roles <= 2; roles++) {
    const tok = toks[j];
    if (!tok?.word) return null;
    const lower = tok.t.toLowerCase();
    if (isPossessive(tok)) {
      const own = [tok];
      let q = j - 1;
      const upper = /^[A-Z]/.test(tok.t);
      while (q >= 0 && own.length < 4 && toks[q].word && !ALWAYS_STOP.has(toks[q].t.toLowerCase()) && /^[A-Z]/.test(toks[q].t) === upper) own.unshift(toks[q--]);
      return { owner: s.slice(own[0].start, tok.end).replace(/'s$|'$/i, ""), next: q, start: own[0].start };
    }
    if (THEIR_WORDS.has(lower)) return { owner: "their", next: j - 1, start: tok.start };
    if (lower === "our") return { owner: "our", next: j - 1, start: tok.start };
    if (!ROLE_WORDS.has(lower)) return null;
    j--;
  }
  return null;
}

/** "Sam, Priya and Tom" ending just before `idx` (the verb). Names are one or two words. */
function readListBackward(s: string, idx: number): NameList {
  const toks = tokenize(s.slice(0, idx));
  let i = toks.length - 1;
  while (i >= 0 && LIST_ADVERBS.has(toks[i].t.toLowerCase())) i--;
  const mode: Mode = toks[i] && /^[A-Z]/.test(toks[i].t) ? "upper" : "lower";
  const names: NameHit[] = [];
  const owners: Array<string | undefined> = [];
  let start = idx;
  let ambiguous = false;
  while (i >= 0) {
    const words: Tok[] = [];
    while (i >= 0 && words.length < 3 && listWord(toks[i], mode)) words.unshift(toks[i--]);
    if (!words.length) break;
    start = words[0].start;
    if (words.length > 2) {
      ambiguous = true;
      break;
    }
    names.unshift(hit(s, words, mode));
    const owned = ownerBefore(s, toks, i);
    owners.unshift(owned?.owner);
    if (owned) {
      i = owned.next;
      start = owned.start;
    }
    const sep = toks[i];
    if (sep && (sep.t === "," || sep.t === "&" || sep.t.toLowerCase() === "and")) {
      i--;
      continue;
    }
    break;
  }
  return { names: ambiguous ? [] : names, counts: names.map(() => 1), owners: ambiguous ? [] : owners, start, end: idx, ambiguous };
}

/** "goals from Sam (2) and Priya" starting at `from`. */
function readListForward(s: string, from: number): NameList {
  const names: NameHit[] = [];
  const counts: number[] = [];
  const owners: Array<string | undefined> = [];
  let pos = from;
  let ambiguous = false;
  for (;;) {
    const toks = tokenize(s.slice(pos), pos);
    let i = 0;
    // Whose player: "their Jones", "our Sam", "Oakfield's Jones", "Oakfield Town's keeper Smith".
    let owner: string | undefined;
    const lead = toks[0]?.t.toLowerCase();
    if (lead && THEIR_WORDS.has(lead)) (owner = "their"), i++;
    else if (lead === "our") (owner = "our"), i++;
    else {
      let k = 0;
      while (k < 3 && toks[k]?.word && !isPossessive(toks[k]) && !ALWAYS_STOP.has(toks[k].t.toLowerCase())) k++;
      if (isPossessive(toks[k])) {
        owner = s.slice(toks[0].start, toks[k].end).replace(/'s$|'$/i, "");
        i = k + 1;
      }
    }
    if (owner) while (toks[i] && ROLE_WORDS.has(toks[i].t.toLowerCase())) i++;
    const first = toks[i];
    if (!first?.word) break;
    const mode: Mode = /^[A-Z]/.test(first.t) ? "upper" : "lower";
    const words: Tok[] = [];
    while (words.length < 3 && listWord(toks[i], mode)) words.push(toks[i++]);
    if (!words.length) break;
    if (words.length > 2) {
      ambiguous = true;
      break;
    }
    const h = hit(s, words, mode);
    names.push(h);
    owners.push(owner);
    pos = h.end;
    const count = /^\s*(?:\((\d{1,2})\)|x\s?(\d{1,2})\b)/i.exec(s.slice(pos));
    counts.push(count ? Number(count[1] ?? count[2]) : 1);
    if (count) pos += count[0].length;
    const sep = /^\s*(?:,|&|and\b)\s*/i.exec(s.slice(pos));
    if (!sep) break;
    pos += sep[0].length;
  }
  return { names: ambiguous ? [] : names, counts, owners: ambiguous ? [] : owners, start: from, end: pos, ambiguous };
}

const titleCase = (s: string) => s.replace(/(^|[\s-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const same = (a?: string, b?: string) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());
const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

/* ------------------------------------------------------------------ */
/* Dates and times                                                     */
/* ------------------------------------------------------------------ */

type Direction = "past" | "future";
interface DateHit {
  iso: string;
  inferred: boolean;
}

function resolveDayMonth(day: number, month: number, year: number | undefined, today: string, dir: Direction): DateHit | null {
  if (month < 1 || month > 12) return null;
  if (year !== undefined) {
    const y = year < 100 ? 2000 + year : year;
    const iso = isoFromParts(y, month, day);
    return iso ? { iso, inferred: false } : null;
  }
  const thisYear = Number(today.slice(0, 4));
  if (day < 1 || day > daysInMonth(thisYear, month)) {
    // 29 February in a non-leap year: only the adjacent year could be meant, still inferred.
    const other = isoFromParts(dir === "future" ? thisYear + 1 : thisYear - 1, month, day);
    return other ? { iso: other, inferred: true } : null;
  }
  const iso = isoFromParts(thisYear, month, day)!;
  if (dir === "future" && iso < today) {
    const later = isoFromParts(thisYear + 1, month, day);
    return later ? { iso: later, inferred: true } : null;
  }
  if (dir === "past" && iso > today) {
    const earlier = isoFromParts(thisYear - 1, month, day);
    return earlier ? { iso: earlier, inferred: true } : null;
  }
  return { iso, inferred: true };
}

const DATE_PATTERNS: RegExp[] = [
  /\b(\d{4})-(\d{2})-(\d{2})\b/g,
  /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/g,
  /\b(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})\b/g,
  new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MONTH}\\b(?:,?\\s+(\\d{4}))?`, "gi"),
  new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, "gi"),
];

/** Explicit calendar dates in a segment, resolved in one direction. */
function explicitDates(seg: string, today: string, dir: Direction): Array<DateHit & { start: number; end: number }> {
  const out: Array<DateHit & { start: number; end: number }> = [];
  DATE_PATTERNS.forEach((re, k) => {
    for (const m of seg.matchAll(re)) {
      let d: DateHit | null = null;
      if (k === 0) {
        const iso = isoFromParts(Number(m[1]), Number(m[2]), Number(m[3]));
        d = iso ? { iso, inferred: false } : null;
      } else if (k === 1 || k === 2) {
        d = resolveDayMonth(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined, today, dir);
      } else if (k === 3) {
        d = resolveDayMonth(Number(m[1]), MONTH_INDEX[m[2].slice(0, 3).toLowerCase()], m[3] ? Number(m[3]) : undefined, today, dir);
      } else {
        d = resolveDayMonth(Number(m[2]), MONTH_INDEX[m[1].slice(0, 3).toLowerCase()], m[3] ? Number(m[3]) : undefined, today, dir);
      }
      const start = m.index ?? 0;
      if (d && !out.some((o) => overlaps(o, { start, end: start + m[0].length }))) out.push({ ...d, start, end: start + m[0].length });
    }
  });
  return out;
}

/** One date for a segment, or undefined when none or several different ones are stated. */
function readDate(seg: string, today: string, dir: Direction): DateHit | undefined {
  const found: DateHit[] = [];
  const explicit = explicitDates(seg, today, dir);
  found.push(...explicit);
  const rel = (iso: string) => found.push({ iso, inferred: true });
  if (/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/i.test(seg)) rel(today);
  if (/\b(?:yesterday|last night)\b/i.test(seg)) rel(addDays(today, -1));
  if (dir === "future" && /\btomorrow\b/i.test(seg)) rel(addDays(today, 1));
  for (const m of seg.matchAll(new RegExp(`\\b(?:(next|this|on|last)\\s+)?${WEEKDAY}\\b(\\s+week)?`, "gi"))) {
    const target = WEEKDAY_INDEX[m[2].toLowerCase()];
    const now = weekdayOf(today);
    // "Saturday 4 October" names the same day as the explicit date; check they agree instead.
    const start = m.index ?? 0;
    const touching = explicit.find((e) => e.start >= start && e.start - (start + m[0].length) <= 2);
    if (touching) {
      if (weekdayOf(touching.iso) !== target) return undefined; // weekday and date disagree: never guess
      continue;
    }
    if (dir === "future") {
      let diff = (target - now + 7) % 7 || 7;
      if (m[3]) diff += 7; // "Saturday week"
      rel(addDays(today, diff));
    } else {
      let diff = (now - target + 7) % 7;
      if (m[1]?.toLowerCase() === "last" && diff === 0) diff = 7;
      rel(addDays(today, -diff));
    }
  }
  const distinct = [...new Set(found.map((f) => f.iso))];
  if (distinct.length !== 1) return undefined;
  return { iso: distinct[0], inferred: found.some((f) => f.inferred) };
}

/** Clock times: "3pm", "7.45pm", "15:00", "noon". Bare "at 3" is too unclear and stays blank. */
function readTime(seg: string): string | undefined {
  const found = new Set<string>();
  const hhmm = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  for (const m of seg.matchAll(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/gi)) {
    let h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h < 1 || h > 12 || min > 59) continue;
    if (m[3].toLowerCase() === "pm" && h !== 12) h += 12;
    if (m[3].toLowerCase() === "am" && h === 12) h = 0;
    found.add(hhmm(h, min));
  }
  for (const m of seg.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s*(?:am|pm))/gi)) found.add(hhmm(Number(m[1]), Number(m[2])));
  if (/\b(?:noon|midday)\b/i.test(seg)) found.add("12:00");
  return found.size === 1 ? [...found][0] : undefined;
}

/* ------------------------------------------------------------------ */
/* Scores and results                                                  */
/* ------------------------------------------------------------------ */

const DATE_TIME_MASKS: RegExp[] = [
  ...DATE_PATTERNS,
  /\b\d{1,2}[:.]\d{2}\s*(?:am|pm)?\b/gi,
  /\b\d{1,2}\s*(?:am|pm)\b/gi,
  /\b\d{1,3}\s*\+\s*\d{1,2}\b/g,
];
const mask = (s: string) => DATE_TIME_MASKS.reduce((acc, re) => acc.replace(re, (m) => "#".repeat(m.length)), s);

interface ScoreHit {
  a: number;
  b: number;
  start: number;
  end: number;
  reversed: boolean;
  final: boolean;
}

const FINAL_BEFORE =
  /\b(?:won|win|wins|lost|lose|losing|drew|draw|drawn|beat|beaten|battered|hammered|thrashed|smashed|stuffed|walloped|final score|full[- ]time|ft|finished|ended|result|defeat|victory|went down)\b[^.,;!?]{0,25}$/i;
const FINAL_AFTER = /^\s*(?:win|draw|defeat|loss|victory|home win|away win|away defeat|home defeat)\b/i;
const IN_GAME_AFTER = /^\s*(?:down|up|behind|ahead|at (?:half[- ]?time|the break|ht|the interval)|at half|in the first half|at one (?:point|stage)|going in)\b/i;
const IN_GAME_BEFORE = /\b(?:were|was|went|being|made it|pulled it back to|trailing|trailed|led|leading|it was)\s*$/i;

function findScores(seg: string): ScoreHit[] {
  const masked = mask(seg);
  const out: ScoreHit[] = [];
  const push = (a: number, b: number, start: number, end: number) => {
    if (a > 30 || b > 30) return;
    const before = seg.slice(Math.max(0, start - 40), start);
    const after = seg.slice(end, end + 30);
    if (IN_GAME_AFTER.test(after) || IN_GAME_BEFORE.test(before)) return;
    out.push({ a, b, start, end, reversed: /^\s*us\b/i.test(after), final: FINAL_BEFORE.test(before) || FINAL_AFTER.test(after) });
  };
  for (const m of masked.matchAll(/(?<![\d#])(\d{1,2})\s*(?:-|\bto\b)\s*(\d{1,2})(?![\d#])/gi)) push(Number(m[1]), Number(m[2]), m.index ?? 0, (m.index ?? 0) + m[0].length);
  // "won 3 1" with no dash, only straight after a result word.
  for (const m of masked.matchAll(/\b(?:won|lost|drew|beat|finished|ended)\s+(\d{1,2})\s+(\d{1,2})\b/gi)) {
    const start = (m.index ?? 0) + m[0].search(/\d/);
    push(Number(m[1]), Number(m[2]), start, (m.index ?? 0) + m[0].length);
  }
  return out;
}

/** The final score in a segment, or null when there is none or more than one candidate. */
function pickFinal(hits: ScoreHit[]): ScoreHit | null {
  const key = (h: ScoreHit) => `${h.a}-${h.b}-${h.reversed}`;
  const finals = hits.filter((h) => h.final);
  const pool = finals.length ? finals : hits;
  const distinct = new Map(pool.map((h) => [key(h), h]));
  return distinct.size === 1 ? [...distinct.values()][0] : null;
}

const LOSS_PASSIVE =
  /\b(?:got|get|were|was|been|being)\s+(?:absolutely\s+|well\s+|properly\s+|narrowly\s+|just\s+)?(?:beat|beaten|battered|hammered|thrashed|smashed|stuffed|walloped|trounced|edged out|pipped|defeated|done)\b/gi;
const BEAT_US = /\s+(?:beat|battered|hammered|thrashed|smashed|stuffed|edged|defeated|walloped|trounced|pipped|beaten)\s+us\b/gi;
const LOSS = /\b(?:lost|lose|loses|losing|loss|defeat|went down|beaten)\b/i;
const DRAW = /\b(?:drew|draw|drawn|draws|tied|all square|shared the (?:points|spoils)|honours even)\b/i;
const WIN = /\b(?:won|win|wins|victory|beat|battered|hammered|thrashed|smashed|stuffed|edged|defeated|overcame|saw off|walloped|trounced|demolished)\b/i;

function resultWord(seg: string): ResultWord | "conflict" | undefined {
  const kinds = new Set<ResultWord>();
  if (LOSS_PASSIVE.test(seg) || BEAT_US.test(seg)) kinds.add("loss");
  LOSS_PASSIVE.lastIndex = 0;
  BEAT_US.lastIndex = 0;
  const rest = seg.replace(LOSS_PASSIVE, " ").replace(BEAT_US, " ");
  if (LOSS.test(rest)) kinds.add("loss");
  if (DRAW.test(rest)) kinds.add("draw");
  if (WIN.test(rest)) kinds.add("win");
  if (kinds.size > 1) return "conflict";
  return [...kinds][0];
}

/* ------------------------------------------------------------------ */
/* Scorers                                                             */
/* ------------------------------------------------------------------ */

interface ScorerClause {
  list: NameList;
  goals: number;
  /** "Jones scored twice for Oakfield": the team named after "for", if any. */
  forTeam?: NameHit;
}

const SCORE_VERB = /\b(scored|scores|netted|nets|bagged|grabbed|got|notched|struck)\b/gi;
const NEEDS_OBJECT = new Set(["bagged", "grabbed", "got", "notched", "struck"]);
const GOALISH =
  /^\s*(?:(?:a|an|the|one|two|three|four|\d)\s+)?(?:goals?|brace|double|hat[- ]?trick|treble|winner|equali[sz]er|opener|header|penalty|pen)\b|^\s*(?:one|two|three|four|twice|once|\d)\b|^\s*on the score ?sheet/i;

function goalsFrom(after: string): number {
  if (/^\s*(?:(?:a|an|the)\s+)?(?:hat[- ]?trick|treble)|^\s*(?:three|3)\b/i.test(after)) return 3;
  if (/^\s*(?:four|4)\b/i.test(after)) return 4;
  if (/^\s*(?:twice|(?:a\s+)?(?:brace|double|pair)|two|2)\b/i.test(after)) return 2;
  return 1;
}

function scorerClauses(seg: string): ScorerClause[] {
  const out: ScorerClause[] = [];
  for (const m of seg.matchAll(SCORE_VERB)) {
    const verb = m[1].toLowerCase();
    const end = (m.index ?? 0) + m[0].length;
    const clause = seg.slice(end).split(/[.,;!?]|\band\b|\bbut\b/i)[0];
    if (NEEDS_OBJECT.has(verb) && !GOALISH.test(clause)) continue;
    if (/\bown[- ]goals?\b|\bog\b/i.test(clause)) continue; // "Sam scored an own goal": whose goal is unclear
    if (/\bfor (?:them|the opposition|the other side|their|the visitors|the hosts)\b/i.test(clause)) continue;
    const forAt = /\bfor\s+/i.exec(clause);
    const forTeam = forAt ? readNameForward(seg, end + forAt.index + forAt[0].length) ?? undefined : undefined;
    const list = readListBackward(seg, m.index ?? 0);
    out.push({ list: { ...list, end }, goals: goalsFrom(clause), forTeam });
  }
  const forward = /\b(?:goals? (?:came )?(?:from|by)|goal ?scorers?\s*:?|scorers?\s*:|scored by|(a brace|a double|two goals) (?:from|for)|(a hat[- ]?trick|a treble) (?:from|for))\s+/gi;
  for (const m of seg.matchAll(forward)) {
    const list = readListForward(seg, (m.index ?? 0) + m[0].length);
    const base = m[2] ? 3 : m[1] ? 2 : 1;
    list.counts = list.counts.map((c) => (c === 1 ? base : c));
    out.push({ list: { ...list, start: m.index ?? 0 }, goals: 0 });
  }
  return out;
}

function ownGoals(seg: string, opponent?: string): number {
  let n = 0;
  for (const m of seg.matchAll(/\b(?:(an?|one|two|2|three|3)\s+)?own[- ]goals?\b|\(og\)/gi)) {
    const window = seg.slice(0, m.index ?? 0).split(/[.;!?,]/).pop() ?? "";
    if (/\b(?:our|conceded|gave away|gifted)\b/i.test(window)) continue; // theirs, not ours
    const theirPlayer = new RegExp(`\\b(?:their|they|them|opposition${opponent ? `|${escapeRe(opponent)}` : ""})\\b`, "i").test(window);
    if (/\b(?:scored|netted|put|got)\s+(?:an?\s+|one\s+)?$/i.test(window) && !theirPlayer) continue; // "Sam scored an own goal"
    const word = (m[1] ?? "a").toLowerCase();
    n += word === "two" || word === "2" ? 2 : word === "three" || word === "3" ? 3 : 1;
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* Opponents                                                           */
/* ------------------------------------------------------------------ */

const RESULT_OPPONENT_FORWARD: RegExp[] = [
  /\b(?:against|vs\.?|v\.?|versus|played|hosted|faced|took on|visited)\s+/gi,
  /\b(?:beat|battered|hammered|thrashed|smashed|stuffed|edged(?: out| past)?|defeated|overcame|saw off|walloped|trounced|demolished)\s+(?!by\b)/gi,
  /\b(?:win|victory|won)\s+(?:\d{1,2}-\d{1,2}\s+)?over\s+/gi,
  /\b(?:lost|lose|losing|loss|defeat|went down|beaten|at home|home|away)\s+(?:\d{1,2}-\d{1,2}\s+)?to\s+/gi,
  /\b(?:beaten|defeated|battered|hammered|thrashed|smashed|stuffed|edged out|beat|pipped)\s+(?:\d{1,2}-\d{1,2}\s+)?by\s+/gi,
  /\b(?:drew|draw|drawn|tied|draws)\b(?:\s+\d{1,2}-\d{1,2})?(?:\s+(?:at home|away))?\s+with\s+/gi,
  /\bwe\s+\d{1,2}-\d{1,2}\s+/gi,
];
const RESULT_OPPONENT_BACKWARD: RegExp[] = [BEAT_US, /\s+\d{1,2}-\d{1,2}\s+us\b/gi];

const NEXT_OPPONENT_FORWARD: RegExp[] = [
  /\b(?:vs\.?|v\.?|versus|against|play(?:ing)?|host(?:ing)?|fac(?:e|ing)|take on|taking on|visit(?:ing)?|travel(?:ling)? to|go(?:ing)? to|at home to|home to)\s+/gi,
  /\b(?:next (?:game|match|fixture|up)|up next)\s*(?:is|:|-|,)?\s*(?:(?:against|vs\.?|v\.?)\s+)?/gi,
];
const NEXT_OPPONENT_CHECK: RegExp[] = [/\baway (?:at|to)\s+/gi];

interface OpponentHit extends NameHit {
  check: boolean;
}

function opponentHits(seg: string, forward: RegExp[], backward: RegExp[], checkForward: RegExp[] = []): OpponentHit[] {
  const out: OpponentHit[] = [];
  const add = (h: NameHit | null, check: boolean) => {
    if (h && !/^(?:we|us)$/i.test(h.name)) out.push({ ...h, check: check || h.lowercase });
  };
  for (const re of forward) for (const m of seg.matchAll(re)) add(readNameForward(seg, (m.index ?? 0) + m[0].length), false);
  for (const re of checkForward) for (const m of seg.matchAll(re)) add(readNameForward(seg, (m.index ?? 0) + m[0].length), true);
  for (const re of backward) for (const m of seg.matchAll(re)) add(readNameBackward(seg, m.index ?? 0), false);
  return out;
}

/** One opponent, or undefined when none or several different names were found. */
function chooseOpponent(hits: OpponentHit[]): OpponentHit | undefined {
  const distinct = new Map(hits.map((h) => [h.name.toLowerCase(), h]));
  if (distinct.size !== 1) return undefined;
  const only = [...distinct.values()][0];
  return { ...only, check: hits.some((h) => h.check) };
}

/* ------------------------------------------------------------------ */
/* Segments                                                            */
/* ------------------------------------------------------------------ */

const NEXT_KEY =
  /\b(?:next (?:game|match|fixture|up|week(?:end)?|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|up next|coming up|we(?:'re| are)? (?:play(?:ing)?|host(?:ing)?|fac(?:e|ing)|visit(?:ing)?|travel(?:ling)? to|take on|taking on|go(?:ing)? to|at home to|away (?:at|to)))\b/i;

/** Replace the club's own name with "we"/"us" so third-person descriptions read like first-person ones. */
function firstPerson(s: string, clubName: string): string {
  const club = clubName.trim();
  if (!club) return s;
  const names = [club];
  const first = club.split(/\s+/)[0];
  if (first !== club && first.length >= 4 && !/^(?:afc|fc|real|sporting|athletic|united|city|town|the)$/i.test(first)) names.push(first);
  let out = s;
  for (const name of names) {
    out = out.replace(new RegExp(`\\b${escapeRe(name)}\\b(?!')`, "gi"), (_m, offset: number, whole: string) =>
      /\b(?:beat|battered|hammered|thrashed|smashed|to|with|against|vs\.?|v\.?|versus|by|over|for|played|hosted|\d{1,2}-\d{1,2})\s*$/i.test(whole.slice(0, offset)) ? "us" : "we",
    );
  }
  return out;
}

function hasResultish(s: string): boolean {
  return findScores(s).length > 0 || Boolean(resultWord(s)) || new RegExp(SCORE_VERB.source, "i").test(s);
}

function splitSegments(s: string): { result: string; next: string } {
  const sentences = s.split(/(?<=[.!?;\n])\s+/);
  for (let i = 0; i < sentences.length; i++) {
    const m = NEXT_KEY.exec(sentences[i]);
    if (!m) continue;
    const before = sentences[i].slice(0, m.index);
    const cut = hasResultish(before) ? m.index : 0;
    const result = [...sentences.slice(0, i), before.slice(0, cut), ...sentences.slice(i + 1)].join(" ");
    return { result, next: sentences[i].slice(cut) };
  }
  return { result: s, next: "" };
}

function homeAwayIn(seg: string, home: RegExp, away: RegExp): HomeAway | undefined {
  const h = home.test(seg);
  const a = away.test(seg);
  return h === a ? undefined : h ? "home" : "away";
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function parseMatchDescription(text: string, clubName: string, today: string): ParsedMatch {
  const parsed: ParsedMatch = { scorers: [], ownGoals: 0, next: {}, check: [] };
  const check = new Set<string>();
  let s = firstPerson(normalise(text), clubName);
  if (!s) return parsed;

  // Sponsor first, then take it out so its name is never read as an opponent or scorer.
  const sponsorKey =
    /\b(?:sponsored by|supported by|brought to you by|in association with|thanks to (?:our )?(?:(?:match|kit|shirt|club|ball) )?sponsors?|(?:our |the |today's )?(?:(?:match|kit|shirt|club|ball) )?sponsors?(?:\s+(?:is|are|was|were))?\s*[:,-]?)\s+/i;
  const sk = sponsorKey.exec(s);
  if (sk) {
    const name = readNameForward(s, (sk.index ?? 0) + sk[0].length, 5);
    if (name) {
      parsed.sponsorName = name.lowercase ? titleCase(name.name) : name.name;
      check.add("sponsorName"); // sponsor spelling is contractual: always ask for a second look
      s = s.slice(0, sk.index) + " " + s.slice(name.end);
    }
  }

  const { result: res, next } = splitSegments(s);

  // Result
  const word = resultWord(res);
  if (word && word !== "conflict") parsed.result = word;
  const final = pickFinal(findScores(res));
  if (final) {
    const [first, second] = final.reversed ? [final.b, final.a] : [final.a, final.b];
    const hi = Math.max(first, second);
    const lo = Math.min(first, second);
    if (word === "win" && hi !== lo) [parsed.clubScore, parsed.opponentScore] = [hi, lo];
    else if (word === "loss" && hi !== lo) [parsed.clubScore, parsed.opponentScore] = [lo, hi];
    else if ((word === "draw" || word === "conflict") && hi === lo) [parsed.clubScore, parsed.opponentScore] = [hi, lo];
    else if (word === undefined) {
      [parsed.clubScore, parsed.opponentScore] = [first, second];
      if (first !== second) check.add("clubScore").add("opponentScore"); // no result word: order read as club first
    }
  }

  // Opponent and scorers (resolved together: a name that could be either is neither)
  const allOppHits = opponentHits(res, RESULT_OPPONENT_FORWARD, RESULT_OPPONENT_BACKWARD);
  // "with oakfield, sam and priya scored": a list name that is exactly an opponent belongs to the opponent.
  const clauses = scorerClauses(res).map((c) => {
    const keep = c.list.names.map((n) => !(/^\s*,/.test(res.slice(n.end)) && allOppHits.some((h) => h.start === n.start && h.end === n.end)));
    const names = c.list.names.filter((_, i) => keep[i]);
    const start = names[0]?.start ?? c.list.end;
    return {
      ...c,
      list: {
        ...c.list,
        names,
        counts: c.list.counts.filter((_, i) => keep[i]),
        owners: c.list.owners.filter((_, i) => keep[i]),
        start: c.list.start === c.list.names[0]?.start ? start : c.list.start,
      },
    };
  });
  const oppHits = allOppHits.filter((h) => !clauses.some((c) => overlaps(h, c.list)));
  const tangled = clauses.filter((c) => c.list.ambiguous || allOppHits.some((h) => overlaps(h, c.list)));
  const opponent = tangled.length && !oppHits.length ? undefined : chooseOpponent(oppHits);
  if (opponent && !same(opponent.name, clubName)) {
    parsed.opponent = opponent.lowercase ? titleCase(opponent.name) : opponent.name;
    if (opponent.check) check.add("opponent");
  }

  // A scorer is ours only when nothing says otherwise. "Oakfield's Jones", "their striker Jones",
  // "Jones scored for Oakfield" and a player of any other named team are never listed as ours.
  const clubFirst = clubName.trim().split(/\s+/)[0];
  const ourTeam = (team: string) => /^(?:our|us|we)$/i.test(team) || same(team, clubName) || (clubFirst.length >= 4 && same(team, clubFirst));
  const ours = (owner: string | undefined) => owner === undefined || ourTeam(owner);
  const playsForThem = (c: ScorerClause) =>
    Boolean(c.forTeam && !ourTeam(c.forTeam.name) && (!c.forTeam.lowercase || same(c.forTeam.name, parsed.opponent)));

  const scorers = new Map<string, Scorer>();
  let lowercaseNames = false;
  for (const c of clauses) {
    if (tangled.includes(c) || playsForThem(c)) continue;
    c.list.names.forEach((n, i) => {
      if (!ours(c.list.owners[i])) return;
      if (same(n.name, parsed.opponent) || same(n.name, clubName) || same(n.name, parsed.sponsorName)) return;
      const goals = c.goals || c.list.counts[i] || 1;
      const name = n.lowercase ? titleCase(n.name) : n.name;
      lowercaseNames ||= n.lowercase;
      const prev = scorers.get(name.toLowerCase());
      scorers.set(name.toLowerCase(), { name, goals: Math.max(goals, prev?.goals ?? 0) });
    });
  }
  parsed.scorers = [...scorers.values()];
  parsed.ownGoals = ownGoals(res, parsed.opponent);
  const total = parsed.scorers.reduce((n, x) => n + x.goals, 0) + parsed.ownGoals;
  if (parsed.scorers.length || parsed.ownGoals) {
    if (lowercaseNames || parsed.ownGoals || (parsed.clubScore !== undefined && total > parsed.clubScore)) check.add("notes.0");
  }

  parsed.homeAway = homeAwayIn(
    res,
    /\b(?:at home|home (?:win|draw|defeat|loss|game|match|fixture|tie)|at our (?:place|ground|pitch|park)|we hosted|hosted)\b|\(h\)/i,
    /\baway\b|\bon the road\b|\bat their (?:place|ground|pitch|park)\b|\btravelled to\b|\(a\)/i,
  );
  const matchDate = readDate(res, today, "past");
  if (matchDate) {
    parsed.matchDate = matchDate.iso;
    if (matchDate.inferred) check.add("matchDate");
  }

  // Next game
  if (next) {
    const nextOpp = chooseOpponent(opponentHits(next, NEXT_OPPONENT_FORWARD, [], NEXT_OPPONENT_CHECK));
    if (nextOpp && !same(nextOpp.name, clubName)) {
      parsed.next.opponent = nextOpp.lowercase ? titleCase(nextOpp.name) : nextOpp.name;
      if (nextOpp.check) check.add("nextFixture.opponent");
    }
    parsed.next.homeAway = homeAwayIn(
      next,
      /\b(?:at home|home|hosting|host|we're at home)\b|\(h\)/i,
      /\b(?:away|visit(?:ing)?|travel(?:ling)? to|go(?:ing)? to)\b|\(a\)/i,
    );
    const date = readDate(next, today, "future");
    if (date) {
      parsed.next.date = date.iso;
      if (date.inferred) check.add("nextFixture.date");
    }
  }
  // Kick-off time: in the next-game sentence, or any sentence that says "kick-off".
  const kickoffText = [next, ...s.split(/(?<=[.!?;\n])\s+/).filter((x) => /\b(?:kick[- ]?off|kicks off|ko)\b/i.test(x))].join(" ");
  if (next || kickoffText.trim()) parsed.next.time = readTime(kickoffText);
  if (!parsed.next.time) delete parsed.next.time;

  parsed.check = [...check];
  return parsed;
}

/* ------------------------------------------------------------------ */
/* Into the form                                                       */
/* ------------------------------------------------------------------ */

export interface DescribedForm {
  form: FormState;
  /** How many details the reader filled in (the score counts as one). */
  details: number;
  /** Field keys to highlight with "check this". */
  check: string[];
}

export function scorersNote(p: Pick<ParsedMatch, "scorers" | "ownGoals">): string {
  const parts = p.scorers.map((x) => (x.goals > 1 ? `${x.name} (${x.goals})` : x.name));
  if (p.ownGoals) parts.push(p.ownGoals > 1 ? `own goals (${p.ownGoals})` : "own goal");
  return parts.length ? `Scorers: ${parts.join(", ")}.` : "";
}

export function describedForm(p: ParsedMatch, clubName: string): DescribedForm {
  const form = toForm(BLANK_BRIEF);
  form.clubName = clubName.trim().slice(0, 60);
  form.clubScore = p.clubScore === undefined || p.opponentScore === undefined ? "" : String(p.clubScore);
  form.opponentScore = p.clubScore === undefined || p.opponentScore === undefined ? "" : String(p.opponentScore);
  form.opponent = (p.opponent ?? "").slice(0, 60);
  form.homeAway = p.homeAway ?? "home";
  form.matchDate = p.matchDate ?? "";
  const note = scorersNote(p);
  form.notes = [note.slice(0, 220), "", ""];
  form.nextFixture = {
    opponent: (p.next.opponent ?? "").slice(0, 60),
    date: p.next.date ?? "",
    time: p.next.time ?? "",
    venue: "",
    homeAway: p.next.homeAway ?? "home",
  };
  form.sponsorName = (p.sponsorName ?? "").slice(0, 60);

  const check = new Set(p.check);
  // Home/away is a select, so it can't be left blank: flag it when we didn't read it.
  if (!p.homeAway) check.add("homeAway");
  if (!p.next.homeAway && (p.next.opponent || p.next.date)) check.add("nextFixture.homeAway");

  const details = [
    form.clubScore !== "",
    p.opponent,
    p.homeAway,
    p.matchDate,
    note,
    p.next.opponent,
    p.next.date,
    p.next.time,
    p.next.homeAway,
    p.sponsorName,
  ].filter(Boolean).length;
  return { form, details, check: [...check] };
}
