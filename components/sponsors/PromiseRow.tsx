"use client";

import { useId, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import { logByHand, recordLink } from "@/lib/ledger/actions";
import { CHANNEL_NAMES, PLATFORM_NAMES, checkLink } from "@/lib/ledger/links";
import type { Evidence } from "@/lib/ledger/schema";
import type { DeliverableProgress } from "@/lib/ledger/status";
import { dayMonth, promiseCount } from "@/lib/sponsors/format";
import { gapWords, pacing, placementLabel } from "@/lib/sponsors/gaps";
import LinkPrompt from "./LinkPrompt";
import StageBar, { stageWords } from "./StageBar";
import { PostLink } from "./WorkLists";

function turnedDownNote(rejected: Evidence[]): string {
  const r = rejected.at(-1)?.review;
  return r && r.status === "rejected" ? r.note : "";
}

/**
 * One promise on the deal screen: the bar, the words, and underneath (when
 * opened) each thing that counts towards it with its link and who checked
 * it. Things the app didn't make (a board, a programme advert) are logged
 * here by hand, with their link.
 */
export default function PromiseRow({ progress: p }: { progress: DeliverableProgress }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const d = p.deliverable;
  const byHand = d.counts.length === 0;
  const [open, setOpen] = useState(false);
  const [logging, setLogging] = useState(false);
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const words = stageWords(p, d.quantity === null);
  const pace = pacing(ledger, d, localIsoToday());

  const logOne = (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return setError("Say what it was, like “LED board v Westmoor Wanderers”.");
    if (link.trim()) {
      const check = checkLink(link);
      if (!check.ok) return setError(check.reason);
    }
    let failed: string | null = null;
    update((l) => {
      const logged = logByHand(l, d.id, note);
      if (!logged.ok) {
        failed = logged.error;
        return l;
      }
      if (!link.trim()) return logged.ledger;
      const linked = recordLink(logged.ledger, [logged.value.id], link, localIsoToday());
      if (!linked.ok) {
        failed = linked.error;
        return l;
      }
      return linked.ledger;
    });
    if (failed) return setError(failed);
    setNote("");
    setLink("");
    setError(null);
    setLogging(false);
    setOpen(true);
  };

  const labelOf = (placementId: string) => {
    const pl = ledger.placements.find((x) => x.id === placementId);
    return pl ? placementLabel(ledger, pl, d.what) : d.what;
  };

  return (
    <li className="sp-promise">
      <div className="sp-promise__top">
        <span className="sp-promise__what">{d.what}</span>
        <span className="sp-promise__count">
          {d.quantity !== null ? (
            <>
              <b>{Math.min(p.proven, d.quantity)}</b> / {d.quantity}
            </>
          ) : p.made ? (
            <>
              <b>{p.proven}</b> of {p.made} made
            </>
          ) : (
            "Nothing made yet"
          )}
        </span>
      </div>
      <StageBar progress={p} label={words} />
      <div className="sp-promise__meta">
        <span>{words}</span>
        <span className="muted">
          {CHANNEL_NAMES[d.channel]} · {promiseCount(d.quantity, d.unit)}
          {d.clause.ref && ` · clause ${d.clause.ref}`}
        </span>
      </div>
      {pace && (
        <div className="sp-promise__pace">
          <span>{pace.words}.</span>
          {pace.waiting > 0 && <span className="sp-promise__waiting"> {pace.waiting === 1 ? "1 post is" : `${pace.waiting} posts are`} live and waiting for a check.</span>}
          {pace.gaps.length > 0 && (
            <ul className="sp-gaps" aria-label="Matches with no post that counts">
              {pace.gaps.map((g) => (
                <li key={g.date}>{gapWords(g)}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="sp-promise__tools">
        {p.placements.length > 0 && (
          <button type="button" className="linkbtn" aria-expanded={open} aria-controls={`${uid}-posts`} onClick={() => setOpen(!open)}>
            {open ? "Hide posts" : `Show posts (${p.placements.length})`}
          </button>
        )}
        {byHand && !logging && (
          <button type="button" className="linkbtn" onClick={() => setLogging(true)}>
            Log one
          </button>
        )}
      </div>

      {logging && (
        <form className="sp-log" onSubmit={logOne} noValidate>
          <div className="field">
            <label htmlFor={`${uid}-note`}>What was it?</label>
            <input id={`${uid}-note`} value={note} onChange={(e) => setNote(e.target.value)} placeholder={d.channel === "led_board" ? "LED board v Westmoor Wanderers" : d.channel === "programme" ? "Programme v Westmoor Wanderers" : d.what} maxLength={200} autoFocus />
          </div>
          <div className="field">
            <label htmlFor={`${uid}-link`}>
              Link to where it can be seen <span className="muted">(add it now or later)</span>
            </label>
            <input id={`${uid}-link`} type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="A post or page showing it" spellCheck={false} />
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="sp-log__actions">
            <button type="submit" className="btn btn--sm">
              Save
            </button>
            <button type="button" className="btn btn--quiet btn--sm" onClick={() => setLogging(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {open && (
        <ol id={`${uid}-posts`} className="sp-posts">
          {p.placements.map((s) => (
            <li key={s.placement.id} className={`sp-post sp-post--${s.stage}`}>
              <span className="sp-post__label">{labelOf(s.placement.id)}</span>
              {s.link ? (
                <span className="sp-post__link">
                  <span className="quiet-tag">{PLATFORM_NAMES[s.link.platform]}</span> <PostLink url={s.link.url} demo={ledger.settings.demo || Boolean(ledger.settings.fanMade)} />
                  {" · "}
                  {s.stage === "proven" && s.link.review.status === "confirmed" ? `Checked by ${s.link.review.by}, ${dayMonth(s.link.review.at.slice(0, 10))}` : "Waiting for a check"}
                </span>
              ) : (
                <span className="sp-post__link">
                  {s.rejected.length > 0 && <span className="muted">Last link turned down{turnedDownNote(s.rejected) ? `: ${turnedDownNote(s.rejected)}` : ""}. </span>}
                  <LinkPrompt target={s.placement.assetId ? { assetId: s.placement.assetId } : { placementId: s.placement.id }} trigger="Paste the link" compact />
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}
