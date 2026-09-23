"use client";

import { useId, type ReactNode } from "react";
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
  /** Fields that are still invalid, when the details cannot be parsed yet. */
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
  /** True when the current text has manual edits that writing again would replace. */
  edited: boolean;
  /** Return to the existing text without writing again. */
  onKeepCopy?: () => void;
  /** Skip writing and go straight to downloading the images. */
  onDownloadImages: () => void;
}

const FIELD_LABELS: Record<string, string> = {
  clubName: "Your club",
  opponent: "Opponent",
  clubScore: "Your club's score",
  opponentScore: "Opponent's score",
  matchDate: "Date",
  venue: "Ground",
  "notes.0": "Moment 1",
  "notes.1": "Moment 2",
  "notes.2": "Moment 3",
  "nextFixture.opponent": "Next game: opponent",
  "nextFixture.date": "Next game: date",
  "nextFixture.time": "Next game: kick-off",
  "nextFixture.venue": "Next game: ground",
  "colours.primary": "Background colour",
  "colours.accent": "Highlight colour",
};

/** Which table row a finding belongs to, so it can be shown next to the fact it is about. */
function rowFor(field: string): string {
  if (["clubName", "opponent", "clubScore", "opponentScore", "homeAway"].includes(field)) return "result";
  if (field === "matchDate") return "date";
  if (field === "venue") return "venue";
  if (field.startsWith("notes.")) return field;
  if (field.startsWith("nextFixture.")) return "next";
  if (field.startsWith("sponsor")) return "sponsor";
  return "other";
}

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
  onDownloadImages,
}: Props) {
  const id = useId();

  if (!brief) {
    return (
      <>
        <h2>A few details are missing</h2>
        <p className="help">The caption is written only from your match details. Fill these in first:</p>
        <ul className="missing">
          {incomplete.map((i) => (
            <li key={i.field}>
              <button type="button" className="linkbtn" onClick={() => onFocusField(i.field)}>
                {FIELD_LABELS[i.field] ?? i.field}
              </button>{" "}
              <span className="muted">{i.message}</span>
            </li>
          ))}
        </ul>
      </>
    );
  }

  const blocking = findings.some((f) => f.level === "error");
  const liveAvailable = Boolean(liveStatus?.liveConfigured);
  const canGenerate = checked && !blocking && !loading && (mode === "sample" || liveAvailable);
  const byRow = (row: string) => findings.filter((f) => rowFor(f.field) === row);
  const other = byRow("other");

  const Row = ({ row, label, children }: { row: string; label: string; children: ReactNode }) => {
    const here = byRow(row);
    return (
      <tr className={here.some((f) => f.level === "error") ? "row--error" : here.length ? "row--warn" : undefined}>
        <th scope="row">{label}</th>
        <td>
          {children}
          {here.map((f, i) => (
            <p key={i} className={`inline-issue ${f.level === "error" ? "inline-issue--error" : ""}`} role={f.level === "error" ? "alert" : undefined}>
              {f.message}{" "}
              <button type="button" className="linkbtn" onClick={() => onFocusField(f.field)}>
                Edit
              </button>
            </p>
          ))}
        </td>
      </tr>
    );
  };

  const kind = resultKind(brief.clubScore, brief.opponentScore);
  const primaryLabel = loading
    ? "Writing…"
    : hasExistingPack && edited
      ? "Replace my edits and rewrite"
      : mode === "live"
        ? "Write the post with AI"
        : "Write the post";

  return (
    <>
      <h2>Check the facts</h2>
      <p className="help">The caption and script are written only from these facts.</p>

      <table className="facts">
        <tbody>
          <Row row="result" label="Result">
            <span className="score">
              {brief.clubName}{" "}
              <span className="nowrap">
                {brief.clubScore}–{brief.opponentScore}
              </span>{" "}
              {brief.opponent}
            </span>
            <div className="muted">
              {RESULT_WORD[kind].toLowerCase()} · {brief.homeAway}
            </div>
          </Row>
          <Row row="date" label="Date">
            {longDate(brief.matchDate)}
          </Row>
          <Row row="venue" label="Ground">
            {brief.venue}
          </Row>
          {brief.notes.map((n, i) => (
            <Row key={i} row={`notes.${i}`} label={`Moment ${i + 1}`}>
              {n}
            </Row>
          ))}
          <Row row="next" label="Next game">
            {fixtureLine(brief)}
          </Row>
          <Row row="sponsor" label="Sponsor">
            {sponsorLine(brief) || <span className="muted">None</span>}
          </Row>
          {photoUsed && (
            <Row row="photo" label="Photo">
              On the images only
            </Row>
          )}
        </tbody>
      </table>

      {other.length > 0 && (
        <div className="notice notice--warning" role="status">
          {other.map((f, i) => (
            <p key={i}>{f.message}</p>
          ))}
        </div>
      )}

      {hasExistingPack && edited && (
        <p className="inline-issue" role="status">
          You&apos;ve edited the caption. Writing it again will replace your edits.
        </p>
      )}

      <label className="check check--confirm">
        <input type="checkbox" checked={checked} onChange={(e) => onChecked(e.target.checked)} />
        <span>These facts are correct.</span>
      </label>

      {error && (
        <div className="notice notice--error" role="alert">
          <strong>Couldn&apos;t write the post</strong>
          <p>{error}</p>
        </div>
      )}

      <div className="actions">
        <button type="button" className="btn btn--primary btn--touch" disabled={!canGenerate} onClick={onGenerate} aria-busy={loading}>
          {loading && <span className="spinner" aria-hidden="true" />}
          {primaryLabel}
        </button>
        {onKeepCopy ? (
          <button type="button" className="btn btn--quiet btn--touch" onClick={onKeepCopy}>
            Keep my current version
          </button>
        ) : (
          <button type="button" className="btn btn--quiet btn--touch" onClick={onDownloadImages}>
            Just download the images
          </button>
        )}
      </div>

      {loading && (
        <div className="skeleton" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      )}

      <div className="fineprint">
        {liveAvailable ? (
          <>
            <label className="check">
              <input type="checkbox" name={`${id}-ai`} checked={mode === "live"} onChange={(e) => onMode(e.target.checked ? "live" : "sample")} />
              <span>Write with AI instead of templates</span>
            </label>
            {mode === "live" && (
              <>
                <p>Billed to your Anthropic account each time. Sends the facts above, never the photo.</p>
                <details>
                  <summary>What is sent</summary>
                  <p>Sent:</p>
                  <ul>
                    {DATA_SENT_TO_PROVIDER.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                  <p>Never sent:</p>
                  <ul>
                    {DATA_NOT_SENT.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </details>
              </>
            )}
          </>
        ) : (
          <p>Written from built-in templates, free. AI writing isn&apos;t set up.</p>
        )}
      </div>
    </>
  );
}
