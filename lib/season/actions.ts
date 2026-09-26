import { addOrganisation, systemClock, type Clock, type Result } from "../ledger/actions";
import { newId } from "../ledger/ids";
import { CompetitionSchema, MatchSchema, OrganisationSchema, PlayerSchema, type Competition, type Ledger, type Match, type Organisation, type Player } from "../ledger/schema";
import { seasonLabel } from "../sport/calendar";
import type { Sport } from "../sport/types";
import { normaliseName, type MatchDraft } from "./draft";

/**
 * Pure changes to the season's teams and results, returning a new season or
 * a plain-English reason. The review step lives here: a draft becomes a
 * result only when a named person confirms it, and never with anything
 * still missing.
 */

const idAt = (kind: Parameters<typeof newId>[0], clock: Clock) => newId(kind, Date.parse(clock.now()), clock.random);

export function addTeam(l: Ledger, input: { clubId: string; name: string; sport: Sport; youth?: boolean; ageGroup?: string | null }, clock: Clock = systemClock): Result<Organisation> {
  const club = l.organisations.find((o) => o.id === input.clubId && o.kind === "club");
  if (!club) return { ok: false, error: "Add the club first." };
  if (l.organisations.some((o) => o.kind === "team" && o.parentId === club.id && normaliseName(o.name) === normaliseName(input.name))) return { ok: false, error: `${club.name} already has a team called ${input.name}.` };
  return addOrganisation(l, { kind: "team", name: input.name.trim(), parentId: club.id, sport: input.sport, youth: input.youth ?? false, ageGroup: input.ageGroup ?? null }, clock);
}

export type TeamSettings = Partial<Pick<Organisation, "youth" | "ageGroup" | "consent" | "weeklyDay" | "aliases">>;

export function updateTeam(l: Ledger, teamId: string, patch: TeamSettings): Result<Organisation> {
  const team = l.organisations.find((o) => o.id === teamId && o.kind === "team");
  if (!team) return { ok: false, error: "That team isn't in the season." };
  const parsed = OrganisationSchema.safeParse({ ...team, ...patch });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That setting can't be saved." };
  return { ok: true, ledger: { ...l, organisations: l.organisations.map((o) => (o.id === teamId ? parsed.data : o)) }, value: parsed.data };
}

export function updateClub(l: Ledger, clubId: string, patch: Partial<Pick<Organisation, "customer" | "colours" | "aliases">>): Result<Organisation> {
  const club = l.organisations.find((o) => o.id === clubId && o.kind === "club");
  if (!club) return { ok: false, error: "That club isn't in the season." };
  const parsed = OrganisationSchema.safeParse({ ...club, ...patch });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That setting can't be saved." };
  return { ok: true, ledger: { ...l, organisations: l.organisations.map((o) => (o.id === clubId ? parsed.data : o)) }, value: parsed.data };
}

export function selectTeam(l: Ledger, teamId: string): Ledger {
  const team = l.organisations.find((o) => o.id === teamId && o.kind === "team");
  if (!team) return l;
  return { ...l, settings: { ...l.settings, teamId, clubId: team.parentId } };
}

/** A competition for a team's sport and season, found by name or added. */
export function ensureCompetition(l: Ledger, input: { sport: Sport; name: string; kind: Competition["kind"]; season: string; leagueId: string | null; youth?: boolean }, clock: Clock = systemClock): Result<Competition> {
  const found = l.competitions.find((c) => c.sport === input.sport && c.season === input.season && normaliseName(c.name) === normaliseName(input.name));
  if (found) return { ok: true, ledger: l, value: found };
  const parsed = CompetitionSchema.safeParse({ id: idAt("competition", clock), sport: input.sport, name: input.name.trim(), kind: input.kind, season: input.season, leagueId: input.leagueId, points: defaultPoints(input.sport), youth: input.youth ?? false, teams: [], complete: null });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That competition can't be added." };
  return { ok: true, ledger: { ...l, competitions: [...l.competitions, parsed.data] }, value: parsed.data };
}

/**
 * Default points. Football: the FA Standard Code of Rules, Rule 22(A), 3 for
 * a win and 1 for a draw. Cricket: the Kent Cricket League 2026 playing
 * conditions (win 18, tie 10 each, abandoned 9 each, incomplete 6 each,
 * forfeiting side 0); every league differs, so it's set per competition.
 */
export function defaultPoints(sport: Sport): Competition["points"] {
  switch (sport) {
    case "football":
      return { win: 3, draw: 1, loss: 0 };
    case "cricket":
      return { win: 18, tie: 10, draw: 0, noResult: 6, abandoned: 9, loss: 0, concededWin: 18, concededLoss: 0 };
  }
}

/** A league secretary confirmed every result in the competition is here: tables may now be worked out. */
export function markComplete(l: Ledger, competitionId: string, teams: string[], by: string, clock: Clock = systemClock): Result<Competition> {
  if (!by.trim()) return { ok: false, error: "Add your name: a table rests on someone confirming every result is here." };
  const c = l.competitions.find((x) => x.id === competitionId);
  if (!c) return { ok: false, error: "That competition isn't in the season." };
  const next = { ...c, teams, complete: { by: by.trim(), at: clock.now() } };
  return { ok: true, ledger: { ...l, competitions: l.competitions.map((x) => (x.id === c.id ? next : x)) }, value: next };
}

