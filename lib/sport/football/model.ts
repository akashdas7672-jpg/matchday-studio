import { z } from "zod";
import type { Outcome, Side } from "../types";

/**
 * A football result as the club recorded it. Scores are whole goals; goals
 * are listed with who scored when that is known (never invented). An own
 * goal is credited to the side it counted for and never to a player's
 * tally. Penalties and assists are kept when given.
 *
 * Result types:
 *  - played: a full match with a final score (win, draw or loss follows).
 *  - abandoned: stopped and not completed; any score at the time is kept
 *    for the record but counts for nothing unless the competition says so.
 *  - postponed: not played on the date; no score.
 *  - awarded: the result was awarded by the competition (a walkover when
 *    one side didn't turn up), with the awarded score if one was given.
 */

export const FOOTBALL_STATUSES = ["played", "abandoned", "postponed", "awarded"] as const;
export type FootballStatus = (typeof FOOTBALL_STATUSES)[number];

const side = z.enum(["home", "away"]);
const name = z.string().trim().min(1).max(80);
const goalsCount = z.number().int().min(0).max(99);

export const FootballGoalSchema = z.object({
  /** The side the goal counted for. */
  side,
  /** Who scored it; null when not known. For an own goal, the player who put it in (from the other side), if given. */
  scorer: name.nullable().default(null),
  ownGoal: z.boolean().default(false),
  penalty: z.boolean().default(false),
  minute: z.number().int().min(1).max(130).nullable().default(null),
  assist: name.nullable().default(null),
});

export const FootballDataSchema = z
  .object({
    status: z.enum(FOOTBALL_STATUSES),
    homeGoals: goalsCount.nullable().default(null),
    awayGoals: goalsCount.nullable().default(null),
    /** Awarded matches: who the result was awarded to. */
    awardedTo: side.nullable().default(null),
    /** Awarded because the other side didn't play (a walkover). */
    walkover: z.boolean().default(false),
    goals: z.array(FootballGoalSchema).max(60).default([]),
  })
  .superRefine((d, ctx) => {
    const issue = (message: string, path: string) => ctx.addIssue({ code: "custom", message, path: [path] });
    if (d.status === "played" && (d.homeGoals === null || d.awayGoals === null)) issue("A played match needs both scores.", "homeGoals");
    if (d.status === "postponed" && (d.homeGoals !== null || d.awayGoals !== null || d.goals.length)) issue("A postponed match has no score.", "homeGoals");
    if (d.status === "awarded" && d.awardedTo === null) issue("Say who the match was awarded to.", "awardedTo");
    if (d.status !== "awarded" && (d.awardedTo !== null || d.walkover)) issue("Only an awarded match has a side it was awarded to.", "awardedTo");
    for (const s of ["home", "away"] as const) {
      const listed = d.goals.filter((g) => g.side === s).length;
      const score = s === "home" ? d.homeGoals : d.awayGoals;
      if (score !== null && listed > score) issue(`More ${s} goals are listed than the ${s} score.`, "goals");
    }
  });

export type FootballGoal = z.infer<typeof FootballGoalSchema>;
export type FootballData = z.infer<typeof FootballDataSchema>;

/** Goals for and against, from our side. Null when the match has no counting score. */
export function footballScore(d: FootballData, ours: Side): { for: number; against: number } | null {
  if (d.homeGoals === null || d.awayGoals === null) return null;
  return ours === "home" ? { for: d.homeGoals, against: d.awayGoals } : { for: d.awayGoals, against: d.homeGoals };
}

export function footballOutcome(d: FootballData, ours: Side): Outcome {
  if (d.status === "postponed") return "postponed";
  if (d.status === "abandoned") return "abandoned";
  if (d.status === "awarded") return d.awardedTo === ours ? "win" : "loss";
  const s = footballScore(d, ours)!;
  return s.for > s.against ? "win" : s.for < s.against ? "loss" : "draw";
}

/** Does this match count in a record (played or awarded)? */
export function footballCounts(d: FootballData): boolean {
  return d.status === "played" || d.status === "awarded";
}
