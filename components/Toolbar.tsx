"use client";

import FlapNumber from "./FlapNumber";
import StartOver from "./StartOver";

export interface PrimaryAction {
  label: string;
  /** Shorter label for narrow screens. */
  short?: string;
  onClick: () => void;
}

export interface MatchLine {
  club: string;
  opponent: string;
  clubScore: number;
  opponentScore: number;
}

export type Area = "matchday" | "sponsors";

interface Props {
  /** The current match, shown as a scoreboard; null on the start screen. */
  match: MatchLine | null;
  fictional: boolean;
  primary: PrimaryAction | null;
  onStartOver: () => void;
  area: Area;
  /** Switch areas. One link: the area you're not in. */
  onArea: (area: Area) => void;
}

export default function Toolbar({ match, fictional, primary, onStartOver, area, onArea }: Props) {
  const other: Area = area === "matchday" ? "sponsors" : "matchday";
  return (
    <header className={`toolbar ${match || area === "sponsors" ? "" : "toolbar--start"}`}>
      <div className="wordmark">
        <span className="wordmark__stripe" aria-hidden="true" />
        Matchday Studio
      </div>
      {area === "sponsors" && <div className="toolbar__area display">Sponsors</div>}
      {area === "matchday" && match && (
        <div className="scoreboard" aria-label={`${match.club} ${match.clubScore}–${match.opponentScore} ${match.opponent}`}>
          <span className="scoreboard__team">{match.club}</span>
          <span className="scoreboard__score" aria-hidden="true">
            <FlapNumber value={match.clubScore} />
            <FlapNumber value={match.opponentScore} />
          </span>
          <span className="scoreboard__team">{match.opponent}</span>
          {fictional && <span className="quiet-tag">Fictional example</span>}
        </div>
      )}
      <div className="toolbar__actions">
        <a
          className="arealink"
          href={other === "sponsors" ? "?area=sponsors" : "?"}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            onArea(other);
          }}
        >
          {other === "sponsors" ? "Sponsors" : "Matchday"}
        </a>
        {area === "matchday" && match && <StartOver className="toolbar__desktop-only" onConfirm={onStartOver} />}
        {area === "matchday" && primary && (
          <button type="button" className="btn btn--primary toolbar__primary" onClick={primary.onClick}>
            {primary.label}
          </button>
        )}
      </div>
    </header>
  );
}
