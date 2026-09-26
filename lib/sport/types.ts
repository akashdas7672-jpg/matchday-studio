/**
 * Sports the season engine understands. A sport is set per team (a club can
 * run a football side and a cricket XI), never per match. Each sport is an
 * adapter (lib/sport/registry.ts): its own result model, reader, stats,
 * milestones, graphics, sponsorship inventory and rights rules. Adding a
 * sport (kabaddi is planned) means adding it here, writing its adapter and
 * rules file, and adding its data to the match schema's union.
 */

export const SPORTS = ["football", "cricket"] as const;
export type Sport = (typeof SPORTS)[number];

export const SPORT_NAMES: Record<Sport, string> = { football: "Football", cricket: "Cricket" };

export type Side = "home" | "away";
export const other = (s: Side): Side => (s === "home" ? "away" : "home");

/** How a match went for our side, across sports. Only "win", "draw", "loss" and "tie" are played results. */
export type Outcome = "win" | "draw" | "loss" | "tie" | "no_result" | "abandoned" | "postponed";

export const OUTCOME_LETTER: Record<Outcome, string> = { win: "W", draw: "D", loss: "L", tie: "T", no_result: "N", abandoned: "A", postponed: "P" };
