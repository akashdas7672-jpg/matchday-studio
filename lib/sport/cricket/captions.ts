import { t, type Locale, DEFAULT_LOCALE } from "../../i18n";
import type { CricketMatch } from "../../ledger/schema";
import { normaliseName } from "../../season/draft";
import { dateWords, listWords } from "../../season/words";
import type { CaptionContext } from "../football/captions";
import { other } from "../types";
import { cricketOutcome, type Batting, type Bowling, type Innings } from "./model";

/**
 * Cricket captions, from the catalog only. Totals are written the UK way
 * (187/6, 143 all out). Names appear only when the team may show
 * individuals (a junior team needs consent).
 */

/** "187/6", "143 all out", "212/4 dec", "187" (wickets unknown), "" (no total). */
export function totalWords(i: Innings, locale: Locale = DEFAULT_LOCALE): string {
  if (i.runs === null) return "";
  if (i.wickets === 10) return t("cricket.total.allOut", { runs: i.runs }, locale);
  if (i.wickets === null) return String(i.runs);
  return t(i.declared ? "cricket.total.declared" : "cricket.total.wickets", { runs: i.runs, wickets: i.wickets }, locale);
}

const teamOf = (m: CricketMatch, side: Innings["side"]) => (side === "home" ? m.home : m.away);

/** "Riverside CC 212/7 (45 ov). Harbourside CC 189 all out (43.1 ov)." in batting order. */
export function totalsLine(m: CricketMatch, locale: Locale = DEFAULT_LOCALE): string {
  const parts = m.cricket.innings
    .filter((i) => i.runs !== null)
    .map((i) => (i.overs ? t("cricket.caption.totalOvers", { team: teamOf(m, i.side), total: totalWords(i, locale), overs: i.overs }, locale) : t("cricket.caption.total", { team: teamOf(m, i.side), total: totalWords(i, locale) }, locale)));
  if (parts.length === 2) return t("cricket.caption.totals", { first: parts[0], second: parts[1] }, locale);
  return parts.length ? `${parts.join(". ")}.` : "";
}

/** The best of our batting: 50s first, then the top scores, at most three, 20 or more. */
export function topBatters(m: CricketMatch): Batting[] {
  return m.cricket.batting
    .filter((b) => b.side === m.ourSide && b.runs !== null && b.runs >= 20)
    .sort((a, b) => b.runs! - a.runs! || Number(b.notOut) - Number(a.notOut) || a.name.localeCompare(b.name))
    .slice(0, 3);
}

/** The best of our bowling: two wickets or more, most wickets then fewest runs, at most three. */
export function topBowlers(m: CricketMatch): Bowling[] {
  return m.cricket.bowling
    .filter((b) => b.side === m.ourSide && b.wickets !== null && b.wickets >= 2)
    .sort((a, b) => b.wickets! - a.wickets! || (a.runs ?? 999) - (b.runs ?? 999) || a.name.localeCompare(b.name))
    .slice(0, 3);
}

export const batWords = (b: Batting, locale: Locale = DEFAULT_LOCALE) => t(b.notOut ? "cricket.bat.notOut" : "cricket.bat.out", { name: b.name, runs: b.runs ?? "" }, locale);
export const bowlWords = (b: Bowling, locale: Locale = DEFAULT_LOCALE) => t("cricket.bowl.figures", { name: b.name, wickets: b.wickets ?? "", runs: b.runs ?? "" }, locale);
/** "64*" or "64": the score alone, for graphics. */
export const batScore = (b: Batting, locale: Locale = DEFAULT_LOCALE) => (b.notOut ? t("cricket.score.notOut", { runs: b.runs ?? "" }, locale) : String(b.runs ?? ""));
/** "3-22": figures alone. Runs unknown shows as "3-". Never guessed. */
export const bowlFigures = (b: Pick<Bowling, "wickets" | "runs">, locale: Locale = DEFAULT_LOCALE) => t("cricket.score.figures", { wickets: b.wickets ?? "", runs: b.runs ?? "" }, locale);

