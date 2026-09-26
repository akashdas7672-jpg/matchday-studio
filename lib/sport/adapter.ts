import type { Locale } from "../i18n";
import type { Match, Player } from "../ledger/schema";
import type { MatchDraft, ReadContext, ReadResult } from "../season/draft";
import type { CaptionContext } from "./football/captions";
import type { InventoryItem } from "./sponsorship";
import type { Outcome, Sport } from "./types";

/**
 * What every sport provides. The pack, the season screens and the readers
 * only talk to adapters, so a new sport is a new adapter (see types.ts).
 */

export interface SeasonContext {
  players: Player[];
  /** False for a junior team without consent: no names, no individual stats. */
  individuals: boolean;
  locale: Locale;
}

export interface SeasonNumber {
  label: string;
  value: string;
}

export interface Leader {
  /** e.g. "TOP SCORER" */
  title: string;
  name: string;
  value: number;
  /** e.g. "GOALS" */
  unit: string;
  detail: string;
  /** File name part: "top-scorer". */
  slug: string;
  /** The caption for its card, from the catalog. */
  caption: string;
}

export interface MilestoneLine {
  date: string;
  matchId: string;
  text: string;
}

export interface SeasonView {
  numbers: SeasonNumber[];
  form: Outcome[];
  leaders: Leader[];
  milestones: MilestoneLine[];
  recordCaption: string;
  /** Per-player stats for players/stats.csv and the summary. */
  playerTable: { columns: string[]; rows: string[][] };
}

export interface SportAdapter {
  sport: Sport;
  readSentence(text: string, ctx: ReadContext): MatchDraft | string;
  readPaste(text: string, ctx: ReadContext): ReadResult;
  outcome(m: Match): Outcome;
  /** Counts in a record (a played or awarded result). */
  counts(m: Match): boolean;
  /** Has a result graphic: a match that was played to a result. */
  hasResultGraphic(m: Match): boolean;
  /** "2–1" (home first). */
  scoreText(m: Match): string;
  /** The match in one line for a card: "Riverside Athletic 2–1 Harbourside Rovers". */
  matchLine(m: Match, locale: Locale): string;
  season(matches: Match[], ctx: SeasonContext): SeasonView;
  resultCaption(m: Match, ctx: CaptionContext): string;
  potmLine(m: Match, name: string, locale: Locale): string;
  /** Every number the match's data holds, as text: what a graphic of it may show. */
  numbersIn(m: Match): string[];
  inventory: InventoryItem[];
}
