import { describe, expect, it } from "vitest";
import { drawResultGraphic, RESULT_H, RESULT_W } from "@/lib/graphics/result";
import { drawStoryGraphic, STORY_H, STORY_W } from "@/lib/graphics/story";
import type { AnimPiece, BuildLayer, GraphicSpec, Layout } from "@/lib/graphics/common";
import { BUILD_LAYERS, multiplexContext } from "@/lib/graphics/layers";
import { makeBrief } from "./helpers";

/**
 * Fake 2D contexts that log every paint call with the point it paints at, so
 * we can check (1) the single-pass split paints exactly what a normal draw
 * paints, and (2) every pixel a build layer paints sits inside one of that
 * layer's pieces. Anything outside a piece would pop in at the end of the build.
 */
interface Paint {
  target: string;
  op: string;
  x: number;
  y: number;
}

function fakeContext(target: string, log: Paint[]) {
  const state: Record<string, unknown> = { font: "16px x", fillStyle: "#000", textAlign: "start", textBaseline: "alphabetic" };
  const stack: Array<Record<string, unknown>> = [];
  let path: Array<[number, number]> = [];
  const size = () => Number(/(\d+)px/.exec(String(state.font))?.[1] ?? 16);
  const width = (t: string) => t.length * size() * 0.4;
  const centre = (pts: Array<[number, number]>): [number, number] => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  };
  const api: Record<string, unknown> = {
    save: () => stack.push({ ...state }),
    restore: () => Object.assign(state, stack.pop() ?? {}),
    measureText: (t: string) => ({ width: width(t) }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    beginPath: () => (path = []),
    closePath: () => undefined,
    moveTo: (x: number, y: number) => path.push([x, y]),
    arcTo: (x1: number, y1: number, x2: number, y2: number) => path.push([x1, y1], [x2, y2]),
    rect: (x: number, y: number, w: number, h: number) => path.push([x, y], [x + w, y + h]),
    clip: () => undefined,
    clearRect: () => undefined,
    fill: () => {
      const [x, y] = centre(path);
      log.push({ target, op: "fill", x, y });
    },
    fillRect: (x: number, y: number, w: number, h: number) => log.push({ target, op: "fillRect", x: x + w / 2, y: y + h / 2 }),
    fillText: (t: string, x: number, y: number) => {
      const w = width(t);
      const left = state.textAlign === "center" ? x - w / 2 : state.textAlign === "right" ? x - w : x;
      const mid = state.textBaseline === "middle" ? y : y - size() * 0.35;
      log.push({ target, op: `fillText:${t}`, x: left + w / 2, y: mid });
    },
    drawImage: () => log.push({ target, op: "drawImage", x: 0, y: 0 }),
  };
  return new Proxy(api, {
    get: (t, prop: string) => (prop in t ? t[prop] : state[prop]),
    set: (_t, prop: string, v) => ((state[prop] = v), true),
  }) as unknown as CanvasRenderingContext2D;
}

const photo = { width: 1200, height: 800 } as unknown as CanvasImageSource;
const CASES: Array<[string, (ctx: CanvasRenderingContext2D, spec: GraphicSpec) => unknown, number, number, Layout, boolean]> = [];
for (const layout of ["classic", "scoreline"] as Layout[]) {
  for (const withPhoto of [false, true]) {
    CASES.push([`feed post, ${layout}${withPhoto ? ", photo" : ""}`, drawResultGraphic, RESULT_W, RESULT_H, layout, withPhoto]);
    CASES.push([`story, ${layout}${withPhoto ? ", photo" : ""}`, drawStoryGraphic, STORY_W, STORY_H, layout, withPhoto]);
  }
}
const brief = makeBrief({ notes: ["Scorers: Sam (2), Priya.", "Oakfield equalised just before half-time.", "Priya won it late on."] });

function split(draw: (ctx: CanvasRenderingContext2D, spec: GraphicSpec) => unknown, layout: Layout, withPhoto: boolean) {
  const log: Paint[] = [];
  const mux = multiplexContext({
    base: fakeContext("base", log),
    layers: Object.fromEntries(BUILD_LAYERS.map((k) => [k, fakeContext(k, log)])) as Record<BuildLayer, CanvasRenderingContext2D>,
  });
  const pieces: AnimPiece[] = [];
  draw(mux, { brief, photo: withPhoto ? photo : null, fictional: true, layout, pieces });
  return { log, pieces };
}

describe("build layers", () => {
  for (const [name, draw, W, H, layout, withPhoto] of CASES) {
    it(`${name}: one split pass paints exactly what a normal draw paints`, () => {
      const plain: Paint[] = [];
      draw(fakeContext("plain", plain), { brief, photo: withPhoto ? photo : null, fictional: true, layout });
      const { log } = split(draw, layout, withPhoto);
      expect(log.map((p) => `${p.op}@${Math.round(p.x)},${Math.round(p.y)}`)).toEqual(plain.map((p) => `${p.op}@${Math.round(p.x)},${Math.round(p.y)}`));
      // The base is exactly the draw with every build layer hidden.
      const hidden: Paint[] = [];
      draw(fakeContext("hidden", hidden), { brief, photo: withPhoto ? photo : null, fictional: true, layout, build: { score: 0, word: 0, scorers: 0, next: 0 } });
      expect(log.filter((p) => p.target === "base").map((p) => p.op)).toEqual(hidden.map((p) => p.op));
    });

    it(`${name}: every pixel a build layer paints is inside one of its pieces`, () => {
      const { log, pieces } = split(draw, layout, withPhoto);
      for (const key of BUILD_LAYERS) {
        const painted = log.filter((p) => p.target === key);
        const mine = pieces.filter((p) => p.layer === key);
        if (painted.length) expect(mine.length, `${key} has pieces`).toBeGreaterThan(0);
        for (const p of painted) {
          const inside = mine.some((r) => p.x >= r.x - 2 && p.x <= r.x + r.w + 2 && p.y >= r.y - 2 && p.y <= r.y + r.h + 2);
          expect(inside, `${key}: ${p.op} at ${Math.round(p.x)},${Math.round(p.y)}`).toBe(true);
        }
      }
      for (const r of pieces) {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(W);
        expect(r.y + r.h).toBeLessThanOrEqual(H);
      }
    });
  }

  it("scorers arrive one by one: the label and each name are separate pieces", () => {
    const { pieces } = split(drawResultGraphic, "scoreline", false);
    const items = pieces.filter((p) => p.layer === "scorers");
    // accent rule, "Scorers: ", "Sam (2), ", "Priya."
    expect(items).toHaveLength(4);
    for (let i = 2; i < items.length; i++) expect(items[i].x).toBeGreaterThanOrEqual(items[i - 1].x + items[i - 1].w - 1);
  });

  it("collecting pieces never changes what is drawn", () => {
    const a: Paint[] = [];
    const b: Paint[] = [];
    drawResultGraphic(fakeContext("a", a), { brief, photo: null, fictional: false, layout: "scoreline" });
    drawResultGraphic(fakeContext("b", b), { brief, photo: null, fictional: false, layout: "scoreline", pieces: [] });
    expect(b).toEqual(a.map((p) => ({ ...p, target: "b" })));
  });
});
