"use client";

import { useId, useMemo, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import SeasonFile from "@/components/sponsors/SeasonFile";
import { localIsoToday } from "@/lib/dates";
import type { Ledger, Match, Organisation } from "@/lib/ledger/schema";
import { deleteMatch, upsertPlayer } from "@/lib/season/actions";
import type { ReadResult } from "@/lib/season/draft";
import { dateWords } from "@/lib/season/words";
import { visibilityFor } from "@/lib/sport/rights";
import { adapterFor } from "@/lib/sport/registry";
import { footballSeason } from "@/lib/sport/football/stats";
import { SPORT_NAMES, OUTCOME_LETTER } from "@/lib/sport/types";
import { seasonRange, seasonToShow } from "@/lib/sport/calendar";
import AddResults, { type Source } from "./AddResults";
import ResultPreview from "./ResultPreview";
import ReviewResults from "./ReviewResults";
import TeamSettings from "./TeamSettings";
import TeamSetup from "./TeamSetup";

type Screen = { name: "home" } | { name: "setup" } | { name: "add" } | { name: "review"; read: ReadResult & { competitions?: Array<{ name: string; teams: string[] }> }; kind: Source };

export function currentTeam(l: Ledger): { team: Organisation; club: Organisation } | null {
  const teams = l.organisations.filter((o) => o.kind === "team" && o.sport);
  const team = teams.find((t) => t.id === l.settings.teamId) ?? teams[0];
  const club = team ? l.organisations.find((o) => o.id === team.parentId) : null;
  return team && club ? { team, club } : null;
}

export default function ResultsSection({ onMessage, clubHint, onPack }: { onMessage: (t: string) => void; clubHint: string; onPack: () => void }) {
  const { ledger, ready } = useSeason();
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const current = currentTeam(ledger);

  if (!ready) return <div className="sp-loading" aria-hidden="true" />;
  if (!current || screen.name === "setup") return <TeamSetup clubHint={clubHint} hasTeams={Boolean(current)} onDone={(name) => (onMessage(`${name} added`), setScreen({ name: "home" }))} onCancel={current ? () => setScreen({ name: "home" }) : null} />;
  if (screen.name === "add") return <AddResults team={current.team} club={current.club} onBack={() => setScreen({ name: "home" })} onRead={(read, kind) => setScreen({ name: "review", read, kind })} />;
  if (screen.name === "review")
    return (
      <ReviewResults
        team={current.team}
        club={current.club}
        read={screen.read}
        kind={screen.kind}
        onBack={() => setScreen({ name: "add" })}
        onDone={(n, dup) => {
          onMessage(`${n === 1 ? "1 result confirmed" : `${n} results confirmed`}${dup ? `; ${dup} ${dup === 1 ? "was" : "were"} already in the season` : ""}`);
          setScreen({ name: "home" });
        }}
      />
    );
  return <ResultsHome team={current.team} club={current.club} onAdd={() => setScreen({ name: "add" })} onSetup={() => setScreen({ name: "setup" })} onPack={onPack} onMessage={onMessage} />;
}

function ResultsHome({ team, club, onAdd, onSetup, onPack, onMessage }: { team: Organisation; club: Organisation; onAdd: () => void; onSetup: () => void; onPack: () => void; onMessage: (t: string) => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const sport = team.sport!;
  const adapter = adapterFor(sport);
  const vis = visibilityFor(team);
  const today = localIsoToday();
  const label = seasonToShow(sport, today, ledger.matches.filter((m) => m.teamId === team.id).map((m) => m.date));
  const range = seasonRange(sport, label);
  const matches = useMemo(() => ledger.matches.filter((m) => m.teamId === team.id).sort((a, b) => b.date.localeCompare(a.date)), [ledger.matches, team.id]);
  const inSeason = matches.filter((m) => m.date >= range.from && m.date <= range.to);
  const view = useMemo(() => adapter.season(inSeason.filter((m) => m.reviewed), { players: ledger.players.filter((p) => p.teamId === team.id), individuals: vis.individuals, locale: "en-GB" }), [adapter, inSeason, ledger.players, team.id, vis.individuals]);
  const [removing, setRemoving] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const scorers = sport === "football" ? footballSeason(inSeason.filter((m): m is Extract<Match, { sport: "football" }> => m.sport === "football" && m.reviewed !== null), ledger.players.filter((p) => p.teamId === team.id)).scorers : [];
  const isNew = (name: string) => ledger.players.some((p) => p.teamId === team.id && p.name === name && p.goalsBefore === 0);

  return (
    <section className="sp-screen season-home" aria-labelledby={`${uid}-title`}>
      <header className="sp-head">
        <div>
          <h1 id={`${uid}-title`} className="display" tabIndex={-1}>
            {club.name} <span className="season-home__team">{team.name}</span>
          </h1>
          <p className="sponsors__sub">
            {SPORT_NAMES[sport]} · season {label}
            {team.youth && <span className="quiet-tag sp-fictional">Junior{team.ageGroup ? ` ${team.ageGroup}` : ""}</span>}
            {ledger.settings.demo && <span className="quiet-tag sp-fictional">Fictional example</span>}
          </p>
        </div>
        <button type="button" className="btn btn--primary btn--touch" onClick={onAdd}>
          Add results
        </button>
      </header>

      {vis.reason && (
        <p className="notice notice--warning" role="note">
          {vis.reason}
        </p>
      )}

      {inSeason.length === 0 ? (
        <div className="season-empty">
          <p className="sponsors__sub">No results yet this season. Paste the season so far, type one result, or use a league secretary&apos;s CSV.</p>
        </div>
      ) : (
        <>
          <div className="season-numbers" aria-label="Season so far">
            {view.numbers.map((n) => (
              <span key={n.label}>
                <b className="display">{n.value}</b>
                {n.label.toLowerCase()}
              </span>
            ))}
          </div>
          {view.form.length > 0 && (
            <p className="season-form">
              <span>Form</span>
              {view.form.map((o, i) => (
                <b key={i} className={`form-chip form-chip--${o}`} title={o}>
                  {OUTCOME_LETTER[o]}
                </b>
              ))}
            </p>
          )}
          {(view.leaders.length > 0 || view.milestones.length > 0) && (
            <div className="season-memory">
              {view.leaders.map((ld) => (
                <p key={ld.slug} className="season-leader">
                  <span className="display">{ld.title}</span> {ld.name} · {ld.value} {ld.unit.toLowerCase()}
                </p>
              ))}
              {view.milestones.length > 0 && (
                <ul className="season-milestones">
                  {view.milestones.map((m, i) => (
                    <li key={i}>{m.text}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <p>
            <button type="button" className="linkbtn" onClick={onPack}>
              Build a pack from these results
            </button>
          </p>

          <section className="work-section" aria-labelledby={`${uid}-results`}>
            <div className="work-section__head">
              <h2 id={`${uid}-results`}>
                Results <span className="work-count">{matches.length}</span>
              </h2>
            </div>
            <ul className="work">
              {matches.map((m) => {
                const checks = m.flags.filter((f) => f.level === "check").length;
                const opp = m.ourSide === "home" ? m.away : m.home;
                return (
                  <li key={m.id} className="work__row">
                    <div className="work__main">
                      <span className="work__label">
                        {m.home} {adapter.scoreText(m) || "v"} {m.away}
                      </span>
                      <span className="work__meta">
                        {dateWords(m.date, "en-GB", "long")} · {adapter.counts(m) ? OUTCOME_LETTER[adapter.outcome(m)] : m.sport === "football" ? m.football.status : ""}
                        {m.playerOfMatch && vis.individuals && ` · player of the match ${m.playerOfMatch}`}
                        {checks > 0 && ` · ${checks} read with a check`}
                      </span>
                    </div>
                    {removing === m.id ? (
                      <span className="startover__ask" role="group" aria-label={`Remove the result v ${opp}?`}>
                        <span>Remove it?</span>
                        <button
                          type="button"
                          className="btn btn--danger btn--sm"
                          onClick={() => {
                            update((l) => deleteMatch(l, m.id));
                            setRemoving(null);
                            onMessage("Result removed");
                          }}
                        >
                          Remove
                        </button>
                        <button type="button" className="btn btn--quiet btn--sm" onClick={() => setRemoving(null)}>
                          Keep
                        </button>
                      </span>
                    ) : (
                      <span className="work__turn">
                        {adapter.hasResultGraphic(m) && vis.results && (
                          <button type="button" className="linkbtn" aria-expanded={previewing === m.id} onClick={() => setPreviewing(previewing === m.id ? null : m.id)}>
                            Graphic
                          </button>
                        )}{" "}
                        <button type="button" className="linkbtn" onClick={() => setRemoving(m.id)}>
                          Remove
                        </button>
                      </span>
                    )}
                    {previewing === m.id && <ResultPreview matchId={m.id} label={`${m.home} ${adapter.scoreText(m)} ${m.away}`} onClose={() => setPreviewing(null)} />}
                  </li>
                );
              })}
            </ul>
          </section>

          {vis.individuals && scorers.length > 0 && (
            <section className="work-section" aria-labelledby={`${uid}-players`}>
              <div className="work-section__head">
                <h2 id={`${uid}-players`}>Scorers</h2>
              </div>
              <p className="work-help">Tick a player who joined this season: their first goal becomes “first goal for the club”.</p>
              <ul className="work">
                {scorers.map((s) => (
                  <li key={s.name} className="work__row">
                    <div className="work__main">
                      <span className="work__label">{s.name}</span>
                      <span className="work__meta">
                        {s.goals} {s.goals === 1 ? "goal" : "goals"}
                        {s.penalties ? ` (${s.penalties} pen)` : ""} · scored in {s.matches}
                      </span>
                    </div>
                    <label className="sp-check season-new">
                      <input type="checkbox" checked={isNew(s.name)} onChange={(e) => update((l) => { const r = upsertPlayer(l, { teamId: team.id, name: s.name, goalsBefore: e.target.checked ? 0 : null }); return r.ok ? r.ledger : l; })} />
                      <span>New this season</span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <TeamSettings team={team} club={club} onMessage={onMessage} />
      <p>
        <button type="button" className="linkbtn" onClick={onSetup}>
          Add another team
        </button>
      </p>
      <SeasonFile onMessage={onMessage} />
    </section>
  );
}
