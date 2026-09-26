"use client";

import { useId, useRef, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { setSponsorLogo } from "@/lib/ledger/actions";
import { CHANNEL_NAMES } from "@/lib/ledger/links";
import { coversLine, money, promiseCount, sponsorName, termLine } from "@/lib/sponsors/format";
import { dealSummary } from "@/lib/sponsors/summary";
import type { Screen } from "./SponsorsArea";
import { logoFromFile } from "./logoFile";
import StageBar, { stageWords } from "./StageBar";

/** Step three: watch it fill. Every promise, how far it has got, in numbers and words. */
export default function DealView({ dealId, onGo }: { dealId: string; onGo: (s: Screen) => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const deal = ledger.deals.find((d) => d.id === dealId)!;
  const s = dealSummary(ledger, deal);
  const sponsor = sponsorName(ledger, deal.sponsorId);
  const logo = ledger.sponsors.find((x) => x.id === deal.sponsorId)?.logo ?? null;
  const [logoError, setLogoError] = useState<string | null>(null);
  const logoInput = useRef<HTMLInputElement | null>(null);

  const chooseLogo = async (file: File | undefined) => {
    setLogoError(null);
    if (!file) return;
    const r = await logoFromFile(file, `${sponsor} logo`);
    if (!r.ok) return setLogoError(r.reason);
    update((l) => {
      const done = setSponsorLogo(l, deal.sponsorId, r.logo);
      return done.ok ? done.ledger : l;
    });
  };

  return (
    <section className="sp-screen sp-deal-view" aria-labelledby={`${uid}-title`}>
      <header className="sp-screen__head">
        <button type="button" className="linkbtn sp-back" onClick={() => onGo({ name: "home" })}>
          ← Sponsors
        </button>
        <h2 id={`${uid}-title`} className="display" tabIndex={-1}>
          {sponsor}
        </h2>
        <p className="sponsors__sub">
          {coversLine(ledger, deal)} · {termLine(deal)}
          {deal.valuePence !== null && <> · {money(deal.valuePence)}</>}
          {ledger.settings.demo && <span className="quiet-tag sp-fictional">Fictional example</span>}
        </p>
        <div className="sp-logo">
          {logo && (
            <span className="sp-logo__chip">
              {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from the season, not a remote image */}
              <img src={logo.dataUrl} alt={logo.alt} />
            </span>
          )}
          <label className="linkbtn sp-file">
            {logo ? "Change logo" : "Add a logo for your graphics (optional)"}
            <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => void chooseLogo(e.target.files?.[0]).finally(() => logoInput.current && (logoInput.current.value = ""))} />
          </label>
          {logo && (
            <button
              type="button"
              className="linkbtn sp-logo__remove"
              onClick={() =>
                update((l) => {
                  const done = setSponsorLogo(l, deal.sponsorId, null);
                  return done.ok ? done.ledger : l;
                })
              }
            >
              Remove
            </button>
          )}
          {logoError && (
            <span className="error" role="alert">
              {logoError}
            </span>
          )}
        </div>
      </header>

      <div className="sp-tally" aria-label="So far">
        <span>
          <b className="display">{s.checked}</b> checked
        </span>
        <span>
          <b className="display">{s.posted}</b> posted
        </span>
        <span>
          <b className="display">{s.target}</b> promised
        </span>
      </div>

      <ol className="sp-promises">
        {s.progress.map((p) => {
          const d = p.deliverable;
          const words = stageWords(p, d.quantity === null);
          return (
            <li key={d.id} className="sp-promise">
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
            </li>
          );
        })}
      </ol>
      <button type="button" className="linkbtn" onClick={() => onGo({ name: "confirm", dealId })}>
        Add another promise from the contract
      </button>
    </section>
  );
}
