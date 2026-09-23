import { BriefSchema, type Brief, type BriefInput } from "@/lib/schemas";
import { RIVERSIDE_EXAMPLE } from "@/lib/sample";
import type { Measurer } from "@/lib/graphics/text";

export function makeBrief(overrides: Partial<BriefInput> = {}): Brief {
  return BriefSchema.parse({ ...RIVERSIDE_EXAMPLE, ...overrides });
}

/** Deterministic measurer: each glyph is 0.4× the font size wide (close to Khand caps). */
export class MockMeasurer implements Measurer {
  font = "";
  measureText(text: string) {
    const size = Number(/(\d+)px/.exec(this.font)?.[1] ?? 16);
    return { width: text.length * size * 0.4 };
  }
}
