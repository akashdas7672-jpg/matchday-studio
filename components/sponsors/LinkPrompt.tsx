"use client";

import { useId, useRef, useState } from "react";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import { recordLink } from "@/lib/ledger/actions";
import { PLATFORM_NAMES, checkLink } from "@/lib/ledger/links";
import { plannedIds, type LinkTarget } from "@/lib/sponsors/work";

/**
 * "Posted it? Paste the link." One quiet line until it's opened. The link is
 * checked by its shape only (this app never visits or reads the post), then
 * saved against every promise the thing counts towards that the platform
 * can prove.
 */
export default function LinkPrompt({ target, trigger, compact = false }: { target: LinkTarget; trigger: string; compact?: boolean }) {
  const { ledger, update } = useSeason();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ platform: string; counted: number; skipped: string[] } | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const waiting = plannedIds(ledger, target).length;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const check = checkLink(url);
    if (!check.ok) {
      setError(check.reason);
      input.current?.focus();
      return;
    }
    let result: { ok: true; counted: number; skipped: string[] } | { ok: false; error: string } = { ok: false, error: "Nothing here is waiting for a link." };
    update((l) => {
      const r = recordLink(l, plannedIds(l, target), url, localIsoToday());
      if (!r.ok) {
        result = r;
        return l;
      }
      result = { ok: true, counted: r.value.created.length, skipped: r.value.skipped };
      return r.ledger;
    });
    const done = result as { ok: true; counted: number; skipped: string[] } | { ok: false; error: string };
    if (!done.ok) {
      setError(done.error);
      return;
    }
    setSaved({ platform: PLATFORM_NAMES[check.platform], counted: done.counted, skipped: done.skipped });
    setUrl("");
    setError(null);
    setOpen(false);
  };

  if (!open) {
    return (
      <div className={`linkprompt${compact ? " linkprompt--compact" : ""}`}>
        {saved && (
          <span className="linkprompt__saved" role="status">
            {saved.platform} link saved{saved.counted > 1 ? ` · counts for ${saved.counted} promises` : ""}. It&apos;s waiting for someone to check it.
          </span>
        )}
        {waiting > 0 && (
          <button
            type="button"
            className="linkbtn linkprompt__open"
            onClick={() => {
              setOpen(true);
              requestAnimationFrame(() => input.current?.focus());
            }}
          >
            {saved ? "Posted it somewhere else too? Paste that link" : trigger}
          </button>
        )}
        {saved && saved.skipped.length > 0 && waiting > 0 && <span className="linkprompt__hint">{saved.skipped[0]}</span>}
      </div>
    );
  }

  return (
    <form className={`linkprompt linkprompt--open${compact ? " linkprompt--compact" : ""}`} onSubmit={save} noValidate>
      <label htmlFor={`${uid}-url`} className="sr-only">
        Link to the live post
      </label>
      <input
        ref={input}
        id={`${uid}-url`}
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        placeholder="https://www.instagram.com/p/…"
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          if (error) setError(null);
        }}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${uid}-err` : undefined}
      />
      <button type="submit" className="btn btn--sm">
        Save link
      </button>
      <button type="button" className="btn btn--quiet btn--sm" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {error && (
        <span id={`${uid}-err`} className="linkprompt__error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
