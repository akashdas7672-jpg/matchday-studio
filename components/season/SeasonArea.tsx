"use client";

import { useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import SponsorsArea from "@/components/sponsors/SponsorsArea";
import { selectTeam } from "@/lib/season/actions";
import { SPORT_NAMES } from "@/lib/sport/types";
import PackView from "./PackView";
import ResultsSection from "./ResultsSection";

/**
 * The Season area: the club's results and season memory, its sponsors, and
 * the pack. One team at a time; its sport comes from the team, so nothing
 * here asks for a sport per match.
 */

export type Section = "results" | "sponsors" | "pack";
const SECTIONS: Array<[Section, string]> = [
  ["results", "Results"],
  ["sponsors", "Sponsors"],
  ["pack", "Pack"],
];

export default function SeasonArea({ onMessage, clubHint, initial = "results" }: { onMessage: (text: string) => void; clubHint: string; initial?: Section }) {
  const { ledger, ready, update } = useSeason();
  const [section, setSection] = useState<Section>(initial);
  const teams = ledger.organisations.filter((o) => o.kind === "team" && o.sport);
  const team = teams.find((t) => t.id === ledger.settings.teamId) ?? teams[0] ?? null;
  const clubOf = (id: string | null) => ledger.organisations.find((o) => o.id === id);

  return (
    <main className="sponsors season" id="season-panel" aria-busy={!ready}>
      <div className="season__bar">
        <nav className="season__tabs" aria-label="Season">
          {SECTIONS.map(([key, label]) => (
            <button key={key} type="button" className="season__tab display" aria-current={section === key ? "page" : undefined} onClick={() => setSection(key)}>
              {label}
            </button>
          ))}
        </nav>
        {teams.length > 1 && team && (
          <label className="season__team">
            <span>Team</span>
            <select value={team.id} onChange={(e) => update((l) => selectTeam(l, e.target.value))}>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {clubOf(t.parentId)?.name} {t.name} · {SPORT_NAMES[t.sport!]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {section === "results" && (
        <div className="sponsors__inner">
          <ResultsSection onMessage={onMessage} clubHint={clubHint} onPack={() => setSection("pack")} />
        </div>
      )}
      {section === "sponsors" && <SponsorsArea onMessage={onMessage} clubHint={clubHint} />}
      {section === "pack" && (
        <div className="sponsors__inner">
          <PackView onMessage={onMessage} onResults={() => setSection("results")} />
        </div>
      )}
    </main>
  );
}
