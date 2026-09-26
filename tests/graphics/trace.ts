/**
 * A fake 2D context that records every call that puts pixels on the canvas,
 * with the drawing state in force (the same recorder as renderTrace.test.ts),
 * plus every piece of text drawn, for the "every number traces to the data"
 * checks.
 */
export function tracingContext() {
  const trace: string[] = [];
  const texts: string[] = [];
  const placed: Array<{ text: string; x: number; y: number }> = [];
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
          return (...args: unknown[]) => {
            texts.push(String(args[0]));
            placed.push({ text: String(args[0]), x: Number(args[1]) + Number(state.tx), y: Number(args[2]) + Number(state.ty) });
            trace.push(`fillText(${args.filter((a) => typeof a !== "object").map(r).join(",")}) ${snap()}`);
          };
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
  return { ctx, trace, texts, placed };
}

/**
 * Numbers in drawn text. Tracked labels are drawn a letter at a time, so
 * single letters on the same line and close together are joined first;
 * separate things (two score tiles) stay separate.
 */
export function numbersDrawn(placed: Array<{ text: string; x: number; y: number }>): string[] {
  const words: string[] = [];
  let run = "";
  let last: { x: number; y: number } | null = null;
  for (const p of placed) {
    const joins = p.text.length === 1 && last && Math.abs(p.y - last.y) < 1 && p.x > last.x && p.x - last.x < 60;
    if (joins) run += p.text;
    else {
      if (run) words.push(run);
      run = p.text;
    }
    last = p.text.length === 1 ? { x: p.x, y: p.y } : null;
  }
  if (run) words.push(run);
  return words.flatMap((w) => [...w.matchAll(/\d+/g)].map((m) => String(Number(m[0]))));
}
