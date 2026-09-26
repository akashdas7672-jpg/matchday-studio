import { flushSync } from "react-dom";
import { DUR, EASE, reducedMotion } from "./motion";

/**
 * Shared-element and cross-morph transitions (DESIGN.md, Motion, moments 2
 * and 4). Uses the View Transitions API where it exists: elements that carry
 * the same `view-transition-name` before and after an update morph from one
 * to the other. Elsewhere, a Web Animations fallback does the same move
 * (FLIP: measure, update, then animate from the old box to the new one).
 *
 * `update` must change React state; it runs inside flushSync so the new DOM
 * exists when the browser captures it.
 */

export type MorphKind = "stage" | "style" | "view";

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> };
};

/** The element that carries the graphic across screens: the start example, then the stage frame. */
const HERO = "[data-morph='hero']";

export function supportsViewTransitions(): boolean {
  return typeof document !== "undefined" && typeof (document as ViewTransitionDocument).startViewTransition === "function";
}

/** Returns true if something visibly morphed (so a following build can be timed to land with it). */
export function morph(kind: MorphKind, update: () => void): boolean {
  if (typeof document === "undefined" || reducedMotion()) {
    update();
    return false;
  }
  const doc = document as ViewTransitionDocument;
  const root = document.documentElement;
  if (doc.startViewTransition) {
    root.dataset.vt = kind;
    const transition = doc.startViewTransition(() => flushSync(update));
    // A transition can be skipped (another one starts, or the tab is hidden); the update still happens.
    transition.ready.catch(() => undefined);
    transition.finished
      .catch(() => undefined)
      .finally(() => {
        if (root.dataset.vt === kind) delete root.dataset.vt;
      });
    return true;
  }
  return fallback(kind, update);
}

function fallback(kind: MorphKind, update: () => void): boolean {
  if (kind === "view") {
    // The frame changes shape; without View Transitions it simply switches.
    flushSync(update);
    return false;
  }
  const before = document.querySelector<HTMLElement>(HERO)?.getBoundingClientRect();
  const snapshot = kind === "stage" ? null : snapshotHero();
  flushSync(update);
  const target = document.querySelector<HTMLElement>(HERO);
  if (!target) return false;
  if (kind === "stage" && before) {
    // Fly the new frame in from where the example was.
    const after = target.getBoundingClientRect();
    const dx = before.left + before.width / 2 - (after.left + after.width / 2);
    const dy = before.top + before.height / 2 - (after.top + after.height / 2);
    const s = before.width / after.width;
    target.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: "none" }], { duration: DUR.hero, easing: EASE.inOut });
    return true;
  }
  if (snapshot) {
    // Cross-morph: the old picture scales up slightly and fades while the new one settles in.
    target.appendChild(snapshot);
    const old = snapshot.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.03)" }], { duration: DUR.base, easing: EASE.inOut, fill: "forwards" });
    target.animate([{ opacity: 0.4, transform: "scale(0.98)" }, { opacity: 1, transform: "none" }], { duration: DUR.base, easing: EASE.inOut });
    old.finished.finally(() => snapshot.remove());
    return true;
  }
  return false;
}

/** A static copy of the visible graphic, laid over the frame for the fallback cross-morph. */
function snapshotHero(): HTMLCanvasElement | null {
  const source = document.querySelector<HTMLCanvasElement>(`${HERO} .art[data-active='true'] canvas`);
  if (!source) return null;
  const copy = document.createElement("canvas");
  copy.width = source.width;
  copy.height = source.height;
  copy.getContext("2d")?.drawImage(source, 0, 0);
  copy.className = "morph-snapshot";
  return copy;
}
