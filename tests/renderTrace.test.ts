import { describe, expect, it } from "vitest";
import { drawResultGraphic } from "@/lib/graphics/result";
import { drawStoryGraphic } from "@/lib/graphics/story";
import type { GraphicSpec } from "@/lib/graphics/common";
import type { SponsorMarks } from "@/lib/graphics/sponsors";
import { makeBrief } from "./helpers";

/**
 * Pixel-stability guard for exports. A fake 2D context records every call
 * that puts pixels on the canvas, together with the drawing state in force
 * (font, colours, alignment, alpha, transform), through save/restore. The
 * snapshot was recorded from the renderers before the Scoreline style and the
 * build animation were added, so any change to the Classic export fails here.
 */
function tracingContext() {
  const trace: string[] = [];
  type State = Record<string, unknown>;
  let state: State = { font: "", fillStyle: "#000", strokeStyle: "#000", textAlign: "start", textBaseline: "alphabetic", globalAlpha: 1, lineWidth: 1, tx: 0, ty: 0 };
  const stack: State[] = [];
  const snap = () => `${state.font}|${String(state.fillStyle)}|${state.textAlign}|${state.textBaseline}|a${state.globalAlpha}|t${state.tx},${state.ty}`;
  const r = (n: unknown) => (typeof n === "number" ? Math.round(n * 100) / 100 : n);
  const gradient = () => {
    const stops: string[] = [];
    return { addColorStop: (o: number, c: string) => stops.push(`${o}:${c}`), toString: () => `grad(${stops.join(",")})` };
  };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, prop: string) {
      switch (prop) {
        case "save":
          return () => stack.push({ ...state });
        case "restore":
          return () => (state = stack.pop() ?? state);
        case "translate":
          return (x: number, y: number) => ((state.tx = (state.tx as number) + x), (state.ty = (state.ty as number) + y));
        case "measureText":
          return (text: string) => ({ width: text.length * Number(/(\d+)px/.exec(String(state.font))?.[1] ?? 16) * 0.4 });
        case "createLinearGradient":
          return (...a: number[]) => Object.assign(gradient(), { args: a.map(r) });
        case "fillText":
        case "fillRect":
        case "clearRect":
        case "fill":
        case "stroke":
        case "drawImage":
        case "moveTo":
        case "arcTo":
        case "rect":
        case "clip":
        case "beginPath":
        case "closePath":
          return (...args: unknown[]) => trace.push(`${prop}(${args.filter((a) => typeof a !== "object").map(r).join(",")}) ${snap()}`);
        default:
          if (prop in state) return state[prop];
          return () => undefined;
      }
    },
    set(_t, prop: string, value) {
      state[prop] = typeof value === "object" && value ? String(value) : value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, trace };
}

const photo = { width: 1200, height: 800 } as unknown as CanvasImageSource;
const CASES: Array<[string, GraphicSpec]> = [
  ["example", { brief: makeBrief(), photo: null, fictional: true }],
  ["draw, long names, no sponsor", { brief: makeBrief({ clubScore: 0, opponentScore: 0, clubName: "Riverside Athletic Community Football Club Reserves", sponsorName: "", sponsorWording: "" }), photo: null, fictional: false }],
  ["defeat with photo", { brief: makeBrief({ clubScore: 1, opponentScore: 3, colours: { primary: "#F4F1E8", accent: "#B00020" } }), photo, fictional: false }],
];

describe("Classic export is pixel-stable", () => {
  for (const [name, spec] of CASES) {
    it(`feed post: ${name}`, () => {
      const { ctx, trace } = tracingContext();
      drawResultGraphic(ctx, spec);
      expect(trace).toMatchSnapshot();
    });
    it(`story: ${name}`, () => {
      const { ctx, trace } = tracingContext();
      drawStoryGraphic(ctx, spec);
      expect(trace).toMatchSnapshot();
    });
  }
});

/* Sponsors from the season's deals. The cases above are the "one text sponsor, no logo" graphic and must never change. */

const logo = (width: number, height: number) => ({ image: { width, height } as unknown as CanvasImageSource, width, height });
const SPONSOR_CASES: Array<[string, SponsorMarks]> = [
  ["one partner, no logos", { primaryLogo: null, partners: [{ name: "Millbrook Hardware Co.", logo: null }] }],
  ["main logo and two partners, one with a logo", { primaryLogo: logo(300, 100), partners: [{ name: "Millbrook Hardware Co.", logo: logo(240, 80) }, { name: "Harbour Fish Bar", logo: null }] }],
  ["main logo only", { primaryLogo: logo(200, 200), partners: [] }],
];

describe("sponsor layouts", () => {
  for (const layout of ["classic", "scoreline"] as const) {
    for (const [name, marks] of SPONSOR_CASES) {
      const spec: GraphicSpec = { brief: makeBrief(), photo: null, fictional: true, layout, sponsors: { feed: marks, story: marks } };
      it(`${layout} feed post: ${name}`, () => {
        const { ctx, trace } = tracingContext();
        drawResultGraphic(ctx, spec);
        expect(trace).toMatchSnapshot();
      });
      it(`${layout} story: ${name}`, () => {
        const { ctx, trace } = tracingContext();
        drawStoryGraphic(ctx, spec);
        expect(trace).toMatchSnapshot();
      });
    }

    it(`${layout}: partners with no text sponsor still get a strip`, () => {
      const { ctx, trace } = tracingContext();
      drawStoryGraphic(ctx, { brief: makeBrief({ sponsorName: "", sponsorWording: "" }), photo: null, fictional: false, layout, sponsors: { story: SPONSOR_CASES[0][1] } });
      expect(trace.some((l) => l.startsWith("fillText(PARTNER"))).toBe(false); // tracked, one letter at a time
      expect(trace.some((l) => l.startsWith("fillText(Millbrook Hardware Co.,"))).toBe(true);
    });

    it(`${layout}: an empty sponsor set draws exactly what no sponsor set draws`, () => {
      for (const draw of [drawResultGraphic, drawStoryGraphic]) {
        const a = tracingContext();
        const b = tracingContext();
        draw(a.ctx, { brief: makeBrief(), photo: null, fictional: true, layout });
        draw(b.ctx, { brief: makeBrief(), photo: null, fictional: true, layout, sponsors: { feed: { primaryLogo: null, partners: [] }, story: null } });
        expect(b.trace).toEqual(a.trace);
      }
    });
  }
});
