import { upgradeLedger } from "./migrate";
import { LedgerSchema, integrityProblems, type Ledger } from "./schema";

/**
 * Where the season lives on this device. IndexedDB in the browser (no
 * library: one database, one object store, one record), and an in-memory
 * store for tests. Photos are never written here; they stay in memory for
 * the session only.
 */

export interface KeyValueStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  /** Removes everything this app stored on the device. */
  destroy(): Promise<void>;
}

const DB_NAME = "matchday-studio";
const STORE = "season";
export const SEASON_KEY = "current";

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function indexedDbStore(idb: IDBFactory = indexedDB): KeyValueStore {
  let db: Promise<IDBDatabase> | null = null;
  const open = () => {
    if (!db) {
      db = new Promise((resolve, reject) => {
        const r = idb.open(DB_NAME, 1);
        r.onupgradeneeded = () => {
          if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
        r.onblocked = () => reject(new Error("The season is open in another tab that needs closing first."));
      });
    }
    return db;
  };
  const tx = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    async get(key) {
      return request((await tx("readonly")).get(key));
    },
    async set(key, value) {
      await request((await tx("readwrite")).put(value, key));
    },
    async destroy() {
      if (db) (await db).close();
      db = null;
      await new Promise<void>((resolve, reject) => {
        const r = idb.deleteDatabase(DB_NAME);
        r.onsuccess = () => resolve();
        r.onerror = () => reject(r.error);
        r.onblocked = () => resolve(); // deleted once other tabs let go
      });
    },
  };
}

export function memoryStore(initial: Record<string, unknown> = {}): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    async get(key) {
      return structuredClone(data.get(key));
    },
    async set(key, value) {
      data.set(key, structuredClone(value));
    },
    async destroy() {
      data.clear();
    },
  };
}

export type LoadResult = { status: "empty" } | { status: "ok"; ledger: Ledger } | { status: "unreadable"; problems: string[] };

/** Reads the season back, checking it the same way an imported file is checked. */
export async function loadLedger(store: KeyValueStore): Promise<LoadResult> {
  const raw = await store.get(SEASON_KEY);
  if (raw === undefined || raw === null) return { status: "empty" };
  const upgraded = upgradeLedger(raw);
  if (!upgraded.ok) return { status: "unreadable", problems: [upgraded.problem] };
  const parsed = LedgerSchema.safeParse(upgraded.ledger);
  if (!parsed.success) return { status: "unreadable", problems: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`) };
  const problems = integrityProblems(parsed.data);
  if (problems.length) return { status: "unreadable", problems };
  return { status: "ok", ledger: parsed.data };
}

export async function saveLedger(store: KeyValueStore, ledger: Ledger): Promise<void> {
  await store.set(SEASON_KEY, ledger);
}

/** "Delete all data on this device": the season database and anything this app put in web storage. */
export async function deleteAllData(store: KeyValueStore): Promise<void> {
  await store.destroy();
  if (typeof window !== "undefined") {
    for (const s of [window.localStorage, window.sessionStorage]) {
      try {
        for (const k of Object.keys(s)) if (k.startsWith("matchday")) s.removeItem(k);
      } catch {
        // storage can be unavailable (private mode); nothing to delete then
      }
    }
  }
}
