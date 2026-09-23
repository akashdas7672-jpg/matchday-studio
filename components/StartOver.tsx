"use client";

import { useEffect, useRef, useState } from "react";

/**
 * "Start over" with an in-place confirmation (no popup, no animation).
 * Clears facts, photo, consent and copy together once confirmed.
 */
export default function StartOver({ onConfirm, className = "" }: { onConfirm: () => void; className?: string }) {
  const [asking, setAsking] = useState(false);
  const [announce, setAnnounce] = useState("");
  const keepRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (asking) keepRef.current?.focus();
  }, [asking]);

  const keep = () => {
    setAsking(false);
    setAnnounce("Kept your match");
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  return (
    <div className={`startover ${className}`} onKeyDown={(e) => e.key === "Escape" && asking && keep()}>
      {asking ? (
        <div className="startover__ask" role="group" aria-label="Start over?">
          <span>Clear everything?</span>
          <button
            type="button"
            className="btn btn--danger btn--sm"
            onClick={() => {
              setAsking(false);
              setAnnounce("Match cleared");
              onConfirm();
            }}
          >
            Clear
          </button>
          <button ref={keepRef} type="button" className="btn btn--quiet btn--sm" onClick={keep}>
            Keep
          </button>
        </div>
      ) : (
        <button ref={triggerRef} type="button" className="btn btn--quiet" onClick={() => setAsking(true)}>
          Start over
        </button>
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}