export interface ConfirmOptions {
  teamId: string;
  competitionId: string | null;
  reviewer: string;
  /** Drafts of matches between two other clubs (a league file) are kept for tables, under no team. */
  keepOtherClubs?: boolean;
}

export interface Confirmed {
  added: Match[];
  duplicates: MatchDraft[];
  otherClubs: number;
}

/**
 * The review step. A named person confirms the drafts; anything still
 * missing (no date, no score, not clear which side we were) must be fixed
 * first. The same match twice (same team, date and opponent) is skipped.
 */
export function confirmDrafts(l: Ledger, drafts: MatchDraft[], opts: ConfirmOptions, clock: Clock = systemClock): Result<Confirmed> {
  const by = opts.reviewer.trim();
  if (!by) return { ok: false, error: "Add your name: every result is confirmed by a named person." };
  const team = l.organisations.find((o) => o.id === opts.teamId && o.kind === "team");
  if (!team || !team.sport) return { ok: false, error: "Choose the team these results belong to." };
  const stuck = drafts.find((d) => d.flags.some((f) => f.level === "missing") && (d.ourSide !== null || !opts.keepOtherClubs));
  if (stuck) return { ok: false, error: `${stuck.date ?? "A result"} ${stuck.home} v ${stuck.away}: ${stuck.flags.find((f) => f.level === "missing")!.message} Fix it or leave it out.` };
  const added: Match[] = [];
  const duplicates: MatchDraft[] = [];
  let otherClubs = 0;
  const at = clock.now();
  const same = (m: { teamId: string | null; date: string; home: string; away: string }, d: MatchDraft) => m.date === d.date && normaliseName(m.home) === normaliseName(d.home) && normaliseName(m.away) === normaliseName(d.away);
  for (const d of drafts) {
    if (d.sport !== team.sport) return { ok: false, error: `${d.home} v ${d.away} is a ${d.sport} result, and ${team.name} plays ${team.sport}.` };
    const ours = d.ourSide !== null;
    if (!ours && !opts.keepOtherClubs) continue;
    if ([...l.matches, ...added].some((m) => same(m, d))) {
      duplicates.push(d);
      continue;
    }
    const parsed = MatchSchema.safeParse({
      id: idAt("match", clock),
      teamId: ours ? team.id : null,
      competitionId: opts.competitionId,
      date: d.date,
      home: d.home,
      away: d.away,
      ourSide: d.ourSide,
      venue: d.venue,
      playerOfMatch: d.playerOfMatch,
      source: { ...d.source, importedAt: at },
      flags: d.flags,
      reviewed: { by, at },
      createdAt: at,
      ...(d.sport === "football" ? { sport: "football", football: d.football } : { sport: "cricket", cricket: d.cricket }),
    });
    if (!parsed.success) return { ok: false, error: `${d.date ?? "A result"} ${d.home} v ${d.away}: ${parsed.error.issues[0]?.message ?? "doesn't add up"}.` };
    added.push(parsed.data);
    if (!ours) otherClubs++;
  }
  return { ok: true, ledger: { ...l, matches: [...l.matches, ...added] }, value: { added, duplicates, otherClubs } };
}

/** Edit a confirmed result; it is confirmed again by whoever edits it. */
export function updateMatch(l: Ledger, matchId: string, patch: Partial<Pick<Match, "date" | "venue" | "playerOfMatch" | "competitionId">> & { football?: Extract<Match, { sport: "football" }>["football"]; cricket?: Extract<Match, { sport: "cricket" }>["cricket"] }, reviewer: string, clock: Clock = systemClock): Result<Match> {
  const m = l.matches.find((x) => x.id === matchId);
  if (!m) return { ok: false, error: "That result isn't in the season." };
  if (!reviewer.trim()) return { ok: false, error: "Add your name to confirm the change." };
  const parsed = MatchSchema.safeParse({ ...m, ...patch, reviewed: { by: reviewer.trim(), at: clock.now() } });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That change doesn't add up." };
  return { ok: true, ledger: { ...l, matches: l.matches.map((x) => (x.id === matchId ? parsed.data : x)) }, value: parsed.data };
}

export function deleteMatch(l: Ledger, matchId: string): Ledger {
  return { ...l, matches: l.matches.filter((m) => m.id !== matchId) };
}

export function upsertPlayer(l: Ledger, input: Omit<Player, "id" | "aliases" | "externalId"> & Partial<Pick<Player, "aliases" | "externalId">>, clock: Clock = systemClock): Result<Player> {
  const existing = l.players.find((p) => p.teamId === input.teamId && normaliseName(p.name) === normaliseName(input.name));
  const parsed = PlayerSchema.safeParse({ ...existing, ...input, id: existing?.id ?? idAt("player", clock) });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That player can't be saved." };
  const players = existing ? l.players.map((p) => (p.id === existing.id ? parsed.data : p)) : [...l.players, parsed.data];
  return { ok: true, ledger: { ...l, players }, value: parsed.data };
}

/** The season label a team is in on a date. */
export function teamSeason(team: Organisation, date: string): string {
  return seasonLabel(team.sport ?? "football", date);
}
