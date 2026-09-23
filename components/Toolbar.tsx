"use client";

import StartOver from "./StartOver";

export interface PrimaryAction {
  label: string;
  /** Shorter label for narrow screens. */
  short?: string;
  onClick: () => void;
}

interface Props {
  /** "Riverside Athletic 2–1 Harbourside Rovers", or null before anything is loaded. */
  title: string | null;
  fictional: boolean;
  primary: PrimaryAction | null;
  onStartOver: () => void;
}

export default function Toolbar({ title, fictional, primary, onStartOver }: Props) {
  return (
    <header className="toolbar">
      <div className="wordmark">Matchday Studio</div>
      <div className="toolbar__status">
        {title && <strong>{title}</strong>}
        {fictional && <span className="quiet-tag">Fictional example</span>}
      </div>
      <div className="toolbar__actions">
        {title && <StartOver className="toolbar__desktop-only" onConfirm={onStartOver} />}
        {primary && (
          <button type="button" className="btn btn--primary" onClick={primary.onClick}>
            <span className="label-long">{primary.label}</span>
            <span className="label-short">{primary.short ?? primary.label}</span>
          </button>
        )}
      </div>
    </header>
  );
}
