"use client";

import { useId, useMemo } from "react";
import { COPY_LIMITS, describeCopyIssues, type Brief, type Pack, type PackCopy } from "@/lib/schemas";
import { factGuard } from "@/lib/factGuard";
import { spokenSeconds, wordCount } from "@/lib/copyPack";
import { AnimatedCounter } from "./ui/animated-counter";

interface Props {
  brief: Brief;
  pack: Pack;
  copy: PackCopy;
  edited: boolean;
  loading: boolean;
  stale: boolean;
  onCopyChange: (copy: PackCopy) => void;
  onReset: () => void;
  onRegenerate: () => void;
  onRecheck: () => void;
  onOpenExport: () => void;
  mode: "sample" | "live";
}

/** Problems with the copy as it stands right now: schema limits plus the heuristic guard. */
export function currentCopyProblems(brief: Brief, copy: PackCopy): string[] {
  return [...describeCopyIssues(copy), ...factGuard(brief, copy).problems];
}

function timeOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export default function PackEditor({ brief, pack, copy, edited, loading, stale, onCopyChange, onReset, onRegenerate, onRecheck, onOpenExport, mode }: Props) {
  const id = useId();
  const vo = wordCount(copy.voiceover);
  const secs = spokenSeconds(copy.voiceover);
  const problems = useMemo(() => currentCopyProblems(brief, copy), [brief, copy]);
  const generatedProblems = useMemo(() => currentCopyProblems(brief, pack.copy), [brief, pack]);
  const checkedAt = timeOf(pack.generatedAt);

  return (
    <>
      <div className="sheet__head">
        <h2>Copy</h2>
        <span className="tagline">
          <span className={`dot ${pack.source === "live-ai" ? "dot--live" : ""}`} />
          {pack.source === "live-ai" ? (
            <>
              <b>Live AI output</b> · {pack.model} · checked {checkedAt}
            </>
          ) : (
            <>
              <b>Sample mode</b> · template output · checked {checkedAt}
            </>
          )}
          {edited && (
            <>
              <span className="dot dot--edited" />
              <b>Edited by hand</b>
            </>
          )}
        </span>
      </div>
      <p className="help">
        {pack.source === "live-ai"
          ? "Written by the AI from your checked facts and passed the schema and consistency checks. Those checks are heuristic and do not confirm the copy is true. You are the editor."
          : "Deterministic template output, not AI. A safe starting point to tighten up before publishing."}
      </p>

      {stale && (
        <div className="notice notice--warning" role="status">
          <strong>Facts changed since this copy was checked at {checkedAt}</strong>
          The artwork already reflects your edits. The copy still describes the earlier facts. Re-check the facts to regenerate; colour or artwork changes never trigger AI on their own.
          <div className="actions" style={{ marginTop: 8 }}>
            <button type="button" className="btn btn--ghost btn--sm" onClick={onRecheck}>
              Re-check facts
            </button>
          </div>
        </div>
      )}

      <div className="copy-block">
        <div className="copy-block__head">
          <label htmlFor={`${id}-caption`}>Caption</label>
          <span className="copy-block__meta">
            {copy.caption.length}/{COPY_LIMITS.caption}
          </span>
        </div>
        <textarea id={`${id}-caption`} className="tall" value={copy.caption} onChange={(e) => onCopyChange({ ...copy, caption: e.target.value })} maxLength={COPY_LIMITS.caption} />
      </div>

      <div className="copy-block">
        <div className="copy-block__head">
          <label htmlFor={`${id}-voiceover`}>Voiceover</label>
          <span className="copy-block__meta">
            {vo} words · about <AnimatedCounter value={secs} duration={0.4} separator="" />s spoken {secs < 24 ? "(short for 30s)" : secs > 38 ? "(long for 30s)" : "(about 30s)"} · {copy.voiceover.length}/{COPY_LIMITS.voiceover}
          </span>
        </div>
        <textarea id={`${id}-voiceover`} value={copy.voiceover} onChange={(e) => onCopyChange({ ...copy, voiceover: e.target.value })} maxLength={COPY_LIMITS.voiceover} />
      </div>

      <div className="copy-block">
        <div className="copy-block__head">
          <label htmlFor={`${id}-cta`}>Next-fixture CTA</label>
          <span className="copy-block__meta">
            {copy.cta.length}/{COPY_LIMITS.cta}
          </span>
        </div>
        <textarea id={`${id}-cta`} value={copy.cta} onChange={(e) => onCopyChange({ ...copy, cta: e.target.value })} maxLength={COPY_LIMITS.cta} style={{ minHeight: 80 }} />
      </div>

      <div className={`notice ${problems.length ? "notice--warning" : "notice--success"}`} role="status" aria-live="polite" data-testid="consistency-check">
        <strong>Consistency check</strong>
        <div>
          Originally checked output ({checkedAt}): {generatedProblems.length ? `${generatedProblems.length} issue(s)` : "passed"}.
        </div>
        <div>{edited ? (problems.length ? `Your current edited text: ${problems.length} issue(s).` : "Your current edited text: passes.") : "Your current text is unchanged from the checked output."}</div>
        {problems.length > 0 && (
          <ul>
            {problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        )}
        <div style={{ marginTop: 6, fontSize: 12, opacity: 0.85 }}>
          Heuristic only: numbers, quotations, statistics words, the scoreline and name and sponsor spelling are checked against your brief. It does not confirm the copy is true.
        </div>
      </div>

      {edited && (
        <details className="more">
          <summary>Show originally checked output</summary>
          <pre className="original">{`CAPTION\n${pack.copy.caption}\n\nVOICEOVER\n${pack.copy.voiceover}\n\nCTA\n${pack.copy.cta}`}</pre>
        </details>
      )}

      <div className="actions">
        <button type="button" className="btn btn--primary" onClick={onOpenExport}>
          Export…
        </button>
        <button type="button" className="btn btn--ghost" onClick={onReset} disabled={!edited}>
          Reset to checked output
        </button>
        <button type="button" className="btn btn--ghost" onClick={onRegenerate} disabled={loading} aria-busy={loading} title={mode === "live" ? "Calls the Anthropic API and is billed" : "Rebuilds the template copy"}>
          {loading && <span className="spinner" aria-hidden="true" />}
          {loading ? "Regenerating…" : mode === "live" ? "Regenerate with Live AI (billed)" : "Regenerate (sample)"}
        </button>
      </div>
    </>
  );
}
