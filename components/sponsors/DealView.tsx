"use client";

import { useId, useRef, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { setDealTier, setSponsorLogo } from "@/lib/ledger/actions";
import { INVENTORY, PLACEMENT, TIERS, TIER_NAMES, dealTier, type Tier } from "@/lib/sport/sponsorship";
import { coversLine, money, sponsorName, termLine } from "@/lib/sponsors/format";
import { dealSummary } from "@/lib/sponsors/summary";
import type { Screen } from "./SponsorsArea";
import { logoFromFile } from "./logoFile";
import PromiseRow from "./PromiseRow";

/** Step three: watch it fill. Every promise, how far it has got, in numbers and words. */
export default function DealView({ dealId, onGo }: { dealId: string; onGo: (s: Screen) => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const deal = ledger.deals.find((d) => d.id === dealId)!;
  const s = dealSummary(ledger, deal);
  const sponsor = sponsorName(ledger, deal.sponsorId);
  const logo = ledger.sponsors.find((x) => x.id === deal.sponsorId)?.logo ?? null;
  const [logoError, setLogoError] = useState<string | null>(null);
  const tier = dealTier(deal);
  // What the club's teams play decides what else it could sell (league deals: every sport in the league).
  const org = ledger.organisations.find((o) => o.id === deal.orgId);
  const sports = [...new Set(ledger.organisations.filter((o) => o.kind === "team" && o.sport && (o.parentId === org?.id || ledger.organisations.some((c) => c.id === o.parentId && c.parentId === org?.id))).map((o) => o.sport!))];
  const promised = new Set(ledger.deliverables.filter((d) => d.dealId === deal.id).map((d) => d.channel));
  // Already promised, by channel or in the promise's own words ("player-of-the-match card"): not suggested again.
  const promisedWords = ledger.deliverables.filter((d) => d.dealId === deal.id).map((d) => `${d.what} ${d.assetType ?? ""}`.toLowerCase().replace(/[-_]/g, " ")).join(" | ");
  const suggestions = sports.flatMap((sp) => INVENTORY[sp]).filter((x) => !promised.has(x.channel) && !(x.channel === "player_of_match" && /\bpotm\b|player of the match/.test(promisedWords)));
  const where = (t: Tier) => {
    const on = (["feed", "potm", "season"] as const).filter((k) => PLACEMENT[k][t] !== "none");
    const names = { feed: "result graphics", potm: "player of the match cards", season: "season cards" };
    return on.length ? `On ${on.map((k) => names[k]).join(", ")}${PLACEMENT.feed[t] === "main" ? ", named in captions" : PLACEMENT.feed[t] === "powered_by" ? ", as POWERED BY and in captions" : ""}.` : "Not on graphics.";
  };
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

      <div className="sp-form sp-tier">
        <div className="field">
          <label htmlFor={`${uid}-tier`}>Tier</label>
          <select
            id={`${uid}-tier`}
            value={tier}
            onChange={(e) =>
              update((l) => {
                const done = setDealTier(l, deal.id, e.target.value as Tier);
                return done.ok ? done.ledger : l;
              })
            }
          >
            {TIERS.map((x) => (
              <option key={x} value={x}>
                {TIER_NAMES[x]}
              </option>
            ))}
          </select>
          <span className="hint">{where(tier)}</span>
        </div>
      </div>

      <div className="sp-deal-view__share">
        <button type="button" className="btn btn--primary btn--touch" onClick={() => onGo({ name: "report", dealId })} disabled={s.promises === 0}>
          Share the report
        </button>
      </div>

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
        {s.progress.map((p) => (
          <PromiseRow key={p.deliverable.id} progress={p} />
        ))}
      </ol>
      {deal.contract ? (
        <button type="button" className="linkbtn" onClick={() => onGo({ name: "confirm", dealId })}>
          Add another promise from the contract
        </button>
      ) : (
        <p className="work-help">No contract attached: these promises came from the club&apos;s spreadsheet, in its words.</p>
      )}

      {suggestions.length > 0 && (
        <section className="work-section" aria-labelledby={`${uid}-sell`}>
          <div className="work-section__head">
            <h3 id={`${uid}-sell`}>What else clubs like yours sell</h3>
          </div>
          <ul className="work">
            {suggestions.map((x) => (
              <li key={x.id} className="work__row">
                <div className="work__main">
                  <span className="work__label">{x.name}</span>
                  <span className="work__meta">{x.note}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
