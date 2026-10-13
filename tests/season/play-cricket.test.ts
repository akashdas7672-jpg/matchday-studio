import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEMO_PC_SITE_ID, DEMO_PC_TEAM_ID } from "@/lib/demo/cricket";
import type { ReadContext } from "@/lib/season/draft";
import { clubsFromEnv, createConnector, PlayCricketError, redact, type PcCache, type PcClub } from "@/lib/sport/cricket/connector";
import { mapPlayCricket, pcDate, type PcDetail, type PcSummary } from "@/lib/sport/cricket/playCricket";
import { MOCK_TOKEN, startMockPlayCricket, type MockPlayCricket } from "./playCricketMock";

const ctx: ReadContext = { clubName: "Riverside CC", teamName: "1st XI", aliases: [], seasonLabel: "2026", today: "2026-09-26" };
const club: PcClub = { key: "riverside", name: "Riverside CC", siteId: DEMO_PC_SITE_ID, token: MOCK_TOKEN };

function memoryCache(): PcCache & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return { store, get: async (k) => store.get(k) ?? null, set: async (k, v) => void store.set(k, v) };
}

describe("the Play-Cricket connector, against a mock Play-Cricket", () => {
  let mock: MockPlayCricket;
  let logs: string[];
  beforeEach(async () => {
    mock = await startMockPlayCricket();
    logs = [];
  });
  afterEach(() => mock.close());
  const connector = (cache = memoryCache(), gap = 25) => createConnector({ baseUrl: mock.baseUrl, fetch: (u, i) => fetch(u, i), cache, minGapMs: gap, summaryTtlMs: 60_000, log: (l) => logs.push(l) });

  it("lists the club's teams from sites/{site_id}/teams.json", async () => {
    const teams = await connector().teams(club);
    expect(teams.map((t) => [t.id, t.team_name])).toEqual([[DEMO_PC_TEAM_ID, "1st XI"], ["902102", "2nd XI"]]);
    expect(mock.requests.map((r) => r.path)).toEqual([`sites/${DEMO_PC_SITE_ID}/teams.json`]);
  });

  it("fetches a season once: one result summary, then a scorecard for each match with play", async () => {
    const s = await connector().season(club, DEMO_PC_TEAM_ID, "2026");
    expect(s.summaries).toHaveLength(18);
    // The washout has no scorecard to fetch: 17 match_detail calls.
    expect(mock.requests.map((r) => r.path)).toEqual(["result_summary.json", ...Array(17).fill("match_detail.json")]);
    expect(mock.requests[0].query).toMatchObject({ site_id: DEMO_PC_SITE_ID, season: "2026", team_id: DEMO_PC_TEAM_ID });
    expect(Object.keys(s.details)).toHaveLength(17);
    expect([s.requests, s.fromCache]).toEqual([18, 0]);
  });

  it("only documented endpoints are called", async () => {
    const c = connector();
    await c.teams(club);
    await c.season(club, DEMO_PC_TEAM_ID, "2026");
    const documented = [`sites/${DEMO_PC_SITE_ID}/teams.json`, "result_summary.json", "match_detail.json"];
    expect(mock.requests.every((r) => documented.includes(r.path))).toBe(true);
  });

  it("throttles politely: one request at a time, never closer than the gap", async () => {
    // Timed where the connector controls it, when each request is sent; arrival times at the server also
    // include network jitter (the first request opens the connection), which made this test flaky.
    const sent: number[] = [];
    const c = createConnector({ baseUrl: mock.baseUrl, fetch: (u, i) => (sent.push(performance.now()), fetch(u, i)), cache: memoryCache(), minGapMs: 30, summaryTtlMs: 60_000 });
    await Promise.all([c.season(club, DEMO_PC_TEAM_ID, "2026"), c.teams(club)]);
    expect(sent).toHaveLength(19);
    for (let i = 1; i < sent.length; i++) expect(sent[i] - sent[i - 1]).toBeGreaterThanOrEqual(28); // the connector's clock has 1 ms resolution
    // One at a time: the server never sees a request before it has finished answering the one before.
    for (let i = 1; i < mock.requests.length; i++) expect(mock.requests[i].at).toBeGreaterThanOrEqual(mock.requests[i - 1].done!);
  });

  it("caches: the summary for a while, and a scorecard until Play-Cricket's last_updated changes", async () => {
    const cache = memoryCache();
    await connector(cache).season(club, DEMO_PC_TEAM_ID, "2026");
    mock.requests.length = 0;
    const again = await connector(cache).season(club, DEMO_PC_TEAM_ID, "2026");
    expect(mock.requests).toHaveLength(0);
    expect(again.fromCache).toBe(17);
    // A refresh asks for the summary again; one match was updated since, so only its scorecard is fetched.
    const changed = mock.data.summaries[3];
    changed.last_updated = "20/05/2026";
    const refreshed = await connector(cache).season(club, DEMO_PC_TEAM_ID, "2026", true);
    expect(mock.requests.map((r) => [r.path, r.query.match_id ?? ""])).toEqual([["result_summary.json", ""], ["match_detail.json", String(changed.id)]]);
    expect([refreshed.requests, refreshed.fromCache]).toEqual([2, 16]);
  });

  it("a refused token: a plain error that never contains the token", async () => {
    const err = await connector().teams({ ...club, token: "wrong-token-123456" }).catch((e) => e);
    expect(err).toBeInstanceOf(PlayCricketError);
    expect(err.code).toBe("UNAUTHORISED");
    expect(err.message).not.toContain("wrong-token-123456");
  });

  it("a 429 stops the run instead of retrying", async () => {
    mock.limitNext(1);
    const err = await connector().season(club, DEMO_PC_TEAM_ID, "2026").catch((e) => e);
    expect(err.code).toBe("RATE_LIMITED");
    expect(mock.requests).toHaveLength(1);
  });

  it("the token never appears in a log line, the cache, or what the browser is sent", async () => {
    const cache = memoryCache();
    const s = await connector(cache).season(club, DEMO_PC_TEAM_ID, "2026");
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join("\n")).not.toContain(MOCK_TOKEN);
    expect(logs[0]).toContain("api_token=REDACTED");
    expect([...cache.store.keys(), ...cache.store.values()].join("\n")).not.toContain(MOCK_TOKEN);
    expect(JSON.stringify(s)).not.toContain(MOCK_TOKEN);
    expect(redact(`https://x/y.json?site_id=1&api_token=${MOCK_TOKEN}`)).not.toContain(MOCK_TOKEN);
  });
});

