import type { Flag } from "../../ledger/schema";
import { readDate } from "../../season/dates";
import { flag, matchesUs, ourSideOf, tidySides, type CricketDraft, type ReadContext, type ReadResult, type Unread } from "../../season/draft";
import type { Side } from "../types";
import { CricketDataSchema, OVERS_RE, type Batting, type Bowling, type CricketData, type Innings } from "./model";

/**
 * Cricket results in, as a club writes them: one sentence ("Won by 5
 * wickets chasing 187. Sam 64 not out, Priya 3-22") or one result per line
 * in a paste. Totals are read the UK and India way, runs/wickets (187/6).
 * Written the Australian way (6/187, wickets first), a total can't be runs
 * for 187 wickets, so it's swapped and flagged "Check this"; when both
 * readings are possible (8/9) the UK one is kept and flagged. Performers
 * are read as our players. Anything not given stays blank.
 */

const NAME = "([\\p{Lu}][\\p{L}'’-]+(?:\\s+[\\p{Lu}][\\p{L}'’-]+){0,2})";
const TEAM = "([\\p{Lu}][\\p{L}\\p{N}'’&.\\- ]*?)";
const OVERS = "(\\d{1,3}(?:\\.[0-5])?)";

interface Total {
  runs: number;
  wickets: number | null;
  overs: string | null;
  declared: boolean;
  at: number;
  end: number;
}

/** "212/7", "212-7", "212 for 7", "143 all out", "187" after "chasing"; with overs if given. The first total in the text wins. */
function readTotal(raw: string, flags: Flag[], label: string, allOut = false): Omit<Total, "at" | "end"> | null {
  const overs = /\((\d{1,3}(?:\.[0-5])?)\s*(?:ov(?:ers?)?|o)?\)|\bin\s+(\d{1,3}(?:\.[0-5])?)\s*overs?\b|\boff\s+(\d{1,3}(?:\.[0-5])?)\s*overs?\b/i.exec(raw);
  const ov = overs ? overs[1] ?? overs[2] ?? overs[3] : null;
  const candidates = [
    { re: /(\d{1,3})\s*all\s*out|all\s*out\s*(?:for\s*)?(\d{1,3})/i, kind: "allout" as const },
    { re: /(\d{1,3})\s*(?:\/|-|–|\s+for\s+)\s*(\d{1,3})(\s*dec(?:lared)?)?/i, kind: "pair" as const },
    { re: /(\d{1,3})\b/, kind: "runs" as const },
  ]
    .map((c) => ({ ...c, m: c.re.exec(raw) }))
    .filter((c) => c.m)
    .sort((a, b) => a.m!.index - b.m!.index || (a.kind === "runs" ? 1 : b.kind === "runs" ? -1 : 0));
  const first = candidates[0];
  if (!first) return null;
  const m = first.m!;
  if (first.kind === "allout") return { runs: Number(m[1] ?? m[2]), wickets: 10, overs: ov, declared: false };
  if (first.kind === "runs") return { runs: Number(m[1]), wickets: allOut ? 10 : null, overs: ov, declared: false };
  let [a, b] = [Number(m[1]), Number(m[2])];
  if (a <= 10 && b > 10) {
    flags.push(flag("innings", "check", `Read ${label} “${m[0].trim()}” as ${b}/${a}: runs first, then wickets (the UK and India way).`));
    [a, b] = [b, a];
  } else if (a <= 10 && b <= 10) {
    flags.push(flag("innings", "check", `${label} “${m[0].trim()}” could be ${a} runs for ${b} wickets or ${b} for ${a}: read as ${a}/${b}.`));
  } else if (b > 10) {
    flags.push(flag("innings", "check", `${label} “${m[0].trim()}” has more than 10 wickets: check it.`));
    return { runs: a, wickets: null, overs: ov, declared: false };
  }
  return { runs: a, wickets: b, overs: ov, declared: Boolean(m[3]) };
}

interface Performers {
  batting: Array<Omit<Batting, "side">>;
  bowling: Array<Omit<Bowling, "side">>;
  rest: string;
}

/** "Carter 104* (98)", "Sam 64 not out", "Priya 3-22", "Nair 5 for 31 (10 ov)", "hat-trick for Doyle". */
const TEAMISH = /\b(CC|XI|FC|Cricket|Club|Town|United|Rovers)$/;

