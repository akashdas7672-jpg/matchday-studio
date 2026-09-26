"use client";

import { useId, useRef, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import { DEMO_FOOTBALL_PASTE } from "@/lib/demo/football";
import type { Organisation } from "@/lib/ledger/schema";
import type { ReadContext, ReadResult } from "@/lib/season/draft";
import { seasonLabel } from "@/lib/sport/calendar";
import { csvTemplate, readFootballCsv } from "@/lib/sport/football/csv";
import { adapterFor } from "@/lib/sport/registry";
import { PlayCricketSource, ScorecardForm } from "./CricketSources";

/**
 * Results in, from what the club already has. Football: nothing is fetched
 * or scraped (England has no official grassroots results feed, and FA
 * Full-Time's terms forbid scraping). Cricket: the club's own Play-Cricket
 * data through the documented API, with the club's token, server-side.
 * Everything read goes to the review step next.
 */

export type Source = "paste" | "sentence" | "csv" | "play-cricket" | "form";

const SOURCES: Record<"football" | "cricket", Array<readonly [Source, string, string]>> = {
  football: [
    ["paste", "Paste your season so far", "One result per line: copied from your own results page, a spreadsheet or WhatsApp."],
    ["sentence", "One result", "A sentence, like “We beat Harbourside 2-1, Okafor and Elsworth scored”."],
    ["csv", "A league secretary's CSV", "Every club's results in the template. Lets the app work out a league table."],
  ],
  cricket: [
    ["play-cricket", "From Play-Cricket", "Your club's results and scorecards, with the club's own Play-Cricket token."],
    ["paste", "Paste your season so far", "One result per line, like “Riverside CC 212/7 (45 ov) v Harbourside CC 189 (43.1 ov)”."],
    ["sentence", "One result", "A sentence, like “Won by 5 wickets chasing 187. Sam 64 not out, Priya 3-22”."],
    ["form", "Type in a scorecard", "Totals, our batting and bowling, for one match."],
  ],
};
export type ReadOut = ReadResult & { competitions?: Array<{ name: string; teams: string[] }> };

export default function AddResults({ team, club, onBack, onRead }: { team: Organisation; club: Organisation; onBack: () => void; onRead: (r: ReadOut, kind: Source) => void }) {
  const { ledger } = useSeason();
  const uid = useId();
  const [source, setSource] = useState<Source>(team.sport === "cricket" ? "play-cricket" : "paste");
  const [text, setText] = useState("");
  const [sentence, setSentence] = useState("");
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const sport = team.sport!;
  const adapter = adapterFor(sport);
  const today = localIsoToday();
  const ctx: ReadContext = { clubName: club.name, teamName: team.name, aliases: [...club.aliases, ...team.aliases], seasonLabel: seasonLabel(sport, today), today };

  const read = () => {
    setError(null);
    if (source === "paste") {
      if (!text.trim()) return setError("Paste some results first: one per line.");
      const r = adapter.readPaste(text, ctx);
      if (!r.drafts.length) return setError(r.unread.length ? "None of those lines read as a result. Each line needs the two teams and a score (or postponed)." : "Paste some results first.");
      return onRead(r, "paste");
    }
    if (source === "sentence") {
      const r = adapter.readSentence(sentence, ctx);
      if (typeof r === "string") return setError(r);
      return onRead({ drafts: [r], unread: [] }, "sentence");
    }
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) return setError("Use a .csv file (from Excel or Google Sheets: File › Download › CSV).");
    const r = readFootballCsv(await file.text(), ctx);
    if (r.problem) return setError(r.problem);
    if (!r.drafts.length) return setError("That file has no results in it yet.");
    onRead(r, "csv");
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([csvTemplate()], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "results-template.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="sp-screen" aria-labelledby={`${uid}-title`}>
      <header className="sp-screen__head">
        <button type="button" className="linkbtn sp-back" onClick={onBack}>
          ← Results
        </button>
        <h2 id={`${uid}-title`} className="display" tabIndex={-1}>
          Add results
        </h2>
        <p className="sponsors__sub">
          {club.name} {team.name}. Everything you add is checked on the next screen before it counts.
        </p>
      </header>

      <fieldset className="season-sources">
        <legend className="sr-only">Where the results come from</legend>
        {SOURCES[sport].map(([key, title, help]) => (
          <label key={key} className={`season-source${source === key ? " season-source--on" : ""}`}>
            <input type="radio" name={`${uid}-source`} checked={source === key} onChange={() => setSource(key)} />
            <span>
              <b>{title}</b>
              <span className="hint">{help}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {error && (
        <div className="notice notice--error" role="alert">
          <strong>Not read yet</strong>
          {error}
        </div>
      )}

      {source === "paste" && (
        <div className="field">
          <label htmlFor={`${uid}-paste`}>Your results</label>
          <textarea id={`${uid}-paste`} className="sp-contract-input" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={sport === "cricket" ? "25/04/2026 Riverside CC 212/7 (45 ov) v Harbourside CC 189 (43.1 ov), won by 23 runs\n2 May: Won by 4 wickets at Eastfield CC. They were all out for 156, we made 157/6\n23 May: washed out v Millford CC" : "Sat 8 Aug: Riverside Athletic 2-0 Westmoor Wanderers (Okafor, Elsworth pen)\n15/08/2026 St Anne's 1-0 Riverside Athletic\n12 Sep Oakfield Town v Riverside Athletic - postponed"} spellCheck={false} />
          <span className="hint">
            {sport === "cricket" ? "Totals as runs/wickets, like 187/6 (a total written 6/187 is flagged to check). Performers like “Sam 64*” or “Priya 3-22”." : "Scores home side first. Scorers in brackets or after “Goals:”; “pen” for a penalty, “og” for an own goal."}{" "}
            {ledger.settings.demo && sport === "football" && (
              <button type="button" className="linkbtn" onClick={() => setText(DEMO_FOOTBALL_PASTE)}>
                Use the example results
              </button>
            )}
          </span>
        </div>
      )}
      {source === "sentence" && (
        <div className="field">
          <label htmlFor={`${uid}-sentence`}>What happened?</label>
          <input id={`${uid}-sentence`} value={sentence} onChange={(e) => setSentence(e.target.value)} placeholder={sport === "cricket" ? "16 May at Castleview CC: won by 5 wickets chasing 187. Sam 64 not out, Priya 3-22" : "Sat 19 Sep: we drew 3-3 at home to Kingsbridge, Okafor 2 (1 pen) and Lee scored"} />
        </div>
      )}
      {source === "csv" && (
        <div className="field">
          <span className="hint">
            For a league secretary: fill in the template for every club (one row per match), save it as CSV, and choose it here.{" "}
            <button type="button" className="linkbtn" onClick={downloadTemplate}>
              Download the CSV template
            </button>
          </span>
          <label className="btn btn--ghost season-file">
            Choose the CSV file
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void readFile(e.target.files?.[0]).finally(() => fileRef.current && (fileRef.current.value = ""))} />
          </label>
        </div>
      )}

      {source === "play-cricket" && <PlayCricketSource ctx={ctx} demo={ledger.settings.demo} onRead={(r) => onRead(r, "play-cricket")} />}
      {source === "form" && <ScorecardForm ctx={ctx} onRead={(r) => onRead(r, "form")} />}

      {(source === "paste" || source === "sentence") && (
        <div className="sp-form__actions">
          <button type="button" className="btn btn--primary btn--touch" onClick={read}>
            Read the results
          </button>
        </div>
      )}
    </section>
  );
}
