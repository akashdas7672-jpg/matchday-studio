/**
 * Motion tokens. The single source for every duration and easing in the app;
 * app/globals.css mirrors them as custom properties (a test keeps the two in
 * step). See the Motion section of DESIGN.md.
 */

/** Three durations, in ms. */
export const DUR = {
  /** Hover, press, selection, small confirmations, exits. */
  fast: 150,
  /** One element arriving or moving: flaps, panels, sheets, cross-morphs. */
  base: 280,
  /** One-off scene moments: floodlight warm-up, start-to-stage morph. */
  hero: 800,
} as const;

/** Sequences step in multiples of this (half of fast). Not a separate duration. */
export const STAGGER = DUR.fast / 2;

export interface SpringOptions {
  stiffness?: number;
  damping?: number;
  /** Initial velocity, in "distances per second" (1 = the whole move in one second). */
  velocity?: number;
  /** Samples in the generated curve. */
  points?: number;
}

/**
 * A damped spring (mass 1) from 0 to 1, as a CSS `linear()` easing. The
 * curve is sampled across the spring's own settle time, so it can be played
 * over any duration. The defaults give a slight (~7%) overshoot.
 */
function simulateSpring({ stiffness = 200, damping = 17, velocity = 0 }: SpringOptions): { track: number[]; seconds: number } {
  const dt = 1 / 600;
  let x = 0;
  let v = velocity;
  let t = 0;
  // Integrate until at rest, recording position.
  const track: number[] = [0];
  while (t < 3) {
    const a = -stiffness * (x - 1) - damping * v;
    v += a * dt;
    x += v * dt;
    t += dt;
    track.push(x);
    if (t > 0.1 && Math.abs(x - 1) < 0.001 && Math.abs(v) < 0.01) break;
  }
  return { track, seconds: t };
}

/** How long the spring takes to come to rest, in its own time (seconds). */
export function springSettleSeconds(options: SpringOptions = {}): number {
  return simulateSpring(options).seconds;
}

export function springEasing({ points = 24, ...options }: SpringOptions = {}): string {
  const { track } = simulateSpring(options);
  const samples: number[] = [];
  for (let i = 0; i <= points; i++) samples.push(track[Math.round((i / points) * (track.length - 1))]);
  samples[samples.length - 1] = 1;
  return `linear(${samples.map((n) => Number(n.toFixed(3))).join(", ")})`;
}

/** Three easings. */
export const EASE = {
  /** Snappy ease-out: presses, hovers, exits, small moves. */
  out: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  /** Spring with a slight overshoot: things that arrive and land. */
  spring: springEasing(),
  /** Smooth ease-in-out: large moves across the screen, wipes, morphs. */
  inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
} as const;

/** Fallback for engines without CSS `linear()` (the spring's nearest cubic-bezier). */
export const SPRING_FALLBACK = "cubic-bezier(0.34, 1.4, 0.64, 1)";

/**
 * Demo mode typing (moment 8): about one stagger step per character, a
 * little uneven like a real person, with a beat after punctuation and
 * between fields. Seeded, so every recording has identical timing.
 */
export const TYPING = { char: STAGGER, jitter: 0.45, punctuation: DUR.fast, beat: DUR.base, seed: 7 } as const;

export function typingDelays(text: string): number[] {
  let seed: number = TYPING.seed;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return [...text].map((ch) => Math.round(TYPING.char * (1 - TYPING.jitter + 2 * TYPING.jitter * rand())) + (/[.,:;–-]/.test(ch) ? TYPING.punctuation : 0));
}

/** The spring easing if the engine supports `linear()`, else its fallback. */
export function springOrFallback(easing: string = EASE.spring): string {
  if (typeof CSS !== "undefined" && CSS.supports?.("transition-timing-function", "linear(0, 1)")) return easing;
  return SPRING_FALLBACK;
}

export function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The build after Make my post, in ms from the start. Every step is a token
 * duration placed on the stagger grid; the whole sequence is 1200ms.
 */
export const BUILD = {
  /** Score tiles flip: each tile one base duration, one stagger apart. */
  tiles: { at: 0, each: DUR.base, stagger: STAGGER },
  /** Result word slams in with the spring. */
  word: { at: 4 * STAGGER, dur: DUR.base },
  /** Scorers slide in one by one. */
  scorers: { at: 7 * STAGGER, each: DUR.base, stagger: STAGGER },
  /** Next-game bar wipes across. */
  next: { at: 11 * STAGGER, dur: DUR.base },
  /** One volt flash: full time. */
  flash: { at: 14 * STAGGER, dur: DUR.fast },
  total: 16 * STAGGER,
  /** Coming from the start screen, the build starts as the morphing frame lands (about two-thirds of hero). */
  afterMorph: 7 * STAGGER,
} as const;
