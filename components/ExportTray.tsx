"use client";

import * as Dialog from "@radix-ui/react-dialog";

export interface ExportReadiness {
  fontsSettled: boolean;
  fontsLoaded: boolean;
  resultRendered: boolean;
  storyRendered: boolean;
  briefValid: boolean;
}

export type ExportKey = "result" | "story" | "text";

interface Props {
  open: boolean;
  onClose: () => void;
  readiness: ExportReadiness;
  hasPack: boolean;
  edited: boolean;
  problems: string[];
  fictional: boolean;
  clubSlug: string;
  statuses: Partial<Record<ExportKey, string>>;
  onDownload: (key: ExportKey) => void;
  onCopyText: () => void;
  copied: boolean;
}

export default function ExportTray({ open, onClose, readiness, hasPack, edited, problems, fictional, clubSlug, statuses, onDownload, onCopyText, copied }: Props) {
  const artReady = readiness.briefValid && readiness.fontsSettled && readiness.resultRendered && readiness.storyRendered;

  // Radix Dialog supplies the focus trap, Escape handling, scroll lock and
  // aria wiring. The short enter animation is CSS (compositor-driven, so it
  // never blocks or depends on a JS frame loop). Our own CSS does the rest.
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="tray-backdrop" />
        <Dialog.Content asChild>
          <aside className="tray">
                <div className="tray__head">
                  <Dialog.Title asChild>
                    <span className="display">Export</span>
                  </Dialog.Title>
                  <Dialog.Close asChild>
                    <button type="button" className="btn btn--ghost btn--touch" aria-label="Close export tray">
                      Close
                    </button>
                  </Dialog.Close>
                </div>
                <div className="tray__body">
                  <Dialog.Description asChild>
                    <p className="help" style={{ marginBottom: 6 }}>
                      Files download to this device. Nothing is posted or sent anywhere.
                    </p>
                  </Dialog.Description>
          <p className="tagline" role="status">
            {!readiness.briefValid
              ? "Complete the required match facts before exporting artwork."
              : !readiness.fontsSettled
                ? "Loading artwork fonts…"
                : !readiness.resultRendered || !readiness.storyRendered
                  ? "Rendering artwork…"
                  : readiness.fontsLoaded
                    ? "Fonts loaded and artwork rendered."
                    : "Artwork rendered with fallback fonts (Barlow Condensed / Instrument Sans could not load)."}
          </p>
          {fictional && (
            <p className="notice notice--info">
              This is fictional example data. Exports carry a “Fictional example · not a real result” tag.
            </p>
          )}

          <div className="export-row">
            <div>
              <strong>Result graphic</strong>
              <span>PNG · 1080 × 1350 px · {clubSlug}-result-1080x1350.png</span>
              {statuses.result && <span className="ok">{statuses.result}</span>}
            </div>
            <button type="button" className="btn btn--primary" disabled={!artReady} onClick={() => onDownload("result")}>
              Download
            </button>
          </div>
          <div className="export-row">
            <div>
              <strong>Story graphic</strong>
              <span>PNG · 1080 × 1920 px · {clubSlug}-story-1080x1920.png</span>
              {statuses.story && <span className="ok">{statuses.story}</span>}
            </div>
            <button type="button" className="btn btn--primary" disabled={!artReady} onClick={() => onDownload("story")}>
              Download
            </button>
          </div>
          <div className="export-row">
            <div>
              <strong>Copy pack</strong>
              <span>TXT · caption, voiceover, CTA, facts and provenance · {clubSlug}-copy-pack.txt</span>
              {!hasPack && <span>Generate copy from the Copy tab first.</span>}
              {hasPack && edited && <span>Includes your manual edits{problems.length ? ` · ${problems.length} consistency issue(s) noted` : " · consistency check passed"}.</span>}
              {statuses.text && <span className="ok">{statuses.text}</span>}
            </div>
            <div style={{ display: "grid", gap: 6 }}>
              <button type="button" className="btn btn--primary" disabled={!hasPack} onClick={() => onDownload("text")}>
                Download
              </button>
              <button type="button" className="btn btn--ghost btn--sm" disabled={!hasPack} onClick={onCopyText}>
                {copied ? "Copied" : "Copy text"}
              </button>
            </div>
          </div>
                </div>
          </aside>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
