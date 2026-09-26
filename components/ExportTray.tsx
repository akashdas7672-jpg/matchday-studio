"use client";

import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";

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
  problems: string[];
  fictional: boolean;
  statuses: Partial<Record<ExportKey, string>>;
  onDownload: (key: ExportKey) => void;
  onCopyText: () => void;
  copied: boolean;
  /** After a download that counts for a sponsor: the quiet "Posted it?" prompt for that row. */
  after?: Partial<Record<ExportKey, ReactNode>>;
}

export default function ExportTray({ open, onClose, readiness, hasPack, problems, fictional, statuses, onDownload, onCopyText, copied, after }: Props) {
  const artReady = readiness.briefValid && readiness.fontsSettled && readiness.resultRendered && readiness.storyRendered;
  const waiting = !readiness.briefValid
    ? "Fill in the missing match details to download the images."
    : !artReady
      ? "Getting the images ready…"
      : !readiness.fontsLoaded
        ? "The usual fonts couldn't load, so the images use a fallback font."
        : null;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="tray-backdrop" />
        <Dialog.Content asChild>
          <aside className="tray">
            <div className="tray__head">
              <Dialog.Title asChild>
                <span className="display">Download</span>
              </Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="btn btn--ghost btn--touch">
                  Close
                </button>
              </Dialog.Close>
            </div>
            <div className="tray__body">
              <Dialog.Description className="sr-only">Save the images and text to this device. Nothing is posted for you.</Dialog.Description>
              {waiting && (
                <p className="notice notice--muted" role="status">
                  {waiting}
                </p>
              )}

              <div className="export-row">
                <div>
                  <strong>Feed post image</strong>
                  <span>1080 × 1350</span>
                  {statuses.result && <span className="ok">{statuses.result}</span>}
                </div>
                <button type="button" className="btn" disabled={!artReady} onClick={() => onDownload("result")}>
                  Download
                </button>
                {after?.result && <div className="export-row__after">{after.result}</div>}
              </div>
              <div className="export-row">
                <div>
                  <strong>Story image</strong>
                  <span>1080 × 1920</span>
                  {statuses.story && <span className="ok">{statuses.story}</span>}
                </div>
                <button type="button" className="btn" disabled={!artReady} onClick={() => onDownload("story")}>
                  Download
                </button>
                {after?.story && <div className="export-row__after">{after.story}</div>}
              </div>
              <div className="export-row">
                <div>
                  <strong>Caption &amp; script</strong>
                  <span>{hasPack ? "Text file" : "Write the post first"}</span>
                  {hasPack && problems.length > 0 && <span className="warn">{problems.length === 1 ? "1 thing" : `${problems.length} things`} to check first</span>}
                  {statuses.text && <span className="ok">{statuses.text}</span>}
                </div>
                <div className="export-row__buttons">
                  <button type="button" className="btn" disabled={!hasPack} onClick={() => onDownload("text")}>
                    Download
                  </button>
                  <button type="button" className="btn btn--quiet btn--sm" disabled={!hasPack} onClick={onCopyText}>
                    {copied ? "Copied" : "Copy text"}
                  </button>
                </div>
                {after?.text && <div className="export-row__after">{after.text}</div>}
              </div>

              <p className="fineprint">
                Saved to this device only. Nothing is posted for you.
                {fictional && " Fictional example: the images are marked as not a real result."}
              </p>
            </div>
          </aside>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
