import { z } from "zod";
import type { Outcome, Side } from "../types";

/**
 * A cricket result as the scorebook records it. Totals are runs/wickets
 * (the UK and India convention: 187/6 is 187 runs for 6 wickets), overs
 * are written overs.balls with six-ball overs ("38.4"). Anything the
 * source doesn't give stays null and is flagged, never guessed.
 *
 * Result types (Laws of Cricket, Law 16, plus how leagues record the
 * rest): won by runs, won by wickets, tie, draw, no result (a limited-overs
 * match started but not finished), abandoned (no result without a ball,
 * e.g. a washout), conceded (one side conceded or refused to play). A
 * result reached with the DLS method keeps its runs/wickets margin and is
 * marked DLS.
 */

export const CRICKET_RESULTS = ["win", "tie", "draw", "no_result", "abandoned", "conceded"] as const;
export type CricketResultType = (typeof CRICKET_RESULTS)[number];

const side = z.enum(["home", "away"]);
const name = z.string().trim().min(1).max(80);
const count = (max: number) => z.number().int().min(0).max(max);
export const OVERS_RE = /^\d{1,3}(\.[0-5])?$/;
const overs = z.string().regex(OVERS_RE, "Overs are written like 38.4 (38 overs and 4 balls)");

export const InningsSchema = z.object({
  /** The side that batted. */
  side,
  runs: count(2000).nullable().default(null),
  wickets: count(10).nullable().default(null),
  overs: overs.nullable().default(null),
  declared: z.boolean().default(false),
});

export const BattingSchema = z.object({
  side,
  name,
  runs: count(1000).nullable().default(null),
  balls: count(1000).nullable().default(null),
  fours: count(200).nullable().default(null),
  sixes: count(200).nullable().default(null),
  notOut: z.boolean().default(false),
  howOut: z.string().trim().max(120).nullable().default(null),
});

export const BowlingSchema = z.object({
  /** The side the bowler played for (the fielding side). */
  side,
  name,
  overs: overs.nullable().default(null),
  maidens: count(200).nullable().default(null),
  runs: count(1000).nullable().default(null),
  wickets: count(10).nullable().default(null),
  hatTrick: z.boolean().default(false),
});

export const CricketDataSchema = z
  .object({
    result: z.enum(CRICKET_RESULTS),
    /** Who won (a win, or the side that didn't concede). */
    winner: side.nullable().default(null),
    marginType: z.enum(["runs", "wickets"]).nullable().default(null),
    margin: count(2000).nullable().default(null),
    dls: z.boolean().default(false),
    /** Overs per side, if a limited-overs match. */
    oversLimit: count(200).nullable().default(null),
    innings: z.array(InningsSchema).max(4).default([]),
    batting: z.array(BattingSchema).max(40).default([]),
    bowling: z.array(BowlingSchema).max(40).default([]),
  })
  .superRefine((d, ctx) => {
    const issue = (message: string, path: string) => ctx.addIssue({ code: "custom", message, path: [path] });
    if ((d.result === "win" || d.result === "conceded") && d.winner === null) issue("Say who won.", "winner");
    if (d.result !== "win" && d.result !== "conceded" && d.winner !== null) issue("Only a win or a conceded match has a winner.", "winner");
    if (d.result !== "win" && (d.marginType !== null || d.margin !== null)) issue("Only a win has a margin.", "margin");
    if ((d.marginType === null) !== (d.margin === null)) issue("A margin needs both a number and runs or wickets.", "margin");
    if (d.dls && d.result !== "win" && d.result !== "tie" && d.result !== "no_result") issue("DLS only applies to a win, a tie or no result.", "dls");
    if (d.result === "abandoned" && d.innings.some((i) => i.runs !== null)) issue("An abandoned match (no play) has no innings.", "innings");
  });

export type Innings = z.infer<typeof InningsSchema>;
export type Batting = z.infer<typeof BattingSchema>;
export type Bowling = z.infer<typeof BowlingSchema>;
export type CricketData = z.infer<typeof CricketDataSchema>;

/** "38.4" -> 232 balls. Null stays null. */
export function oversToBalls(o: string | null): number | null {
  if (o === null || !OVERS_RE.test(o)) return null;
  const [whole, part] = o.split(".");
  return Number(whole) * 6 + Number(part ?? 0);
}

/** 232 -> "38.4" */
export function ballsToOvers(balls: number): string {
  const rest = balls % 6;
  return rest ? `${Math.floor(balls / 6)}.${rest}` : String(Math.floor(balls / 6));
}

export function cricketOutcome(d: CricketData, ours: Side): Outcome {
  switch (d.result) {
    case "win":
    case "conceded":
      return d.winner === ours ? "win" : "loss";
    case "tie":
      return "tie";
    case "draw":
      return "draw";
    case "no_result":
      return "no_result";
    case "abandoned":
      return "abandoned";
  }
}

/** Totals like "187/6", "143 all out" or "212/4 dec". Unknown parts are shown as they are: missing. */
export function inningsTotal(i: Innings): string {
  if (i.runs === null) return "";
  if (i.wickets === 10) return `${i.runs} all out`;
  if (i.wickets === null) return String(i.runs);
  return `${i.runs}/${i.wickets}${i.declared ? " dec" : ""}`;
}
