import type { Deal, Ledger } from "../ledger/schema";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "5 Sep 2026". Fixed tables, so identical on every machine. */
export function dayMonthYear(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** "5 Sep". */
export function dayMonth(iso: string): string {
  return dayMonthYear(iso).replace(/ \d{4}$/, "");
}

/** "1 Jul 2026 – 30 Jun 2027". */
export function termLine(d: Pick<Deal, "termStart" | "termEnd">): string {
  return `${dayMonthYear(d.termStart)} – ${dayMonthYear(d.termEnd)}`;
}

/** "£2,400" (pence in, whole pounds unless there are pence). */
export function money(pence: number): string {
  const pounds = pence / 100;
  return `£${pounds.toLocaleString("en-GB", { minimumFractionDigits: pence % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** "Riverside Athletic" or "Whole league: Riverside & District League". */
export function coversLine(l: Ledger, d: Pick<Deal, "orgId">): string {
  const org = l.organisations.find((o) => o.id === d.orgId);
  if (!org) return "";
  return org.kind === "league" ? `Whole league: ${org.name}` : org.name;
}

export function sponsorName(l: Ledger, sponsorId: string): string {
  return l.sponsors.find((s) => s.id === sponsorId)?.name ?? "Sponsor";
}

/** "16 posts", or "All graphics" for promises with no fixed number. */
export function promiseCount(quantity: number | null, unit: string): string {
  return quantity === null ? `All ${unit}` : `${quantity} ${unit}`;
}

/** Parses "£2,400", "2400.50" or "" (no value) into pence. */
export function parsePounds(raw: string): { ok: true; pence: number | null } | { ok: false } {
  const t = raw.replace(/[£,\s]/g, "");
  if (!t) return { ok: true, pence: null };
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return { ok: false };
  return { ok: true, pence: Math.round(Number(t) * 100) };
}
