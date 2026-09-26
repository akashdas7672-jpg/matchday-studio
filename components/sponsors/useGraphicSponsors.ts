"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { GraphicSpec } from "@/lib/graphics/common";
import type { SponsorLogo, SponsorMarks } from "@/lib/graphics/sponsors";
import type { Ledger, Sponsor } from "@/lib/ledger/schema";
import { sponsorsOnGraphic, type GraphicSponsors, type MatchFacts } from "@/lib/sponsors/onGraphics";

/**
 * The season's sponsors for the two graphics, with their logos decoded for
 * the canvas. `marks` stays null when there is nothing beyond the strip's
 * text line, so those graphics draw exactly as they always have.
 */
export function useGraphicSponsors(ledger: Ledger, facts: MatchFacts): { marks: GraphicSpec["sponsors"]; shown: Record<"feed" | "story", GraphicSponsors> } {
  const { clubName, matchDate, sponsorName } = facts;
  const shown = useMemo(
    () => ({
      feed: sponsorsOnGraphic(ledger, { clubName, matchDate, sponsorName }, "feed"),
      story: sponsorsOnGraphic(ledger, { clubName, matchDate, sponsorName }, "story"),
    }),
    [ledger, clubName, matchDate, sponsorName],
  );

  const cache = useRef(new Map<string, SponsorLogo | "loading" | "failed">());
  const [loadedCount, setLoadedCount] = useState(0);
  const urls = useMemo(() => {
    const all = [shown.feed, shown.story].flatMap((s) => [s.primary, ...s.partners]).filter((s): s is Sponsor => Boolean(s?.logo));
    return [...new Set(all.map((s) => s.logo!.dataUrl))];
  }, [shown]);

  useEffect(() => {
    for (const url of urls) {
      if (cache.current.has(url)) continue;
      cache.current.set(url, "loading");
      const img = new Image();
      img.onload = () => {
        cache.current.set(url, { image: img, width: img.naturalWidth || 300, height: img.naturalHeight || 100 });
        setLoadedCount((n) => n + 1);
      };
      img.onerror = () => cache.current.set(url, "failed");
      img.src = url;
    }
  }, [urls]);

  const marks = useMemo(() => {
    const logoOf = (s: Sponsor | null): SponsorLogo | null => {
      const hit = s?.logo ? cache.current.get(s.logo.dataUrl) : undefined;
      return hit && typeof hit === "object" ? hit : null;
    };
    const build = (g: GraphicSponsors): SponsorMarks | null => {
      const m: SponsorMarks = { primaryLogo: logoOf(g.primary), partners: g.partners.map((p) => ({ name: p.name, logo: logoOf(p) })) };
      return m.primaryLogo || m.partners.length ? m : null;
    };
    const feed = build(shown.feed);
    const story = build(shown.story);
    return feed || story ? { feed, story } : null;
    // loadedCount: rebuild once a logo has decoded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, loadedCount]);

  return { marks, shown };
}
