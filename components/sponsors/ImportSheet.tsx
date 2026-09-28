"use client";

import { useId, useRef, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import { setReviewer, systemClock } from "@/lib/ledger/actions";
import { SHEETS, importWorkbook, workbookFromCsv, type ImportReport, type SheetRows } from "@/lib/sponsors/importSheet";

/**
 * Import from spreadsheet: the club's sponsorship workbook (.xlsx), or one
 * .csv per sheet. It's read in the browser (nothing is uploaded), shown as a
 * summary of every row read, added, matched or skipped and why, and only
 * added to the season when someone confirms.
 *
 * The .xlsx reader (read-excel-file, about 15 KB gzipped) is loaded only
 * when an .xlsx file is chosen.
 */

async function readFiles(files: File[]): Promise<{ book: SheetRows[]; problems: string[] }> {
  const book: SheetRows[] = [];
  const problems: string[] = [];
  const csv: Array<{ name: string; text: string }> = [];
  for (const f of files) {
    if (/\.xlsx$/i.test(f.name)) {
      try {
        const { default: readXlsxFile } = await import("read-excel-file/universal");
        const sheets = await readXlsxFile(f);
        book.push(...sheets.map((s) => ({ name: s.sheet, rows: s.data as unknown as SheetRows["rows"] })));
      } catch {
        problems.push(`${f.name} couldn't be read as a spreadsheet. Save it again as .xlsx, or export each sheet as CSV.`);
      }
    } else if (/\.csv$/i.test(f.name)) csv.push({ name: f.name, text: await f.text() });
    else problems.push(`${f.name}: use an .xlsx workbook or .csv files (an old .xls or .numbers file needs saving as .xlsx first).`);
  }
  if (csv.length) {
    const { sheets, unknown } = workbookFromCsv(csv);
    book.push(...sheets);
    for (const u of unknown) problems.push(`${u}: its name and columns don't match any of ${Object.keys(SHEETS).join(", ")}.`);
  }
  return { book, problems };
}

export default function ImportSheet({ onBack, onDone }: { onBack: () => void; onDone: (message: string) => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState(ledger.settings.reviewerName);
  const [book, setBook] = useState<SheetRows[] | null>(null);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = localIsoToday();
  const club = ledger.organisations.find((o) => o.id === ledger.settings.clubId);

  const preview = (b: SheetRows[], who: string) => {
    const r = importWorkbook(ledger, b, { reviewer: who || "(you)", today, clock: systemClock });
    setReport(r.report);
    setError(r.ok ? null : r.error);
  };

  const choose = async (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setBusy(true);
    try {
      const r = await readFiles(files);
      setFileNames(files.map((f) => f.name));
      setProblems(r.problems);
      setBook(r.book);
      if (r.book.length) preview(r.book, name.trim());
      else setReport(null);
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    if (!book) return;
    if (!name.trim()) return setError("Add your name: the promises you import are confirmed by a named person.");
    let failed: string | null = null;
    let done: ImportReport | null = null;
    update((l0) => {
      const r = importWorkbook(setReviewer(l0, name), book, { reviewer: name, today, clock: systemClock });
      if (!r.ok) {
        failed = r.error;
        return l0;
      }
      done = r.report;
      return r.ledger;
    });
    if (failed) return setError(failed);
    const rep = done as ImportReport | null;
    const posts = rep?.sheets.find((s) => s.sheet === "Posts");
    onDone(`Imported: ${rep?.sheets.reduce((n, s) => n + s.added, 0) ?? 0} added, ${rep?.sheets.reduce((n, s) => n + s.matched, 0) ?? 0} matched${posts?.added ? `, ${posts.added} posts as evidence` : ""}.`);
  };

  const skippedTotal = report?.sheets.reduce((n, s) => n + s.skipped.length, 0) ?? 0;

  return (
    <section className="sp-screen" aria-labelledby={`${uid}-title`}>
      <header className="sp-screen__head">
        <button type="button" className="linkbtn sp-back" onClick={onBack}>
          ← Sponsors
        </button>
        <h2 id={`${uid}-title`} className="display" tabIndex={-1}>
          Import from spreadsheet
        </h2>
        <p className="sponsors__sub">
          Your sponsorship workbook (.xlsx), or one .csv per sheet. It needs sheets named {Object.keys(SHEETS).join(", ")} with the template&apos;s column names. It&apos;s read here in your browser; nothing is uploaded.
        </p>
      </header>

      {!club ? (
        <p className="notice notice--warning" role="note">
          Set up your club first: add a deal, or your results under Season › Results. Then import.
        </p>
      ) : (
        <div className="sp-form">
          <div className="field">
            <label htmlFor={`${uid}-name`}>Your name</label>
            <input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => book && preview(book, name.trim())} autoComplete="name" maxLength={80} placeholder="Who is confirming these promises" />
            <span className="hint">Promises without a contract are confirmed in your name. Posts count as checked only where the sheet names who checked them.</span>
          </div>
          <label className="btn btn--ghost sp-file season-file">
            {busy ? "Reading…" : fileNames.length ? "Choose different files" : "Choose the workbook or CSV files"}
            <input ref={fileRef} type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" multiple className="sr-only" onChange={(e) => void choose(e.target.files).finally(() => fileRef.current && (fileRef.current.value = ""))} disabled={busy} />
          </label>
          {fileNames.length > 0 && <p className="hint">{fileNames.join(", ")}</p>}
        </div>
      )}

      {problems.length > 0 && (
        <div className="notice notice--warning" role="note">
          <strong>Not read</strong>
          <ul>
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {report && (
        <section className="import-summary" aria-labelledby={`${uid}-summary`}>
          <h3 id={`${uid}-summary`}>What will be imported</h3>
          {report.fanMade && <p className="fanmade-line">{report.fanMade}</p>}
          <table className="import-table">
            <thead>
              <tr>
                <th scope="col">Sheet</th>
                <th scope="col">Rows read</th>
                <th scope="col">Added</th>
                <th scope="col">Matched</th>
                <th scope="col">Skipped</th>
              </tr>
            </thead>
            <tbody>
              {report.sheets.map((s) => (
                <tr key={s.sheet}>
                  <th scope="row">{s.sheet}</th>
                  {s.found && !s.missingColumns.length ? (
                    <>
                      <td>{s.rowsRead}</td>
                      <td>{s.added}</td>
                      <td>{s.matched}</td>
                      <td className={s.skipped.length ? "import-table__skip" : ""}>{s.skipped.length}</td>
                    </>
                  ) : (
                    <td colSpan={4} className="muted">
                      {s.found ? `Not read: missing ${s.missingColumns.join(", ")}` : "Not in the file"}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {skippedTotal > 0 && (
            <>
              <h4>Skipped, and why</h4>
              <ul className="import-list">
                {report.sheets.flatMap((s) =>
                  s.skipped.map((k) => (
                    <li key={`${s.sheet}-${k.row}`}>
                      {s.sheet} row {k.row} ({k.id}): {k.reason}
                    </li>
                  )),
                )}
              </ul>
            </>
          )}
          {report.sheets.some((s) => s.notes.length || s.ignoredColumns.length) && (
            <details className="import-notes">
              <summary>Notes on the import</summary>
              <ul className="import-list">
                {report.sheets.flatMap((s) => [
                  ...s.notes.map((n, i) => <li key={`${s.sheet}-n${i}`}>{s.sheet}: {n}</li>),
                  ...(s.ignoredColumns.length ? [<li key={`${s.sheet}-ign`}>{s.sheet}: columns not used: {s.ignoredColumns.join(", ")}.</li>] : []),
                ])}
              </ul>
            </details>
          )}
          {report.otherSheets.length > 0 && <p className="hint">Other sheets, not imported: {report.otherSheets.join(", ")}.</p>}
          <div className="sp-form__actions">
            <button type="button" className="btn btn--primary btn--touch" onClick={confirm} disabled={Boolean(error) || !report.sheets.some((s) => s.added || s.matched)}>
              Add to the season
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
