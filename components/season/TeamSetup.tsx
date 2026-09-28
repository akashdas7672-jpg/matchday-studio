"use client";

import { useId, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { buildExampleSeasons } from "@/lib/demo/season";
import { setUpClub } from "@/lib/ledger/actions";
import { detectFanMade } from "@/lib/ledger/actions";
import { addTeam, selectTeam } from "@/lib/season/actions";
import { SPORTS, SPORT_NAMES, type Sport } from "@/lib/sport/types";

/** A club's team, and the sport it plays: set once here, never per match. */
export default function TeamSetup({ clubHint, hasTeams, onDone, onCancel }: { clubHint: string; hasTeams: boolean; onDone: (name: string) => void; onCancel: (() => void) | null }) {
  const { ledger, update, replace } = useSeason();
  const uid = useId();
  const [loading, setLoading] = useState(false);
  const current = ledger.organisations.find((o) => o.id === ledger.settings.clubId && o.kind === "club");
  const league = current?.parentId ? ledger.organisations.find((o) => o.id === current.parentId) : null;
  const [club, setClub] = useState(current?.name ?? clubHint);
  const [leagueName, setLeagueName] = useState(league?.name ?? "");
  const [name, setName] = useState(hasTeams ? "" : "First Team");
  const [sport, setSport] = useState<Sport>("football");
  const [youth, setYouth] = useState(false);
  const [age, setAge] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let failed: string | null = null;
    update((l) => {
      const c = setUpClub(l, club, leagueName);
      if (!c.ok) {
        failed = c.error;
        return l;
      }
      const t = addTeam(c.ledger, { clubId: c.value.clubId, name, sport, youth, ageGroup: youth && age.trim() ? age.trim().toUpperCase() : null });
      if (!t.ok) {
        failed = t.error;
        return l;
      }
      // A professional club that isn't the customer is a fan-made demo: the notice goes on everything.
      return detectFanMade(selectTeam(t.ledger, t.value.id));
    });
    if (failed) return setError(failed);
    onDone(`${club} ${name}`);
  };

  return (
    <section className="sp-screen" aria-labelledby={`${uid}-title`}>
      <header className="sp-screen__head">
        {onCancel && (
          <button type="button" className="linkbtn sp-back" onClick={onCancel}>
            ← Results
          </button>
        )}
        <h2 id={`${uid}-title`} className="display" tabIndex={-1}>
          {hasTeams ? "Add a team" : "Your team"}
        </h2>
        <p className="sponsors__sub">A club can run a football side and a cricket XI: each team plays one sport, set here once.</p>
      </header>
      <form className="sp-form" onSubmit={submit} noValidate>
        {error && (
          <div className="notice notice--error sp-form__wide" role="alert">
            <strong>Not added yet</strong>
            {error}
          </div>
        )}
        <div className="field">
          <label htmlFor={`${uid}-club`}>Club</label>
          <input id={`${uid}-club`} value={club} onChange={(e) => setClub(e.target.value)} autoComplete="organization" />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-league`}>League</label>
          <input id={`${uid}-league`} value={leagueName} onChange={(e) => setLeagueName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-name`}>Team</label>
          <input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} placeholder="First Team, Under-14s, 1st XI" />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-sport`}>Sport</label>
          <select id={`${uid}-sport`} value={sport} onChange={(e) => setSport(e.target.value as Sport)}>
            {SPORTS.map((s) => (
              <option key={s} value={s}>
                {SPORT_NAMES[s]}
              </option>
            ))}
          </select>
        </div>
        <label className="sp-check">
          <input type="checkbox" checked={youth} onChange={(e) => setYouth(e.target.checked)} />
          <span>
            Junior team
            <span className="hint">Player names, photos and individual stats stay hidden until the club confirms consent.</span>
          </span>
        </label>
        {youth && (
          <div className="field">
            <label htmlFor={`${uid}-age`}>Age group</label>
            <input id={`${uid}-age`} value={age} onChange={(e) => setAge(e.target.value)} placeholder="U12" maxLength={3} />
            <span className="hint">FA rules: U7 to U11 results and tables are never published.</span>
          </div>
        )}
        <div className="sp-form__actions sp-form__wide">
          <button type="submit" className="btn btn--primary btn--touch">
            {hasTeams ? "Add the team" : "Start the season"}
          </button>
          {!hasTeams && ledger.deals.length === 0 && (
            <button
              type="button"
              className="linkbtn"
              disabled={loading}
              onClick={async () => {
                setLoading(true);
                try {
                  replace(await buildExampleSeasons());
                  onDone("The fictional example season");
                } finally {
                  setLoading(false);
                }
              }}
            >
              {loading ? "Loading the example…" : "Load the example season"}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
