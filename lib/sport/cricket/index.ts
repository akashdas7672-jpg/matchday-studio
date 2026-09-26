import { t, type Locale } from "../../i18n";
import type { CricketMatch, Match } from "../../ledger/schema";
import { dateWords, listWords } from "../../season/words";
import type { Leader, MilestoneLine, SeasonView, SportAdapter } from "../adapter";
import { INVENTORY } from "../sponsorship";
import { bowlFigures, cricketPotmLine, cricketResultCaption, totalWords } from "./captions";
import { cricketOutcome, inningsTotal } from "./model";
import { readCricketPaste, readCricketSentence } from "./read";
import { cricketSeason, type CricketMilestone } from "./stats";

const cr = (m: Match) => m as CricketMatch;
/** Scorebook style: two decimal places. */
export const fixed2 = (n: number) => n.toFixed(2);

function milestoneText(x: CricketMilestone, L: Locale): string {
  const date = dateWords(x.date, L);
  switch (x.kind) {
    case "fifty":
    case "hundred":
      return t(x.kind === "fifty" ? "milestone.cricket.fifty" : "milestone.cricket.hundred", { name: x.name, score: x.notOut ? t("cricket.score.notOut", { runs: x.runs }, L) : String(x.runs), opponent: x.opponent, date }, L);
    case "five_for":
      return t("milestone.cricket.fiveFor", { name: x.name, figures: bowlFigures(x, L), opponent: x.opponent, date }, L);
    case "hat_trick":
      return t("milestone.cricket.hatTrick", { name: x.name, opponent: x.opponent, date }, L);
  }
}

