import type { PcDetail, PcSummary, PcTeam } from "./playCricket";

/**
 * The Play-Cricket connector: the requests, the throttle and the cache,
 * with no environment or file system of its own (lib/server/playCricket.ts
 * supplies those, server-side only). Tested against a mock Play-Cricket
 * server (tests/season/play-cricket.test.ts).
 *
 * The ECB doesn't onboard start-ups: each club's admin gets the club its
 * own API token and gives it to us. Tokens live in the server's
 * environment, one per club, and never reach the browser, a log, an error
 * message or the cache.
 *
 * Polite by design (the ECB reserves the right to limit use, and has
 * suspended heavy users): one request at a time, at least `minGapMs`
 * apart; the season's result summary is reused for `summaryTtlMs` unless a
 * refresh is asked for; a scorecard (match_detail) is fetched only when
 * Play-Cricket's last_updated for that match has changed, the documented
 * pattern. A 429 stops the run rather than retrying.
 */

export interface PcClub {
  /** Short key, e.g. "riverside" (from PLAY_CRICKET_CLUBS). */
  key: string;
  name: string;
  siteId: string;
  token: string;
}

export interface PcCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export interface ConnectorOptions {
  baseUrl: string;
  fetch: (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
  cache: PcCache;
  /** At least this long between requests. */
  minGapMs: number;
  /** Reuse a season's summary this long before asking again. */
  summaryTtlMs: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Where the connector says what it did (never with a token). */
  log?: (line: string) => void;
}

export type PcErrorCode = "UNAUTHORISED" | "NOT_FOUND" | "RATE_LIMITED" | "UPSTREAM" | "BAD_DATA";

export class PlayCricketError extends Error {
  constructor(
    readonly code: PcErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface SeasonFetch {
  summaries: PcSummary[];
  details: Record<string, PcDetail>;
  /** Requests made this time, and scorecards reused from the cache. */
  requests: number;
  fromCache: number;
  /** When the summary was fetched (it may be from the cache). */
  fetchedAt: string;
}

/** Hide a token in anything that might be shown: "api_token=abc" -> "api_token=REDACTED". */
export function redact(text: string, tokens: string[] = []): string {
  let out = text.replace(/(api_token=)[^&\s"']+/gi, "$1REDACTED");
  for (const t of tokens) if (t) out = out.split(t).join("REDACTED");
  return out;
}

const list = <T,>(v: unknown, key: string): T[] => {
  const arr = (v as Record<string, unknown> | null)?.[key];
  if (!Array.isArray(arr)) throw new PlayCricketError("BAD_DATA", `Play-Cricket's reply had no ${key} list.`, 502);
  return arr as T[];
};

export function createConnector(opts: ConnectorOptions) {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? (() => Date.now());
  const log = opts.log ?? (() => undefined);
  let last = -Infinity;
  let queue: Promise<unknown> = Promise.resolve();
  let count = 0;

  /** One GET, in turn, spaced out. The token goes in the query string (as documented) and nowhere else. */
  function get(club: PcClub, path: string, params: Record<string, string>): Promise<unknown> {
    const run = async () => {
      const wait = last + opts.minGapMs - now();
      if (wait > 0) await sleep(wait);
      last = now();
      count++;
      const qs = new URLSearchParams({ ...params, api_token: club.token });
      const url = `${opts.baseUrl.replace(/\/$/, "")}/${path}?${qs}`;
      log(`GET ${redact(url, [club.token])}`);
      let res: Awaited<ReturnType<ConnectorOptions["fetch"]>>;
      try {
        res = await opts.fetch(url, { headers: { accept: "application/json" } });
      } catch {
        throw new PlayCricketError("UPSTREAM", "Couldn't reach Play-Cricket. Try again later.", 502);
      }
      if (res.status === 401 || res.status === 403) throw new PlayCricketError("UNAUTHORISED", `Play-Cricket refused ${club.name}'s token. The club's admin can check it with the ECB help desk.`, 401);
      if (res.status === 404) throw new PlayCricketError("NOT_FOUND", "Play-Cricket doesn't have that (check the site ID and team).", 404);
      if (res.status === 429) throw new PlayCricketError("RATE_LIMITED", "Play-Cricket asked us to slow down. Nothing more will be fetched now: try again tomorrow.", 429);
      if (!res.ok) throw new PlayCricketError("UPSTREAM", `Play-Cricket answered ${res.status}. Try again later.`, 502);
      try {
        return await res.json();
      } catch {
        throw new PlayCricketError("BAD_DATA", "Play-Cricket's reply wasn't readable.", 502);
      }
    };
    const p = queue.then(run, run);
    queue = p.catch(() => undefined);
    return p;
  }

  async function teams(club: PcClub): Promise<PcTeam[]> {
    return list<PcTeam>(await get(club, `sites/${encodeURIComponent(club.siteId)}/teams.json`, {}), "teams");
  }

  async function season(club: PcClub, teamId: string, season: string, refresh = false): Promise<SeasonFetch> {
    const start = count;
    const sKey = `summary-${club.siteId}-${teamId}-${season}`;
    const cached = await opts.cache.get(sKey);
    let summaries: PcSummary[];
    let fetchedAt: string;
    const fresh = cached ? (JSON.parse(cached) as { at: number; summaries: PcSummary[] }) : null;
    if (fresh && !refresh && now() - fresh.at < opts.summaryTtlMs) {
      summaries = fresh.summaries;
      fetchedAt = new Date(fresh.at).toISOString();
    } else {
      summaries = list<PcSummary>(await get(club, "result_summary.json", { site_id: club.siteId, season, team_id: teamId }), "result_summary");
      const at = now();
      fetchedAt = new Date(at).toISOString();
      await opts.cache.set(sKey, JSON.stringify({ at, summaries }));
    }
    const details: Record<string, PcDetail> = {};
    let fromCache = 0;
    for (const s of summaries) {
      // A scorecard only where there was play; a washout's summary says all there is.
      const played = (s.innings ?? []).some((i) => `${i.runs ?? ""}`.trim() !== "");
      if (!played) continue;
      const dKey = `detail-${club.siteId}-${s.id}`;
      const hit = await opts.cache.get(dKey);
      const old = hit ? (JSON.parse(hit) as { lastUpdated: string; detail: PcDetail }) : null;
      if (old && old.lastUpdated === s.last_updated) {
        details[String(s.id)] = old.detail;
        fromCache++;
        continue;
      }
      const detail = list<PcDetail>(await get(club, "match_detail.json", { match_id: String(s.id) }), "match_details")[0];
      if (!detail) continue;
      details[String(s.id)] = detail;
      await opts.cache.set(dKey, JSON.stringify({ lastUpdated: s.last_updated, detail }));
    }
    log(`season ${season} for team ${teamId} at site ${club.siteId}: ${summaries.length} matches, ${count - start} requests, ${fromCache} scorecards from the cache`);
    return { summaries, details, requests: count - start, fromCache, fetchedAt };
  }

  return { teams, season, requests: () => count };
}

export type Connector = ReturnType<typeof createConnector>;

/**
 * Clubs from the server's environment:
 *   PLAY_CRICKET_CLUBS=riverside,oakfield
 *   PLAY_CRICKET_RIVERSIDE_SITE_ID=1234
 *   PLAY_CRICKET_RIVERSIDE_TOKEN=...
 *   PLAY_CRICKET_RIVERSIDE_NAME=Riverside CC
 * A club missing its site ID or token is left out and named in `problems`
 * (never with the token).
 */
export function clubsFromEnv(env: Record<string, string | undefined>): { clubs: PcClub[]; problems: string[] } {
  const keys = (env.PLAY_CRICKET_CLUBS ?? "")
    .split(",")
    .map((k) => k.trim().toLowerCase())
    .filter((k) => /^[a-z0-9_]{1,40}$/.test(k));
  const clubs: PcClub[] = [];
  const problems: string[] = [];
  for (const key of [...new Set(keys)]) {
    const up = key.toUpperCase();
    const siteId = (env[`PLAY_CRICKET_${up}_SITE_ID`] ?? "").trim();
    const token = (env[`PLAY_CRICKET_${up}_TOKEN`] ?? "").trim();
    const name = (env[`PLAY_CRICKET_${up}_NAME`] ?? "").trim() || key;
    if (!/^\d{1,10}$/.test(siteId)) problems.push(`${key}: PLAY_CRICKET_${up}_SITE_ID is missing or not a number.`);
    else if (!token) problems.push(`${key}: PLAY_CRICKET_${up}_TOKEN is missing.`);
    else clubs.push({ key, name, siteId, token });
  }
  return { clubs, problems };
}
