import { t, type Locale, type MessageKey, DEFAULT_LOCALE } from "../i18n";

/** Small wording helpers for generated text, all through the catalog. */

export function listWords(items: string[], locale: Locale = DEFAULT_LOCALE): string {
  if (items.length <= 1) return items.join("");
  return t("list.and", { rest: items.slice(0, -1).join(", "), last: items.at(-1)! }, locale);
}

export function ordinal(n: number, locale: Locale = DEFAULT_LOCALE): string {
  const tens = n % 100;
  const key = tens >= 11 && tens <= 13 ? "ordinal.th" : n % 10 === 1 ? "ordinal.st" : n % 10 === 2 ? "ordinal.nd" : n % 10 === 3 ? "ordinal.rd" : "ordinal.th";
  return t(key, { n }, locale);
}

/** "Saturday 5 September 2026" (long) or "5 Sep" (short), from the catalog's names: the same on every machine. */
export function dateWords(iso: string, locale: Locale = DEFAULT_LOCALE, style: "long" | "short" | "medium" = "long"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const vars = { day, year, month: t(`date.month.${month}` as MessageKey, {}, locale), mon: t(`date.mon.${month}` as MessageKey, {}, locale), weekday: t(`date.weekday.${weekday}` as MessageKey, {}, locale) };
  return t(style === "long" ? "date.long" : style === "medium" ? "date.medium" : "date.short", vars, locale);
}

export function rangeWords(from: string, to: string, locale: Locale = DEFAULT_LOCALE): string {
  return t("summary.range", { from: dateWords(from, locale, "medium"), to: dateWords(to, locale, "medium") }, locale);
}
