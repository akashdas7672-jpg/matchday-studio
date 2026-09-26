"use client";

import { useEffect, useMemo, useRef } from "react";

/**
 * The contract on paper. Suggested and confirmed promises are marked where
 * their words are; selecting any other words offers to make them a promise.
 * Offsets come from data-o on each segment, so a selection maps back to the
 * exact characters of the contract.
 */

export interface ContractMark {
  id: string;
  start: number;
  end: number;
  tone: "suggested" | "ticked" | "kept";
}

export interface Range {
  start: number;
  end: number;
}

interface Props {
  text: string;
  marks: ContractMark[];
  activeId: string | null;
  onSelection: (range: Range | null) => void;
  onMark: (id: string) => void;
}

const TONE_RANK: Record<ContractMark["tone"], number> = { kept: 0, ticked: 1, suggested: 2 };

export default function ContractText({ text, marks, activeId, onSelection, onMark }: Props) {
  const box = useRef<HTMLDivElement | null>(null);

  const segments = useMemo(() => {
    const cuts = new Set([0, text.length]);
    for (const m of marks) {
      cuts.add(Math.max(0, Math.min(text.length, m.start)));
      cuts.add(Math.max(0, Math.min(text.length, m.end)));
    }
    const points = [...cuts].sort((a, b) => a - b);
    const out: Array<{ start: number; end: number; mark: ContractMark | null }> = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const covering = marks.filter((m) => m.start <= a && m.end >= b).sort((x, y) => TONE_RANK[x.tone] - TONE_RANK[y.tone]);
      out.push({ start: a, end: b, mark: covering[0] ?? null });
    }
    return out;
  }, [text, marks]);

  // Map the browser's selection to contract offsets. Only selections inside the contract count;
  // a tap elsewhere (like the Add button) leaves the last selection alone.
  useEffect(() => {
    const onChange = () => {
      const el = box.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.rangeCount === 0) return;
      const r = sel.getRangeAt(0);
      if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return;
      if (r.collapsed) return onSelection(null);
      const a = offsetOf(el, r.startContainer, r.startOffset, text.length);
      const b = offsetOf(el, r.endContainer, r.endOffset, text.length);
      onSelection(a === null || b === null || a === b ? null : { start: Math.min(a, b), end: Math.max(a, b) });
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, [onSelection, text.length]);

  useEffect(() => {
    if (!activeId || !box.current) return;
    const el = box.current.querySelector<HTMLElement>(`[data-mark="${CSS.escape(activeId)}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [activeId]);

  return (
    <div ref={box} className="contract__text" tabIndex={0} aria-label="Contract text. Select words to make them a promise.">
      {segments.map((s) =>
        s.mark ? (
          <mark
            key={s.start}
            data-o={s.start}
            data-mark={s.mark.id}
            className={`contract__mark contract__mark--${s.mark.tone}${s.mark.id === activeId ? " contract__mark--active" : ""}`}
            onClick={() => (window.getSelection()?.isCollapsed ?? true) && onMark(s.mark!.id)}
          >
            {text.slice(s.start, s.end)}
          </mark>
        ) : (
          <span key={s.start} data-o={s.start}>
            {text.slice(s.start, s.end)}
          </span>
        ),
      )}
    </div>
  );
}

function offsetOf(root: HTMLElement, node: Node, offset: number, length: number): number | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const seg = node.parentElement?.closest<HTMLElement>("[data-o]");
    return seg && root.contains(seg) ? Number(seg.dataset.o) + offset : null;
  }
  if (node === root) {
    const child = root.children[offset] as HTMLElement | undefined;
    return child ? Number(child.dataset.o) : length;
  }
  const seg = (node as Element).closest<HTMLElement>("[data-o]");
  if (!seg || !root.contains(seg)) return null;
  return Number(seg.dataset.o) + (offset > 0 ? (seg.textContent ?? "").length : 0);
}
