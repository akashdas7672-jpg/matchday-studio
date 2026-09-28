"use client";

import { useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import { buildExampleSeasons } from "@/lib/demo/season";
import { coversLine, sponsorName, termLine } from "@/lib/sponsors/format";
import { dealState, dealSummary } from "@/lib/sponsors/summary";
import { gapWords, gapsFor } from "@/lib/sponsors/gaps";
import type { Screen } from "./SponsorsArea";
import StageBar from "./StageBar";
import WorkLists from "./WorkLists";

const STEPS = [
  ["Add a deal", "Paste the contract, or the email where it was agreed."],
  ["Confirm what was promised", "Tick each promise against the contract's own words."],
  ["Watch it fill", "Every graphic you download counts. Paste the live link to prove it."],
  ["Share the report", "Promised, delivered and checked, with a link for each post."],
] as const;

export default function SponsorsHome({ onGo, onMessage }: { onGo: (s: Screen) => void; onMessage: (text: string) => void }) {
  const { ledger, ready, replace, unreadable } = useSeason();
  const [loading, setLoading] = useState(false);
  const today = localIsoToday();
  const deals = [...ledger.deals].sort((a, b) => Number(b.primary) - Number(a.primary) || a.termStart.localeCompare(b.termStart));
  const gaps = gapsFor(ledger, today);

  const loadExample = async () => {
    setLoading(true);
    try {
      replace(await buildExampleSeasons());
      onMessage("Example season loaded. It's fictional.");
    } finally {
      setLoading(false);
    }
  };

  if (!ready) return <div className="sp-loading" aria-hidden="true" />;

  if (deals.length === 0) {
    return (
      <section className="sp-empty" aria-labelledby="sp-title">
        <h1 id="sp-title" className="display" tabIndex={-1}>
          Sponsors
        </h1>
        <p className="sponsors__sub">Show each sponsor what they were promised, what they got, and the links that prove it.</p>
        <ol className="sp-steps">
          {STEPS.map(([title, body], i) => (
            <li key={title}>
              <span className="sp-steps__n display" aria-hidden="true">
                {i + 1}
              </span>
              <strong>{title}</strong>
              <span>{body}</span>
            </li>
          ))}
        </ol>
        <div className="sp-empty__actions">
          <button type="button" className="btn btn--primary btn--touch" onClick={() => onGo({ name: "add" })} disabled={Boolean(unreadable)}>
            Add a deal
          </button>
          <button type="button" className="linkbtn" onClick={() => onGo({ name: "import" })} disabled={Boolean(unreadable)}>
            Import from spreadsheet
          </button>
          <button type="button" className="linkbtn" onClick={() => void loadExample()} disabled={loading || Boolean(unreadable)}>
            {loading ? "Loading the example…" : "Load the example season"}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="sp-home" aria-labelledby="sp-title">
      <header className="sp-head">
        <div>
          <h1 id="sp-title" className="display" tabIndex={-1}>
            Sponsors
          </h1>
          <p className="sponsors__sub">
            What each sponsor was promised, what they got, and the links that prove it.
            {ledger.settings.demo && <span className="quiet-tag sp-fictional">Fictional example</span>}
          </p>
        </div>
        <span className="sp-head__actions">
          <button type="button" className="linkbtn" onClick={() => onGo({ name: "import" })} disabled={Boolean(unreadable)}>
            Import from spreadsheet
          </button>
          <button type="button" className="btn btn--primary btn--touch" onClick={() => onGo({ name: "add" })} disabled={Boolean(unreadable)}>
            Add a deal
          </button>
        </span>
      </header>
      <ul className="sp-deals" aria-label="Deals">
        {deals.map((deal) => {
          const s = dealSummary(ledger, deal);
          const state = dealState(deal, today);
          const words = s.promises === 0 ? "Nothing confirmed yet" : `${s.checked} of ${s.target} checked · ${s.promises} ${s.promises === 1 ? "promise" : "promises"}`;
          return (
            <li key={deal.id}>
              <button type="button" className="sp-deal" onClick={() => onGo(s.promises ? { name: "deal", dealId: deal.id } : { name: "confirm", dealId: deal.id })}>
                <span className="sp-deal__top">
                  <span className="sp-deal__name display">{sponsorName(ledger, deal.sponsorId)}</span>
                  {deal.primary && <span className="quiet-tag">Main sponsor</span>}
                  {state !== "running" && <span className="quiet-tag">{state === "ended" ? "Ended" : "Starts later"}</span>}
                </span>
                <span className="sp-deal__meta">
                  {coversLine(ledger, deal)} · {termLine(deal)}
                </span>
                {s.promises > 0 && <StageBar progress={{ target: s.target, made: s.progress.reduce((n, p) => n + Math.min(p.made, p.target), 0), posted: s.posted, proven: s.checked }} label={words} />}
                <span className="sp-deal__words">{words}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {gaps.length > 0 && (
        <section className="work-section" aria-labelledby="sp-gaps">
          <div className="work-section__head">
            <h2 id="sp-gaps">
              Gaps <span className="work-count">{gaps.length}</span>
            </h2>
          </div>
          <p className="work-help">Matches with no post that counts toward a promise made per match.</p>
          <ul className="work">
            {gaps.map((g) => {
              const deal = ledger.deals.find((d) => d.id === g.dealId);
              return (
                <li key={`${g.deliverable.id}-${g.gap.date}`} className="work__row">
                  <div className="work__main">
                    <span className="work__label">
                      {deal ? sponsorName(ledger, deal.sponsorId) : ""}: {g.deliverable.what}
                    </span>
                    <span className="work__meta">{gapWords(g.gap)}</span>
                  </div>
                  {deal && (
                    <button type="button" className="linkbtn work__turn" onClick={() => onGo({ name: "deal", dealId: deal.id })}>
                      Open
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <WorkLists />
    </section>
  );
}
