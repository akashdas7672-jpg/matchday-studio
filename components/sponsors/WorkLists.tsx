"use client";

import { useId, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { reopenLink, reviewLink, setReviewer } from "@/lib/ledger/actions";
import { PLATFORM_NAMES } from "@/lib/ledger/links";
import { dayMonth } from "@/lib/sponsors/format";
import { checkList, waitingList, type CountsFor } from "@/lib/sponsors/work";
import LinkPrompt from "./LinkPrompt";

const SHOW = 4;

/** "Bramley's Bakery: Instagram posts, Logo on all matchday graphics · Millbrook Hardware Co.: Logo on all matchday graphics" */
export function countsLine(counts: CountsFor[]): string {
  const by = new Map<string, string[]>();
  for (const c of counts) by.set(c.sponsor, [...(by.get(c.sponsor) ?? []), c.what]);
  return [...by.entries()].map(([s, w]) => `${s}: ${w.join(", ")}`).join(" · ");
}

/** A post link, shortened for reading. Made-up links in the example are never clickable. */
export function PostLink({ url, demo }: { url: string; demo: boolean }) {
  const short = url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  if (demo)
    return (
      <span className="work__link work__link--demo" title="A made-up link in the fictional example">
        {short} <span className="muted">(made up)</span>
      </span>
    );
  return (
    <a className="work__link" href={url} target="_blank" rel="noopener noreferrer">
      {short}
      <span className="sr-only"> (opens the post in a new tab)</span>
    </a>
  );
}

export default function WorkLists() {
  const { ledger, update } = useSeason();
  const uid = useId();
  const checks = checkList(ledger);
  const waits = waitingList(ledger);
  const [allChecks, setAllChecks] = useState(false);
  const [allWaits, setAllWaits] = useState(false);
  const [turningDown, setTurningDown] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [nameOpen, setNameOpen] = useState(false);
  const [name, setName] = useState(ledger.settings.reviewerName);
  const [last, setLast] = useState<{ evidenceId: string; label: string; decision: "confirmed" | "rejected" } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reviewer = ledger.settings.reviewerName;
  // The example's links, and a fan-made demo's, are made up: never clickable.
  const demo = ledger.settings.demo || Boolean(ledger.settings.fanMade);

  if (!checks.length && !waits.length && !last) return null;

  const decide = (evidenceId: string, label: string, decision: "confirmed" | "rejected", note = "") => {
    let failed: string | null = null;
    update((l) => {
      const r = reviewLink(l, evidenceId, decision, l.settings.reviewerName, undefined, note);
      if (!r.ok) {
        failed = r.error;
        return l;
      }
      return r.ledger;
    });
    if (failed) return setError(failed);
    setError(null);
    setLast({ evidenceId, label, decision });
    setTurningDown(null);
    setReason("");
  };

  const undo = () => {
    if (!last) return;
    update((l) => {
      const r = reopenLink(l, last.evidenceId);
      return r.ok ? r.ledger : l;
    });
    setLast(null);
  };

  const saveName = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    update((l) => setReviewer(l, name));
    setNameOpen(false);
  };

  return (
    <div className="work-lists">
      {(checks.length > 0 || last) && (
        <section className="work-section" aria-labelledby={`${uid}-checks`}>
          <div className="work-section__head">
            <h2 id={`${uid}-checks`}>
              Links to check <span className="work-count">{checks.length}</span>
            </h2>
            {reviewer && !nameOpen ? (
              <span className="work-who">
                Checking as {reviewer} ·{" "}
                <button type="button" className="linkbtn" onClick={() => setNameOpen(true)}>
                  Change
                </button>
              </span>
            ) : (
              <form className="work-who work-who--form" onSubmit={saveName}>
                <label htmlFor={`${uid}-name`}>Checking as</label>
                <input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" maxLength={80} />
                <button type="submit" className="btn btn--sm" disabled={!name.trim()}>
                  Save
                </button>
              </form>
            )}
          </div>
          <p className="work-help">Open each link: is the post live, and does it show the sponsor as promised? The report names who checked it.</p>
          {last && (
            <p className="work-last" role="status">
              {last.decision === "confirmed" ? "Confirmed" : "Turned down"}: {last.label} ·{" "}
              <button type="button" className="linkbtn" onClick={undo}>
                Undo
              </button>
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <ul className="work">
            {(allChecks ? checks : checks.slice(0, SHOW)).map((c) => (
              <li key={c.key} className="work__row">
                <div className="work__main">
                  <span className="work__label">{c.label}</span>
                  <span className="work__meta">
                    <span className="quiet-tag">{PLATFORM_NAMES[c.platform]}</span> Posted {dayMonth(c.postedAt)} · <PostLink url={c.url} demo={demo} />
                  </span>
                  <span className="work__counts">Counts for {countsLine(c.counts)}</span>
                </div>
                {turningDown === c.key ? (
                  <form
                    className="work__reject"
                    onSubmit={(e) => {
                      e.preventDefault();
                      decide(c.evidenceId, c.label, "rejected", reason);
                    }}
                  >
                    <label htmlFor={`${uid}-${c.key}-why`} className="sr-only">
                      What&apos;s wrong with it?
                    </label>
                    <input id={`${uid}-${c.key}-why`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What's wrong with it? (optional)" maxLength={300} autoFocus />
                    <button type="submit" className="btn btn--danger btn--sm">
                      Turn down
                    </button>
                    <button type="button" className="btn btn--quiet btn--sm" onClick={() => setTurningDown(null)}>
                      Keep
                    </button>
                  </form>
                ) : (
                  <div className="work__actions">
                    <button type="button" className="btn btn--sm work__confirm" disabled={!reviewer} onClick={() => decide(c.evidenceId, c.label, "confirmed")}>
                      Confirm
                    </button>
                    <button type="button" className="linkbtn work__turn" disabled={!reviewer} onClick={() => setTurningDown(c.key)}>
                      Turn down
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {checks.length > SHOW && (
            <button type="button" className="linkbtn work-more" onClick={() => setAllChecks(!allChecks)}>
              {allChecks ? "Show fewer" : `Show all ${checks.length}`}
            </button>
          )}
        </section>
      )}

      {waits.length > 0 && (
        <section className="work-section" aria-labelledby={`${uid}-waits`}>
          <div className="work-section__head">
            <h2 id={`${uid}-waits`}>
              Waiting for links <span className="work-count">{waits.length}</span>
            </h2>
          </div>
          <p className="work-help">Made, but nothing live yet. Nothing counts as delivered without a link to the post.</p>
          <ul className="work">
            {(allWaits ? waits : waits.slice(0, SHOW)).map((w) => (
              <li key={w.key} className="work__row work__row--wait">
                <div className="work__main">
                  <span className="work__label">{w.label}</span>
                  <span className="work__meta">
                    Made {dayMonth(w.madeAt.slice(0, 10))}
                    {w.turnedDown && " · the last link was turned down"}
                  </span>
                  <span className="work__counts">Counts for {countsLine(w.counts)}</span>
                </div>
                <LinkPrompt target={w.target} trigger="Paste the link" compact />
              </li>
            ))}
          </ul>
          {waits.length > SHOW && (
            <button type="button" className="linkbtn work-more" onClick={() => setAllWaits(!allWaits)}>
              {allWaits ? "Show fewer" : `Show all ${waits.length}`}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
