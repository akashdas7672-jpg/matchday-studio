"use client";

import { useId, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import type { Organisation } from "@/lib/ledger/schema";
import { updateClub, updateTeam } from "@/lib/season/actions";
import { DEFAULT_WEEKLY_DAY, WEEKDAY_NAMES, nextRun } from "@/lib/sport/calendar";
import { dateWords } from "@/lib/season/words";

/** Junior status and consent, the weekly pack day, and other names the results use. Kept out of the way until opened. */
export default function TeamSettings({ team, club, onMessage }: { team: Organisation; club: Organisation; onMessage: (t: string) => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const [who, setWho] = useState(ledger.settings.reviewerName);
  const sport = team.sport!;
  const day = team.weeklyDay ?? DEFAULT_WEEKLY_DAY[sport];
  const save = (patch: Parameters<typeof updateTeam>[2]) =>
    update((l) => {
      const r = updateTeam(l, team.id, patch);
      if (!r.ok) onMessage(r.error);
      return r.ok ? r.ledger : l;
    });

  return (
    <details className="season-settings">
      <summary>Team settings</summary>
      <div className="season-settings__body">
        <div className="field">
          <label htmlFor={`${uid}-day`}>Weekly pack day</label>
          <select id={`${uid}-day`} value={day} onChange={(e) => save({ weeklyDay: Number(e.target.value) })}>
            {WEEKDAY_NAMES.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
          <span className="hint">Next weekly pack: {dateWords(nextRun(sport, team.weeklyDay, localIsoToday()))}.</span>
        </div>
        <div className="field">
          <label htmlFor={`${uid}-aliases`}>Other names in results</label>
          <input id={`${uid}-aliases`} defaultValue={club.aliases.join(", ")} placeholder="Riverside, RAFC" onBlur={(e) => update((l) => { const r = updateClub(l, club.id, { aliases: e.target.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10) }); return r.ok ? r.ledger : l; })} />
        </div>
        <label className="sp-check">
          <input type="checkbox" checked={team.youth} onChange={(e) => save({ youth: e.target.checked, consent: e.target.checked ? team.consent : null })} />
          <span>Junior team</span>
        </label>
        {team.youth && (
          <>
            <div className="field">
              <label htmlFor={`${uid}-age`}>Age group</label>
              <input id={`${uid}-age`} defaultValue={team.ageGroup ?? ""} placeholder="U12" maxLength={3} onBlur={(e) => save({ ageGroup: e.target.value.trim() ? e.target.value.trim().toUpperCase() : null })} />
            </div>
            <fieldset className="season-consent">
              <legend>Consent the club has on file</legend>
              <label className="sp-check">
                <input type="checkbox" checked={Boolean(team.consent?.individualStats)} onChange={(e) => who.trim() && save({ consent: { photos: Boolean(team.consent?.photos), individualStats: e.target.checked, by: who.trim(), at: new Date().toISOString() } })} disabled={!who.trim()} />
                <span>Names and individual stats</span>
              </label>
              <label className="sp-check">
                <input type="checkbox" checked={Boolean(team.consent?.photos)} onChange={(e) => who.trim() && save({ consent: { photos: e.target.checked, individualStats: Boolean(team.consent?.individualStats), by: who.trim(), at: new Date().toISOString() } })} disabled={!who.trim()} />
                <span>Player photos</span>
              </label>
              <div className="field">
                <label htmlFor={`${uid}-who`}>Confirmed by</label>
                <input id={`${uid}-who`} value={who} onChange={(e) => setWho(e.target.value)} placeholder="Your name" />
              </div>
              {team.consent && (
                <p className="hint">
                  Confirmed by {team.consent.by} on {dateWords(team.consent.at.slice(0, 10))}.
                </p>
              )}
            </fieldset>
          </>
        )}
      </div>
    </details>
  );
}
