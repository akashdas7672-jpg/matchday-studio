import { LAYER_HOOK, type AnimPiece, type BuildLayer } from "./common";

/**
 * Splits one draw of a graphic into a base image plus one image per build
 * layer, in a single pass. The renderers mark their layers with `layer()`;
 * this context routes painting to the current layer's canvas and sends
 * everything else (drawing state, paths, clips, transforms) to all of them,
 * so each layer is painted with exactly the state it would have had.
 *
 * Only the build animation uses this. Exports always come from a normal draw.
 */

export const BUILD_LAYERS: BuildLayer[] = ["score", "word", "scorers", "next"];

/** Calls that put pixels on a canvas. Everything else is state and is broadcast. */
const PAINT = new Set(["fill", "fillText", "fillRect", "stroke", "strokeText", "strokeRect", "drawImage", "clearRect", "putImageData"]);
/** Calls that read or create objects: answered by the base context alone. */
const QUERY = new Set(["measureText", "createLinearGradient", "createRadialGradient", "createConicGradient", "createPattern", "getImageData", "isPointInPath", "getTransform", "getLineDash"]);

export interface LayerTargets<C> {
  base: C;
  layers: Record<BuildLayer, C>;
}

type Callable = (...args: unknown[]) => unknown;

export function multiplexContext<C extends object>(targets: LayerTargets<C>): C {
  const all: C[] = [targets.base, ...BUILD_LAYERS.map((k) => targets.layers[k])];
  let current: C = targets.base;
  const setLayer = (key: BuildLayer | null) => {
    current = key ? targets.layers[key] : targets.base;
  };
  const base = targets.base as unknown as Record<string | symbol, unknown>;
  return new Proxy({} as C, {
    get(_t, prop) {
      if (prop === LAYER_HOOK) return setLayer;
      const value = base[prop];
      if (typeof value !== "function") return value;
      const name = String(prop);
      if (PAINT.has(name)) return (...args: unknown[]) => ((current as unknown as Record<string, Callable>)[name])(...args);
      if (QUERY.has(name)) return (...args: unknown[]) => (value as Callable).apply(base, args);
      return (...args: unknown[]) => {
        let out: unknown;
        for (const c of all) out = (c as unknown as Record<string, Callable>)[name](...args);
        return out;
      };
    },
    set(_t, prop, value) {
      for (const c of all) (c as unknown as Record<string | symbol, unknown>)[prop] = value;
      return true;
    },
  });
}

export interface LayerImages {
  base: HTMLCanvasElement;
  layers: Record<BuildLayer, HTMLCanvasElement>;
  pieces: AnimPiece[];
}

/** Render a graphic once, split into base and layer canvases, and collect its build pieces. */
export function renderLayers(draw: (ctx: CanvasRenderingContext2D, pieces: AnimPiece[]) => void, width: number, height: number): LayerImages {
  const make = () => {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c;
  };
  const base = make();
  const layers = Object.fromEntries(BUILD_LAYERS.map((k) => [k, make()])) as Record<BuildLayer, HTMLCanvasElement>;
  const ctx = (c: HTMLCanvasElement) => c.getContext("2d") as CanvasRenderingContext2D;
  const mux = multiplexContext<CanvasRenderingContext2D>({
    base: ctx(base),
    layers: Object.fromEntries(BUILD_LAYERS.map((k) => [k, ctx(layers[k])])) as Record<BuildLayer, CanvasRenderingContext2D>,
  });
  const pieces: AnimPiece[] = [];
  draw(mux, pieces);
  return { base, layers, pieces };
}
