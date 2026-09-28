"use client";

import { useId, useMemo, useRef, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { MAX_CONTRACT_CHARS, cleanContractText, readableContractFile } from "@/lib/contract/document";
import { detectFanMade, setUpClub, startDeal } from "@/lib/ledger/actions";
import { sha256Hex } from "@/lib/ledger/hash";
import { parsePounds } from "@/lib/sponsors/format";

/**
 * Step one: who, for how long, and the words they agreed. The contract is
 * required because every promise quotes it; with no written contract, the
 * email or notes where the deal was agreed will do.
 */
export default function AddDeal({ clubHint, onCancel, onAdded }: { clubHint: string; onCancel: () => void; onAdded: (dealId: string) => void }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const club = ledger.organisations.find((o) => o.id === ledger.settings.clubId) ?? null;
  const league = club?.parentId ? ledger.organisations.find((o) => o.id === club.parentId) ?? null : null;
  const hasPrimary = useMemo(() => ledger.deals.some((d) => d.primary && d.orgId === club?.id), [ledger.deals, club]);

  const [clubName, setClubName] = useState(clubHint);
  const [leagueName, setLeagueName] = useState("");
  const [sponsor, setSponsor] = useState("");
  const [wording, setWording] = useState("");
  const [covers, setCovers] = useState<"club" | "league">("club");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [value, setValue] = useState("");
  const [primary, setPrimary] = useState(!hasPrimary);
  const [contract, setContract] = useState("");
  const [contractName, setContractName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const fail = (message: string) => {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    const verdict = readableContractFile(file.name, file.size);
    if (!verdict.ok) return fail(verdict.reason);
    setError(null);
    setContract(cleanContractText(await file.text()).slice(0, MAX_CONTRACT_CHARS));
    setContractName(file.name);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sponsor.trim()) return fail("Add the sponsor's name.");
    const pounds = parsePounds(value);
    if (!pounds.ok) return fail("Write what the deal is worth as a number of pounds, like 2400, or leave it blank.");
    const text = cleanContractText(contract);
    if (!text.trim()) return fail("Paste the contract, or the email where the deal was agreed.");
    setBusy(true);
    try {
      const sha256 = await sha256Hex(text);
      let result: { ok: true; id: string } | { ok: false; error: string } = { ok: false, error: "Something went wrong." };
      update((l) => {
        let next = l;
        if (!club) {
          const set = setUpClub(next, clubName, leagueName);
          if (!set.ok) {
            result = set;
            return l;
          }
          next = set.ledger;
        }
        const r = startDeal(next, { sponsorName: sponsor, wording, covers, title: "", termStart, termEnd, valuePence: pounds.pence, primary, contract: { name: contractName || "Pasted text", text, sha256 } });
        if (!r.ok) {
          result = r;
          return l;
        }
        result = { ok: true, id: r.value.id };
        // A contract that says it's a fan-made demo marks the season, so every export says so too.
        return detectFanMade(r.ledger, [text]);
      });
      const done = result as { ok: true; id: string } | { ok: false; error: string };
      if (done.ok) onAdded(done.id);
      else fail(done.error);
    } finally {
      setBusy(false);
    }
  };

  const field = (name: string) => `${uid}-${name}`;

  return (
    <section className="sp-screen" aria-labelledby={field("title")}>
      <header className="sp-screen__head">
        <button type="button" className="linkbtn sp-back" onClick={onCancel}>
          ← Sponsors
        </button>
        <h2 id={field("title")} className="display" tabIndex={-1}>
          Add a deal
        </h2>
        <p className="sponsors__sub">Who it's with, how long it runs, and the words you both agreed.</p>
      </header>

      <form className="sp-form" onSubmit={submit} noValidate>
        {error && (
          <div ref={errorRef} className="notice notice--error sp-form__wide" role="alert" tabIndex={-1}>
            <strong>Not added yet</strong>
            {error}
          </div>
        )}

        {!club && (
          <>
            <div className="field">
              <label htmlFor={field("club")}>Your club</label>
              <input id={field("club")} value={clubName} onChange={(e) => setClubName(e.target.value)} autoComplete="organization" required />
            </div>
            <div className="field">
              <label htmlFor={field("league")}>Your league</label>
              <input id={field("league")} value={leagueName} onChange={(e) => setLeagueName(e.target.value)} required />
              <span className="hint">So a league-wide sponsor can cover you too.</span>
            </div>
          </>
        )}

        <div className="field">
          <label htmlFor={field("sponsor")}>Sponsor</label>
          <input id={field("sponsor")} value={sponsor} onChange={(e) => setSponsor(e.target.value)} list={field("sponsors")} autoComplete="off" required />
          <datalist id={field("sponsors")}>
            {ledger.sponsors.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
        </div>
        <div className="field">
          <label htmlFor={field("wording")}>
            Words on your graphics <span className="muted">(optional)</span>
          </label>
          <input id={field("wording")} value={wording} onChange={(e) => setWording(e.target.value)} placeholder={sponsor ? `Proudly supported by ${sponsor}` : "Proudly supported by…"} maxLength={200} />
        </div>

        {(club ? league : leagueName.trim()) && (
          <fieldset className="field sp-form__wide sp-covers">
            <legend>Who it covers</legend>
            <label>
              <input type="radio" name={field("covers")} checked={covers === "club"} onChange={() => setCovers("club")} />
              {club?.name ?? (clubName.trim() || "Your club")}
            </label>
            <label>
              <input type="radio" name={field("covers")} checked={covers === "league"} onChange={() => setCovers("league")} />
              The whole league ({league?.name ?? leagueName.trim()})
            </label>
          </fieldset>
        )}

        <div className="field">
          <label htmlFor={field("start")}>Starts</label>
          <input id={field("start")} type="date" value={termStart} onChange={(e) => setTermStart(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor={field("end")}>Ends</label>
          <input id={field("end")} type="date" value={termEnd} min={termStart || undefined} onChange={(e) => setTermEnd(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor={field("value")}>
            Worth <span className="muted">(optional)</span>
          </label>
          <input id={field("value")} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="£" />
        </div>
        <label className="sp-check">
          <input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} />
          <span>
            Main sponsor
            <span className="hint">Leads on your graphics. Others appear as partners.</span>
          </span>
        </label>

        <div className="field sp-form__wide">
          <label htmlFor={field("contract")}>The contract</label>
          <textarea
            id={field("contract")}
            className="sp-contract-input"
            value={contract}
            onChange={(e) => {
              setContract(e.target.value);
              if (contractName && !e.target.value) setContractName("");
            }}
            rows={9}
            maxLength={MAX_CONTRACT_CHARS}
            placeholder="Paste the contract here"
            required
          />
          <span className="hint">
            No written contract? Paste the email or notes where it was agreed. A PDF? Copy its text and paste it.{" "}
            <label className="linkbtn sp-file">
              {contractName ? `Using ${contractName}. Choose another file` : "Or choose a .txt or .md file"}
              <input ref={fileRef} type="file" accept=".txt,.md,text/plain,text/markdown" className="sr-only" onChange={(e) => void readFile(e.target.files?.[0]).finally(() => fileRef.current && (fileRef.current.value = ""))} />
            </label>
          </span>
        </div>

        <div className="sp-form__actions sp-form__wide">
          <button type="submit" className="btn btn--primary btn--touch" disabled={busy}>
            Next: what was promised
          </button>
          <button type="button" className="btn btn--quiet" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