export const cricketAdapter: SportAdapter = {
  sport: "cricket",
  readSentence: (text, ctx) => readCricketSentence(text, ctx),
  readPaste: (text, ctx) => readCricketPaste(text, ctx),
  outcome: (m) => (m.ourSide ? cricketOutcome(cr(m).cricket, m.ourSide) : "no_result"),
  // Every confirmed cricket result is in the record: a washout and a no result are results in the league too.
  counts: () => true,
  // A graphic needs something played to show: totals from both sides, or at least one (a no result mid-innings).
  hasResultGraphic: (m) => {
    const d = cr(m).cricket;
    return d.result !== "abandoned" && d.result !== "conceded" && d.innings.some((i) => i.runs !== null);
  },
  scoreText: (m) => {
    const d = cr(m).cricket;
    const of = (side: "home" | "away") => d.innings.filter((i) => i.side === side && i.runs !== null).map(inningsTotal).join(" & ");
    const h = of("home");
    const a = of("away");
    return h || a ? `${h || "–"} v ${a || "–"}` : "";
  },
  matchLine: (m, locale) => {
    const parts = cr(m).cricket.innings.filter((i) => i.runs !== null).map((i) => t("cricket.caption.total", { team: i.side === "home" ? m.home : m.away, total: totalWords(i, locale) }, locale));
    return parts.length === 2 ? t("cricket.match.line", { first: parts[0], second: parts[1] }, locale) : t("potm.line.match", { home: m.home, away: m.away, score: "v" }, locale);
  },
  resultCaption: (m, ctx) => cricketResultCaption(cr(m), ctx),
  potmLine: (m, name, locale) => cricketPotmLine(cr(m), name, locale),
  numbersIn: (m) => {
    const d = cr(m).cricket;
    const ns = new Set<string>();
    const add = (v: number | string | null | undefined) => {
      if (v === null || v === undefined) return;
      for (const part of String(v).match(/\d+/g) ?? []) ns.add(String(Number(part)));
    };
    for (const i of d.innings) [i.runs, i.wickets, i.overs].forEach(add);
    [d.margin, d.oversLimit].forEach(add);
    for (const b of d.batting) [b.runs, b.balls, b.fours, b.sixes].forEach(add);
    for (const b of d.bowling) [b.overs, b.maidens, b.runs, b.wickets].forEach(add);
    return [...ns];
  },
  season: (matches, ctx): SeasonView => {
    const s = cricketSeason(matches.filter((m): m is CricketMatch => m.sport === "cricket"));
    const r = s.record;
    const L = ctx.locale;
    const numbers = [
      { label: t("graphic.matches", {}, L), value: String(r.matches) },
      { label: t("graphic.won", {}, L), value: String(r.won) },
      { label: t("graphic.lost", {}, L), value: String(r.lost) },
      { label: t("graphic.tied", {}, L), value: String(r.tied) },
      ...(r.drawn ? [{ label: t("graphic.drawn", {}, L), value: String(r.drawn) }] : []),
      { label: t("graphic.noResult", {}, L), value: String(r.noResult) },
      { label: t("graphic.abandoned", {}, L), value: String(r.abandoned) },
    ];
    const first = s.matches[0];
    const team = first ? (first.ourSide === "home" ? first.home : first.away) : "";
    const bat = s.batting[0];
    const bowl = s.bowling.find((b) => b.wickets > 0);
    const leaders: Leader[] = [];
    if (ctx.individuals && bat && bat.runs > 0) {
      const highest = bat.highestNotOut ? t("cricket.score.notOut", { runs: bat.highest }, L) : String(bat.highest);
      leaders.push({
        title: t("graphic.topRunScorer", {}, L),
        name: bat.name,
        value: bat.runs,
        unit: t("graphic.runs", { count: bat.runs }, L),
        detail: [t("leader.cricket.innings", { count: bat.innings }, L), bat.average === null ? t("leader.cricket.neverOut", {}, L) : t("leader.cricket.average", { average: fixed2(bat.average) }, L), t("leader.cricket.highest", { score: highest }, L)].join(" · "),
        slug: "top-run-scorer",
        caption: t("cricket.season.topRunScorer", { name: bat.name, count: bat.runs }, L),
      });
    }
    if (ctx.individuals && bowl) {
      leaders.push({
        title: t("graphic.topWicketTaker", {}, L),
        name: bowl.name,
        value: bowl.wickets,
        unit: t("graphic.wickets", { count: bowl.wickets }, L),
        detail: [t("leader.cricket.overs", { overs: bowl.overs }, L), ...(bowl.economy !== null ? [t("leader.cricket.economy", { economy: fixed2(bowl.economy) }, L)] : []), ...(bowl.best ? [t("leader.cricket.best", { figures: bowlFigures(bowl.best, L) }, L)] : [])].join(" · "),
        slug: "top-wicket-taker",
        caption: t("cricket.season.topWicketTaker", { name: bowl.name, count: bowl.wickets }, L),
      });
    }
    const milestones: MilestoneLine[] = ctx.individuals ? s.milestones.map((x) => ({ date: x.date, matchId: x.matchId, text: milestoneText(x, L) })) : [];
    const wins = s.streaks.longestWins;
    const unbeaten = s.streaks.longestUnbeaten;
    if (wins) milestones.push({ date: wins.to, matchId: "", text: t("milestone.streak.wins", { count: wins.count, from: dateWords(wins.from, L, "short"), to: dateWords(wins.to, L, "short") }, L) });
    if (unbeaten && (!wins || unbeaten.count > wins.count)) milestones.push({ date: unbeaten.to, matchId: "", text: t("milestone.streak.unbeaten", { count: unbeaten.count, from: dateWords(unbeaten.from, L, "short"), to: dateWords(unbeaten.to, L, "short") }, L) });

    const also = [
      r.tied ? t("cricket.season.tied", { count: r.tied }, L) : "",
      r.drawn ? t("cricket.season.drawn", { count: r.drawn }, L) : "",
      r.noResult ? t("cricket.season.noResult", { count: r.noResult }, L) : "",
      r.abandoned ? t("cricket.season.abandoned", { count: r.abandoned }, L) : "",
    ].filter(Boolean);
    const recordCaption = [
      t("cricket.season.caption", { team, matches: r.matches, won: r.won, lost: r.lost }, L),
      also.length ? t("cricket.season.also", { list: listWords(also, L) }, L) : "",
      ...leaders.map((x) => x.caption),
    ]
      .filter(Boolean)
      .join(" ");

    const bowlBy = new Map(s.bowling.map((b) => [b.name, b]));
    const names = [...new Set([...s.batting.map((b) => b.name), ...s.bowling.map((b) => b.name)])];
    const batBy = new Map(s.batting.map((b) => [b.name, b]));
    const cell = (v: number | null | undefined, f: (n: number) => string = String) => (v === null || v === undefined ? "" : f(v));
    const playerTable = ctx.individuals
      ? {
          columns: ["player", "innings", "not_outs", "runs", "highest", "average", "strike_rate", "fifties", "hundreds", "fours", "sixes", "overs", "maidens", "runs_conceded", "wickets", "bowling_average", "economy", "best", "five_fors", "hat_tricks"],
          rows: names.map((n) => {
            const b = batBy.get(n);
            const w = bowlBy.get(n);
            return [
              n,
              cell(b?.innings),
              cell(b?.notOuts),
              cell(b?.runs),
              b ? `${b.highest}${b.highestNotOut ? "*" : ""}` : "",
              cell(b?.average, fixed2),
              cell(b?.strikeRate, fixed2),
              cell(b?.fifties),
              cell(b?.hundreds),
              cell(b?.fours),
              cell(b?.sixes),
              w ? w.overs : "",
              cell(w?.maidens),
              cell(w?.runs),
              cell(w?.wickets),
              cell(w?.average, fixed2),
              cell(w?.economy, fixed2),
              w?.best ? `${w.best.wickets}-${w.best.runs}` : "",
              cell(w?.fiveFors),
              cell(w?.hatTricks),
            ];
          }),
        }
      : { columns: [], rows: [] };
    return { numbers, form: s.form, leaders, milestones: milestones.sort((a, b) => a.date.localeCompare(b.date)), recordCaption, playerTable };
  },
  inventory: INVENTORY.cricket,
};
