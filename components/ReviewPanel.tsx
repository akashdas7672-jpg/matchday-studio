"use client";

import { useId } from "react";
import type { Brief } from "@/lib/schemas";
import type { Finding } from "@/lib/checks";
import { fixtureLine, longDate, RESULT_WORD, resultKind, sponsorLine } from "@/lib/format";
import { DATA_NOT_SENT, DATA_SENT_TO_PROVIDER } from "@/lib/prompt";

export type Mode = "sample" | "live";

export interface LiveStatus {
  liveConfigured: boolean;
  model: string;
}

interface Props {
  brief: Brief | null;
  /** Field keys that are still invalid, when the brief cannot be parsed. */
  incomplete: Array<{ field: string; message: string }>;
  findings: Finding[];
  checked: boolean;
  onChecked: (v: boolean) => void;
  mode: Mode;
  onMode: (m: Mode) => void;
  liveStatus: LiveStatus | null;
  photoUsed: boolean;
  loading: boolean;
  error: string | null;
  onGenerate: () => void;
  onFocusField: (field: string) => void;
  hasExistingPack: boolean;
  /** True when the current copy has manual edits that generating would replace. */
  edited: boolean;
  /** Return to the existing copy without generating. */
  onKeepCopy?: () => void;
}

const FIELD_LABELS: Record<string, string> = {
  clubName: "Club name",
  opponent: "Opponent",
  clubScore: "Club score",
  opponentScore: "Opponent score",
  matchDate: "Match date",
  venue: "Venue",
  "notes.0": "Note 1",
  "notes.1": "Note 2",
  "notes.2": "Note 3",
  "nextFixture.opponent": "Next opponent",
  "nextFixture.date": "Next fixture date",
  "nextFixture.time": "Kick-off time",
  "nextFixture.venue": "Next venue",
  "colours.primary": "Background colour",
  "colours.accent": "Accent colour",
};

