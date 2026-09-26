"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import { saveResult } from "@/lib/ledger/actions";
import { buildNarrativeRequest } from "@/lib/proof/narrative";
import { isValidIsoDate } from "@/lib/dates";
import { buildReport, checkSummary, readableCitations, reportFileName, reportToHtml, reportToMarkdown, type CheckedSummary } from "@/lib/sponsors/report";
import { sponsorName } from "@/lib/sponsors/format";

/**
 * Step four: share the report. Read-only figures as of a date, the one
 * measured result per deal, and the file to send: HTML (opens anywhere,
 * prints to PDF) or Markdown. The preview is the exported file itself.
 */
export default function ReportView({ sponsorId, onBack }: { sponsorId: string; onBack: () => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const today = localIsoToday();
  const [asOf, setAsOf] = useState(today);
  const validAsOf = isValidIsoDate(asOf) ? asOf : today;
  const report = useMemo(() => buildReport(ledger, sponsorId, validAsOf), [ledger, sponsorId, validAsOf]);
  const deals = ledger.deals.filter((d) => d.sponsorId === sponsorId);
  const sponsor = sponsorName(ledger, sponsorId);

  const [live, setLive] = useState(false);
  const [ai, setAi] = useState<CheckedSummary | null>(null);
  const [useAi, setUseAi] = useState(false);
  const [asking, setAsking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiText = ai?.ok && useAi ? ai.text : null;
  const html = useMemo(() => reportToHtml(report, aiText, today), [report, aiText, today]);

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((s: { liveConfigured?: boolean }) => setLive(Boolean(s.liveConfigured)))
      .catch(() => undefined);
  }, []);
  // A summary is about one set of figures; a new date means a new summary.
  useEffect(() => {
    setAi(null);
    setUseAi(false);
  }, [validAsOf]);

  const save = (text: string, type: string, name: string) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const askAi = async () => {
    setAsking(true);
    setAiError(null);
    try {
      const res = await fetch("/api/summary", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(buildNarrativeRequest(report.proof.dataset, report.proof.calc)) });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error ?? "The summary couldn't be written.");
      const checked = checkSummary(report, json.text);
      setAi(checked);
      setUseAi(checked.ok);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "The summary couldn't be written.");
    } finally {
      setAsking(false);
    }
  };

  // The preview grows to the document's height, so the page scrolls, not the frame.
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [frameH, setFrameH] = useState(1200);
  const fit = () => {
    const doc = frame.current?.contentDocument;
    if (doc?.documentElement) setFrameH(doc.documentElement.scrollHeight);
  };

  return (
    <section className="sp-screen sp-report" aria-labelledby={`${uid}-title`}>
      <header className="sp-screen__head">
        <button type="button" className="linkbtn sp-back" onClick={onBack}>
          ← {sponsor}
        </button>
        <h2 id={`${uid}-title`} className="display" tabIndex={-1}>
          Share the report
        </h2>
        <p className="sponsors__sub">What {sponsor} was promised, what they got and who checked it, with a link for every post. It&apos;s a file you send: nothing is shared from here.</p>
      </header>

      <div className="sp-report__controls">
        <div className="field sp-report__asof">
          <label htmlFor={`${uid}-asof`}>Figures as of</label>
          <input id={`${uid}-asof`} type="date" value={asOf} max={today} onChange={(e) => setAsOf(e.target.value)} />
        </div>
        <div className="sp-report__actions">
          <button type="button" className="btn btn--primary btn--touch" onClick={() => save(html, "text/html;charset=utf-8", reportFileName(report, "html"))}>
            Download report
          </button>
          <button type="button" className="btn btn--ghost btn--touch" onClick={() => save(reportToMarkdown(report, aiText, today), "text/markdown;charset=utf-8", reportFileName(report, "md"))}>
            Markdown
          </button>
        </div>
      </div>

      {deals.map((d) => (
        <ResultEditor
          key={d.id}
          dealTitle={deals.length > 1 ? d.title : null}
          result={d.result}
          onSave={(r) => {
            let failed: string | null = null;
            update((l) => {
              const done = saveResult(l, d.id, r);
              if (!done.ok) failed = done.error;
              return done.ok ? done.ledger : l;
            });
            return failed;
          }}
        />
      ))}

      {live && (
        <div className="sp-ai">
          {!ai ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void askAi()} disabled={asking}>
              {asking ? "Writing a summary…" : "Add a summary written by AI"}
            </button>
          ) : ai.ok ? (
            <label className="sp-check">
              <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} />
              <span>
                Include the AI summary
                <span className="hint">Checked: every sentence with a figure cites a row of the report.</span>
              </span>
            </label>
          ) : (
            <div className="notice notice--warning" role="status">
              <strong>The AI summary wasn&apos;t used</strong>
              It made {ai.problems.length === 1 ? "a claim" : "claims"} the report can&apos;t back up:
              <ul>
                {ai.problems.slice(0, 4).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {ai?.ok && <p className="sp-ai__text">{readableCitations(ai.text)}</p>}
          {aiError && (
            <p className="error" role="alert">
              {aiError}
            </p>
          )}
        </div>
      )}

      <div className="sp-report__preview">
        <iframe ref={frame} title={`Preview of the report for ${sponsor}`} srcDoc={html} sandbox="allow-same-origin" style={{ height: frameH }} onLoad={fit} />
      </div>
    </section>
  );
}

