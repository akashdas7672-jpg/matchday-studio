import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { DEMO_PC_SITE_ID, demoPlayCricket, type DemoPlayCricket } from "@/lib/demo/cricket";

/**
 * A mock Play-Cricket API v2 for tests: the documented endpoints this app
 * uses (sites/{site_id}/teams.json, result_summary.json, match_detail.json),
 * answering only with the right api_token, serving the fictional Riverside
 * CC season. It records every request (path, query, time) so tests can
 * check the throttle, the caching and that only documented endpoints are
 * called.
 */

export const MOCK_TOKEN = "mock-token-7f3a9c1e5b";

export interface MockPlayCricket {
  baseUrl: string;
  data: DemoPlayCricket;
  /** When each request arrived, and when its response was finished. */
  requests: Array<{ path: string; query: Record<string, string>; at: number; done: number | null }>;
  /** Make the next N requests answer 429. */
  limitNext(n: number): void;
  close(): Promise<void>;
}

export async function startMockPlayCricket(): Promise<MockPlayCricket> {
  const data = demoPlayCricket();
  const requests: MockPlayCricket["requests"] = [];
  let limited = 0;
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const query = Object.fromEntries(url.searchParams.entries());
    const path = url.pathname.replace(/^\/api\/v2\//, "");
    const entry = { path, query, at: performance.now(), done: null as number | null };
    requests.push(entry);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
      entry.done = performance.now();
    };
    if (limited > 0) {
      limited--;
      return send(429, { error: "Too many requests" });
    }
    if (query.api_token !== MOCK_TOKEN) return send(401, { error: "Invalid api_token" });
    if (path === `sites/${DEMO_PC_SITE_ID}/teams.json`) return send(200, { teams: data.teams });
    if (path === "result_summary.json") {
      if (query.site_id !== DEMO_PC_SITE_ID || !query.season) return send(400, { error: "site_id and season are required" });
      return send(200, { result_summary: data.summaries.filter((s) => !query.team_id || s.home_team_id === query.team_id || s.away_team_id === query.team_id) });
    }
    if (path === "match_detail.json") {
      const d = data.details[query.match_id ?? ""];
      return d ? send(200, { match_details: [d] }) : send(404, { error: "Not found" });
    }
    return send(404, { error: "Not a documented endpoint" });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}/api/v2`,
    data,
    requests,
    limitNext: (n) => (limited = n),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
