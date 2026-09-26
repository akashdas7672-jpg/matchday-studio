import { t } from "../../i18n";
import type { FootballMatch, Match } from "../../ledger/schema";
import { dateWords, ordinal } from "../../season/words";
import type { SeasonView, SportAdapter } from "../adapter";
import { INVENTORY } from "../sponsorship";
import { footballPotmLine, footballResultCaption } from "./captions";
import { footballCounts, footballOutcome } from "./model";
import { readFootballPaste, readFootballSentence } from "./read";
import { footballSeason } from "./stats";

const fb = (m: Match) => m as FootballMatch;

export const footballAdapter: SportAdapter = {
  sport: "football",
  readSentence: (text, ctx) => readFootballSentence(text, ctx),
  readPaste: (text, ctx) => readFootballPaste(text, ctx),
  outcome: (m) => (m.ourSide ? footballOutcome(fb(m).football, m.ourSide) : "draw"),
  counts: (m) => footballCounts(fb(m).football),
  hasResultGraphic: (m) => fb(m).football.status === "played",
  scoreText: (m) => {
    const d = fb(m).football;
    return d.homeGoals !== null && d.awayGoals !== null ? `${d.homeGoals}–${d.awayGoals}` : "";
  },
  matchLine: (m, locale) => {
    const d = fb(m).football;
    return t("potm.line.match", { home: m.home, away: m.away, score: d.homeGoals !== null && d.awayGoals !== null ? `${d.homeGoals}–${d.awayGoals}` : "v" }, locale);
  },
  resultCaption: (m, ctx) => footballResultCaption(fb(m), ctx),
  potmLine: (m, name, locale) => footballPotmLine(fb(m), name, locale),
  numbersIn: (m) => {
    const d = fb(m).football;
    const ns = new Set<string>();
    for (const v of [d.homeGoals, d.awayGoals]) if (v !== null) ns.add(String(v));
    const per = new Map<string, number>();
    for (const g of d.goals) {
      if (g.minute !== null) ns.add(String(g.minute));
      if (g.scorer) per.set(`${g.side}:${g.scorer}`, (per.get(`${g.side}:${g.scorer}`) ?? 0) + 1);
    }
    for (const n of per.values()) ns.add(String(n));
    ns.add(String(d.goals.filter((g) => g.side === m.ourSide).length));
    return [...ns];
  },
  season: (matches, ctx): SeasonView => {
    const s = footballSeason(matches.filter((m): m is FootballMatch => m.sport === "football"), ctx.players);
    const r = s.record;
    const L = ctx.locale;
    const numbers = [
      { label: t("graphic.played", {}, L), value: String(r.played) },
      { label: t("graphic.won", {}, L), value: String(r.won) },
      { label: t("graphic.drawn", {}, L), value: String(r.drawn) },
      { label: t("graphic.lost", {}, L), value: String(r.lost) },
      { label: t("graphic.goalsFor", {}, L), value: String(r.goalsFor) },
      { label: t("graphic.goalsAgainst", {}, L), value: String(r.goalsAgainst) },
      { label: t("graphic.cleanSheets", {}, L), value: String(r.cleanSheets) },
    ];
    const team = s.matches[0] ? (s.matches[0].ourSide === "home" ? s.matches[0].home : s.matches[0].away) : "";
    const top = s.scorers[0];
    const leaders =
      ctx.individuals && top
        ? [
            {
              title: t("graphic.topScorer", {}, L),
              name: top.name,
              value: top.goals,
              unit: t("graphic.goals", { count: top.goals }, L),
              detail: [t("leader.football.matches", { count: top.matches }, L), top.penalties ? t("leader.football.penalties", { count: top.penalties }, L) : ""].filter(Boolean).join(" · "),
              slug: "top-scorer",
              caption: t("football.season.topScorer", { name: top.name, count: top.goals }, L),
            },
          ]
        : [];
    const milestones = ctx.individuals
      ? s.milestones.map((x) => ({
          date: x.date,
          matchId: x.matchId,
          text:
            x.kind === "hat_trick"
              ? t("milestone.football.hatTrick", { name: x.name, opponent: x.opponent, date: dateWords(x.date, L) }, L)
              : x.kind === "goal_number"
                ? t("milestone.football.goalNumber", { name: x.name, ordinal: ordinal(x.number, L), opponent: x.opponent, date: dateWords(x.date, L) }, L)
                : t("milestone.football.firstForClub", { name: x.name, opponent: x.opponent, date: dateWords(x.date, L) }, L),
        }))
      : [];
    const streak = s.streaks.longestUnbeaten;
    if (streak) milestones.push({ date: streak.to, matchId: "", text: t("milestone.streak.unbeaten", { count: streak.count, from: dateWords(streak.from, L, "short"), to: dateWords(streak.to, L, "short") }, L) });
    const recordCaption = t("football.season.caption", { team, played: r.played, won: r.won, drawn: r.drawn, lost: r.lost, goalsFor: r.goalsFor, goalsAgainst: r.goalsAgainst }, L) + (ctx.individuals && top ? ` ${t("football.season.topScorer", { name: top.name, count: top.goals }, L)}` : "");
    const assists = new Map(s.assists.map((a) => [a.name, a.assists]));
    const playerTable = ctx.individuals
      ? { columns: ["player", "goals", "penalties", "matches_scored_in", "assists"], rows: s.scorers.map((p) => [p.name, String(p.goals), String(p.penalties), String(p.matches), String(assists.get(p.name) ?? 0)]).concat(s.assists.filter((a) => !s.scorers.some((p) => p.name === a.name)).map((a) => [a.name, "0", "0", "0", String(a.assists)])) }
      : { columns: [], rows: [] };
    return { numbers, form: s.form, leaders, milestones: milestones.sort((a, b) => a.date.localeCompare(b.date)), recordCaption, playerTable };
  },
  inventory: INVENTORY.football,
};