type Result = NonNullable<ReturnType<typeof buildReport>["deals"][number]["result"]>;

function ResultEditor({ dealTitle, result, onSave }: { dealTitle: string | null; result: Result | null; onSave: (r: Result | null) => string | null }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState(result?.label ?? "");
  const [value, setValue] = useState(result ? String(result.value) : "");
  const [unit, setUnit] = useState(result?.unit ?? "");
  const [source, setSource] = useState(result?.source ?? "");
  const [recordedAt, setRecordedAt] = useState(result?.recordedAt ?? localIsoToday());
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(value.replace(/,/g, ""));
    const failed = onSave({ label: label.trim(), value: value.trim() === "" || !Number.isFinite(n) ? -1 : n, unit: unit.trim(), source: source.trim(), recordedAt });
    if (failed) return setError(failed);
    setError(null);
    setOpen(false);
  };

  if (!open) {
    return (
      <div className="sp-result">
        <span className="sp-result__label">Measured result{dealTitle ? ` · ${dealTitle}` : ""}</span>
        {result ? (
          <span>
            <b>
              {result.value} {result.unit}
            </b>{" "}
            · {result.label} <span className="muted">({result.source})</span>{" "}
            <button type="button" className="linkbtn" onClick={() => setOpen(true)}>
              Change
            </button>{" "}
            <button type="button" className="linkbtn sp-logo__remove" onClick={() => onSave(null)}>
              Remove
            </button>
          </span>
        ) : (
          <button type="button" className="linkbtn" onClick={() => setOpen(true)}>
            Add one, like discount code uses (optional)
          </button>
        )}
      </div>
    );
  }

  return (
    <form className="sp-result sp-result--open" onSubmit={submit} noValidate>
      <div className="field sp-result__wide">
        <label htmlFor={`${uid}-label`}>What was measured?</label>
        <input id={`${uid}-label`} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Discount code RIVERSIDE10 used" maxLength={120} autoFocus />
      </div>
      <div className="field">
        <label htmlFor={`${uid}-value`}>Number</label>
        <input id={`${uid}-value`} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor={`${uid}-unit`}>Of what</label>
        <input id={`${uid}-unit`} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="redemptions" maxLength={40} />
      </div>
      <div className="field sp-result__wide">
        <label htmlFor={`${uid}-source`}>Where the number came from</label>
        <input id={`${uid}-source`} value={source} onChange={(e) => setSource(e.target.value)} placeholder="The sponsor's till report, emailed 1 Sep" maxLength={200} />
      </div>
      <div className="field">
        <label htmlFor={`${uid}-date`}>Recorded on</label>
        <input id={`${uid}-date`} type="date" value={recordedAt} onChange={(e) => setRecordedAt(e.target.value)} />
      </div>
      {error && (
        <p className="error sp-result__wide" role="alert">
          {error}
        </p>
      )}
      <div className="sp-result__actions sp-result__wide">
        <button type="submit" className="btn btn--sm">
          Save result
        </button>
        <button type="button" className="btn btn--quiet btn--sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
