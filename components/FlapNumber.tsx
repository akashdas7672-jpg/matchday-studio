"use client";

import { useLayoutEffect, useRef } from "react";
import { DUR, EASE, reducedMotion, springOrFallback } from "@/lib/motion";

/**
 * A split-flap scoreboard tile (DESIGN.md, Motion, moment 3). When the number
 * changes, the old number's top flap falls forward on its hinge, revealing
 * the new top half, then the new number's bottom flap drops over the old
 * bottom half and lands. Temporary leaves are removed afterwards, leaving the
 * plain number. Reduced motion: the number simply changes.
 */
export default function FlapNumber({ value }: { value: number }) {
  const tile = useRef<HTMLElement | null>(null);
  const shown = useRef(value);
  const leaves = useRef<{ els: HTMLElement[]; anims: Animation[] } | null>(null);

  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = value;
    const el = tile.current;
    if (!el || from === value || reducedMotion()) return;

    // A new change mid-flip starts again from what is on screen.
    if (leaves.current) {
      leaves.current.anims.forEach((a) => a.cancel());
      leaves.current.els.forEach((l) => l.remove());
    }
    const leaf = (text: number, half: "top" | "bottom", className: string) => {
      const l = document.createElement("span");
      l.className = `flap__leaf flap__leaf--${half} ${className}`;
      l.setAttribute("aria-hidden", "true");
      const face = document.createElement("span");
      face.className = "flap__face";
      face.textContent = String(text);
      l.appendChild(face);
      el.appendChild(l);
      return l;
    };
    const oldBottom = leaf(from, "bottom", "flap__leaf--under");
    const oldTop = leaf(from, "top", "");
    const newBottom = leaf(value, "bottom", "");
    const anims = [
      oldTop.animate([{ transform: "perspective(160px) rotateX(0deg)" }, { transform: "perspective(160px) rotateX(-90deg)" }], { duration: DUR.fast, easing: EASE.out, fill: "forwards" }),
      newBottom.animate([{ transform: "perspective(160px) rotateX(90deg)" }, { transform: "perspective(160px) rotateX(0deg)" }], { duration: DUR.base, delay: DUR.fast / 2, easing: springOrFallback(), fill: "both" }),
    ];
    const els = [oldBottom, oldTop, newBottom];
    leaves.current = { els, anims };
    anims[1].finished
      .then(() => {
        els.forEach((l) => l.remove());
        if (leaves.current?.els === els) leaves.current = null;
      })
      .catch(() => undefined);
  }, [value]);

  return (
    <b ref={tile} className="flap">
      {value}
    </b>
  );
}
