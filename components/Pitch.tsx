"use client";

import { useEffect, useRef } from "react";
import { reducedMotion } from "@/lib/motion";

/** How far each layer drifts with the pointer, in px. Stripes are the far layer. */
const DEPTH = { stripes: 4, lights: 8 } as const;
/** Fraction of the remaining distance covered each frame: a little inertia, settles in well under a second. */
const FOLLOW = 0.12;

/**
 * The floodlit pitch behind the app (DESIGN.md, Motion, moment 5). The
 * floodlights warm up once when the page loads (CSS). On desktop with a
 * mouse, the stripes and lights drift a few px with the pointer, giving the
 * workspace depth. Never on phones, touch or reduced motion. Transform only;
 * the frame loop stops as soon as the layers settle.
 */
export default function Pitch() {
  const stripes = useRef<HTMLDivElement | null>(null);
  const lights = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine) and (min-width: 900px)");
    if (!fine.matches || reducedMotion()) return;
    const target = { x: 0, y: 0 };
    const now = { x: 0, y: 0 };
    let frame = 0;
    const tick = () => {
      now.x += (target.x - now.x) * FOLLOW;
      now.y += (target.y - now.y) * FOLLOW;
      if (stripes.current) stripes.current.style.transform = `translate3d(${now.x * DEPTH.stripes}px, ${now.y * DEPTH.stripes}px, 0)`;
      if (lights.current) lights.current.style.transform = `translate3d(${now.x * DEPTH.lights}px, ${now.y * DEPTH.lights}px, 0)`;
      const settled = Math.abs(target.x - now.x) < 0.002 && Math.abs(target.y - now.y) < 0.002;
      frame = settled ? 0 : requestAnimationFrame(tick);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      target.x = (e.clientX / window.innerWidth) * 2 - 1;
      target.y = (e.clientY / window.innerHeight) * 2 - 1;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="pitch" aria-hidden="true">
      <div ref={stripes} className="pitch__stripes" />
      <div ref={lights} className="pitch__lights" />
    </div>
  );
}
