"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { locateQuote } from "@/lib/contract/document";
import { scanForInjection } from "@/lib/contract/guards";
import type { RejectedProposal } from "@/lib/contract/proposals";
import { draftFromSelection, suggestPromises, type PromiseDraft } from "@/lib/contract/suggest";
import { confirmDeliverables, setReviewer, type ConfirmedLine } from "@/lib/ledger/actions";
import { CHANNELS, CHANNEL_NAMES, type Channel } from "@/lib/ledger/links";
import type { AssetKind } from "@/lib/ledger/schema";
import { sponsorName, termLine } from "@/lib/sponsors/format";
import ContractText, { type ContractMark, type Range } from "./ContractText";

/**
 * Step two: a person confirms every promise against the contract's own
 * words. Suggestions come from common phrasing (and, with an API key, the
 * model); anything else can be highlighted. Nothing reaches the season
 * until it is ticked and a name is given.
 */

interface Line extends PromiseDraft {
  key: string;
  ticked: boolean;
  quantityText: string;
}

/** Channels a download can count towards; the rest are logged by hand. */
const COUNTED: Channel[] = ["instagram", "facebook", "x", "tiktok", "youtube", "matchday_graphics"];
const KIND_NAMES: Record<AssetKind, string> = { feed: "Square graphics", story: "Story graphics", caption: "Captions", potm: "Player of the match cards", season: "Season cards" };
const DEFAULT_COUNTS: Partial<Record<Channel, AssetKind[]>> = { matchday_graphics: ["feed", "story"] };

let keySeq = 0;
const toLine = (d: PromiseDraft): Line => ({ ...d, key: `l${++keySeq}`, ticked: false, quantityText: d.quantity === null ? "" : String(d.quantity) });
const sameSpot = (a: { start: number; end: number; channel: Channel }, b: { start: number; end: number; channel: Channel }) => a.start === b.start && a.end === b.end && a.channel === b.channel;

