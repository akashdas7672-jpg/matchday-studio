"use client";

import type { Ledger } from "@/lib/ledger/schema";

type Logo = NonNullable<Ledger["sponsors"][number]["logo"]>;

const MAX_W = 600;
const MAX_H = 300;
const MAX_FILE = 5 * 1024 * 1024;

/**
 * Turns a chosen image into a small PNG for the season. Every logo is
 * redrawn as PNG (SVGs too), so what's stored is plain pixels: nothing in
 * it can run, and it can never stop a graphic from downloading.
 */
export async function logoFromFile(file: File, alt: string): Promise<{ ok: true; logo: Logo } | { ok: false; reason: string }> {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) return { ok: false, reason: "Use a PNG, JPEG, WebP or SVG image." };
  if (file.size > MAX_FILE) return { ok: false, reason: "That image is over 5 MB. Use a smaller logo file." };
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("unreadable"));
      i.src = url;
    });
    const w0 = img.naturalWidth || 300;
    const h0 = img.naturalHeight || 100;
    const scale = Math.min(1, MAX_W / w0, MAX_H / h0);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * scale));
    canvas.height = Math.max(1, Math.round(h0 * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, reason: "This browser couldn't read that image." };
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/png");
    if (dataUrl.length > 560_000) return { ok: false, reason: "That logo is too detailed to keep small. Try a simpler version or a smaller file." };
    return { ok: true, logo: { dataUrl, alt: alt.slice(0, 120) || "Sponsor logo" } };
  } catch {
    return { ok: false, reason: "That image couldn't be read. Try saving it again as a PNG." };
  } finally {
    URL.revokeObjectURL(url);
  }
}
