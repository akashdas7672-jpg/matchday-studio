// Ported from Sponsor Proof (sponsor-proof-with-git@d6f5cf3, tests/decimal.test.ts). Assertions unchanged; imports point at lib/proof.
import { describe, expect, it } from "vitest";
import { formatQuantity, fulfillment, parseInteger, parseQuantity, sumExact } from "@/lib/proof/decimal";

describe("parseQuantity", () => {
  it("accepts plain numbers up to 3 decimals", () => {
    expect(parseQuantity("10")).toEqual({ ok: true, value: 10 });
    expect(parseQuantity(" 2.5 ")).toEqual({ ok: true, value: 2.5 });
    expect(parseQuantity("0.125")).toEqual({ ok: true, value: 0.125 });
  });
  it("rejects words, commas, symbols and too many decimals", () => {
    for (const bad of ["three", "1,200", "£5", "1.2345", "", "1e3", "NaN"]) expect(parseQuantity(bad).ok).toBe(false);
  });
  it("parseInteger rejects decimals", () => {
    expect(parseInteger("4200").ok).toBe(true);
    expect(parseInteger("42.0").ok).toBe(false);
  });
});

describe("exact arithmetic", () => {
  it("sums decimals without floating point drift", () => {
    expect(sumExact([0.1, 0.2])).toBe(0.3);
    expect(sumExact([0.1, 0.1, 0.1])).toBe(0.3);
    expect(sumExact([])).toBe(0);
    expect(formatQuantity(0.1 + 0.2)).toBe("0.3");
  });
  it("caps fulfilment at 100 and reports overdelivery separately", () => {
    expect(fulfillment(11, 10)).toEqual({ pct: 100, rawPct: 110, overdelivery: 1 });
    expect(fulfillment(5, 8)).toEqual({ pct: 62.5, rawPct: 62.5, overdelivery: 0 });
    expect(fulfillment(0, 4)).toEqual({ pct: 0, rawPct: 0, overdelivery: 0 });
    expect(fulfillment(1, 3).pct).toBe(33.3);
  });
  it("never divides by a zero promise", () => {
    expect(fulfillment(3, 0)).toEqual({ pct: 0, rawPct: 0, overdelivery: 0 });
  });
});
