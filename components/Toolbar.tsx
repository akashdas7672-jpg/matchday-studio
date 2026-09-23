"use client";

import type { LiveStatus, Mode } from "./ReviewPanel";
import { AnimatedCounter } from "./ui/animated-counter";
import { DeleteButton } from "./ui/delete-button";

interface Props {
  /** Current match for the status line, or null when nothing is loaded. */
  match: { club: string; clubScore: number; opponentScore: number; opponent: string } | null;
  statusSub: string | null;
  mode: Mode;
  liveStatus: LiveStatus | null;
  onLoadExample: () => void;
  onStartBlank: () => void;
  onExport: () => void;
  exportEnabled: boolean;
}

export function modeText(mode: Mode, liveStatus: LiveStatus | null): string {
  if (mode === "live") return liveStatus?.liveConfigured ? `Live AI · ${liveStatus.model}` : "Live AI · not configured";
  return "Sample mode · templates, no AI";
}

export default function Toolbar({ match, statusSub, mode, liveStatus, onLoadExample, onStartBlank, onExport, exportEnabled }: Props) {
  return (
    <header className="toolbar" role="banner">
      <div className="wordmark" aria-label="Matchday Studio">
        Matchday Studio
      </div>
      <div className="toolbar__status" aria-live="polite">
        {match ? (
          <>
            <strong className="toolbar__match">
              <span className="toolbar__team">{match.club}</span>
              <span className="toolbar__score">
                <AnimatedCounter value={match.clubScore} duration={0.45} />
                <span aria-hidden="true">–</span>
                <span className="sr-only"> to </span>
                <AnimatedCounter value={match.opponentScore} duration={0.45} />
              </span>
              <span className="toolbar__team">{match.opponent}</span>
            </strong>
            <span>{statusSub}</span>
          </>
        ) : (
          <>
            <strong>No match loaded</strong>
            <span>Start with a fictional match or your own facts</span>
          </>
        )}
      </div>
      <span className="mode-text toolbar__desktop-only" title="Generation mode for copy">
        {modeText(mode, liveStatus)}
      </span>
      <div className="toolbar__actions">
        <button type="button" className="btn btn--quiet toolbar__desktop-only" onClick={onLoadExample}>
          Fictional match
        </button>
        <DeleteButton
          className="toolbar__desktop-only"
          label="Start over: clear this match"
          confirmLabel="Yes, clear facts, photo and copy"
          cancelLabel="Keep this match"
          confirmedMessage="Match cleared"
          cancelledMessage="Match kept"
          onConfirm={onStartBlank}
        />
        <button type="button" className="btn btn--primary" onClick={onExport} disabled={!exportEnabled} title={exportEnabled ? "Open export tray" : "Complete the match facts to export"}>
          Export
        </button>
      </div>
    </header>
  );
}
