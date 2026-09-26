import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BUILD, DUR, EASE, SPRING_FALLBACK, STAGGER, springEasing } from "@/lib/motion";

const root = path.resolve(__dirname, "..");
const css = readFileSync(path.join(root, "app/globals.css"), "utf8");
const prop = (name: string, within = css) => new RegExp(`${name}:\\s*([^;]+);`).exec(within)?.[1].trim();

describe("motion tokens", () => {
  it("CSS mirrors lib/motion.ts exactly", () => {
    expect(prop("--dur-fast")).toBe(`${DUR.fast}ms`);
    expect(prop("--dur-base")).toBe(`${DUR.base}ms`);
    expect(prop("--dur-hero")).toBe(`${DUR.hero}ms`);
    expect(prop("--ease-out")).toBe(EASE.out);
    expect(prop("--ease-inout")).toBe(EASE.inOut);
    expect(prop("--ease-spring")).toBe(SPRING_FALLBACK);
    const supports = css.slice(css.indexOf("@supports (transition-timing-function: linear(0, 1))"));
    expect(prop("--ease-spring", supports)).toBe(EASE.spring);
  });

  it("uses no one-off durations or curves in the stylesheet", () => {
    const lines = css.split("\n");
    const offenders = lines.filter((line) => {
      const l = line.trim();
      if (/^--(dur|ease)-/.test(l) || l.startsWith("@supports")) return false; // the token definitions and their feature query
      if (/0\.01ms|0ms|0s/.test(l) && !/[1-9]\d*ms/.test(l.replace(/0\.01ms/g, ""))) return false; // "instant" for reduced motion and visibility
      return /\b\d+(\.\d+)?m?s\b/.test(l.replace(/\b0s\b/g, "")) || /cubic-bezier|linear\(0,/.test(l);
    });
    expect(offenders).toEqual([]);
  });

  it("uses no one-off durations or curves in components", () => {
    const dir = path.join(root, "components");
    const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const file = path.relative(dir, path.join(f.parentPath, f.name));
      const src = readFileSync(path.join(dir, file), "utf8");
      expect(src, file).not.toMatch(/duration:\s*\d/);
      expect(src, file).not.toMatch(/cubic-bezier\(/);
      expect(src, file).not.toMatch(/easing:\s*["'`](?!.*\$\{)/);
    }
  });

  it("spring has a slight overshoot and settles exactly at 1", () => {
    const values = EASE.spring.slice("linear(".length, -1).split(", ").map(Number);
    expect(values[0]).toBe(0);
    expect(values.at(-1)).toBe(1);
    const peak = Math.max(...values);
    expect(peak).toBeGreaterThan(1.03);
    expect(peak).toBeLessThan(1.12);
  });

  it("a fling seeds the spring with velocity, so it starts faster", () => {
    const still = springEasing().slice(7, -1).split(", ").map(Number);
    const flung = springEasing({ velocity: 4 }).slice(7, -1).split(", ").map(Number);
    expect(flung[1]).toBeGreaterThan(still[1]);
  });

  it("the build sits on the stagger grid and lasts 1.2s at most", () => {
    expect(STAGGER).toBe(DUR.fast / 2);
    for (const at of [BUILD.tiles.at, BUILD.word.at, BUILD.scorers.at, BUILD.next.at, BUILD.flash.at, BUILD.total, BUILD.afterMorph]) expect(at % STAGGER).toBe(0);
    expect(BUILD.afterMorph).toBeLessThan(DUR.hero); // the build starts before the morph has fully landed
    expect(BUILD.total).toBeLessThanOrEqual(1200);
    expect(BUILD.flash.at + BUILD.flash.dur).toBeLessThanOrEqual(BUILD.total);
    expect(BUILD.next.at + BUILD.next.dur).toBeLessThanOrEqual(BUILD.total);
  });
});

describe("demo mode typing", () => {
  it("types at a human pace, unevenly, with a beat after punctuation, identically every time", async () => {
    const { typingDelays, TYPING } = await import("@/lib/motion");
    const text = "We drew 2–2 with Oakfield. Sam and Priya scored.";
    const a = typingDelays(text);
    expect(a).toEqual(typingDelays(text)); // seeded: every recording has the same timing
    expect(new Set(a).size).toBeGreaterThan(5); // not robotic
    const plain = a.filter((_, i) => !/[.,:;–-]/.test(text[i]));
    expect(Math.min(...plain)).toBeGreaterThanOrEqual(TYPING.char * (1 - TYPING.jitter) - 1);
    expect(Math.max(...plain)).toBeLessThanOrEqual(TYPING.char * (1 + TYPING.jitter) + 1);
    expect(a[text.indexOf(".")]).toBeGreaterThanOrEqual(TYPING.punctuation);
  });
});
