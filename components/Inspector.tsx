"use client";

import { useEffect, useRef, useState } from "react";
import { FocusScope } from "@radix-ui/react-focus-scope";
import type { FormState } from "@/lib/form";
import type { PhotoState } from "@/lib/session";
import StartOver from "./StartOver";
import { DUR, springOrFallback } from "@/lib/motion";
import { chooseSnap, flingEasing, releaseVelocity, rubberBand, scrimOpacity, snapPoints, type Snap } from "@/lib/sheet";

type Group = "facts" | "story" | "fixture" | "brand";

export interface FocusRequest {
  field: string;
  nonce: number;
}

/** Highlight left by "Make my post": a required field left blank, or a value to double-check. */
export type Flag = "blank" | "check";

/** Every field key, in the order the form shows them. */
export const FIELD_ORDER = [
  "clubName", "opponent", "clubScore", "opponentScore", "homeAway", "matchDate", "venue",
  "notes.0", "notes.1", "notes.2",
  "nextFixture.opponent", "nextFixture.homeAway", "nextFixture.date", "nextFixture.time", "nextFixture.venue",
  "sponsorName", "sponsorWording",
];

/** Current value of a dotted field key such as "notes.1" or "nextFixture.date". */
export function fieldValue(form: FormState, key: string): string {
  const value = key.split(".").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), form);
  return value === undefined || value === null ? "" : String(value);
}

const FLAG_TEXT: Record<Flag, string> = { blank: "Needed", check: "Check this" };

