"use client";

import { useRef, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import { exportSeason, importSeason, seasonFileName } from "@/lib/ledger/seasonFile";

/**
 * Keep a copy of the season, move it to another device, or wipe this one.
 * Quiet by design: none of these is the screen's main action.
 */
export default function SeasonFile({ onMessage }: { onMessage: (text: string) => void }) {
  const { ledger, replace, deleteAll, unreadable } = useSeason();
  const [problems, setProblems] = useState<string[] | null>(null);
  const [asking, setAsking] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const empty = ledger.deals.length === 0 && ledger.sponsors.length === 0 && ledger.assets.length === 0;

  const download = () => {
    const blob = new Blob([exportSeason(ledger, new Date().toISOString())], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = seasonFileName(ledger, localIsoToday());
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onMessage("Season file saved");
  };

  const load = async (file: File | undefined) => {
    setProblems(null);
    if (!file) return;
    const result = importSeason(await file.text());
    if (!result.ok) {
      setProblems(result.problems);
      return;
    }
    replace(result.ledger);
    onMessage("Season imported");
  };

  return (
    <section className="seasonfile" aria-labelledby="seasonfile-title">
      <h2 id="seasonfile-title" className="display">
        Season file
      </h2>
      {unreadable ? (
        <div className="notice notice--error" role="alert">
          <strong>The season saved on this device can&apos;t be read</strong>
          <p>Nothing will be saved over it. Import a season file, or delete the data on this device to start again.</p>
          <ul>
            {unreadable.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="muted">Saved on this device as you go. Keep a copy, or move it to another device.</p>
      )}
      <div className="seasonfile__actions">
        <button type="button" className="btn btn--ghost" onClick={download} disabled={empty || Boolean(unreadable)}>
          Export season file
        </button>
        <label className="btn btn--ghost seasonfile__import">
          Import season file
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void load(e.target.files?.[0]).finally(() => fileRef.current && (fileRef.current.value = ""))} />
        </label>
        {asking ? (
          <span className="startover__ask" role="group" aria-label="Delete all data?">
            <span>Delete everything on this device?</span>
            <button
              type="button"
              className="btn btn--danger btn--sm"
              onClick={async () => {
                setAsking(false);
                await deleteAll();
                onMessage("All data on this device deleted");
              }}
            >
              Delete
            </button>
            <button type="button" className="btn btn--quiet btn--sm" onClick={() => setAsking(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className="btn btn--quiet seasonfile__delete" onClick={() => setAsking(true)}>
            Delete all data on this device
          </button>
        )}
      </div>
      {problems && (
        <div className="notice notice--error" role="alert">
          <strong>That file wasn&apos;t imported</strong>
          <ul>
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
