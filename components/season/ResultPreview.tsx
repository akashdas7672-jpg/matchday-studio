"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import GraphicCanvas from "@/components/GraphicCanvas";
import { useSeason } from "@/components/SeasonProvider";
import { localIsoToday } from "@/lib/dates";
import { CRICKET_FEED_H, CRICKET_W, drawCricketResult } from "@/lib/graphics/cricket";
import type { Layout } from "@/lib/graphics/common";
import { RESULT_H, RESULT_W, drawResultGraphic } from "@/lib/graphics/result";
import type { SponsorLogo, SponsorMarks } from "@/lib/graphics/sponsors";
import { resultGraphic } from "@/lib/season/pack";

/**
 * One result's feed graphic, exactly as the pack draws it, with the build
 * animation playing when it opens. For a look before building a pack.
 */
export default function ResultPreview({ matchId, label, onClose }: { matchId: string; label: string; onClose: () => void }) {
  const { ledger } = useSeason();
  const [style, setStyle] = useState<Layout>("scoreline");
  const [marks, setMarks] = useState<SponsorMarks | null>(null);
  const [nonce, setNonce] = useState(1);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const g = useMemo(() => resultGraphic(ledger, matchId, style, localIsoToday()), [ledger, matchId, style]);

  // Logos load before drawing, as the pack's do.
  useEffect(() => {
    let live = true;
    const refs = g?.marks;
    if (!refs) return setMarks(null);
    const load = (url: string) =>
      new Promise<SponsorLogo | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ image: img, width: img.naturalWidth || 300, height: img.naturalHeight || 100 });
        img.onerror = () => resolve(null);
        img.src = url;
      });
    void (async () => {
      const m: SponsorMarks = { primaryLogo: refs.mainLogo ? await load(refs.mainLogo) : null, partners: await Promise.all(refs.partners.map(async (p) => ({ name: p.name, logo: p.logo ? await load(p.logo) : null }))), ...(refs.label ? { label: refs.label } : {}) };
      if (live) setMarks(m);
    })();
    return () => {
      live = false;
    };
  }, [g]);

  if (!g) return null;
  const cricket = g.sport === "cricket";
  return (
    <div className="result-preview">
      <div className="result-preview__bar">
        <span className="work__meta">As it goes in the pack</span>
        <select aria-label="Style" value={style} onChange={(e) => (setStyle(e.target.value as Layout), setNonce((n) => n + 1))}>
          <option value="scoreline">Scoreline</option>
          <option value="classic">Classic</option>
        </select>
        <button type="button" className="linkbtn" onClick={() => setNonce((n) => n + 1)}>
          Play again
        </button>
        <button type="button" className="linkbtn" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="result-preview__frame">
        <GraphicCanvas
          canvasRef={canvasRef}
          width={cricket ? CRICKET_W : RESULT_W}
          height={cricket ? CRICKET_FEED_H : RESULT_H}
          label={`Result graphic: ${label}`}
          drawKey={`${matchId}|${style}|${JSON.stringify(g.spec)}|${marks ? "marks" : ""}`}
          buildNonce={nonce}
          draw={(ctx, extras) =>
            g.sport === "cricket"
              ? drawCricketResult(ctx, { ...g.spec, result: { ...g.spec.result, strip: { ...g.spec.result.strip, marks } }, build: extras?.build, pieces: extras?.pieces })
              : drawResultGraphic(ctx, { ...g.spec, sponsors: marks ? { feed: marks, story: marks } : null, build: extras?.build, pieces: extras?.pieces })
          }
        />
      </div>
    </div>
  );
}
