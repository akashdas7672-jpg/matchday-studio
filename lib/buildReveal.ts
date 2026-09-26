import type { AnimPiece, BuildLayer } from "./graphics/common";
import { BUILD, DUR, EASE, STAGGER, springOrFallback } from "./motion";

/**
 * The broadcast reveal after Make my post (DESIGN.md, Motion, moment 1).
 *
 * A stand-in canvas with the graphic's base image covers the real canvas,
 * and each build piece arrives over it as a small overlay canvas animated
 * with the Web Animations API (transform and opacity only, so it runs on the
 * compositor). Meanwhile the real canvas does its normal, full export draw
 * underneath. When the sequence ends, or the viewer clicks to skip, the
 * overlays are removed: what is left on screen is the export draw itself.
 */

export interface BuildHandle {
  /** Jump to the end: the final frame appears at once. */
  skip(): void;
  /** Stop without calling onDone (the caller draws the final frame itself). */
  cancel(): void;
}

interface Options {
  host: HTMLElement;
  base: HTMLCanvasElement;
  layers: Record<BuildLayer, HTMLCanvasElement>;
  pieces: AnimPiece[];
  width: number;
  height: number;
  /** Start everything this many ms late (the stand-in shows meanwhile). */
  delay?: number;
  onDone: () => void;
}

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

function pieceElement(o: Options, p: AnimPiece, source: HTMLCanvasElement, rect = p): { outer: HTMLDivElement; inner: HTMLElement } {
  const outer = document.createElement("div");
  outer.className = `build__piece build__piece--${p.kind}`;
  Object.assign(outer.style, { left: pct(rect.x, o.width), top: pct(rect.y, o.height), width: pct(rect.w, o.width), height: pct(rect.h, o.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(rect.w));
  canvas.height = Math.max(1, Math.round(rect.h));
  canvas.getContext("2d")?.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height);
  let inner: HTMLElement = canvas;
  if (p.kind === "wipe") {
    inner = document.createElement("div");
    inner.className = "build__wipe";
    inner.appendChild(canvas);
    outer.appendChild(inner);
  } else outer.appendChild(canvas);
  o.host.appendChild(outer);
  return { outer, inner };
}

export function playBuild(o: Options): BuildHandle {
  const spring = springOrFallback();
  const anims: Animation[] = [];
  const lead = o.delay ?? 0;
  const run = (el: Element, keyframes: Keyframe[], timing: KeyframeAnimationOptions) =>
    anims.push(el.animate(keyframes, { fill: "both", ...timing, delay: lead + Number(timing.delay ?? 0) }));
  const index: Record<BuildLayer, number> = { score: 0, word: 0, scorers: 0, next: 0 };

  // The stand-in: everything except the build layers, over the real canvas.
  o.base.className = "build__base";
  o.host.appendChild(o.base);
  o.host.hidden = false;

  for (const p of o.pieces) {
    const source = o.layers[p.layer];
    const i = index[p.layer]++;
    if (p.kind === "flip") {
      // Split-flap: the top half rises on its hinge, then the bottom flap drops and lands.
      const at = BUILD.tiles.at + i * BUILD.tiles.stagger;
      const top = pieceElement(o, p, source, { ...p, h: p.h / 2 });
      const bottom = pieceElement(o, p, source, { ...p, y: p.y + p.h / 2, h: p.h / 2 });
      top.outer.style.transformOrigin = "50% 100%";
      bottom.outer.style.transformOrigin = "50% 0%";
      run(top.outer, [{ transform: "perspective(1200px) rotateX(-90deg)" }, { transform: "perspective(1200px) rotateX(0deg)" }], { duration: DUR.fast, delay: at, easing: EASE.out });
      run(bottom.outer, [{ transform: "perspective(1200px) rotateX(90deg)" }, { transform: "perspective(1200px) rotateX(0deg)" }], { duration: DUR.base, delay: at + STAGGER, easing: spring });
    } else if (p.kind === "slam") {
      const { outer } = pieceElement(o, p, source);
      outer.style.transformOrigin = p.origin === "left" ? "0% 60%" : "50% 50%";
      run(outer, [{ transform: "scale(1.5)", opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: "scale(1)", opacity: 1 }], { duration: DUR.base, delay: BUILD.word.at, easing: spring });
    } else if (p.kind === "slide") {
      const { outer } = pieceElement(o, p, source);
      run(outer, [{ transform: "translateX(-56px)", opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], { duration: BUILD.scorers.each, delay: BUILD.scorers.at + i * BUILD.scorers.stagger, easing: EASE.out });
    } else {
      // Wipe: the window slides in while its contents stay put.
      const { outer, inner } = pieceElement(o, p, source);
      run(outer, [{ transform: "translateX(-100%)" }, { transform: "translateX(0)" }], { duration: BUILD.next.dur, delay: BUILD.next.at, easing: EASE.inOut });
      run(inner, [{ transform: "translateX(100%)" }, { transform: "translateX(0)" }], { duration: BUILD.next.dur, delay: BUILD.next.at, easing: EASE.inOut });
    }
  }

  // Full time: one volt flash across the frame.
  const flash = document.createElement("div");
  flash.className = "build__flash";
  flash.innerHTML = '<span class="build__sheen"></span><span class="build__ring"></span>';
  o.host.appendChild(flash);
  const [sheen, ring] = Array.from(flash.children);
  run(sheen, [{ transform: "translateX(-120%) skewX(-18deg)", opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: "translateX(320%) skewX(-18deg)", opacity: 0 }], { duration: BUILD.flash.dur, delay: BUILD.flash.at, easing: EASE.inOut });
  run(ring, [{ opacity: 0, transform: "scale(1.015)" }, { opacity: 1, offset: 0.35 }, { opacity: 0, transform: "scale(1)" }], { duration: BUILD.flash.dur, delay: BUILD.flash.at, easing: EASE.out });

  // The master clock: the whole sequence, whatever the pieces are.
  const master = o.host.animate([{ opacity: 1 }, { opacity: 1 }], { duration: lead + BUILD.total });
  let settled = false;
  const clear = () => {
    window.clearTimeout(fallback);
    for (const a of anims) a.cancel();
    o.host.replaceChildren();
    o.host.hidden = true;
    o.host.removeEventListener("pointerdown", onSkip);
    window.removeEventListener("keydown", onKey);
  };
  const finish = () => {
    if (settled) return;
    settled = true;
    o.onDone(); // makes sure the real canvas holds the export draw...
    clear(); // ...then the stand-in and overlays go, in the same frame
  };
  const skip = () => {
    if (settled) return;
    master.finish();
  };
  const onSkip = (e: Event) => {
    e.preventDefault();
    skip();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") skip();
  };
  o.host.addEventListener("pointerdown", onSkip);
  window.addEventListener("keydown", onKey);
  master.finished.then(finish).catch(() => undefined);
  // Hidden tabs don't run the rendering steps that resolve `finished`; timers still fire there.
  const fallback = window.setTimeout(finish, lead + BUILD.total + DUR.base);

  return {
    skip,
    cancel() {
      if (settled) return;
      settled = true;
      master.cancel();
      clear();
    },
  };
}
