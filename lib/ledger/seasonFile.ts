import { LEDGER_VERSION, LedgerSchema, integrityProblems, type Ledger } from "./schema";

/**
 * The season file: the whole season as versioned JSON, so a club can keep a
 * copy, move it to another device, or (later) hand it to a server. Photos
 * are never included. Imports are validated with the same Zod schemas and
 * integrity check as the device store, and nothing is replaced unless the
 * whole file is sound.
 */

export const SEASON_FORMAT = "matchday-studio-season";
/** Files bigger than this are refused before parsing. */
export const MAX_SEASON_BYTES = 25 * 1024 * 1024;

export interface SeasonFile {
  format: typeof SEASON_FORMAT;
  version: number;
  exportedAt: string;
  ledger: Ledger;
}

export function exportSeason(ledger: Ledger, exportedAt: string): string {
  const file: SeasonFile = { format: SEASON_FORMAT, version: LEDGER_VERSION, exportedAt, ledger };
  return JSON.stringify(file, null, 2);
}

export function seasonFileName(ledger: Ledger, date: string): string {
  const club = ledger.organisations.find((o) => o.id === ledger.settings.clubId)?.name ?? "season";
  return `${club.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "season"}-season-${date}.json`;
}

/**
 * Upgrades older files, one version at a time. There is only version 1 so
 * far; each future version adds one step here and a test with a real file.
 */
const MIGRATIONS: Record<number, (ledger: unknown) => unknown> = {};

export type ImportResult = { ok: true; ledger: Ledger; exportedAt: string } | { ok: false; problems: string[] };

export function importSeason(text: string): ImportResult {
  if (text.length > MAX_SEASON_BYTES) return { ok: false, problems: ["That file is too big to be a season file."] };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, problems: ["That isn't a season file (it isn't readable JSON)."] };
  }
  if (!raw || typeof raw !== "object" || (raw as { format?: unknown }).format !== SEASON_FORMAT) {
    return { ok: false, problems: ["That isn't a Matchday Studio season file."] };
  }
  const file = raw as { version?: unknown; exportedAt?: unknown; ledger?: unknown };
  if (typeof file.version !== "number" || !Number.isInteger(file.version) || file.version < 1) return { ok: false, problems: ["The season file has no version, so it can't be read safely."] };
  if (file.version > LEDGER_VERSION) return { ok: false, problems: [`This season file was made by a newer version of Matchday Studio (version ${file.version}). Update the app, then import it.`] };
  let ledger = file.ledger;
  for (let v = file.version; v < LEDGER_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) return { ok: false, problems: [`There is no upgrade from season file version ${v}.`] };
    ledger = step(ledger);
  }
  const parsed = LedgerSchema.safeParse(ledger);
  if (!parsed.success) {
    return { ok: false, problems: parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(" › ") || "file"}: ${i.message}`) };
  }
  const problems = integrityProblems(parsed.data);
  if (problems.length) return { ok: false, problems };
  return { ok: true, ledger: parsed.data, exportedAt: typeof file.exportedAt === "string" ? file.exportedAt : "" };
}