export default function ConfirmPromises({ dealId, onBack, onDone }: { dealId: string; onBack: () => void; onDone: (added: number) => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const deal = ledger.deals.find((d) => d.id === dealId)!;
  const text = deal.contract?.text ?? "";
  const kept = useMemo(() => ledger.deliverables.filter((d) => d.dealId === dealId), [ledger.deliverables, dealId]);
  const keptSpots = useMemo(() => kept.map((d) => ({ ...d, span: locateQuote(d.clause.quote, text) })), [kept, text]);

  const [lines, setLines] = useState<Line[]>(() =>
    suggestPromises(text)
      .filter((s) => !keptSpots.some((k) => k.span && sameSpot({ ...k.span, channel: k.channel }, s)))
      .map(toLine),
  );
  const [active, setActive] = useState<string | null>(null);
  const [selection, setSelection] = useState<Range | null>(null);
  const [name, setName] = useState(ledger.settings.reviewerName);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [asking, setAsking] = useState(false);
  const [aiNote, setAiNote] = useState<{ added: number; rejected: RejectedProposal[]; injection: string[] } | null>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const injection = useMemo(() => scanForInjection(text), [text]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/status")
      .then((r) => r.json())
      .then((s: { liveConfigured?: boolean }) => !cancelled && setLive(Boolean(s.liveConfigured)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const marks: ContractMark[] = useMemo(
    () => [
      ...keptSpots.filter((k) => k.span).map((k) => ({ id: k.id, start: k.span!.start, end: k.span!.end, tone: "kept" as const })),
      ...lines.map((l) => ({ id: l.key, start: l.start, end: l.end, tone: l.ticked ? ("ticked" as const) : ("suggested" as const) })),
    ],
    [keptSpots, lines],
  );

  const onSelection = useCallback((r: Range | null) => setSelection(r), []);
  const change = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const addDraft = (d: PromiseDraft | null) => {
    if (!d) return false;
    const line = toLine(d);
    setLines((ls) => [...ls, line].sort((a, b) => a.start - b.start));
    setActive(line.key);
    requestAnimationFrame(() => document.getElementById(`${uid}-${line.key}`)?.querySelector<HTMLInputElement>("input[type=text]")?.focus());
    return true;
  };

  const addSelection = () => {
    if (!selection) return;
    if (addDraft(draftFromSelection(text, selection.start, selection.end))) {
      window.getSelection()?.removeAllRanges();
      setSelection(null);
    }
  };

  const addPasted = () => {
    const at = locateQuote(pasted, text);
    if (!at) return setError("Those words aren't in the contract. Copy them exactly as they're written there.");
    setError(null);
    addDraft(draftFromSelection(text, at.start, at.end));
    setPasted("");
    setPasting(false);
  };

  const askAi = async () => {
    setAsking(true);
    setError(null);
    try {
      const res = await fetch("/api/contract", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? "AI suggestions didn't work this time.");
      const fresh = (json.accepted as PromiseDraft[]).filter((p) => !lines.some((l) => sameSpot(l, p)) && !keptSpots.some((k) => k.span && sameSpot({ ...k.span, channel: k.channel }, p)));
      setLines((ls) => [...ls, ...fresh.map(toLine)].sort((a, b) => a.start - b.start));
      setAiNote({ added: fresh.length, rejected: json.rejected ?? [], injection: json.injection ?? [] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI suggestions didn't work this time.");
    } finally {
      setAsking(false);
    }
  };

  const ticked = lines.filter((l) => l.ticked);
  const confirm = () => {
    const who = name.trim();
    if (!who) return setError("Add your name: the report says who confirmed each promise.");
    const bad = ticked.find((l) => !l.what.trim() || !l.unit.trim() || (l.quantityText.trim() !== "" && !/^\d{1,3}$/.test(l.quantityText.trim())) || l.quantityText.trim() === "0");
    if (bad) {
      setActive(bad.key);
      return setError(`"${bad.what || "A promise"}" needs a name, a number from 1 to 999 (or blank for every one) and what's counted.`);
    }
    const out: ConfirmedLine[] = ticked.map((l) => ({
      what: l.what.trim(),
      channel: l.channel,
      quantity: l.quantityText.trim() ? Number(l.quantityText.trim()) : null,
      unit: l.unit.trim(),
      counts: COUNTED.includes(l.channel) ? l.counts : [],
      clause: l.clause,
      periodStart: deal.termStart,
      periodEnd: deal.termEnd,
      confirmedBy: who,
    }));
    let failed: string | null = null;
    update((ld) => {
      const r = confirmDeliverables(setReviewer(ld, who), dealId, out);
      if (!r.ok) {
        failed = r.error;
        return ld;
      }
      return r.ledger;
    });
    if (failed) return setError(failed);
    onDone(out.length);
  };

  const sponsor = sponsorName(ledger, deal.sponsorId);
  const leftOut = lines.length - ticked.length;

  return (
    <section className="sp-screen sp-confirm" aria-labelledby={`${uid}-title`}>
      <header className="sp-screen__head">
        <button type="button" className="linkbtn sp-back" onClick={onBack}>
          ← {kept.length ? sponsor : "Sponsors"}
        </button>
        <h2 id={`${uid}-title`} className="display" tabIndex={-1}>
          What was promised
        </h2>
        <p className="sponsors__sub">
          {sponsor} · {termLine(deal)}. Tick each promise once you&apos;ve checked it against the contract. Select any other words in the contract to add them.
        </p>
      </header>

      {injection.suspicious && (
        <div className="notice notice--warning" role="note">
          <strong>Part of this contract talks to an AI</strong>
          It contains “{injection.matches[0]}”. It&apos;s treated as plain text, never as an instruction. Check anything suggested from that part carefully.
        </div>
      )}

      <div className="sp-confirm__grid">
        <div className="contract paper">
          <div className="contract__head">
            <span className="contract__name">{deal.contract?.name}</span>
            {kept.length > 0 && <span className="contract__key contract__key--kept">Confirmed</span>}
            <span className="contract__key contract__key--suggested">Suggested</span>
          </div>
          <ContractText text={text} marks={marks} activeId={active} onSelection={onSelection} onMark={(id) => setActive(id)} />
          {selection && (
            <div className="contract__bar" role="group" aria-label="Selected words">
              <span className="contract__picked">“{text.slice(selection.start, selection.end).replace(/\s+/g, " ").trim().slice(0, 80)}{selection.end - selection.start > 80 ? "…" : ""}”</span>
              <button type="button" className="btn btn--sm" onMouseDown={(e) => e.preventDefault()} onClick={addSelection}>
                Add as a promise
              </button>
            </div>
          )}
        </div>

        <div className="sp-lines">
          <div className="sp-lines__head">
            <h3>{lines.length ? `${lines.length} to confirm` : "Nothing suggested"}</h3>
            {live && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => void askAi()} disabled={asking}>
                {asking ? "Reading the contract…" : "Suggest with AI"}
              </button>
            )}
          </div>
          {kept.length > 0 && <p className="muted sp-lines__kept">Already confirmed: {kept.map((k) => k.what).join(", ")}.</p>}
          {aiNote && (
            <div className="notice notice--muted" role="status">
              <strong>
                AI suggested {aiNote.added} more{aiNote.rejected.length ? `, ${aiNote.rejected.length} left out` : ""}
              </strong>
              {aiNote.rejected.length > 0 && (
                <ul>
                  {aiNote.rejected.slice(0, 5).map((r, i) => (
                    <li key={i}>
                      {r.what ? `${r.what}: ` : ""}
                      {r.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {lines.length === 0 && <p className="muted">Select the words in the contract that make a promise, like “8 Instagram posts”, to add them here.</p>}

          <ol className="plines">
            {lines.map((l) => {
              const counted = COUNTED.includes(l.channel);
              return (
                <li key={l.key} id={`${uid}-${l.key}`} className={`pline${l.ticked ? " pline--ticked" : ""}${active === l.key ? " pline--active" : ""}`}>
                  <div className="pline__top">
                    <input className="pline__what" type="text" aria-label="Promise" value={l.what} onChange={(e) => change(l.key, { what: e.target.value })} onFocus={() => setActive(l.key)} maxLength={120} />
                    <button type="button" className="btn btn--quiet btn--sm" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Remove ${l.what}`}>
                      Remove
                    </button>
                  </div>
                  <button type="button" className="pline__quote" onClick={() => setActive(l.key)} aria-label={`Show clause ${l.clause.ref || ""} in the contract`}>
                    <span className="pline__ref">{l.clause.ref ? `Clause ${l.clause.ref}` : "From the text"}</span>“{l.clause.quote.replace(/\s+/g, " ")}”
                  </button>
                  <div className="pline__fields">
                    <label>
                      <span>Where</span>
                      <select
                        value={l.channel}
                        onChange={(e) => {
                          const channel = e.target.value as Channel;
                          change(l.key, { channel, counts: COUNTED.includes(channel) ? (l.counts.length ? l.counts : DEFAULT_COUNTS[channel] ?? ["feed"]) : [] });
                        }}
                      >
                        {CHANNELS.map((c) => (
                          <option key={c} value={c}>
                            {CHANNEL_NAMES[c]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>How many</span>
                      <input type="text" inputMode="numeric" className="pline__num" value={l.quantityText} placeholder="Every one" onChange={(e) => change(l.key, { quantityText: e.target.value })} />
                    </label>
                    <label>
                      <span>Of what</span>
                      <input type="text" className="pline__unit" value={l.unit} onChange={(e) => change(l.key, { unit: e.target.value })} maxLength={40} />
                    </label>
                  </div>
                  {counted && (
                    <fieldset className="pline__counts">
                      <legend>Counts when you download</legend>
                      {(Object.keys(KIND_NAMES) as AssetKind[]).map((k) => (
                        <label key={k}>
                          <input type="checkbox" checked={l.counts.includes(k)} onChange={(e) => change(l.key, { counts: e.target.checked ? [...l.counts, k] : l.counts.filter((x) => x !== k) })} />
                          {KIND_NAMES[k]}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {!counted && <p className="pline__hand">Logged by hand: add each one with its link as it happens.</p>}
                  {l.check && <p className="pline__check">{l.check}</p>}
                  <label className="pline__tick">
                    <input type="checkbox" checked={l.ticked} onChange={(e) => change(l.key, { ticked: e.target.checked })} />
                    Matches the contract
                  </label>
                </li>
              );
            })}
          </ol>

          {pasting ? (
            <div className="field sp-paste">
              <label htmlFor={`${uid}-paste`}>Words from the contract</label>
              <textarea id={`${uid}-paste`} rows={3} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Copy them exactly as the contract has them" />
              <div className="sp-paste__actions">
                <button type="button" className="btn btn--sm" onClick={addPasted}>
                  Add
                </button>
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => setPasting(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="linkbtn sp-lines__paste" onClick={() => setPasting(true)}>
              Type or paste words from the contract instead
            </button>
          )}

          <div className="sp-lines__foot">
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="field">
              <label htmlFor={`${uid}-name`}>Confirmed by</label>
              <input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" maxLength={80} />
            </div>
            <button type="button" className="btn btn--primary btn--touch" onClick={confirm} disabled={ticked.length === 0}>
              {ticked.length === 0 ? "Tick the promises to add" : ticked.length === 1 ? "Add 1 promise" : `Add ${ticked.length} promises`}
            </button>
            {ticked.length > 0 && leftOut > 0 && <p className="hint">{leftOut === 1 ? "1 line isn't ticked and will be left out." : `${leftOut} lines aren't ticked and will be left out.`}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
