"use client";

import { useEffect, useRef, useState } from "react";
import { FocusScope } from "@radix-ui/react-focus-scope";
import type { FormState } from "@/lib/form";
import type { PhotoState } from "@/lib/session";
import { DeleteButton } from "./ui/delete-button";

type Group = "facts" | "story" | "fixture" | "brand";

export interface FocusRequest {
  field: string;
  nonce: number;
}

interface Props {
  form: FormState;
  errors: Record<string, string>;
  photo: PhotoState | null;
  onChange: (next: FormState) => void;
  onPhoto: (photo: PhotoState | null) => void;
  focusRequest: FocusRequest | null;
  onFocusHandled: () => void;
  statusText: string;
  mobileOpen: boolean;
  onClose: () => void;
  onLoadExample: () => void;
  onStartBlank: () => void;
}

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

export function groupForField(field: string): Group {
  if (field.startsWith("notes.")) return "story";
  if (field.startsWith("nextFixture.")) return "fixture";
  if (field.startsWith("sponsor") || field.startsWith("colours.") || field === "photo") return "brand";
  return "facts";
}

/** Stable DOM id for every editable field, used by artwork hit regions. */
export const fieldId = (field: string) => `field-${field}`;

export default function Inspector({
  form,
  errors,
  photo,
  onChange,
  onPhoto,
  focusRequest,
  onFocusHandled,
  statusText,
  mobileOpen,
  onClose,
  onLoadExample,
  onStartBlank,
}: Props) {
  const [open, setOpen] = useState<Record<Group, boolean>>({ facts: true, story: true, fixture: true, brand: false });
  const [moreOpen, setMoreOpen] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Focus requests arrive from artwork hit regions and review links. A field
  // inside a collapsed group or closed disclosure cannot take focus, so open it
  // first and let the effect run again once the DOM has updated.
  const handledNonce = useRef(0);
  useEffect(() => {
    if (!focusRequest || focusRequest.nonce === handledNonce.current) return;
    const { field, nonce } = focusRequest;
    const group = groupForField(field);
    const needsMore = field.startsWith("colours.") || field === "photo";
    if (!open[group]) {
      setOpen((o) => ({ ...o, [group]: true }));
      return;
    }
    if (needsMore && !moreOpen) {
      setMoreOpen(true);
      return;
    }
    const el = document.getElementById(fieldId(field));
    if (el && el.closest("[hidden]")) return; // still hidden; wait for the next render
    handledNonce.current = nonce;
    if (el) {
      el.focus({ preventScroll: true });
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
    onFocusHandled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest, open, moreOpen]);

  // On small screens the inspector opens as a full-screen panel: move focus
  // into it so keyboard and screen-reader users land on the controls.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (mobileOpen && !wasOpen.current && !focusRequest) {
      const first = document.querySelector<HTMLElement>(".inspector .group__body:not([hidden]) input, .inspector .group__body:not([hidden]) textarea");
      (first ?? document.querySelector<HTMLElement>(".inspector__close"))?.focus({ preventScroll: true });
    }
    wasOpen.current = mobileOpen;
  }, [mobileOpen, focusRequest]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => onChange({ ...form, [key]: value });
  const setNote = (i: number, value: string) => {
    const notes = [...form.notes] as [string, string, string];
    notes[i] = value;
    set("notes", notes);
  };
  const setNext = <K extends keyof FormState["nextFixture"]>(key: K, value: FormState["nextFixture"][K]) =>
    set("nextFixture", { ...form.nextFixture, [key]: value });
  const setColour = (key: "primary" | "accent", value: string) =>
    set("colours", { ...(form.colours ?? { primary: "#14213D", accent: "#F26B38" }), [key]: value });

  const f = (key: string) => ({
    id: fieldId(key),
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${fieldId(key)}-err` : undefined,
  });
  const err = (k: string) =>
    errors[k] ? (
      <span className="error" id={`${fieldId(k)}-err`} role="alert">
        {errors[k]}
      </span>
    ) : null;

  const handlePhoto = (file: File | undefined) => {
    setPhotoError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) return setPhotoError("Please choose an image file (JPG, PNG or WebP).");
    if (file.size > MAX_PHOTO_BYTES) return setPhotoError("Photo is larger than 8 MB. Please use a smaller export.");
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const image = new Image();
      image.onload = () => onPhoto({ name: file.name, dataUrl, image, permissionConfirmed: false });
      image.onerror = () => setPhotoError("That image could not be decoded.");
      image.src = dataUrl;
    };
    reader.onerror = () => setPhotoError("Could not read that file.");
    reader.readAsDataURL(file);
  };

  const errorCountIn = (group: Group) => Object.keys(errors).filter((k) => groupForField(k) === group).length;
  const groupHead = (group: Group, title: string, sub?: string) => {
    const n = errorCountIn(group);
    return (
      <button type="button" className="group__head" aria-expanded={open[group]} aria-controls={`group-${group}`} onClick={() => setOpen({ ...open, [group]: !open[group] })}>
        <span className="display">{title}</span>
        <small>{n ? `${n} to fix` : sub}</small>
      </button>
    );
  };

  return (
    <FocusScope asChild trapped={mobileOpen} loop={mobileOpen} onMountAutoFocus={(e) => e.preventDefault()}>
    <aside
      className="inspector"
      data-open={mobileOpen}
      aria-label="Inspector"
      role={mobileOpen ? "dialog" : undefined}
      aria-modal={mobileOpen || undefined}
      onKeyDown={(e) => {
        if (mobileOpen && e.key === "Escape") onClose();
      }}
    >
      <div className="inspector__head">
        <span className="display">Inspector</span>
        <button type="button" className="btn btn--ghost btn--touch inspector__close" onClick={onClose} aria-label="Close inspector and return to preview">
          Done
        </button>
      </div>
      <p className="inspector__status">{statusText}</p>

      <div className="group">
        {groupHead("facts", "Match facts", "Required")}
        <div className="group__body" id="group-facts" hidden={!open.facts}>
          <div className="field">
            <label htmlFor={fieldId("clubName")}>Club name</label>
            <input {...f("clubName")} value={form.clubName} onChange={(e) => set("clubName", e.target.value)} maxLength={60} autoComplete="organization" />
            {err("clubName")}
          </div>
          <div className="field">
            <label htmlFor={fieldId("opponent")}>Opponent</label>
            <input {...f("opponent")} value={form.opponent} onChange={(e) => set("opponent", e.target.value)} maxLength={60} />
            {err("opponent")}
          </div>
          <div className="score-entry">
            <div className="field">
              <label htmlFor={fieldId("clubScore")}>{form.clubName.trim() || "Club"} score</label>
              <input {...f("clubScore")} inputMode="numeric" pattern="[0-9]*" value={form.clubScore} onChange={(e) => set("clubScore", e.target.value.replace(/[^0-9]/g, "").slice(0, 2))} />
              {err("clubScore")}
            </div>
            <span className="vs" aria-hidden="true">
              –
            </span>
            <div className="field">
              <label htmlFor={fieldId("opponentScore")}>{form.opponent.trim() || "Opponent"} score</label>
              <input {...f("opponentScore")} inputMode="numeric" pattern="[0-9]*" value={form.opponentScore} onChange={(e) => set("opponentScore", e.target.value.replace(/[^0-9]/g, "").slice(0, 2))} />
              {err("opponentScore")}
            </div>
          </div>
          <div className="row">
            <div className="field">
              <label htmlFor={fieldId("homeAway")}>Home or away</label>
              <select {...f("homeAway")} value={form.homeAway} onChange={(e) => set("homeAway", e.target.value as "home" | "away")}>
                <option value="home">Home</option>
                <option value="away">Away</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor={fieldId("matchDate")}>Match date</label>
              <input {...f("matchDate")} type="date" value={form.matchDate} onChange={(e) => set("matchDate", e.target.value)} />
              {err("matchDate")}
            </div>
          </div>
          <div className="field">
            <label htmlFor={fieldId("venue")}>Venue</label>
            <input {...f("venue")} value={form.venue} onChange={(e) => set("venue", e.target.value)} maxLength={80} />
            {err("venue")}
          </div>
        </div>
      </div>

      <div className="group">
        {groupHead("story", "Match story", "Three factual notes")}
        <div className="group__body" id="group-story" hidden={!open.story}>
          <p className="hint" style={{ margin: "0 0 8px", color: "var(--ink-2)", fontSize: 12 }}>
            Facts only, quoted as data. No quotes unless you have permission.
          </p>
          {[0, 1, 2].map((i) => (
            <div className="field" key={i}>
              <label htmlFor={fieldId(`notes.${i}`)}>Note {i + 1}</label>
              <textarea {...f(`notes.${i}`)} value={form.notes[i]} onChange={(e) => setNote(i, e.target.value)} maxLength={220} rows={2} />
              <span className="hint">{form.notes[i].length}/220</span>
              {err(`notes.${i}`)}
            </div>
          ))}
        </div>
      </div>

      <div className="group">
        {groupHead("fixture", "Next fixture", "For the call to action")}
        <div className="group__body" id="group-fixture" hidden={!open.fixture}>
          <div className="row">
            <div className="field">
              <label htmlFor={fieldId("nextFixture.opponent")}>Opponent</label>
              <input {...f("nextFixture.opponent")} value={form.nextFixture.opponent} onChange={(e) => setNext("opponent", e.target.value)} maxLength={60} />
              {err("nextFixture.opponent")}
            </div>
            <div className="field">
              <label htmlFor={fieldId("nextFixture.homeAway")}>Home or away</label>
              <select {...f("nextFixture.homeAway")} value={form.nextFixture.homeAway} onChange={(e) => setNext("homeAway", e.target.value as "home" | "away")}>
                <option value="home">Home</option>
                <option value="away">Away</option>
              </select>
            </div>
          </div>
          <div className="row">
            <div className="field">
              <label htmlFor={fieldId("nextFixture.date")}>Date</label>
              <input {...f("nextFixture.date")} type="date" value={form.nextFixture.date} onChange={(e) => setNext("date", e.target.value)} />
              {err("nextFixture.date")}
            </div>
            <div className="field">
              <label htmlFor={fieldId("nextFixture.time")}>Kick-off (optional)</label>
              <input {...f("nextFixture.time")} type="time" value={form.nextFixture.time ?? ""} onChange={(e) => setNext("time", e.target.value)} />
              {err("nextFixture.time")}
            </div>
          </div>
          <div className="field">
            <label htmlFor={fieldId("nextFixture.venue")}>Venue</label>
            <input {...f("nextFixture.venue")} value={form.nextFixture.venue} onChange={(e) => setNext("venue", e.target.value)} maxLength={80} />
            {err("nextFixture.venue")}
          </div>
        </div>
      </div>

      <div className="group">
        {groupHead("brand", "Brand & sponsor", "Optional")}
        <div className="group__body" id="group-brand" hidden={!open.brand}>
          <div className="field">
            <label htmlFor={fieldId("sponsorName")}>Approved sponsor name</label>
            <input {...f("sponsorName")} value={form.sponsorName ?? ""} onChange={(e) => set("sponsorName", e.target.value)} maxLength={60} />
            <span className="hint">Spelling is checked against the generated copy.</span>
            {err("sponsorName")}
          </div>
          <div className="field">
            <label htmlFor={fieldId("sponsorWording")}>Required sponsor wording</label>
            <input {...f("sponsorWording")} value={form.sponsorWording ?? ""} onChange={(e) => set("sponsorWording", e.target.value)} maxLength={200} />
            <span className="hint">Used verbatim on the artwork strip and in the caption.</span>
            {err("sponsorWording")}
          </div>

          <details className="more" open={moreOpen} onToggle={(e) => setMoreOpen((e.target as HTMLDetailsElement).open)}>
            <summary>Colours and photo</summary>
            <p className="hint" style={{ color: "var(--ink-2)", fontSize: 12, margin: "0 0 8px" }}>
              These are your club colours. They only affect the exported artwork, never the app.
            </p>
            <div className="row">
              <div className="field">
                <label htmlFor={fieldId("colours.primary")}>Background</label>
                <div className="colour-input">
                  <input type="color" aria-label="Pick club background colour" value={/^#[0-9a-fA-F]{6}$/.test(form.colours?.primary ?? "") ? form.colours!.primary : "#14213D"} onChange={(e) => setColour("primary", e.target.value.toUpperCase())} />
                  <input {...f("colours.primary")} type="text" value={form.colours?.primary ?? ""} onChange={(e) => setColour("primary", e.target.value)} maxLength={7} />
                </div>
                {err("colours.primary")}
              </div>
              <div className="field">
                <label htmlFor={fieldId("colours.accent")}>Accent</label>
                <div className="colour-input">
                  <input type="color" aria-label="Pick club accent colour" value={/^#[0-9a-fA-F]{6}$/.test(form.colours?.accent ?? "") ? form.colours!.accent : "#F26B38"} onChange={(e) => setColour("accent", e.target.value.toUpperCase())} />
                  <input {...f("colours.accent")} type="text" value={form.colours?.accent ?? ""} onChange={(e) => setColour("accent", e.target.value)} maxLength={7} />
                </div>
                {err("colours.accent")}
              </div>
            </div>

            <div className="field">
              <label htmlFor={fieldId("photo")}>Permissioned adult-player photo</label>
              <input id={fieldId("photo")} type="file" accept="image/*" aria-describedby={`${fieldId("photo")}-help`} onChange={(e) => handlePhoto(e.target.files?.[0])} />
              <span className="hint" id={`${fieldId("photo")}-help`}>
                Stays in this browser tab only. Never uploaded, never sent to the AI provider, gone on reload. With no photo the artwork is typography-led.
              </span>
              {photoError && (
                <span className="error" role="alert">
                  {photoError}
                </span>
              )}
              {photo && (
                <>
                  <div className="photo-preview">
                    <img src={photo.dataUrl} alt={`Selected photo: ${photo.name}`} />
                    <div>
                      <div style={{ fontSize: 13 }}>{photo.name}</div>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => onPhoto(null)}>
                        Remove photo
                      </button>
                    </div>
                  </div>
                  <label className="check">
                    <input type="checkbox" checked={photo.permissionConfirmed} onChange={(e) => onPhoto({ ...photo, permissionConfirmed: e.target.checked })} />
                    <span>I confirm this shows an adult player who has given permission for this photo to be published by the club. The photo is only used once this is ticked.</span>
                  </label>
                </>
              )}
            </div>
          </details>
        </div>
      </div>
      {/* Small screens only: on desktop these two actions live in the toolbar. */}
      <div className="inspector__foot">
        <button type="button" className="btn btn--ghost btn--touch" onClick={onLoadExample}>
          Fictional match
        </button>
        <div className="inspector__startover">
          <span>Start over</span>
          <DeleteButton
            label="Start over: clear this match"
            confirmLabel="Yes, clear facts, photo and copy"
            cancelLabel="Keep this match"
            confirmedMessage="Match cleared"
            cancelledMessage="Match kept"
            onConfirm={onStartBlank}
          />
        </div>
      </div>
    </aside>
    </FocusScope>
  );
}
