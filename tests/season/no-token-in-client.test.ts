import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The Play-Cricket token is server-side only. Browser code (components,
 * pages, and anything they import from lib) must never read it or import
 * the server module that does. The build check (scripts/check-client-bundle.mjs)
 * proves the same on the real bundle with a canary token.
 */

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((e) => {
    const f = path.join(dir, e);
    return statSync(f).isDirectory() ? files(f) : /\.(ts|tsx)$/.test(f) ? [f] : [];
  });

describe("no Play-Cricket token in the browser", () => {
  it("the server module is marked server-only, and only the API route imports it", () => {
    expect(readFileSync("lib/server/playCricket.ts", "utf8")).toMatch(/^import "server-only";/);
    const importers = [...files("app"), ...files("components"), ...files("lib")].filter((f) => /(?:from|import)\s*\(?\s*["'][^"']*server\/playCricket["']/.test(readFileSync(f, "utf8")));
    expect(importers).toEqual([path.join("app", "api", "play-cricket", "route.ts")]);
  });

  it("no browser code reads a Play-Cricket variable from the environment", () => {
    const browser = [...files("components"), ...files("app").filter((f) => !f.startsWith(path.join("app", "api")))];
    for (const f of browser) expect(readFileSync(f, "utf8"), f).not.toMatch(/PLAY_CRICKET_|api_token/);
    // lib code the browser uses: only the server module reads the environment.
    const readers = files("lib").filter((f) => /process\.env\.PLAY_CRICKET|clubsFromEnv\(process\.env\)/.test(readFileSync(f, "utf8")));
    expect(readers).toEqual([path.join("lib", "server", "playCricket.ts")]);
  });

  it("the API route answers the browser with club keys and names only", () => {
    const route = readFileSync("app/api/play-cricket/route.ts", "utf8");
    expect(route).toMatch(/publicClubs\(\)/);
    expect(readFileSync("lib/server/playCricket.ts", "utf8")).toMatch(/map\(\(c\) => \(\{ key: c\.key, name: c\.name \}\)\)/);
  });
});
