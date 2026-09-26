"use client";

import { drawCard } from "@/lib/graphics/cards";
import { CRICKET_FEED_H, CRICKET_STORY_H, CRICKET_W, drawCricketResult } from "@/lib/graphics/cricket";
import { ensureFonts } from "@/lib/graphics/fonts";
import { RESULT_H, RESULT_W, drawResultGraphic } from "@/lib/graphics/result";
import type { SponsorLogo, SponsorMarks } from "@/lib/graphics/sponsors";
import { STORY_H, STORY_W, drawStoryGraphic } from "@/lib/graphics/story";
import { recordDownload } from "@/lib/ledger/actions";
import { sha256Hex } from "@/lib/ledger/hash";
import type { AssetKind, Ledger } from "@/lib/ledger/schema";
import type { MarkRefs, PackPlan } from "@/lib/season/pack";
import { zip, type ZipEntry } from "@/lib/season/zip";

/**
 * Draws a planned pack in the browser (the same renderers as Matchday, at
 * export size), zips it, and records every graphic against the sponsor
 * promises it counts towards, like any other download.
 */

export interface Built {
  zip: Blob;
  /** Graphics to record: kind, hash, match date, label, sponsors. */
  made: Array<{ kind: AssetKind; style: "classic" | "scoreline" | "card"; contentHash: string; matchDate: string; label: string; sponsorIds: string[] }>;
}

async function loadLogo(url: string, cache: Map<string, SponsorLogo | null>): Promise<SponsorLogo | null> {
  if (cache.has(url)) return cache.get(url)!;
  const img = new Image();
  const logo = await new Promise<SponsorLogo | null>((resolve) => {
    img.onload = () => resolve({ image: img, width: img.naturalWidth || 300, height: img.naturalHeight || 100 });
    img.onerror = () => resolve(null);
    img.src = url;
  });
  cache.set(url, logo);
  return logo;
}

async function marksFrom(refs: MarkRefs | null, cache: Map<string, SponsorLogo | null>): Promise<SponsorMarks | null> {
  if (!refs) return null;
  return {
    primaryLogo: refs.mainLogo ? await loadLogo(refs.mainLogo, cache) : null,
    partners: await Promise.all(refs.partners.map(async (p) => ({ name: p.name, logo: p.logo ? await loadLogo(p.logo, cache) : null }))),
    ...(refs.label ? { label: refs.label } : {}),
  };
}

function png(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => {
      if (!b) return reject(new Error("The browser couldn't make an image."));
      b.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject);
    }, "image/png"),
  );
}

export async function runPack(plan: PackPlan, onProgress: (done: number, total: number) => void): Promise<Built> {
  await ensureFonts();
  const enc = new TextEncoder();
  const cache = new Map<string, SponsorLogo | null>();
  const entries: ZipEntry[] = [];
  const made: Built["made"] = [];
  const total = plan.jobs.length;
  let done = 0;
  for (const job of plan.jobs) {
    if (job.kind === "text") {
      entries.push({ path: job.path, data: enc.encode(job.content) });
    } else {
      const marks = await marksFrom(job.marks, cache);
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("This browser can't draw the graphics.");
      let kind: AssetKind;
      let date = plan.to;
      if (job.kind === "result") {
        canvas.width = job.format === "feed" ? RESULT_W : STORY_W;
        canvas.height = job.format === "feed" ? RESULT_H : STORY_H;
        (job.format === "feed" ? drawResultGraphic : drawStoryGraphic)(ctx, { ...job.spec, sponsors: marks ? { feed: marks, story: marks } : null });
        kind = job.format;
        date = job.spec.brief.matchDate;
      } else if (job.kind === "cricket") {
        canvas.width = CRICKET_W;
        canvas.height = job.format === "feed" ? CRICKET_FEED_H : CRICKET_STORY_H;
        drawCricketResult(ctx, { ...job.spec, result: { ...job.spec.result, strip: { ...job.spec.result.strip, marks } } });
        kind = job.format;
        date = job.matchDate;
      } else {
        canvas.width = 1080;
        canvas.height = 1350;
        const strip = job.card.strip ? { ...job.card.strip, marks } : marks ? { text: "", marks } : null;
        drawCard(ctx, { ...job.card, strip });
        kind = job.card.card === "potm" ? "potm" : "season";
      }
      const data = await png(canvas);
      entries.push({ path: job.path, data });
      if (job.sponsorIds.length) made.push({ kind, style: job.kind === "result" || job.kind === "cricket" ? (job.spec.layout ?? "classic") : "card", contentHash: await sha256Hex(data), matchDate: date, label: job.path, sponsorIds: job.sponsorIds });
    }
    onProgress(++done, total);
    await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
  }
  return { zip: new Blob([zip(entries) as BlobPart], { type: "application/zip" }), made };
}

/** Every graphic in the pack counts towards the promises it carries, like a download from Matchday. */
export function recordPack(l: Ledger, clubId: string, made: Built["made"]): Ledger {
  let next = l;
  for (const m of made) {
    const r = recordDownload(next, { kind: m.kind, contentHash: m.contentHash, style: m.style, clubId, matchDate: m.matchDate, label: m.label, sponsorIds: m.sponsorIds });
    if (r.ok && r.value.placements.length) next = r.ledger;
  }
  return next;
}
