import { parseMatchDescription } from "../../describe";
import type { Flag } from "../../ledger/schema";
import { readDate } from "../../season/dates";
import { flag, ourSideOf, tidySides, type FootballDraft, type ReadContext, type ReadResult, type Unread } from "../../season/draft";
import type { Side } from "../types";
import { FootballDataSchema, type FootballData, type FootballGoal } from "./model";

/**
 * Football results in, from what a club already has:
 *  - one sentence ("We beat Harbourside 2-1, Okafor and Elsworth scored"),
 *    read by the Matchday reader (lib/describe.ts, unchanged) plus the
 *    result types and details it doesn't cover;
 *  - "Paste your season so far": one result per line, as copied from the
 *    club's own results page, a spreadsheet or WhatsApp;
 *  - (csv.ts) a league secretary's CSV for every club at once.
 * Nothing is fetched or scraped. Anything unclear stays blank and flagged.
 */

const DASH = "[-–—]";
const SCORE = `(\\d{1,2})\\s*${DASH}\\s*(\\d{1,2})`;

/* ---------------- Scorers ---------------- */

interface Scorers {
  goals: Array<Omit<FootballGoal, "side">>;
  assists: string[];
  notes: string[];
}

const OWN_GOAL = /^(?:(.+?)\s+)?\(?\b(?:o\.?\s?g\.?|own[\s-]goals?)\b\)?(?:\s*(?:x\s*)?(\d))?$/i;