interface Props {
  form: FormState;
  errors: Record<string, string>;
  flags?: Record<string, Flag>;
  photo: PhotoState | null;
  onChange: (next: FormState) => void;
  onPhoto: (photo: PhotoState | null) => void;
  focusRequest: FocusRequest | null;
  onFocusHandled: () => void;
  /** Phones: where the bottom sheet sits. */
  snap: Snap;
  onSnap: (snap: Snap) => void;
  onStartBlank: () => void;
}

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const NOTE_MAX = 220;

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
  flags = {},
  photo,
  onChange,
  onPhoto,
  focusRequest,
  onFocusHandled,
  snap,
  onSnap,
  onStartBlank,
}: Props) {
  const mobileOpen = snap !== "closed";
  const onClose = () => onSnap("closed");
  const sheet = useRef<HTMLElement | null>(null);
  const scrim = useRef<HTMLDivElement | null>(null);

  /**
   * Phones: drag the sheet by its head (DESIGN.md, Motion, moment 7). It follows
   * the finger, resists past the top, and on release projects the fling to
   * pick closed, half or full, then springs there from the finger's velocity.
   * Grabbing it mid-flight picks it up where it is.
   */
  const onHeadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = sheet.current;
    if (!el || e.button !== 0 || !window.matchMedia("(max-width: 899px)").matches) return;
    if ((e.target as HTMLElement).closest("button")) return; // Done stays a button
    const points = snapPoints(el.offsetHeight, window.innerHeight);
    const current = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
    el.getAnimations().forEach((a) => a.cancel());
    const head = e.currentTarget;
    head.setPointerCapture(e.pointerId);
    el.dataset.dragging = "";
    const startY = e.clientY;
    let y = current;
    const samples = [{ t: e.timeStamp, y }];
    const place = (to: number) => {
      el.style.transform = `translateY(${to}px)`;
      if (scrim.current) scrim.current.style.opacity = String(scrimOpacity(to, points));
    };
    place(y);
    const move = (ev: PointerEvent) => {
      y = rubberBand(current + (ev.clientY - startY));
      place(y);
      samples.push({ t: ev.timeStamp, y });
      if (samples.length > 8) samples.shift();
    };
    const up = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", up);
      head.removeEventListener("pointercancel", up);
      const velocity = releaseVelocity(samples);
      const target = chooseSnap(y, velocity, points);
      const anim = el.animate([{ transform: `translateY(${y}px)` }, { transform: `translateY(${points[target]}px)` }], {
        duration: DUR.base,
        easing: springOrFallback(flingEasing(y, points[target], velocity)),
      });
      el.style.transform = "";
      if (scrim.current) scrim.current.style.opacity = "";
      onSnap(target); // CSS now holds the same position; the animation carries the finger's momentum into it
      anim.finished.finally(() => delete el.dataset.dragging).catch(() => undefined);
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
    head.addEventListener("pointercancel", up);
  };
  // One group open at a time; the others collapse to a one-line summary.
  const [openGroup, setOpenGroup] = useState<Group | null>("facts");
  const open: Record<Group, boolean> = { facts: openGroup === "facts", story: openGroup === "story", fixture: openGroup === "fixture", brand: openGroup === "brand" };
  const [photoError, setPhotoError] = useState<string | null>(null);

  // A field inside a collapsed group cannot take focus, so open it first and
  // let the effect run again once the DOM has updated.
  const handledNonce = useRef(0);
  useEffect(() => {
    if (!focusRequest || focusRequest.nonce === handledNonce.current) return;
    const { field, nonce } = focusRequest;
    const group = groupForField(field);
    if (!open[group]) {
      setOpenGroup(group);
      return;
    }
    const el = document.getElementById(fieldId(field));
    if (el && el.closest("[hidden]")) return;
    handledNonce.current = nonce;
    if (el) {
      el.focus({ preventScroll: true });
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
    onFocusHandled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest, openGroup]);

  // On small screens the panel opens full-screen: move focus into it.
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
    "aria-describedby": errors[key] ? `${fieldId(key)}-err` : flags[key] ? `${fieldId(key)}-flag` : undefined,
    "data-flag": flags[key],
  });
  // An error wins over a highlight; a highlight is a quieter "look here".
  const err = (k: string) =>
    errors[k] ? (
      <span className="error" id={`${fieldId(k)}-err`} role="alert">
        {errors[k]}
      </span>
    ) : flags[k] ? (
      <span className={`flag flag--${flags[k]}`} id={`${fieldId(k)}-flag`}>
        {FLAG_TEXT[flags[k]]}
      </span>
    ) : null;

  const handlePhoto = (file: File | undefined) => {
    setPhotoError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) return setPhotoError("Please choose an image file (JPG, PNG or WebP).");
    if (file.size > MAX_PHOTO_BYTES) return setPhotoError("That photo is larger than 8 MB. Please use a smaller one.");
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const image = new Image();
      image.onload = () => onPhoto({ name: file.name, dataUrl, image, permissionConfirmed: false });
      image.onerror = () => setPhotoError("That image could not be opened.");
      image.src = dataUrl;
    };
    reader.onerror = () => setPhotoError("Could not read that file.");
    reader.readAsDataURL(file);
  };

  const errorCountIn = (group: Group) => Object.keys(errors).filter((k) => groupForField(k) === group).length;
  const flagCountIn = (group: Group) => Object.keys(flags).filter((k) => groupForField(k) === group && !errors[k]).length;
  const filledNotes = form.notes.filter((n) => n.trim()).length;
  const summary: Record<Group, string> = {
    facts: form.clubName.trim() && form.opponent.trim() ? `${form.clubName.trim()} ${form.clubScore || 0}–${form.opponentScore || 0} ${form.opponent.trim()}` : "Not filled in yet",
    story: filledNotes === 3 ? "3 moments added" : `${filledNotes} of 3 moments added`,
    fixture: form.nextFixture.opponent.trim() ? `v ${form.nextFixture.opponent.trim()}` : "Not filled in yet",
    brand: form.sponsorName?.trim() || form.sponsorWording?.trim() ? `Sponsor: ${form.sponsorName?.trim() || "wording only"}` : "Optional",
  };
  const groupHead = (group: Group, title: string) => {
    const n = errorCountIn(group);
    const c = flagCountIn(group);
    return (
      <button type="button" className="group__head" aria-expanded={open[group]} aria-controls={`group-${group}`} onClick={() => setOpenGroup(open[group] ? null : group)}>
        <span className="group__title">
          <span className="display">{title}</span>
          {!open[group] && <small className="group__summary">{summary[group]}</small>}
        </span>
        {n ? <small className="group__err">{n} to fix</small> : c ? <small className="group__flag">{c} to check</small> : null}
      </button>
    );
  };
  const full = snap === "full";
  return (
    <>
    {/* Phones: the backdrop behind the sheet. It tracks the sheet while dragged; tapping it closes the sheet. */}
    <div ref={scrim} className="scrim" data-snap={snap} aria-hidden="true" onClick={onClose} />
    <FocusScope asChild trapped={full} loop={full} onMountAutoFocus={(e) => e.preventDefault()}>
      <aside
        ref={sheet}
        className="inspector"
        data-snap={snap}
        aria-label="Match details"
        role={full ? "dialog" : undefined}
        aria-modal={full || undefined}
        onKeyDown={(e) => {
          if (mobileOpen && e.key === "Escape") onClose();
        }}
      >
        <div className="inspector__head" onPointerDown={onHeadPointerDown}>
          <span className="sheet-handle" aria-hidden="true" />
          <span className="display">Match details</span>
          <button type="button" className="btn btn--ghost btn--touch inspector__close" onClick={onClose} aria-label="Done, back to preview">
            Done
          </button>
        </div>

        <div className="group">
          {groupHead("facts", "Result")}
          <div className="group__body" id="group-facts" hidden={!open.facts}>
            <div className="field">
              <label htmlFor={fieldId("clubName")}>Your club</label>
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
                <label htmlFor={fieldId("clubScore")}>{form.clubName.trim() || "Your club"}</label>
                <input {...f("clubScore")} inputMode="numeric" pattern="[0-9]*" value={form.clubScore} onChange={(e) => set("clubScore", e.target.value.replace(/[^0-9]/g, "").slice(0, 2))} />
                {err("clubScore")}
              </div>
              <span className="vs" aria-hidden="true">
                –
              </span>
              <div className="field">
                <label htmlFor={fieldId("opponentScore")}>{form.opponent.trim() || "Opponent"}</label>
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
                {err("homeAway")}
              </div>
              <div className="field">
                <label htmlFor={fieldId("matchDate")}>Date</label>
                <input {...f("matchDate")} type="date" value={form.matchDate} onChange={(e) => set("matchDate", e.target.value)} />
                {err("matchDate")}
              </div>
            </div>
            <div className="field">
              <label htmlFor={fieldId("venue")}>Ground</label>
              <input {...f("venue")} value={form.venue} onChange={(e) => set("venue", e.target.value)} maxLength={80} />
              {err("venue")}
            </div>
          </div>
        </div>

        <div className="group">
          {groupHead("story", "What happened")}
          <div className="group__body" id="group-story" hidden={!open.story}>
            {[0, 1, 2].map((i) => (
              <div className="field" key={i}>
                <label htmlFor={fieldId(`notes.${i}`)}>Moment {i + 1}</label>
                <textarea
                  {...f(`notes.${i}`)}
                  value={form.notes[i]}
                  onChange={(e) => setNote(i, e.target.value)}
                  maxLength={NOTE_MAX}
                  rows={2}
                  placeholder={i === 0 ? "Facts only, e.g. who scored and when" : undefined}
                />
                {form.notes[i].length > NOTE_MAX - 40 && (
                  <span className="hint">
                    {NOTE_MAX - form.notes[i].length} characters left
                  </span>
                )}
                {err(`notes.${i}`)}
              </div>
            ))}
          </div>
        </div>

        <div className="group">
          {groupHead("fixture", "Next game")}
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
                {err("nextFixture.homeAway")}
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
              <label htmlFor={fieldId("nextFixture.venue")}>Ground</label>
              <input {...f("nextFixture.venue")} value={form.nextFixture.venue} onChange={(e) => setNext("venue", e.target.value)} maxLength={80} />
              {err("nextFixture.venue")}
            </div>
          </div>
        </div>

        <div className="group">
          {groupHead("brand", "Sponsor, colours & photo")}
          <div className="group__body" id="group-brand" hidden={!open.brand}>
            <div className="field">
              <label htmlFor={fieldId("sponsorName")}>Sponsor name, as approved</label>
              <input {...f("sponsorName")} value={form.sponsorName ?? ""} onChange={(e) => set("sponsorName", e.target.value)} maxLength={60} />
              {err("sponsorName")}
            </div>
            <div className="field">
              <label htmlFor={fieldId("sponsorWording")}>Sponsor wording, exactly as required</label>
              <input {...f("sponsorWording")} value={form.sponsorWording ?? ""} onChange={(e) => set("sponsorWording", e.target.value)} maxLength={200} />
              {err("sponsorWording")}
            </div>

            <div className="row">
              <div className="field">
                <label htmlFor={fieldId("colours.primary")}>Background colour</label>
                <div className="colour-input">
                  <input type="color" aria-label="Pick background colour" value={/^#[0-9a-fA-F]{6}$/.test(form.colours?.primary ?? "") ? form.colours!.primary : "#14213D"} onChange={(e) => setColour("primary", e.target.value.toUpperCase())} />
                  <input {...f("colours.primary")} type="text" value={form.colours?.primary ?? ""} onChange={(e) => setColour("primary", e.target.value)} maxLength={7} />
                </div>
                {err("colours.primary")}
              </div>
              <div className="field">
                <label htmlFor={fieldId("colours.accent")}>Highlight colour</label>
                <div className="colour-input">
                  <input type="color" aria-label="Pick highlight colour" value={/^#[0-9a-fA-F]{6}$/.test(form.colours?.accent ?? "") ? form.colours!.accent : "#F26B38"} onChange={(e) => setColour("accent", e.target.value.toUpperCase())} />
                  <input {...f("colours.accent")} type="text" value={form.colours?.accent ?? ""} onChange={(e) => setColour("accent", e.target.value)} maxLength={7} />
                </div>
                {err("colours.accent")}
              </div>
            </div>

            <div className="field">
              <label htmlFor={fieldId("photo")}>Player photo (adult, with permission)</label>
              <input id={fieldId("photo")} type="file" accept="image/*" aria-describedby={`${fieldId("photo")}-help`} onChange={(e) => handlePhoto(e.target.files?.[0])} />
              <span className="hint" id={`${fieldId("photo")}-help`}>
                Stays on this device. Never uploaded or sent to AI.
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
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => onPhoto(null)}>
                      Remove photo
                    </button>
                  </div>
                  <label className="check">
                    <input type="checkbox" checked={photo.permissionConfirmed} onChange={(e) => onPhoto({ ...photo, permissionConfirmed: e.target.checked })} />
                    <span>This is an adult player who has agreed to the club publishing it. (The photo is only used once this is ticked.)</span>
                  </label>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Small screens only: on desktop Start over lives in the top bar. */}
        <div className="inspector__foot">
          <StartOver onConfirm={onStartBlank} />
        </div>
      </aside>
    </FocusScope>
    </>
  );
}
