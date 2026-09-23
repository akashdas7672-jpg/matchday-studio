import { toForm, type FormState } from "./form";
import { BLANK_BRIEF, RIVERSIDE_EXAMPLE } from "./sample";
import type { Pack, PackCopy } from "./schemas";

/**
 * Pure state transitions for the page, kept out of React so they can be
 * unit-tested. The page applies the returned state field by field.
 */

export interface PhotoState {
  name: string;
  dataUrl: string;
  image: HTMLImageElement;
  permissionConfirmed: boolean;
}

export type Step = "brief" | "review" | "pack";

export interface SessionState {
  form: FormState;
  errors: Record<string, string>;
  photo: PhotoState | null;
  pack: Pack | null;
  copy: PackCopy | null;
  checked: boolean;
  step: Step;
}

export function initialSession(): SessionState {
  return { form: toForm(BLANK_BRIEF), errors: {}, photo: null, pack: null, copy: null, checked: false, step: "brief" };
}

/**
 * Loading the fictional example replaces the whole brief. Any uploaded photo
 * and its consent tick belong to the previous brief, so they are cleared too:
 * a real photo must never be attached to fictional people.
 */
export function loadExampleSession(_current: SessionState): SessionState {
  return { form: toForm(RIVERSIDE_EXAMPLE), errors: {}, photo: null, pack: null, copy: null, checked: false, step: "brief" };
}

export function clearSession(_current: SessionState): SessionState {
  return initialSession();
}