function readPerformers(text: string, flags: Flag[]): Performers {
  const batting: Performers["batting"] = [];
  const bowling: Performers["bowling"] = [];
  let rest = text;
  const bowlRe = new RegExp(`${NAME}\\s+(\\d{1,2})\\s*(?:-|–|/|\\s+for\\s+)\\s*(\\d{1,3})(?:\\s*\\((\\d{1,2}(?:\\.[0-5])?)\\s*(?:ov(?:ers?)?|o)?\\))?(?!\\s*(?:runs|wickets|overs))`, "gu");
  for (const m of text.matchAll(bowlRe)) {
    if (/^(won|lost|beat|we|they|chasing|by|in|off|and|with|v|vs|at)$/i.test(m[1].split(/\s+/)[0]) || TEAMISH.test(m[1])) continue;
    let [w, r] = [Number(m[2]), Number(m[3])];
    if (w > 10 && r <= 10) {
      flags.push(flag("bowling", "check", `Read ${m[1]}'s figures “${m[2]}-${m[3]}” as ${r}-${w} (wickets first).`));
      [w, r] = [r, w];
    }
    if (w > 10) continue;
    bowling.push({ name: m[1], overs: m[4] ?? null, maidens: null, runs: r, wickets: w, hatTrick: false });
    rest = rest.replace(m[0], " ");
  }
  const batRe = new RegExp(`${NAME}\\s+(\\d{1,3})(\\*|\\s+not\\s+out|\\s+n\\.?o\\.?)?(?:\\s*\\((\\d{1,3})(?:\\s*b(?:alls)?)?\\)|\\s+off\\s+(\\d{1,3})(?:\\s*balls)?)?(\\*)?`, "gu");
  for (const m of rest.matchAll(batRe)) {
    if (/^(won|lost|beat|we|they|chasing|by|in|off|and|with|v|vs|at|made|scored|posted|reached|all|for|set)$/i.test(m[1].split(/\s+/)[0]) || TEAMISH.test(m[1])) continue;
    if (/^\s*(?:runs|wickets|wkts|overs|ov)\b/i.test(rest.slice((m.index ?? 0) + m[0].length))) continue;
    batting.push({ name: m[1], runs: Number(m[2]), balls: m[4] ? Number(m[4]) : m[5] ? Number(m[5]) : null, fours: null, sixes: null, notOut: Boolean(m[3] || m[6]), howOut: null });
    rest = rest.replace(m[0], " ");
  }
  const hat = new RegExp(`[Hh]at[-\\s]?trick\\s+(?:for|by)\\s+${NAME}|${NAME}(?:'s)?\\s+(?:took\\s+a\\s+)?[Hh]at[-\\s]?trick`, "u").exec(text);
  if (hat) {
    const who = hat[1] ?? hat[2];
    const b = bowling.find((x) => x.name.toLowerCase() === who.toLowerCase());
    if (b) b.hatTrick = true;
    else bowling.push({ name: who, overs: null, maidens: null, runs: null, wickets: null, hatTrick: true });
  }
  if (batting.length || bowling.length) flags.push(flag("batting", "check", "Read the players named as ours."));
  return { batting, bowling, rest };
}

type Result = { result: CricketData["result"]; winnerUs: boolean | null; marginType: "runs" | "wickets" | null; margin: number | null; dls: boolean };

