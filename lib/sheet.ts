import { DUR, EASE, springEasing, springSettleSeconds } from "./motion";

/**
 * Physics for the phone bottom sheet (DESIGN.md, Motion, moment 7). Positions
 * are the sheet's translateY in px: 0 is fully open, larger is further down.
 */

export type Snap = "closed" | "half" | "full";
export type SnapPoints = Record<Snap, number>;

/** Where each snap sits for a sheet of `height` in a viewport of `viewport` px. Half leaves half the screen for the graphic. */
export function snapPoints(height: number, viewport: number): SnapPoints {
  return { full: 0, half: Math.max(0, height - viewport / 2), closed: height + 24 };
}

/** Past fully open the sheet resists: it moves a quarter of the finger's distance. */
export function rubberBand(y: number): number {
  return y < 0 ? y / 4 : y;
}

/**
 * Where to settle after a release. The fling is projected forward (as if it
 * kept going for one fast duration) and the nearest snap to that point wins,
 * so a quick flick travels further than a slow drag of the same length.
 * `velocity` is in px/ms, positive downwards.
 */
export function chooseSnap(y: number, velocity: number, points: SnapPoints): Snap {
  const projected = y + velocity * DUR.fast;
  let best: Snap = "full";
  for (const snap of Object.keys(points) as Snap[]) if (Math.abs(points[snap] - projected) < Math.abs(points[best] - projected)) best = snap;
  return best;
}

/** Finger velocity in px/ms from recent samples (the last 100ms), positive downwards. */
export function releaseVelocity(samples: Array<{ t: number; y: number }>): number {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  const recent = samples.filter((s) => last.t - s.t <= 100);
  const first = recent[0];
  const dt = last.t - first.t;
  return dt > 0 ? (last.y - first.y) / dt : 0;
}

/** The spring for the snap, seeded with the finger's velocity so the sheet carries on smoothly from the release. */
export function flingEasing(from: number, to: number, velocity: number): string {
  const distance = to - from;
  if (Math.abs(distance) < 1) return EASE.spring;
  // The curve is played over one base duration but sampled across the spring's own settle time,
  // so a real velocity (whole distances per second) maps to the spring's time by that ratio.
  const perSecond = (velocity * 1000) / distance;
  const seed = (perSecond * (DUR.base / 1000)) / springSettleSeconds();
  // Capped so a wild flick can't produce a wild overshoot; a flick against the direction of travel eases in.
  return springEasing({ velocity: Math.max(-2, Math.min(6, seed)) });
}

/** Backdrop strength for a sheet position: 1 when full, 0.35 at half, 0 when closed. */
export function scrimOpacity(y: number, points: SnapPoints): number {
  if (y <= points.half) return points.half ? 1 - 0.65 * (y / points.half) : 1;
  const span = points.closed - points.half;
  return Math.max(0, 0.35 * (1 - (y - points.half) / (span || 1)));
}
