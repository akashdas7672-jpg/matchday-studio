import { LEDGER_VERSION } from "./schema";

/**
 * Upgrades an older season, one version at a time. Used for season files and
 * for the copy saved on this device, so an upgraded app never loses a season
 * kept by an older one. Each step has a test with a real file of that
 * version (tests/ledger/fixtures).
 */

type Raw = Record<string, unknown>;

export const MIGRATIONS: Record<number, (ledger: Raw) => Raw> = {
  // v2 adds results: teams play a sport (every team was a football side
  // before), competitions, matches and players, and the team being shown.
  1: (l) => ({
    ...l,
    version: 2,
    // Anything malformed is left as it is, for the schema check to report.
    organisations: Array.isArray(l.organisations) ? (l.organisations as unknown[]).map((o) => (o && typeof o === "object" && (o as Raw).kind === "team" ? { sport: "football", ...(o as Raw) } : o)) : l.organisations,
    competitions: [],
    matches: [],
    players: [],
    settings: l.settings && typeof l.settings === "object" ? { teamId: null, ...(l.settings as Raw) } : l.settings,
  }),
};

export type Upgrade = { ok: true; ledger: unknown } | { ok: false; problem: string };

export function upgradeLedger(raw: unknown, fromVersion?: number): Upgrade {
  if (!raw || typeof raw !== "object") return { ok: false, problem: "There's no season in it." };
  let ledger = raw as Raw;
  let v = fromVersion ?? (typeof ledger.version === "number" ? ledger.version : NaN);
  if (!Number.isInteger(v) || v < 1) return { ok: false, problem: "The season has no version, so it can't be read safely." };
  if (v > LEDGER_VERSION) return { ok: false, problem: `This season was made by a newer version of Matchday Studio (version ${v}). Update the app, then open it.` };
  for (; v < LEDGER_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) return { ok: false, problem: `There is no upgrade from season version ${v}.` };
    ledger = step(ledger);
  }
  return { ok: true, ledger };
}