function readResult(text: string, ctx: ReadContext): Result | null {
  const dls = /\b(dls|d\/l|duckworth)\b/i.test(text);
  let m: RegExpExecArray | null;
  if ((m = /\b(won|win|beat|defeated|lost|lose)\b[^.;]*?\bby\s+(\d{1,3})\s*(runs?|wickets?|wkts?)\b/i.exec(text))) {
    // The subject is whatever comes between the last sentence break and the verb: nothing, "we", or us means us.
    const subject = text.slice(0, m.index).split(/[.:;!?]/).pop()!.trim();
    const subjectIsThem = Boolean(subject) && !/\b(we|us|our)\b/i.test(subject) && !matchesUs(subject, ctx) && /^[\p{Lu}]/u.test(subject);
    let winnerUs = /^(won|win|beat|defeated)$/i.test(m[1]);
    if (/\b(beat|defeated)\s+us\b/i.test(text) || subjectIsThem) winnerUs = !winnerUs;
    return { result: "win", winnerUs, marginType: /^r/i.test(m[3]) ? "runs" : "wickets", margin: Number(m[2]), dls };
  }
  if (/\b(tie|tied)\b/i.test(text)) return { result: "tie", winnerUs: null, marginType: null, margin: null, dls };
  if (/\bno\s*result\b|\bincomplete\b/i.test(text)) return { result: "no_result", winnerUs: null, marginType: null, margin: null, dls };
  if (/\b(abandoned|washed\s*out|washout|rained\s*off|no\s*play|cancelled)\b/i.test(text)) return { result: "abandoned", winnerUs: null, marginType: null, margin: null, dls: false };
  if ((m = /(?:\b(we|us)\b|([\p{Lu}][\p{L}'’&. ]*?))\s+(?:conceded|forfeited|gave\s+a\s+walkover)/iu.exec(text))) {
    const weConceded = Boolean(m[1]) || (m[2] ? Boolean(matchesUs(m[2], ctx)) : false);
    return { result: "conceded", winnerUs: !weConceded, marginType: null, margin: null, dls: false };
  }
  if (/\b(drew|drawn|draw)\b/i.test(text)) return { result: "draw", winnerUs: null, marginType: null, margin: null, dls: false };
  if (/\b(won|beat|defeated)\b/i.test(text)) return { result: "win", winnerUs: !/\b(beat|defeated)\s+us\b/i.test(text), marginType: null, margin: null, dls };
  if (/\blost\b/i.test(text)) return { result: "win", winnerUs: false, marginType: null, margin: null, dls };
  return null;
}

function opponentIn(text: string, ctx: ReadContext): string | null {
  const re = new RegExp(`\\b(?:[Vv]s?|[Vv]ersus|[Aa]gainst|[Bb]eat|[Tt]o|[Aa]t|[Dd]efeated|[Bb]y)\\s+(?!(?:\\d|home\\b|us\\b|we\\b))${TEAM}(?=\\s*(?:\\(|,|\\.|;|:|$|\\s+by\\b|\\s+in\\b|\\s+at\\b|\\s+on\\b|\\s+and\\b|\\s+as\\b|\\s+chasing\\b|\\s+who\\b|\\s+\\d|\\s+-))`, "gu");
  for (const m of text.matchAll(re)) {
    const name = m[1].trim().replace(/[.,]+$/, "");
    if (name && !matchesUs(name, ctx) && !/^(home|away|the|a|an)$/i.test(name) && name.split(/\s+/).length <= 5) return name;
  }
  const conceded = new RegExp(`${TEAM}\\s+(?:conceded|forfeited)`, "u").exec(text);
  if (conceded && !matchesUs(conceded[1], ctx) && !/^(we|they)$/i.test(conceded[1].trim())) return conceded[1].trim();
  return null;
}

/** One sentence (or one pasted line) about one match. */
export function readCricketSentence(text: string, ctx: ReadContext, kind: CricketDraft["source"]["kind"] = "sentence", pre: Flag[] = []): CricketDraft | Unread["reason"] {
  const flags: Flag[] = [...pre];
  const ref = text.trim();
  const chat = /^\[([^\]]*)\]\s*[^:\]]{1,40}:\s*/.exec(ref);
  let body = chat ? ref.slice(chat[0].length) : ref;
  let date = readDate(body, ctx.seasonLabel);
  if (!date.date && chat) {
    date = readDate(chat[1], ctx.seasonLabel);
    if (date.date) flags.push(flag("date", "check", `Took the date from when the message was sent (${date.date}).`));
  } else if (date.raw) body = body.replace(date.raw, " ");
  for (const n of date.notes) flags.push(flag("date", "check", n));
  if (!date.date) flags.push(flag("date", "missing", "No date found."));

  const result = readResult(body, ctx);
  if (!result) return "Couldn't find a cricket result (won or lost by runs or wickets, tied, drawn, no result or abandoned) in this line.";

  // Structured lines: "Home 212/7 (45 ov) v Away 189 (43.1 ov)". Read first, and kept out of the performers.
  let home: string | null = null;
  let away: string | null = null;
  let homeTotal: Omit<Total, "at" | "end"> | null = null;
  let awayTotal: Omit<Total, "at" | "end"> | null = null;
  const line = new RegExp(`${TEAM}\\s+(\\d{1,3}(?:\\s*(?:/|-|–|\\s+for\\s+)\\s*\\d{1,3})?(?:\\s*all\\s*out)?(?:\\s*dec)?(?:\\s*\\([^)]*\\))?)\\s+(?:v|vs|beat|lost to)\\s+${TEAM}\\s+(\\d{1,3}(?:\\s*(?:/|-|–|\\s+for\\s+)\\s*\\d{1,3})?(?:\\s*all\\s*out)?(?:\\s*dec)?(?:\\s*\\([^)]*\\))?)`, "u").exec(body);
  if (line) {
    home = line[1].trim();
    away = line[3].trim();
    homeTotal = readTotal(line[2], flags, `${home}'s total`);
    awayTotal = readTotal(line[4], flags, `${away}'s total`);
  }
  const perf = readPerformers(line ? body.replace(line[0], " ") : body, flags);
  const text2 = perf.rest;
  let side: Side | null = null;
  if (home && away) {
    const who = ourSideOf(home, away, ctx);
    side = who.side;
    flags.push(...who.flags);
  } else {
    const opp = opponentIn(text2, ctx);
    if (!opp) flags.push(flag("opponent", "missing", "No opponent found."));
    side = /\b(at home|\(h\)|home)\b/i.test(body) ? "home" : /\b(away|\(a\))\b/i.test(body) || /\bat\s+[\p{Lu}]/u.test(body) ? "away" : "home";
    if (!/\b(at home|\(h\)|home|away|\(a\))\b/i.test(body) && !/\bat\s+[\p{Lu}]/u.test(body)) flags.push(flag("venue", "check", "Home or away wasn't said: read as home."));
    [home, away] = side === "home" ? [ctx.clubName, opp ?? "Opponent"] : [opp ?? "Opponent", ctx.clubName];
  }
  if (!side) flags.push(flag("ourSide", "missing", `Neither team reads as ${ctx.clubName}. Say which side you were, or leave this result out.`));
  const us: Side = side ?? "home";
  const them: Side = us === "home" ? "away" : "home";

  // Totals written in words: "we made 212/7", "they were all out for 189", "chasing 187".
  let ours: Omit<Total, "at" | "end"> | null = side === "home" ? homeTotal : side === "away" ? awayTotal : null;
  let theirs: Omit<Total, "at" | "end"> | null = side === "home" ? awayTotal : side === "away" ? homeTotal : null;
  let weBattedFirst: boolean | null = null;
  const said = (who: "we" | "they") => new RegExp(`\\b${who === "we" ? "(?:we|us)" : "(?:they|them|opposition)"}\\b[^.;]{0,30}?\\b(made|scored|posted|got|reached|were\\s+all\\s+out\\s+for|all\\s+out\\s+for|were\\s+bowled\\s+out\\s+for|were|set|defended)\\s+([^;]*?)(?=,|;|\\.(?!\\d)|\\s+and\\b|\\s+(?:they|we)\\b|\\s+against\\b|\\s+v\\b|$)`, "i").exec(text2);
  const w = said("we");
  if (!ours && w) ours = readTotal(w[2], flags, "our total", /out/i.test(w[1]));
  const t = said("they");
  if (!theirs && t) theirs = readTotal(t[2], flags, "their total", /out/i.test(t[1]));
  const chase = /\bchasing\s+(\d{1,3})\b/i.exec(text2);
  if (chase && !theirs) theirs = { runs: Number(chase[1]), wickets: null, overs: null, declared: false };
  if (chase) weBattedFirst = false;
  if (/\bdefended\b|\bset\s+(?:them\s+)?\d/i.test(text2)) weBattedFirst = true;
  if (result.result === "win" && result.marginType && result.winnerUs !== null) {
    // A side winning by wickets batted second; by runs, first.
    const winnerFirst = result.marginType === "runs";
    const derived = result.winnerUs ? winnerFirst : !winnerFirst;
    if (weBattedFirst !== null && weBattedFirst !== derived) flags.push(flag("innings", "check", "The batting order doesn't match the margin: check who batted first."));
    weBattedFirst = weBattedFirst ?? derived;
    // Won by N wickets: the chasing side lost 10 - N (eleven a side).
    if (result.marginType === "wickets") {
      const chasing = result.winnerUs ? ours : theirs;
      if (chasing && chasing.wickets === null) {
        chasing.wickets = 10 - result.margin!;
        flags.push(flag("innings", "check", `Wickets worked out from “by ${result.margin} wickets” (eleven a side).`));
      } else if (!chasing) {
        const inn = { runs: NaN, wickets: 10 - result.margin!, overs: null, declared: false };
        if (result.winnerUs) ours = inn;
        else theirs = inn;
        flags.push(flag("innings", "check", `Wickets worked out from “by ${result.margin} wickets” (eleven a side).`));
      }
    }
  }
  if (result.result === "win" && result.marginType === "runs" && ours && theirs && Number.isFinite(ours.runs) && Number.isFinite(theirs.runs)) {
    const diff = Math.abs(ours.runs - theirs.runs);
    if (!result.dls && diff !== result.margin) flags.push(flag("innings", "check", `The totals differ by ${diff}, but the result says ${result.margin} runs.`));
  }
  const innings: Innings[] = [];
  const push = (s: Side, tot: Omit<Total, "at" | "end"> | null) => {
    if (!tot) return;
    innings.push({ side: s, runs: Number.isFinite(tot.runs) ? tot.runs : null, wickets: tot.wickets, overs: tot.overs && OVERS_RE.test(tot.overs) ? tot.overs : null, declared: tot.declared });
  };
  if (result.result !== "abandoned" && result.result !== "conceded") {
    const order: Array<[Side, typeof ours]> = weBattedFirst === false ? [[them, theirs], [us, ours]] : [[us, ours], [them, theirs]];
    for (const [s, tot] of order) push(s, tot);
    if (weBattedFirst === null && (ours || theirs)) flags.push(flag("innings", "check", "Who batted first wasn't said: we're shown first."));
    if (!ours || !Number.isFinite(ours.runs)) flags.push(flag("innings", "check", "Our total wasn't given."));
    if (!theirs || !Number.isFinite(theirs.runs)) flags.push(flag("innings", "check", "Their total wasn't given."));
  }
  const winner: Side | null = result.winnerUs === null ? null : result.winnerUs ? us : them;
  const data = CricketDataSchema.safeParse({
    result: result.result,
    winner: result.result === "win" || result.result === "conceded" ? winner : null,
    marginType: result.result === "win" ? result.marginType : null,
    margin: result.result === "win" ? result.margin : null,
    dls: result.dls,
    innings,
    batting: perf.batting.map((b) => ({ ...b, side: us })),
    bowling: perf.bowling.map((b) => ({ ...b, side: us })),
  });
  if (!data.success) return `That result doesn't add up: ${data.error.issues[0]?.message ?? "check it"}`;
  if (result.result === "win" && !result.marginType) flags.push(flag("margin", "check", "No margin given (by how many runs or wickets)."));
  return tidySides<CricketDraft>({ sport: "cricket", date: date.date, home: home!, away: away!, ourSide: side, venue: "", competition: /\b(cup|friendly|t20)\b/i.exec(body)?.[1] ?? null, playerOfMatch: null, flags, cricket: data.data, source: { kind, ref } }, ctx);
}

export function readCricketPaste(text: string, ctx: ReadContext): ReadResult<CricketDraft> {
  const drafts: CricketDraft[] = [];
  const unread: Unread[] = [];
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .forEach((raw, i) => {
      const line = raw.replace(/\t+/g, "  ").trim();
      if (!line || (/^(date|results?|fixtures?|season)\b/i.test(line) && !/\d{2,3}\s*(\/|all out|for)/i.test(line))) return;
      const r = readCricketSentence(line, ctx, "paste");
      if (typeof r === "string") unread.push({ line: i + 1, text: line, reason: r });
      else drafts.push(r);
    });
  return { drafts, unread };
}
