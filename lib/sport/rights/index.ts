import { z } from "zod";
import type { Sport } from "../types";
import cricket from "./cricket.json";
import football from "./football.json";
import global from "./global.json";

/**
 * The rights rulebook: one file per sport plus rules for every sport. The
 * engine checks every word it is about to put on a graphic, in a caption or
 * in a pack against the blocked marks, and refuses anything that matches.
 * Marks (logos) are only drawn where a rule allows it. See the JSON files
 * for the rules in words.
 */

const RulesFile = z.object({
  scope: z.string(),
  rules: z.array(z.object({ id: z.string(), text: z.string() })),
  blocked: z.array(z.object({ term: z.string().min(1), owner: z.string() })),
  /** Age groups whose results may not be published at all. */
  noResultsAgeGroups: z.array(z.string()).default([]),
  /** Professional clubs: using their results without them as the customer is a fan-made demo. */
  professionalClubs: z.array(z.object({ name: z.string().min(1), official: z.string().min(1) })).default([]),
});
type RulesFile = z.infer<typeof RulesFile>;

const GLOBAL = RulesFile.parse(global);
const BY_SPORT: Record<Sport, RulesFile> = { football: RulesFile.parse(football), cricket: RulesFile.parse(cricket) };

export function rulesFor(sport: Sport): Array<{ id: string; text: string }> {
  return [...GLOBAL.rules, ...BY_SPORT[sport].rules];
}

export function blockedTerms(sport?: Sport): Array<{ term: string; owner: string }> {
  return [...GLOBAL.blocked, ...(sport ? BY_SPORT[sport].blocked : Object.values(BY_SPORT).flatMap((f) => f.blocked))];
}

export interface RightsHit {
  term: string;
  owner: string;
  /** The text it was found in, for the message. */
  text: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Blocked marks in a piece of text: whole words, any case, any spacing or hyphen between words. */
export function checkText(text: string, sport?: Sport): RightsHit[] {
  const hits: RightsHit[] = [];
  for (const b of blockedTerms(sport)) {
    const pattern = b.term.split(/[\s-]+/).map(escape).join("[\\s\\-]*");
    if (new RegExp(`(^|[^\\p{L}\\p{N}])${pattern}($|[^\\p{L}\\p{N}])`, "iu").test(text)) hits.push({ term: b.term, owner: b.owner, text });
  }
  return hits;
}

export function checkTexts(texts: string[], sport?: Sport): RightsHit[] {
  return texts.flatMap((t) => checkText(t, sport));
}

export function hitMessage(h: RightsHit): string {
  return `Blocked by the rights rules: “${h.term}” is a ${h.owner} mark, and it can't appear in any graphic, caption or pack (found in “${h.text.slice(0, 80)}”).`;
}

/* ---------------- Fan-made demos ---------------- */

/** The line shown in the app and on every export while a fan-made demo is loaded. */
export function fanMadeNotice(affiliate: string): string {
  return `Fan-made demo — sponsors and figures are fictional; not affiliated with ${affiliate.trim()}`;
}

const clubKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(a?fc|cf)\b/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** A professional club in the rulebook (for football: the clubs a fan-made demo is likely to use). */
export function professionalClub(name: string): { name: string; official: string } | null {
  const k = clubKey(name);
  if (!k) return null;
  for (const f of Object.values(BY_SPORT)) for (const c of f.professionalClubs) if (clubKey(c.name) === k || clubKey(c.official) === k) return c;
  return null;
}

/** Text that says it's fan-made ("Fan-made demo; not affiliated with Arsenal FC."): the notice, naming who it isn't affiliated with. */
export function noticeFromText(text: string): string | null {
  if (!/\bfan[- ]made\b/i.test(text)) return null;
  const who = /\bnot affiliated with\s+([^.;\n]{2,80})/i.exec(text)?.[1]?.trim();
  return who ? fanMadeNotice(who) : null;
}

export type MarkKind = "club" | "league" | "governing-body" | "sponsor";

/**
 * Can a mark (a logo) be drawn? A sponsor's logo comes with its deal; a
 * club's own crest only when the club is the customer; league and
 * governing-body marks only with written permission on record (none is
 * recorded yet, so never).
 */
export function canUseMark(kind: MarkKind, ctx: { clubIsCustomer?: boolean; writtenPermission?: { by: string; date: string } | null }): boolean {
  if (kind === "sponsor") return true;
  if (kind === "club") return Boolean(ctx.clubIsCustomer);
  return Boolean(ctx.writtenPermission);
}

/** Team-level publishing rules: individuals (junior consent) and results (FA U7–U11). */
export interface Visibility {
  /** Player names, individual stats, player of the match. */
  individuals: boolean;
  photos: boolean;
  /** Results, scores and tables at all. */
  results: boolean;
  reason: string | null;
}

export function visibilityFor(team: { sport: Sport | null; youth: boolean; ageGroup: string | null; consent: { photos: boolean; individualStats: boolean } | null; name: string }): Visibility {
  const sport = team.sport ?? "football";
  const age = team.ageGroup?.toUpperCase() ?? null;
  if (age && BY_SPORT[sport].noResultsAgeGroups.includes(age)) {
    return { individuals: false, photos: false, results: false, reason: `${team.name} is an ${age} side: its results, scores and tables can't be published (${sport === "football" ? "FA Youth Standard Code of Rules, Rule 21(D)" : "competition rules"}).` };
  }
  if (!team.youth) return { individuals: true, photos: true, results: true, reason: null };
  const individuals = Boolean(team.consent?.individualStats);
  const photos = Boolean(team.consent?.photos);
  return { individuals, photos, results: true, reason: individuals && photos ? null : `${team.name} is a junior team${team.consent ? "" : " and the club hasn't confirmed consent"}: ${[!individuals && "player names and individual stats", !photos && "player photos"].filter(Boolean).join(" and ")} stay hidden.` };
}