describe("clubs and tokens from the server's environment", () => {
  it("one block per club; a club missing its site ID or token is left out and named, never with the token", () => {
    const { clubs, problems } = clubsFromEnv({
      PLAY_CRICKET_CLUBS: "riverside, oakfield,bad key",
      PLAY_CRICKET_RIVERSIDE_SITE_ID: "90210",
      PLAY_CRICKET_RIVERSIDE_TOKEN: "secret-1",
      PLAY_CRICKET_RIVERSIDE_NAME: "Riverside CC",
      PLAY_CRICKET_OAKFIELD_SITE_ID: "123",
    });
    expect(clubs).toEqual([{ key: "riverside", name: "Riverside CC", siteId: "90210", token: "secret-1" }]);
    expect(problems).toEqual(["oakfield: PLAY_CRICKET_OAKFIELD_TOKEN is missing."]);
    expect(clubsFromEnv({}).clubs).toEqual([]);
  });
});

describe("Play-Cricket data to drafts (the mapper)", () => {
  const detailOf = (s: PcSummary, d: Record<string, PcDetail>) => d[String(s.id)] ?? null;
  const all = async () => {
    const mock = await startMockPlayCricket();
    await mock.close();
    return mock.data;
  };

  it("dd/mm/yyyy dates, and a blank stays blank and is flagged", () => {
    expect(pcDate("05/09/2026")).toBe("2026-09-05");
    expect(pcDate("")).toBeNull();
  });

  it("every result type in the example season", async () => {
    const data = await all();
    const drafts = data.summaries.map((s) => mapPlayCricket(s, detailOf(s, data.details), DEMO_PC_TEAM_ID, ctx));
    expect(drafts.every((d) => typeof d !== "string")).toBe(true);
    const ds = drafts.filter((d): d is Exclude<typeof d, string> => typeof d !== "string");
    const by = (date: string) => ds.find((d) => d.date === date)!;
    // Won by runs, batting first at home.
    expect([by("2026-04-25").cricket.result, by("2026-04-25").cricket.winner, by("2026-04-25").cricket.marginType, by("2026-04-25").cricket.margin]).toEqual(["win", "home", "runs", 23]);
    // Won by wickets, chasing away: 10 - 5 wickets down.
    expect([by("2026-05-16").ourSide, by("2026-05-16").cricket.winner, by("2026-05-16").cricket.marginType, by("2026-05-16").cricket.margin]).toEqual(["away", "away", "wickets", 5]);
    // Lost by runs.
    expect([by("2026-07-18").cricket.winner, by("2026-07-18").ourSide, by("2026-07-18").cricket.margin]).toEqual(["home", "away", 46]);
    // Tied.
    expect([by("2026-06-27").cricket.result, by("2026-06-27").cricket.winner]).toEqual(["tie", null]);
    // Washout: abandoned, no innings.
    expect([by("2026-05-23").cricket.result, by("2026-05-23").cricket.innings]).toEqual(["abandoned", []]);
    // Abandoned after play: a no result, flagged to check.
    expect(by("2026-07-25").cricket.result).toBe("no_result");
    expect(by("2026-07-25").flags.map((f) => f.level)).toContain("check");
    // DLS: the margin isn't given by Play-Cricket, so it's blank and flagged, never worked out.
    expect([by("2026-07-11").cricket.dls, by("2026-07-11").cricket.margin, by("2026-07-11").cricket.marginType]).toEqual([true, null, null]);
    expect(by("2026-07-11").flags.some((f) => f.field === "margin" && f.level === "check")).toBe(true);
    // Scorecards: not out is how_out "no"; our century is there as scored.
    const sam = by("2026-05-30").cricket.batting.find((b) => b.name === "Sam Patel")!;
    expect([sam.runs, sam.balls, sam.notOut]).toEqual([112, 121, true]);
    expect(by("2026-06-13").cricket.bowling.find((b) => b.name === "Priya Shah")).toMatchObject({ wickets: 5, runs: 31, overs: "8.1", side: "away" });
    // Play-Cricket doesn't record hat-tricks: none are invented.
    expect(ds.flatMap((d) => d.cricket.bowling).some((b) => b.hatTrick)).toBe(false);
  });

  it("conceded, cancelled, and a result it doesn't know", async () => {
    const data = await all();
    const base = data.summaries[0];
    const conceded = mapPlayCricket({ ...base, result: "C", result_description: "Harbourside CC - 1st XI - Conceded", result_applied_to: "", innings: [] }, null, DEMO_PC_TEAM_ID, ctx);
    expect(typeof conceded !== "string" && [conceded.cricket.result, conceded.cricket.winner]).toEqual(["conceded", "home"]);
    const cancelled = mapPlayCricket({ ...base, result: "A", result_description: "Cancelled", result_applied_to: "", innings: [] }, null, DEMO_PC_TEAM_ID, ctx);
    expect(typeof cancelled !== "string" && cancelled.cricket.result).toBe("abandoned");
    expect(typeof cancelled !== "string" && cancelled.flags.some((f) => /cancelled/i.test(f.message))).toBe(true);
    expect(typeof mapPlayCricket({ ...base, result: "X", result_description: "Something new" }, null, DEMO_PC_TEAM_ID, ctx)).toBe("string");
    expect(mapPlayCricket({ ...base, result: "", result_description: "" }, null, DEMO_PC_TEAM_ID, ctx)).toBe("No result on Play-Cricket yet.");
    expect(mapPlayCricket({ ...base, result: "", result_description: "Match In Progress" }, null, DEMO_PC_TEAM_ID, ctx)).toMatch(/Still in progress/);
  });

  it("blanks stay blank: a missing total is null and flagged, not zero", async () => {
    const data = await all();
    const s = data.summaries[0];
    const d = mapPlayCricket({ ...s, innings: s.innings!.map((i) => ({ ...i, runs: "", wickets: "", overs: "" })) }, null, DEMO_PC_TEAM_ID, ctx);
    expect(typeof d).not.toBe("string");
    if (typeof d === "string") return;
    expect(d.cricket.innings.map((i) => [i.runs, i.wickets, i.overs])).toEqual([[null, null, null], [null, null, null]]);
    expect(d.flags.some((f) => f.field === "innings" && f.level === "missing")).toBe(true);
    expect(d.cricket.margin).toBeNull();
  });
});
