"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { emptyLedger, type Ledger } from "@/lib/ledger/schema";
import { deleteAllData, indexedDbStore, loadLedger, saveLedger, type KeyValueStore } from "@/lib/ledger/storage";

/**
 * Holds the season for both areas and keeps it on this device (IndexedDB).
 * Every change is saved, in order. If the stored season can't be read, the
 * app shows why and does not save over it until the club imports a season
 * file or deletes the data, so a bug can never silently wipe a record.
 * Photos live only in memory for the session.
 */

export interface SessionPhoto {
  url: string;
  name: string;
  type: string;
  size: number;
  /** When the file says it was last changed (taken), if it says. */
  lastModified: number;
}

interface SeasonContextValue {
  ledger: Ledger;
  ready: boolean;
  /** Set when the stored season couldn't be read; saving is paused. */
  unreadable: string[] | null;
  update: (fn: (l: Ledger) => Ledger) => void;
  replace: (l: Ledger) => void;
  deleteAll: () => Promise<void>;
  photos: ReadonlyMap<string, SessionPhoto>;
  setPhoto: (evidenceId: string, photo: SessionPhoto | null) => void;
}

const SeasonContext = createContext<SeasonContextValue | null>(null);
const CHANNEL = "matchday-season";

export function SeasonProvider({ children, store: injected }: { children: ReactNode; store?: KeyValueStore }) {
  const [ledger, setLedger] = useState<Ledger>(emptyLedger);
  const [ready, setReady] = useState(false);
  const [unreadable, setUnreadable] = useState<string[] | null>(null);
  const [photos, setPhotos] = useState<Map<string, SessionPhoto>>(() => new Map());
  const store = useRef<KeyValueStore | null>(injected ?? null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const channel = useRef<BroadcastChannel | null>(null);
  const current = useRef(ledger);
  current.current = ledger;

  const load = useCallback(async () => {
    if (!store.current) return;
    const r = await loadLedger(store.current);
    if (r.status === "ok") {
      setLedger(r.ledger);
      setUnreadable(null);
    } else if (r.status === "unreadable") setUnreadable(r.problems);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!store.current) {
      try {
        store.current = indexedDbStore();
      } catch {
        setReady(true); // no IndexedDB (very old browser): the season lasts for the session
        return;
      }
    }
    load().catch(() => setReady(true));
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel(CHANNEL);
      channel.current.onmessage = () => void load();
    }
    return () => channel.current?.close();
  }, [load]);

  const persist = useCallback(
    (next: Ledger) => {
      if (!store.current) return;
      queue.current = queue.current
        .then(() => saveLedger(store.current!, next))
        .then(() => channel.current?.postMessage("changed"))
        .catch(() => undefined);
    },
    [],
  );

  const update = useCallback(
    (fn: (l: Ledger) => Ledger) => {
      if (unreadable) return;
      const next = fn(current.current);
      if (next === current.current) return;
      current.current = next;
      setLedger(next);
      persist(next);
    },
    [persist, unreadable],
  );

  const replace = useCallback(
    (next: Ledger) => {
      current.current = next;
      setLedger(next);
      setUnreadable(null);
      persist(next);
    },
    [persist],
  );

  const deleteAll = useCallback(async () => {
    await queue.current;
    if (store.current) await deleteAllData(store.current);
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos(new Map());
    const empty = emptyLedger();
    current.current = empty;
    setLedger(empty);
    setUnreadable(null);
    channel.current?.postMessage("changed");
  }, [photos]);

  const setPhoto = useCallback((evidenceId: string, photo: SessionPhoto | null) => {
    setPhotos((prev) => {
      const next = new Map(prev);
      const old = next.get(evidenceId);
      if (old && old.url !== photo?.url) URL.revokeObjectURL(old.url);
      if (photo) next.set(evidenceId, photo);
      else next.delete(evidenceId);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ ledger, ready, unreadable, update, replace, deleteAll, photos, setPhoto }), [ledger, ready, unreadable, update, replace, deleteAll, photos, setPhoto]);
  return <SeasonContext.Provider value={value}>{children}</SeasonContext.Provider>;
}

export function useSeason(): SeasonContextValue {
  const v = useContext(SeasonContext);
  if (!v) throw new Error("useSeason must be used inside SeasonProvider");
  return v;
}
