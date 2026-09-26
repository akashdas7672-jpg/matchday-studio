import { t, type Locale, DEFAULT_LOCALE } from "../../i18n";
import type { FootballMatch } from "../../ledger/schema";
import { normaliseName } from "../../season/draft";
import { dateWords, listWords } from "../../season/words";
import { footballOutcome } from "./model";

/**
 * Football captions, from the catalog only. Names appear only when the team
 * may show individuals (a junior team needs consent).
 */

export interface CaptionContext {
  /** Our club's name, as the result has it. */
  team: string;
  individuals: boolean;
  /** Sponsor wording (title sponsor) and a "powered by" sponsor, per the placement rules. */
  sponsorWording: string | null;
  poweredBy: string | null;
  /** Cricket: the match-ball sponsor, thanked in the caption (home matches, per their promise). */
  matchBall?: string | null;
  /** A catch-up post for a match that happened earlier. */
  catchUp: boolean;
  hashtag: string | null;
  locale?: Locale;
}

/** "Patel 2, Okafor (pen) and own goal": our goals, grouped by scorer, in the order they were listed. */
export function scorerItems(m: FootballMatch, locale: Locale = DEFAULT_LOCALE): string[] {
  const side = m.ourSide;
  if (!side) return [];
  const rows = new Map<string, { name: string; goals: number; pens: number }>();
  let own = 0;
  for (const g of m.football.goals.filter((x) => x.side === side)) {
    if (g.ownGoal) own++;
    else if (g.scorer) {
      const key = normaliseName(g.scorer);
      const r = rows.get(key) ?? { name: g.scorer, goals: 0, pens: 0 };
      r.goals++;
      if (g.penalty) r.pens++;
      rows.set(key, r);
    }
  }
  const items = [...rows.values()].map((r) =>
    r.goals === 1 ? (r.pens ? t("football.goal.penalty", { name: r.name }, locale) : r.name) : r.pens ? t("football.goal.penalties", { name: r.name, count: r.goals, pens: r.pens }, locale) : t("football.goal.times", { name: r.name, count: r.goals }, locale),
  );
  if (own) items.push(t("football.goal.ownGoal", { count: own }, locale));
  return items;
}

export function footballResultCaption(m: FootballMatch, ctx: CaptionContext): string {
  const locale = ctx.locale ?? DEFAULT_LOCALE;
  const d = m.football;
  const date = dateWords(m.date, locale);
  const base = { home: m.home, away: m.away, date };
  const blocks: string[] = [];
  if (ctx.catchUp) blocks.push(t("caption.catchUp", { date }, locale));
  const lines: string[] = [];
  if (d.status === "played") {
    lines.push(t("football.caption.fullTime", { ...base, homeGoals: d.homeGoals!, awayGoals: d.awayGoals! }, locale));
    if (m.ourSide) {
      const o = footballOutcome(d, m.ourSide);
      lines.push(o === "win" ? t("football.caption.win", { team: ctx.team }, locale) : o === "loss" ? t("football.caption.loss", { team: ctx.team }, locale) : t("football.caption.draw", {}, locale));
    }
  } else if (d.status === "postponed") lines.push(t("football.caption.postponed", base, locale));
  else if (d.status === "abandoned") lines.push(d.homeGoals !== null && d.awayGoals !== null ? t("football.caption.abandonedAt", { ...base, homeGoals: d.homeGoals, awayGoals: d.awayGoals }, locale) : t("football.caption.abandoned", base, locale));
  else {
    const winner = d.awardedTo === "home" ? m.home : m.away;
    lines.push(d.walkover ? t("football.caption.walkover", { ...base, winner }, locale) : d.homeGoals !== null && d.awayGoals !== null ? t("football.caption.awardedScore", { ...base, winner, homeGoals: d.homeGoals, awayGoals: d.awayGoals }, locale) : t("football.caption.awarded", { ...base, winner }, locale));
  }
  blocks.push(lines.join(" "));
  if (d.status === "played" && ctx.individuals) {
    const items = scorerItems(m, locale);
    if (items.length) {
      const goals = m.football.goals.filter((g) => g.side === m.ourSide).length;
      const extra: string[] = [t("football.caption.goals", { count: goals, list: listWords(items, locale) }, locale)];
      const assists = m.football.goals.filter((g) => g.side === m.ourSide && g.assist).map((g) => g.assist!);
      if (assists.length) extra.push(t("football.caption.assists", { count: assists.length, list: listWords(assists, locale) }, locale));
      blocks.push(extra.join(" "));
    }
  }
  if (ctx.sponsorWording) blocks.push(t("caption.sponsor", { wording: ctx.sponsorWording }, locale));
  if (ctx.hashtag) blocks.push(t("caption.hashtag", { tag: ctx.hashtag }, locale));
  return blocks.join("\n\n");
}

/** Player of the match line: their goals and assists in the match, or the result if they had none. */
export function footballPotmLine(m: FootballMatch, name: string, locale: Locale = DEFAULT_LOCALE): string {
  const key = normaliseName(name);
  const mine = m.football.goals.filter((g) => g.side === m.ourSide && !g.ownGoal && g.scorer && normaliseName(g.scorer) === key).length;
  const assists = m.football.goals.filter((g) => g.side === m.ourSide && g.assist && normaliseName(g.assist) === key).length;
  const items: string[] = [];
  if (mine) items.push(t("football.potm.goals", { count: mine }, locale));
  if (assists) items.push(t("football.potm.assists", { count: assists }, locale));
  if (items.length) return items.join(", ");
  const d = m.football;
  return t("potm.line.match", { home: m.home, away: m.away, score: d.homeGoals !== null && d.awayGoals !== null ? `${d.homeGoals}–${d.awayGoals}` : "v" }, locale);
}
