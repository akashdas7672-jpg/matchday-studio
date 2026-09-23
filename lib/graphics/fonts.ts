/**
 * Make sure Barlow Condensed and Instrument Sans are available to the canvas before drawing.
 * Falls back silently to the system stack if the fonts cannot be loaded
 * (offline, blocked), so graphics still render — just with fallback type.
 */
const FONT_SPECS = [
  '900 100px "Barlow Condensed"',
  '800 100px "Barlow Condensed"',
  '700 100px "Barlow Condensed"',
  '400 100px "Instrument Sans"',
  '500 100px "Instrument Sans"',
  '600 100px "Instrument Sans"',
  '700 100px "Instrument Sans"',
];

let loaded: Promise<boolean> | null = null;

export function ensureFonts(timeoutMs = 4000): Promise<boolean> {
  if (typeof document === "undefined" || !("fonts" in document)) return Promise.resolve(false);
  if (!loaded) {
    loaded = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), timeoutMs);
      Promise.allSettled(FONT_SPECS.map((s) => document.fonts.load(s)))
        .then((results) => {
          clearTimeout(timer);
          resolve(results.some((r) => r.status === "fulfilled" && r.value.length > 0));
        })
        .catch(() => {
          clearTimeout(timer);
          resolve(false);
        });
    });
  }
  return loaded;
}
