"use client";

import { useSeason } from "@/components/SeasonProvider";
import SeasonFile from "./SeasonFile";

/**
 * The Sponsors area: Add a deal -> Confirm what was promised -> Watch it
 * fill -> Share the report. One primary action per screen, plain English.
 */
export default function SponsorsArea({ onMessage }: { onMessage: (text: string) => void }) {
  const { ready } = useSeason();
  return (
    <main className="sponsors" id="sponsors-panel" aria-busy={!ready}>
      <div className="sponsors__inner">
        <header className="sponsors__head">
          <h1 className="display">Sponsors</h1>
          <p className="sponsors__sub">What each sponsor was promised, what they got, and the links that prove it.</p>
        </header>
        <SeasonFile onMessage={onMessage} />
      </div>
    </main>
  );
}
