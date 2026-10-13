"use client";

import { useId, useMemo, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { addDays, localIsoToday } from "@/lib/dates";
import type { Layout } from "@/lib/graphics/common";
import { packFileName, planPack, type PackMode } from "@/lib/season/pack";
import { dateWords, rangeWords } from "@/lib/season/words";
import { WEEKDAY_NAMES, DEFAULT_WEEKLY_DAY, nextRun, seasonFinished, seasonLabel, seasonRange, seasonToShow } from "@/lib/sport/calendar";
import { currentTeam } from "./ResultsSection";
import { recordPack, runPack } from "./runPack";

/**
 * The pack: one button for any date range. A season still going is a
 * catch-up ("this season so far"); a season that's over is a rebuild. The
 * weekly pack is the same thing for the last seven days, on the team's day.
 */
export default function PackView({ onMessage, onResults }: { onMessage: (t: string) => void; onResults: () => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const current = currentTeam(ledger);
  const today = localIsoToday();
  const sport = current?.team.sport ?? "football";
  const labels = useMemo(() => {
    const own = ledger.matches.filter((m) => m.teamId === current?.team.id).map((m) => seasonLabel(sport, m.date));
    return [...new Set([seasonLabel(sport, today), ...own])].sort().reverse();
  }, [ledger.matches, current?.team.id, sport, today]);
  const [label, setLabel] = useState(() => seasonToShow(sport, today, ledger.matches.filter((m) => m.teamId === current?.team.id).map((m) => m.date)));
  const range = seasonRange(sport, label);
  // Finished: the season's window is over, or it's the last month and the last result is a fortnight old.
  const over = (lbl: string) => {
    const r = seasonRange(sport, lbl);
    const last = ledger.matches.filter((m) => m.teamId === current?.team.id && m.date >= r.from && m.date <= r.to).reduce<string | null>((a, m) => (a && a > m.date ? a : m.date), null);
    return seasonFinished(sport, lbl, last, today);
  };
  const finished = over(label);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(today > range.to ? range.to : today);
  const [style, setStyle] = useState<Layout>("scoreline");
  const [mode, setMode] = useState<PackMode>(finished ? "rebuild" : "catch_up");
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const chooseSeason = (next: string) => {
    setLabel(next);
    const r = seasonRange(sport, next);
    setFrom(r.from);
    setTo(today > r.to ? r.to : today);
    setMode(over(next) ? "rebuild" : "catch_up");
  };
  const week = { from: addDays(today, -7), to: addDays(today, -1) };

  const planned = useMemo(() => (current ? planPack(ledger, { teamId: current.team.id, from, to, mode, style, today, madeAt: new Date().toISOString() }) : null), [ledger, current, from, to, mode, style, today]);

  if (!current) {
    return (
      <section className="sp-screen">
        <h1 className="display">Pack</h1>
        <p className="sponsors__sub">Add your team and its results first.</p>
        <button type="button" className="btn btn--primary btn--touch" onClick={onResults}>
          Go to results
        </button>
      </section>
    );
  }
  const { team, club } = current;
  const plan = planned?.ok ? planned.plan : null;
  const images = plan?.jobs.filter((j) => j.kind !== "text") ?? [];
  const results = images.filter((j) => j.kind === "result" || j.kind === "cricket").length / 2;
  const catchUps = images.filter((j) => (j.kind === "result" || j.kind === "cricket") && j.catchUp).length / 2;

  const build = async (m: PackMode, f: string, tt: string) => {
    setError(null);
    const p = planPack(ledger, { teamId: team.id, from: f, to: tt, mode: m, style, today, madeAt: new Date().toISOString() });
    if (!p.ok) return setError(p.error);
    setBusy({ done: 0, total: p.plan.jobs.length });
    try {
      const built = await runPack(p.plan, (done, total) => setBusy({ done, total }));
      const url = URL.createObjectURL(built.zip);
      const a = document.createElement("a");
      a.href = url;
      a.download = packFileName(p.plan);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      update((l) => recordPack(l, club.id, built.made));
      onMessage("Pack saved. Its graphics are waiting for links under Sponsors.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The pack couldn't be made.");
    } finally {
      setBusy(null);
    }
  };

  const primaryLabel = mode === "rebuild" ? `Rebuild the ${label} season` : mode === "weekly" ? "Build this week's pack" : "Catch up this season so far";

  return (
    <section className="sp-screen pack" aria-labelledby={`${uid}-title`}>
      <header className="sp-screen__head">
        <h1 id={`${uid}-title`} className="display" tabIndex={-1}>
          Pack
        </h1>
        <p className="sponsors__sub">
          {club.name} {team.name}: every result graphic you never posted, in both formats, player of the match and season cards, captions, and what your sponsors received. A ZIP to post from, and one page for the committee.
        </p>
      </header>

      <div className="sp-form pack__controls">
        <div className="field">
          <label htmlFor={`${uid}-season`}>Season</label>
          <select id={`${uid}-season`} value={label} onChange={(e) => chooseSeason(e.target.value)}>
            {labels.map((s) => (
              <option key={s} value={s}>
                {s}
                {over(s) ? " (finished)" : " (so far)"}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${uid}-style`}>Style</label>
          <select id={`${uid}-style`} value={style} onChange={(e) => setStyle(e.target.value as Layout)}>
            <option value="scoreline">Scoreline</option>
            <option value="classic">Classic</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${uid}-from`}>From</label>
          <input id={`${uid}-from`} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-to`}>To</label>
          <input id={`${uid}-to`} type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {planned && !planned.ok && (
        <div className="notice notice--error" role="alert">
          <strong>No pack yet</strong>
          {planned.error}
        </div>
      )}
      {plan && (
        <>
          <div className="sp-tally" aria-label="In this pack">
            <span>
              <b className="display">{results}</b> results
            </span>
            <span>
              <b className="display">{catchUps}</b> posted now
            </span>
            <span>
              <b className="display">{plan.alreadyPosted.length}</b> already posted
            </span>
            <span>
              <b className="display">{images.length}</b> graphics
            </span>
          </div>
          <p className="muted pack__range">{rangeWords(from, to)} · results as the club confirmed them. Catch-ups are marked “posted now” on the graphic and in the captions.</p>
          {plan.warnings.length > 0 && (
            <div className="notice notice--warning" role="note">
              <strong>Held back</strong>
              <ul>
                {plan.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {plan.sponsors.length > 0 && (
            <ul className="work pack__sponsors" aria-label="What sponsors received">
              {plan.sponsors.map((s) => (
                <li key={s.sponsorId} className="work__row">
                  <div className="work__main">
                    <span className="work__label">{s.name}</span>
                    <span className="work__meta">
                      {s.received} live and checked · {s.inPack} in this pack{s.wouldHave ? ` · ${s.wouldHave} they'd have had if every result had been posted` : ""}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="sp-form__actions">
        <button type="button" className="btn btn--primary btn--touch" disabled={!plan || Boolean(busy)} onClick={() => void build(mode, from, to)}>
          {busy ? `Drawing ${busy.done} of ${busy.total}…` : primaryLabel}
        </button>
      </div>

      <section className="work-section" aria-labelledby={`${uid}-weekly`}>
        <div className="work-section__head">
          <h2 id={`${uid}-weekly`}>Every week</h2>
        </div>
        <p className="work-help">
          The weekly pack covers the seven days before it runs, every {WEEKDAY_NAMES[team.weeklyDay ?? DEFAULT_WEEKLY_DAY[sport]]} in the season. Next: {dateWords(nextRun(sport, team.weeklyDay, today))}. Change the day under Results › Team settings.
        </p>
        <button type="button" className="btn btn--ghost btn--sm" disabled={Boolean(busy)} onClick={() => void build("weekly", week.from, week.to)}>
          Build the last seven days now
        </button>
      </section>
    </section>
  );
}
