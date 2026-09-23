import type { Brief } from "./schemas";
import { parseIsoDate } from "./dates";

export type ResultKind = "win" | "draw" | "loss";

export function resultKind(clubScore: number, opponentScore: number): ResultKind {
  if (clubScore > opponentScore) return "win";
  if (clubScore < opponentScore) return "loss";
  return "draw";
}

export const RESULT_WORD: Record<ResultKind, string> = {
  win: "WIN",
  draw: "DRAW",
  loss: "DEFEAT",
};

/** "2-1" — always club first, using a plain hyphen so it survives copy/paste. */
export function scoreline(brief: Pick<Brief, "clubScore" | "opponentScore">): string {
  return `${brief.clubScore}-${brief.opponentScore}`;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function parseIso(iso: string): Date | null {
  return parseIsoDate(iso);
}

/** Deterministic, timezone-safe long date: "Saturday 5 September 2026". */
export function longDate(iso: string): string {
  const d = parseIso(iso);
  if (!d) return iso;
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "SAT 5 SEP 2026" for graphics. Fixed tables, so identical on every machine. */
export function shortDate(iso: string): string {
  const d = parseIso(iso);
  if (!d) return iso;
  return `${WEEKDAYS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`.toUpperCase();
}

/** "15:00" -> "3pm", "15:30" -> "3.30pm". Empty stays empty. */
export function friendlyTime(hhmm: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return "";
  const h24 = Number(m[1]);
  const mins = m[2];
  const suffix = h24 >= 12 ? "pm" : "am";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return mins === "00" ? `${h12}${suffix}` : `${h12}.${mins}${suffix}`;
}

/** "Riverside Athletic" -> "#RiversideAthletic" */
export function hashtagFor(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9 ]/g, " ");
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  return "#" + words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
}

export function fixtureLine(brief: Brief): string {
  const nf = brief.nextFixture;
  const vs = nf.homeAway === "home" ? "v" : "at";
  const when = [longDate(nf.date), friendlyTime(nf.time)].filter(Boolean).join(", ");
  return `${brief.clubName} ${vs} ${nf.opponent}, ${when}, ${nf.venue}`;
}

/** Slug for filenames: "Riverside Athletic" -> "riverside-athletic". */
export function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "club"
  );
}

/**
 * Sponsor line for graphics and captions. The required wording is always
 * verbatim; if it does not already contain the approved name, the name is
 * appended so both appear exactly as entered.
 */
export function sponsorLine(brief: Pick<Brief, "sponsorName" | "sponsorWording">): string {
  const name = brief.sponsorName.trim();
  const wording = brief.sponsorWording.trim();
  if (!name && !wording) return "";
  if (wording && name && !wording.includes(name)) return `${wording} · ${name}`;
  return wording || `Supported by ${name}`;
}
