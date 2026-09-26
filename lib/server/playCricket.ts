import "server-only";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { clubsFromEnv, createConnector, type Connector, type PcCache, type PcClub } from "../sport/cricket/connector";

/**
 * Server-side only: Play-Cricket clubs from the environment (.env.local,
 * one token per pilot club), a file cache in .cache/play-cricket (ignored
 * by git; it holds match data, never a token), and one shared connector so
 * the throttle covers every request this server makes.
 */

export const DEFAULT_BASE_URL = "https://www.play-cricket.com/api/v2";
const CACHE_DIR = path.join(process.cwd(), ".cache", "play-cricket");

export function fileCache(dir: string = CACHE_DIR): PcCache {
  const file = (key: string) => path.join(dir, `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`);
  return {
    async get(key) {
      try {
        return await fs.readFile(file(key), "utf8");
      } catch {
        return null;
      }
    },
    async set(key, value) {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(file(key), value, "utf8");
    },
  };
}

let shared: { connector: Connector; clubs: PcClub[]; problems: string[] } | null = null;

export function playCricket() {
  if (!shared) {
    const { clubs, problems } = clubsFromEnv(process.env);
    const tokens = clubs.map((c) => c.token);
    const connector = createConnector({
      baseUrl: process.env.PLAY_CRICKET_BASE_URL?.trim() || DEFAULT_BASE_URL,
      fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }),
      cache: fileCache(),
      minGapMs: 1100,
      summaryTtlMs: 6 * 60 * 60 * 1000,
      // The connector already redacts; this is a second guard in case a token ever slipped into a line.
      log: (line) => console.info(`[play-cricket] ${tokens.reduce((s, t) => (t ? s.split(t).join("REDACTED") : s), line)}`),
    });
    shared = { connector, clubs, problems };
  }
  return shared;
}

/** What the browser may know about the configured clubs: a key and a name. Never a token. */
export function publicClubs(): Array<{ key: string; name: string }> {
  return playCricket().clubs.map((c) => ({ key: c.key, name: c.name }));
}