/** "Patel 2 (1 pen), Okafor, Elsworth pen, own goal" -> goals. Assists after "ast"/"assist"/"assists:". */
export function readScorers(list: string): Scorers {
  const out: Scorers = { goals: [], assists: [], notes: [] };
  let text = list.replace(/^\s*(?:goals?|scorers?|scored by)\s*[:\-–]?\s*/i, "").trim();
  const assist = /(?:[;.]|,)?\s*\b(?:assists?|ast|a)\s*[:\-–]\s*(.+)$/i.exec(text);
  if (assist) {
    out.assists = assist[1].split(/\s*(?:,|;|&|\band\b)\s*/).map(clean).filter(Boolean);
    text = text.slice(0, assist.index).trim();
  }
  for (const rawPart of text.split(/\s*(?:,|;|&|\band\b)\s*/)) {
    const part = rawPart.trim();
    if (!part) continue;
    const og = OWN_GOAL.exec(part);
    if (og) {
      const n = og[3] ? Number(og[3]) : 1;
      for (let i = 0; i < n; i++) out.goals.push({ scorer: og[1] ? clean(og[1]) : null, ownGoal: true, penalty: false, minute: null, assist: null });
      continue;
    }
    const m = /^(.+?)(?:\s+(?:x\s*)?(\d)\b)?(?:\s*\((?:(\d)\s*)?(?:pens?|p|penalt(?:y|ies))\)|\s+(?:pen|penalty|\(p\)))?(?:\s+(\d{1,3})['’]?)?$/i.exec(part);
    if (!m || !/\p{L}/u.test(m[1])) {
      out.notes.push(`Couldn't read “${part}” as a scorer.`);
      continue;
    }
    const name = clean(m[1]);
    const count = m[2] ? Number(m[2]) : 1;
    const penTagged = /pen|penalt|\(p\)/i.test(part);
    const pens = penTagged ? (m[3] ? Number(m[3]) : count === 1 ? 1 : 0) : 0;
    if (penTagged && count > 1 && !m[3]) out.notes.push(`${name}: ${count} goals and a penalty, but not how many penalties.`);
    for (let i = 0; i < count; i++) out.goals.push({ scorer: name, ownGoal: false, penalty: i < pens, minute: count === 1 && m[4] ? Number(m[4]) : null, assist: null });
  }
  return out;
}

const clean = (s: string) => s.replace(/^[\s(]+|[\s).:]+$/g, "").replace(/\s+/g, " ").trim();

/* ---------------- One line ---------------- */

type Status = FootballData["status"];

function statusWords(text: string): { status: Status | null; awardedTo: "home" | "away" | "ours" | "theirs" | null; walkover: boolean } {
  if (/\b(postponed|p\s*[-–]\s*p|called off|off\s*\(|waterlogged|frozen pitch)\b/i.test(text)) return { status: "postponed", awardedTo: null, walkover: false };
  if (/\b(abandoned|a\s*[-–]\s*a)\b/i.test(text)) return { status: "abandoned", awardedTo: null, walkover: false };
  const wo = /\b(h|home|a|away)\s*(?:w\/o|walkover)\b|\b(?:w\/o|walkover)\b(?:\s+to\s+(\w[\w' ]*))?/i.exec(text);
  if (wo) {
    const who = (wo[1] ?? "").toLowerCase();
    return { status: "awarded", awardedTo: who.startsWith("h") ? "home" : who.startsWith("a") ? "away" : null, walkover: true };
  }
  if (/\b(awarded|result awarded)\b/i.test(text)) return { status: "awarded", awardedTo: /\bawarded to us\b/i.test(text) ? "ours" : /\bawarded (?:to )?(?:them|the opposition)\b/i.test(text) ? "theirs" : null, walkover: false };
  return { status: null, awardedTo: null, walkover: false };
}

function draftFrom(parts: {
  date: string | null;
  home: string;
  away: string;
  homeGoals: number | null;
  awayGoals: number | null;
  status: Status;
  awardedTo: Side | null;
  walkover: boolean;
  homeScorers: Scorers | null;
  awayScorers: Scorers | null;
  ourScorers: Scorers | null;
  venue: string;
  competition: string | null;
  flags: Flag[];
  ref: string;
  kind: FootballDraft["source"]["kind"];
}, ctx: ReadContext): FootballDraft {
  const flags = [...parts.flags];
  const who = ourSideOf(parts.home, parts.away, ctx);
  flags.push(...who.flags);
  if (!who.side && parts.kind !== "csv") flags.push(flag("ourSide", "missing", `Neither team reads as ${ctx.clubName}. Say which side you were, or leave this result out.`));
  const goals: FootballGoal[] = [];
  const add = (s: Scorers | null, side: Side) => {
    if (!s) return;
    for (const g of s.goals) goals.push({ ...g, side: g.ownGoal ? side : side });
    s.assists.forEach((a, i) => {
      const g = goals.filter((x) => x.side === side && !x.ownGoal)[i];
      if (g) g.assist = a;
      else flags.push(flag("goals", "check", `${a} has an assist that doesn't match a goal.`));
    });
    for (const n of s.notes) flags.push(flag("goals", "check", n));
  };
  add(parts.homeScorers, "home");
  add(parts.awayScorers, "away");
  if (parts.ourScorers) {
    if (who.side) add(parts.ourScorers, who.side);
    else flags.push(flag("goals", "missing", "The scorers can't be placed until it's clear which side you were."));
  }
  let status = parts.status;
  let { homeGoals, awayGoals } = parts;
  if (status === "played" && (homeGoals === null || awayGoals === null)) flags.push(flag("score", "missing", "No score found."));
  if (status === "postponed") [homeGoals, awayGoals] = [null, null];
  if (status === "awarded" && parts.awardedTo === null) flags.push(flag("awardedTo", "missing", "Say who the match was awarded to."));
  for (const side of ["home", "away"] as const) {
    const listed = goals.filter((g) => g.side === side).length;
    const score = side === "home" ? homeGoals : awayGoals;
    if (score !== null && listed > score) {
      flags.push(flag("goals", "check", `${listed} scorers listed for ${side === "home" ? parts.home : parts.away}, who scored ${score}. Check the names and the score.`));
    } else if (score !== null && listed > 0 && listed < score && side === who.side) {
      flags.push(flag("goals", "check", `${score - listed} of ${score} goals have no scorer.`));
    }
  }
  const data = FootballDataSchema.safeParse({ status, homeGoals, awayGoals, awardedTo: parts.awardedTo, walkover: parts.walkover, goals: goals.filter((g, i) => i < 60) });
  if (!data.success) {
    // Keep what was read, drop the scorers that don't fit, and say so.
    flags.push(flag("goals", "check", data.error.issues[0]?.message ?? "Some details didn't fit."));
    status = parts.status;
  }
  const football: FootballData = data.success ? data.data : { status, homeGoals, awayGoals, awardedTo: parts.awardedTo, walkover: parts.walkover, goals: [] };
  if (!parts.date) flags.push(flag("date", "missing", "No date found."));
  return tidySides(
    { sport: "football", date: parts.date, home: parts.home, away: parts.away, ourSide: who.side, venue: parts.venue, competition: parts.competition, playerOfMatch: null, flags, football, source: { kind: parts.kind, ref: parts.ref } },
    ctx,
  );
}

const TEAM = "([\\p{L}][\\p{L}\\p{N}'’.&\\- ]*?)";

/**
 * One result line. Layouts it reads:
 *   Riverside Athletic 2-0 Westmoor Wanderers (Okafor, Elsworth pen)
 *   Castleview 2 Riverside Athletic 1
 *   Oakfield Town v Riverside Athletic 2-1
 *   Oakfield Town v Riverside Athletic - postponed
 *   W 2-0 v Westmoor (H) · L 0-1 St Anne's (A)      (our score first)
 * and any sentence the one-sentence reader understands.
 */
export function readFootballLine(line: string, ctx: ReadContext, kind: FootballDraft["source"]["kind"] = "paste"): FootballDraft | Unread["reason"] {
  const ref = line.trim();
  const flags: Flag[] = [];
  // WhatsApp "[05/09/2026, 17:12] Sam: ...": the date comes from the message stamp unless the text gives one.
  const chat = /^\[([^\]]*)\]\s*[^:\]]{1,40}:\s*/.exec(ref);
  let text = chat ? ref.slice(chat[0].length) : ref;
  let date = readDate(text, ctx.seasonLabel);
  if (!date.date && chat) {
    date = readDate(chat[1], ctx.seasonLabel);
    if (date.date) flags.push(flag("date", "check", `Took the date from when the message was sent (${date.date}).`));
  } else if (date.raw) text = text.replace(date.raw, " ");
  for (const n of date.notes) flags.push(flag("date", "check", n));
  text = text
    .replace(/^\s*[^:]{1,40}:\s*(?=ft\b|full[\s-]?time\b|result\b)/i, " ")
    .replace(/\b(ft|full[\s-]?time|result|final score)\b\s*[:!-]?/gi, " ")
    .replace(/^[\s:·,–—-]+/, "");
  const competition = /\b(league cup|county cup|cup|friendly|league)\b/i.exec(text)?.[1] ?? null;
  const st = statusWords(text);
  text = text.replace(/\s*[-–—(]?\s*(?:\b(?:h|home|a|away)\s+)?\b(postponed|p\s*[-–]\s*p|called off|abandoned|a\s*[-–]\s*a|walkover|w\/o|awarded)\b.*$/i, " ").replace(/[!?]+/g, " ").trim();

  // Brackets after the score or a team: scorers.
  const brackets = [...text.matchAll(/\(([^()]*)\)/g)];
  let venueSide: Side | null = null;
  for (const b of brackets) if (/^\s*(h|home|a|away)\s*$/i.test(b[1])) venueSide = /^\s*h/i.test(b[1]) ? "home" : "away";
  const goalsTail = /\b(?:goals?|scorers?|scored by)\s*[:\-–]?\s*(\p{Lu}.+)$/iu.exec(text);
  const core = text.replace(/\(([^()]*)\)/g, " ").replace(/\b(?:goals?|scorers?|scored by)\s*[:\-–]?\s*\p{Lu}.*$/iu, " ").replace(/\s+/g, " ").trim();
  // Scorers come from a "Goals:" list if there is one, otherwise from brackets that aren't home/away or penalty notes.
  const scorerBracket = goalsTail ? [] : brackets.map((b) => b[1]).filter((b) => !/^\s*(h|home|a|away|\d?\s*(?:pens?|p|penalt(?:y|ies)))\s*$/i.test(b) && /\p{L}/u.test(b));
  const tail = goalsTail ? goalsTail[1].replace(/\(([^()]*)\)/g, "($1)") : null;

  // "W 2-0 v Westmoor (H)": our result letter and score first.
  let m = new RegExp(`^([WDL])\\s+${SCORE}\\s+(?:v|vs|against)\\s+${TEAM}\\s*$`, "iu").exec(core);
  if (m) {
    let [ours, theirs] = [Number(m[2]), Number(m[3])];
    const letter = m[1].toUpperCase();
    const fits = letter === "W" ? ours > theirs : letter === "L" ? ours < theirs : ours === theirs;
    if (!fits && ((letter === "W" && theirs > ours) || (letter === "L" && theirs < ours))) {
      [ours, theirs] = [theirs, ours];
      flags.push(flag("score", "check", `Read as ${ours}-${theirs} to us, to match the ${letter}.`));
    } else if (!fits) flags.push(flag("score", "check", `The ${letter} doesn't match the score.`));
    const opp = clean(m[4]);
    const side: Side = venueSide ?? "home";
    if (!venueSide) flags.push(flag("venue", "check", "Home or away wasn't given: read as home."));
    const [home, away] = side === "home" ? [ctx.clubName, opp] : [opp, ctx.clubName];
    const [hg, ag] = side === "home" ? [ours, theirs] : [theirs, ours];
    return draftFrom({ date: date.date, home, away, homeGoals: hg, awayGoals: ag, status: "played", awardedTo: null, walkover: false, homeScorers: null, awayScorers: null, ourScorers: scorerBracket.length ? readScorers(scorerBracket.join(", ")) : tail ? readScorers(tail) : null, venue: "", competition, flags, ref, kind }, ctx);
  }

  // "Home 2-1 Away", "Home 2 Away 1", "Home v Away 2-1", "Home v Away".
  const layouts: Array<[RegExp, (m: RegExpExecArray) => [string, string, number | null, number | null]]> = [
    [new RegExp(`^${TEAM}\\s+${SCORE}\\s+${TEAM}$`, "iu"), (x) => [x[1], x[4], Number(x[2]), Number(x[3])]],
    [new RegExp(`^${TEAM}\\s+(\\d{1,2})\\s+${TEAM}\\s+(\\d{1,2})$`, "iu"), (x) => [x[1], x[3], Number(x[2]), Number(x[4])]],
    [new RegExp(`^${TEAM}\\s+(?:v|vs|versus)\\.?\\s+${TEAM}\\s+${SCORE}$`, "iu"), (x) => [x[1], x[2], Number(x[3]), Number(x[4])]],
    [new RegExp(`^${TEAM}\\s+(?:v|vs|versus)\\.?\\s+${TEAM}$`, "iu"), (x) => [x[1], x[2], null, null]],
  ];
  for (const [re, pick] of layouts) {
    const x = re.exec(core);
    if (!x) continue;
    const [homeRaw, awayRaw, hg, ag] = pick(x);
    const home = clean(homeRaw);
    const away = clean(awayRaw);
    // A sentence ("We beat Harbourside 2-1 at home. Okafor scored") isn't a fixture line: the sentence reader takes it.
    const sentence = /\b(we|us|our|beat|lost|drew|won|scored|against|at home|away at)\b|[.,;:]\s/i;
    if (sentence.test(home) || sentence.test(away)) break;
    let status: Status = st.status ?? (hg !== null ? "played" : "played");
    if (hg === null && !st.status) return "There's no score or result in this line.";
    if (st.status === "awarded" && hg === null && !st.walkover) status = "awarded";
    // Brackets straight after a team's name or score belong to that team.
    let homeScorers: Scorers | null = null;
    let awayScorers: Scorers | null = null;
    let ourScorers: Scorers | null = null;
    if (scorerBracket.length === 2) [homeScorers, awayScorers] = scorerBracket.map(readScorers);
    else if (scorerBracket.length === 1 || tail) ourScorers = readScorers(scorerBracket[0] ?? tail!);
    const who = ourSideOf(home, away, ctx);
    const awardedTo = st.awardedTo === "ours" ? who.side : st.awardedTo === "theirs" ? (who.side ? (who.side === "home" ? "away" : "home") : null) : st.awardedTo;
    return draftFrom({ date: date.date, home, away, homeGoals: hg, awayGoals: ag, status, awardedTo, walkover: st.walkover, homeScorers, awayScorers, ourScorers, venue: "", competition, flags, ref, kind }, ctx);
  }

  // Anything else: the one-sentence reader.
  return readFootballSentence(ref, ctx, kind, flags);
}

/* ---------------- One sentence ---------------- */

const DETAIL_WORDS = /\b(?:assist(?:ed)?\s+by|set up by|with the assist(?:s)? from)\s+([\p{Lu}][\p{L}'’-]+(?:\s+[\p{Lu}][\p{L}'’-]+)?)/gu;

export function readFootballSentence(text: string, ctx: ReadContext, kind: FootballDraft["source"]["kind"] = "sentence", flags: Flag[] = []): FootballDraft | Unread["reason"] {
  const p = parseMatchDescription(text, ctx.clubName, ctx.today);
  const st = statusWords(text);
  const date = readDate(text, ctx.seasonLabel);
  const matchDate = date.date ?? p.matchDate ?? null;
  const out: Flag[] = [...flags];
  if (!date.date && p.matchDate) out.push(flag("date", "check", `Read the date as ${p.matchDate}.`));
  if (date.date) for (const n of date.notes) if (!out.some((f) => f.message === n)) out.push(flag("date", "check", n));
  if (!p.opponent && !st.status && p.clubScore === undefined) return "Couldn't find a result in this line.";
  const opp = p.opponent ?? "";
  if (!opp) out.push(flag("opponent", "missing", "No opponent found."));
  const side: Side = p.homeAway ?? "home";
  if (!p.homeAway) out.push(flag("venue", "check", "Home or away wasn't said: read as home."));
  const [home, away] = side === "home" ? [ctx.clubName, opp || "Opponent"] : [opp || "Opponent", ctx.clubName];
  const ours = p.clubScore ?? null;
  const theirs = p.opponentScore ?? null;
  const [hg, ag] = side === "home" ? [ours, theirs] : [theirs, ours];
  // Scorers from the reader, with penalties and assists it doesn't track.
  const goals: Array<Omit<FootballGoal, "side">> = [];
  for (const s of p.scorers) {
    const pen = new RegExp(`${escapeRe(s.name)}[^.,;]{0,20}?\\b(?:pen|penalty|spot)`, "i").test(text) || new RegExp(`(?:penalty|pen)\\s+(?:from|by)\\s+${escapeRe(s.name)}`, "i").test(text);
    for (let i = 0; i < s.goals; i++) goals.push({ scorer: s.name, ownGoal: false, penalty: pen && i === 0, minute: null, assist: null });
  }
  for (let i = 0; i < p.ownGoals; i++) goals.push({ scorer: null, ownGoal: true, penalty: false, minute: null, assist: null });
  const assists = [...text.matchAll(DETAIL_WORDS)].map((m) => m[1]);
  const scorers: Scorers = { goals, assists, notes: [] };
  if (p.check.length) out.push(flag("score", "check", "The reader had to interpret parts of this sentence: check the score and names."));
  return draftFrom(
    {
      date: matchDate,
      home,
      away,
      homeGoals: hg,
      awayGoals: ag,
      status: st.status ?? "played",
      awardedTo: st.awardedTo === "ours" ? side : st.awardedTo === "theirs" ? (side === "home" ? "away" : "home") : st.awardedTo,
      walkover: st.walkover,
      homeScorers: side === "home" ? scorers : null,
      awayScorers: side === "away" ? scorers : null,
      ourScorers: null,
      venue: "",
      competition: /\b(cup|friendly)\b/i.exec(text)?.[1] ?? null,
      flags: out,
      ref: text.trim(),
      kind,
    },
    ctx,
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* ---------------- Paste your season so far ---------------- */

/** One result per line. Lines that aren't results (headings, blank lines, chat) are listed, never guessed. */
export function readFootballPaste(text: string, ctx: ReadContext): ReadResult<FootballDraft> {
  const drafts: FootballDraft[] = [];
  const unread: Unread[] = [];
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .forEach((raw, i) => {
      const line = raw.replace(/\t+/g, "  ").trim();
      // Headings and table headers ("Results 2026/27", "Date  Opponent  Score") are skipped; anything else unreadable is listed.
      if (!line || (/^(date|results?|fixtures?|season|p\s+w\s+d\s+l)\b/i.test(line) && !/\d\s*[-–]\s*\d/.test(line))) return;
      const r = readFootballLine(line, ctx, "paste");
      if (typeof r === "string") unread.push({ line: i + 1, text: line, reason: r });
      else drafts.push(r);
    });
  return { drafts, unread };
}
