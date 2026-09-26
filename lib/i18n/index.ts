import { EN_GB } from "./en-GB";

/**
 * Every word the season engine writes (captions, graphic labels, milestones,
 * the committee summary) comes from a catalog under a key, so another
 * language is a new catalog, not a code change. Only en-GB exists today.
 *
 * Messages use {name} placeholders. A plural message is { one, other } and
 * picks by the `count` variable.
 */

export type Message = string | { one: string; other: string };
export type Catalog = Record<string, Message>;
export type MessageKey = keyof typeof EN_GB;
export type Vars = Record<string, string | number>;

export const LOCALES = { "en-GB": EN_GB } satisfies Record<string, Catalog>;
export type Locale = keyof typeof LOCALES;
export const DEFAULT_LOCALE: Locale = "en-GB";

let override: Catalog | null = null;
/** Tests only: render with a different catalog (e.g. a pseudo-locale) to prove no text bypasses the catalog. */
export function withCatalog<T>(catalog: Catalog, fn: () => T): T {
  const prev = override;
  override = catalog;
  try {
    return fn();
  } finally {
    override = prev;
  }
}

export function t(key: MessageKey, vars: Vars = {}, locale: Locale = DEFAULT_LOCALE): string {
  const catalog: Catalog = override ?? LOCALES[locale];
  const msg = catalog[key];
  if (msg === undefined) throw new Error(`Missing message: ${key}`);
  const template = typeof msg === "string" ? msg : Number(vars.count) === 1 ? msg.one : msg.other;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (!(name in vars)) throw new Error(`Message ${key} needs {${name}}`);
    return String(vars[name]);
  });
}

/** Placeholders a message uses, for checking every catalog agrees with en-GB. */
export function placeholders(msg: Message): string[] {
  const all = typeof msg === "string" ? msg : `${msg.one} ${msg.other}`;
  return [...new Set([...all.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
}
