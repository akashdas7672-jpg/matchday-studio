"use client";

import { useId, useMemo } from "react";
import { COPY_LIMITS, describeCopyIssues, type Brief, type Pack, type PackCopy } from "@/lib/schemas";
import { factGuard } from "@/lib/factGuard";
import { spokenSeconds } from "@/lib/copyPack";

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
}

/** Problems with the text as it stands right now: length limits plus the automatic fact checks. */
export function currentCopyProblems(brief: Brief, copy: PackCopy): string[] {
  return [...describeCopyIssues(copy), ...factGuard(brief, copy).problems];
}

function timeOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** Only show a character count once the text is getting close to the limit. */
function nearLimit(text: string, limit: number) {
  const left = limit - text.length;
  return left <= Math.max(40, limit * 0.1) ? <span className="copy-block__meta">{left} characters left</span> : null;
}

export default function PackEditor({ brief, pack, copy, edited, loading, stale, onCopyChange, onReset, onRegenerate }: Props) {
  const id = useId();
  const secs = spokenSeconds(copy.voiceover);
  const problems = useMemo(() => currentCopyProblems(brief, copy), [brief, copy]);

  return (
    <>
      <div className="sheet__head">
        <h2>Caption &amp; script</h2>
        <span className="tagline">
          {pack.source === "live-ai" ? `Written by AI (${pack.model})` : "Written from templates"} at {timeOf(pack.generatedAt)}
          {edited && <span className="quiet-tag">Edited by you</span>}
        </span>
      </div>
      <p className="help">Read it through before you post. Automatic checks can miss mistakes.</p>

      {stale && (
        <p className="inline-issue" role="status">
          You changed the match details after this was written.{" "}
          <button type="button" className="linkbtn" onClick={onRegenerate}>
            Write it again
          </button>
        </p>
      )}

      <div className="copy-block">
        <div className="copy-block__head">
          <label htmlFor={`${id}-caption`}>Caption</label>
          {nearLimit(copy.caption, COPY_LIMITS.caption)}
        </div>
        <textarea id={`${id}-caption`} className="tall" value={copy.caption} onChange={(e) => onCopyChange({ ...copy, caption: e.target.value })} maxLength={COPY_LIMITS.caption} />
      </div>

      <div className="copy-block">
        <div className="copy-block__head">
          <label htmlFor={`${id}-voiceover`}>Voiceover script</label>
          <span className="copy-block__meta">
            About {secs} seconds read aloud{secs > 38 ? ", a bit long for 30" : secs < 22 ? ", a bit short for 30" : ""}
          </span>
        </div>
        <textarea id={`${id}-voiceover`} value={copy.voiceover} onChange={(e) => onCopyChange({ ...copy, voiceover: e.target.value })} maxLength={COPY_LIMITS.voiceover} />
      </div>

      <div className="copy-block">
        <div className="copy-block__head">
          <label htmlFor={`${id}-cta`}>Next game post</label>
          {nearLimit(copy.cta, COPY_LIMITS.cta)}
        </div>
        <textarea id={`${id}-cta`} value={copy.cta} onChange={(e) => onCopyChange({ ...copy, cta: e.target.value })} maxLength={COPY_LIMITS.cta} style={{ minHeight: 80 }} />
      </div>

      {problems.length > 0 && (
        <div className="notice notice--warning" role="status" aria-live="polite" data-testid="consistency-check">
          <strong>Check {problems.length === 1 ? "this" : "these"} before posting</strong>
          <ul>
            {problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="actions">
        {edited && (
          <button type="button" className="btn btn--ghost" onClick={onReset}>
            Undo my edits
          </button>
        )}
        <button type="button" className="btn btn--quiet" onClick={onRegenerate} disabled={loading} aria-busy={loading}>
          Write it again
        </button>
      </div>

      {edited && (
        <details className="more">
          <summary>Show the original version</summary>
          <pre className="original">{`CAPTION\n${pack.copy.caption}\n\nVOICEOVER SCRIPT\n${pack.copy.voiceover}\n\nNEXT GAME POST\n${pack.copy.cta}`}</pre>
        </details>
      )}
    </>
  );
}