export default function ReviewPanel({
  brief,
  incomplete,
  findings,
  checked,
  onChecked,
  mode,
  onMode,
  liveStatus,
  photoUsed,
  loading,
  error,
  onGenerate,
  onFocusField,
  hasExistingPack,
  edited,
  onKeepCopy,
}: Props) {
  const id = useId();
  const errors = findings.filter((f) => f.level === "error");
  const warnings = findings.filter((f) => f.level === "warning");
  const liveBlocked = mode === "live" && liveStatus !== null && !liveStatus.liveConfigured;
  const canGenerate = Boolean(brief) && checked && errors.length === 0 && !loading && !liveBlocked;

  if (!brief) {
    return (
      <>
        <div className="sheet__head">
          <h2>Check the facts</h2>
        </div>
        <p className="help">Copy is generated from checked facts only. A few required fields are still missing.</p>
        <div className="notice notice--info">
          <strong>Complete these first</strong>
          <ul>
            {incomplete.map((i) => (
              <li key={i.field}>
                <button type="button" className="btn btn--quiet btn--sm" onClick={() => onFocusField(i.field)} style={{ padding: 0, minHeight: 28 }}>
                  {FIELD_LABELS[i.field] ?? i.field}
                </button>{" "}
                <span style={{ color: "var(--ink-2)" }}>{i.message}</span>
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  }

  const kind = resultKind(brief.clubScore, brief.opponentScore);
  return (
    <>
      <div className="sheet__head">
        <h2>{hasExistingPack ? "Re-check the facts" : "Check the facts"}</h2>
        <span className="tagline">
          <span className="dot" /> Nothing is generated until you confirm
        </span>
      </div>
      <p className="help">
        Everything below is used exactly as written. Scores, dates and sponsor spelling in the copy are tied to these values.
        {hasExistingPack ? " Generating again replaces the current copy." : ""}
      </p>

      <table className="facts">
        <tbody>
          <tr>
            <th scope="row">Result</th>
            <td>
              <span className="score">
                {brief.clubName} {brief.clubScore}–{brief.opponentScore} {brief.opponent}
              </span>
              <div>
                {RESULT_WORD[kind]} · {brief.homeAway === "home" ? "Home" : "Away"}
              </div>
            </td>
          </tr>
          <tr>
            <th scope="row">Date</th>
            <td>{longDate(brief.matchDate)}</td>
          </tr>
          <tr>
            <th scope="row">Venue</th>
            <td>{brief.venue}</td>
          </tr>
          {brief.notes.map((n, i) => (
            <tr key={i}>
              <th scope="row">Note {i + 1}</th>
              <td>{n}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">Next fixture</th>
            <td>{fixtureLine(brief)}</td>
          </tr>
          <tr>
            <th scope="row">Sponsor</th>
            <td>{sponsorLine(brief) || <em>None supplied, so no sponsor will be mentioned</em>}</td>
          </tr>
          <tr>
            <th scope="row">Photo</th>
            <td>{photoUsed ? "Permissioned photo on artwork (never sent to the AI)" : "No photo: typography-led artwork"}</td>
          </tr>
        </tbody>
      </table>

      {errors.length > 0 && (
        <div className="notice notice--error" role="alert">
          <strong>Fix before generating</strong>
          <ul>
            {errors.map((f, i) => (
              <li key={i}>
                {f.message}{" "}
                <button type="button" className="btn btn--quiet btn--sm" style={{ padding: 0, minHeight: 24, color: "inherit", textDecoration: "underline" }} onClick={() => onFocusField(f.field)}>
                  Edit
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="notice notice--warning" role="status">
          <strong>Worth a second look</strong>
          <ul>
            {warnings.map((f, i) => (
              <li key={i}>{f.message}</li>
            ))}
          </ul>
        </div>
      )}
      {errors.length === 0 && warnings.length === 0 && (
        <p className="notice notice--success" role="status">
          No contradictions found between the score and your notes. These checks are heuristic; they do not confirm the notes are true.
        </p>
      )}

      <label className="check">
        <input type="checkbox" checked={checked} onChange={(e) => onChecked(e.target.checked)} />
        <span>I have checked these facts against the match record and they are correct.</span>
      </label>

      <h3>Copy generation</h3>
      <div className="mode" role="radiogroup" aria-label="Generation mode">
        <label>
          <input type="radio" name={`${id}-mode`} value="sample" checked={mode === "sample"} onChange={() => onMode("sample")} />
          <div>
            <strong>Sample mode</strong>
            <span>Deterministic templates built from your brief. No AI, no API key, no cost.</span>
          </div>
        </label>
        <label>
          <input type="radio" name={`${id}-mode`} value="live" checked={mode === "live"} onChange={() => onMode("live")} />
          <div>
            <strong>Live AI</strong>
            <span>
              Sends the brief to the Anthropic API for copy only. Artwork is always drawn locally.
              {liveStatus ? (liveStatus.liveConfigured ? ` Model: ${liveStatus.model}.` : " Not configured on this server.") : " Checking…"}
            </span>
          </div>
        </label>
      </div>

      {mode === "live" && (
        <div className="disclosure" role="region" aria-label="What is sent to the AI provider">
          <strong>Sent to Anthropic when you press Generate</strong>
          <ul>
            {DATA_SENT_TO_PROVIDER.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          <strong>Never sent</strong>
          <ul>
            {DATA_NOT_SENT.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          <p style={{ margin: "4px 0 0" }}>
            Live calls use the API key configured on this server and are billed to that Anthropic Console account, separately from Claude Code or Claude.ai access. Output is checked against your facts and rejected if it invents numbers, quotes or sponsor claims. Nothing is posted anywhere.
          </p>
          {liveBlocked && (
            <p className="notice notice--warning" role="status" style={{ marginBottom: 0 }}>
              Live AI is not configured. Add <code>ANTHROPIC_API_KEY</code> to <code>.env.local</code> and restart the dev server, or use Sample mode.
            </p>
          )}
        </div>
      )}

      {hasExistingPack && edited && (
        <div className="notice notice--warning" role="status">
          <strong>You have edited the copy by hand</strong>
          Generating again replaces those edits. Keep your copy if you only came here to look.
        </div>
      )}

      {error && (
        <div className="notice notice--error" role="alert">
          <strong>Generation failed</strong>
          {error}
        </div>
      )}

      <div className="actions">
        <button type="button" className="btn btn--primary btn--touch" disabled={!canGenerate} onClick={onGenerate} aria-busy={loading}>
          {loading && <span className="spinner" aria-hidden="true" />}
          {loading
            ? "Generating…"
            : `${hasExistingPack && edited ? "Replace edits: generate" : "Generate copy"} ${mode === "live" ? "with Live AI (billed)" : "(sample mode)"}`}
        </button>
        {onKeepCopy && (
          <button type="button" className="btn btn--ghost btn--touch" onClick={onKeepCopy}>
            Keep current copy
          </button>
        )}
        {!checked && <span style={{ color: "var(--ink-2)", fontSize: 13 }}>Tick the confirmation to enable generation.</span>}
      </div>
    </>
  );
}