/** The result sentence: "Riverside CC won by 5 wickets (DLS).", "…: match tied.", "…: no result." */
export function resultWords(m: CricketMatch, locale: Locale = DEFAULT_LOCALE): string {
  const d = m.cricket;
  const date = dateWords(m.date, locale);
  const base = { home: m.home, away: m.away, date };
  switch (d.result) {
    case "win": {
      const winner = teamOf(m, d.winner!);
      if (d.margin === null || d.marginType === null) return t(d.dls ? "cricket.caption.wonDls" : "cricket.caption.won", { winner }, locale);
      const key = d.marginType === "runs" ? (d.dls ? "cricket.caption.wonRunsDls" : "cricket.caption.wonRuns") : d.dls ? "cricket.caption.wonWicketsDls" : "cricket.caption.wonWickets";
      return t(key, { winner, count: d.margin }, locale);
    }
    case "tie":
      return t(d.dls ? "cricket.caption.tieDls" : "cricket.caption.tie", base, locale);
    case "draw":
      return t("cricket.caption.draw", base, locale);
    case "no_result":
      return t("cricket.caption.noResult", base, locale);
    case "abandoned":
      return t("cricket.caption.abandoned", base, locale);
    case "conceded":
      return t("cricket.caption.conceded", { ...base, winner: teamOf(m, d.winner!), loser: teamOf(m, other(d.winner!)) }, locale);
  }
}

export function cricketResultCaption(m: CricketMatch, ctx: CaptionContext): string {
  const locale = ctx.locale ?? DEFAULT_LOCALE;
  const d = m.cricket;
  const blocks: string[] = [];
  if (ctx.catchUp) blocks.push(t("caption.catchUp", { date: dateWords(m.date, locale) }, locale));
  const lines: string[] = [];
  const totals = d.result === "abandoned" || d.result === "conceded" ? "" : totalsLine(m, locale);
  if (totals) lines.push(totals);
  lines.push(resultWords(m, locale));
  if (m.ourSide && (d.result === "win" || d.result === "conceded")) lines.push(t(cricketOutcome(d, m.ourSide) === "win" ? "cricket.caption.win" : "cricket.caption.loss", { team: ctx.team }, locale));
  blocks.push(lines.join(" "));
  if (ctx.individuals && m.ourSide) {
    const bats = topBatters(m);
    const bowls = topBowlers(m);
    const extra: string[] = [];
    if (bats.length) extra.push(t("cricket.caption.batting", { list: listWords(bats.map((b) => batWords(b, locale)), locale) }, locale));
    if (bowls.length) extra.push(t("cricket.caption.bowling", { list: listWords(bowls.map((b) => bowlWords(b, locale)), locale) }, locale));
    if (extra.length) blocks.push(extra.join(" "));
  }
  if (ctx.sponsorWording) blocks.push(t("caption.sponsor", { wording: ctx.sponsorWording }, locale));
  if (ctx.matchBall && d.result !== "abandoned" && d.result !== "conceded") blocks.push(t("cricket.caption.matchBall", { name: ctx.matchBall }, locale));
  if (ctx.hashtag) blocks.push(t("caption.hashtag", { tag: ctx.hashtag }, locale));
  return blocks.join("\n\n");
}

/** Player of the match line: their innings and figures in the match, or the result if they had neither. */
export function cricketPotmLine(m: CricketMatch, name: string, locale: Locale = DEFAULT_LOCALE): string {
  const key = normaliseName(name);
  const bat = m.cricket.batting.find((b) => b.side === m.ourSide && b.runs !== null && normaliseName(b.name) === key);
  const bowl = m.cricket.bowling.find((b) => b.side === m.ourSide && b.wickets !== null && normaliseName(b.name) === key);
  const items: string[] = [];
  if (bat) items.push(bat.balls ? t("cricket.potm.batting", { runs: batScore(bat, locale), count: bat.balls }, locale) : t("cricket.potm.battingNoBalls", { runs: batScore(bat, locale) }, locale));
  if (bowl && bowl.wickets! > 0) items.push(bowl.overs ? t("cricket.potm.bowling", { figures: bowlFigures(bowl, locale), overs: bowl.overs }, locale) : t("cricket.potm.bowlingNoOvers", { figures: bowlFigures(bowl, locale) }, locale));
  if (items.length) return items.join(", ");
  return t("potm.line.match", { home: m.home, away: m.away, score: "v" }, locale);
}
