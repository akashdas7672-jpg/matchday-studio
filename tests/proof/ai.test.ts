// Ported from Sponsor Proof (sponsor-proof-with-git@d6f5cf3, tests/ai.test.ts). Assertions unchanged.
import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { aiMode, generateNarrative, type MessagesClient } from "@/lib/proof/ai";
import { NarrativeRequestSchema, type NarrativeRequest } from "@/lib/proof/schemas";

const request: NarrativeRequest = {
  club_name: "Riverside Athletic",
  sponsor_name: "Millbrook Hardware Co.",
  period_start: "2026-03-01",
  period_end: "2026-08-31",
  as_of: "2026-08-15",
  synthetic: true,
  summary: { total: 1, met: 1, partial: 0, missing_evidence: 0, not_yet_due: 0, metric_ids: ["M-SUMMARY-TOTAL"] },
  commitments: [{ commitment_id: "C001", description: "Banner", quantity_promised: 10, unit: "matches", due_date: "2026-08-01", status: "Met", verified_quantity: 11, unverified_quantity: 0, fulfillment_pct: 100, overdelivery: 1, verified_evidence_ids: ["E001"], unverified_evidence_ids: [], metric_ids: ["M-C001-VERIFIED"] }],
  platforms: [],
  open_flags: [],
  valid_ids: ["E001", "M-C001-VERIFIED", "M-SUMMARY-TOTAL"],
};

function fakeMessage(overrides: Partial<Anthropic.Message>): Anthropic.Message {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5",
    content: [{ type: "text", text: "Delivery was 11 matches [M-C001-VERIFIED].", citations: null }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 } as Anthropic.Usage,
    ...overrides,
  } as Anthropic.Message;
}

describe("ai mode", () => {
  it("is template-only without a key and never fakes success", async () => {
    const env = { ANTHROPIC_API_KEY: "" };
    expect(aiMode(env).mode).toBe("template");
    const r = await generateNarrative(request, { env });
    expect(r).toMatchObject({ ok: false, kind: "template_mode" });
  });
  it("reports the configured model without exposing the key", () => {
    const m = aiMode({ ANTHROPIC_API_KEY: "sk-test", ANTHROPIC_MODEL: "claude-sonnet-5" });
    expect(m).toEqual({ mode: "live", model: "claude-sonnet-5" });
    expect(JSON.stringify(m)).not.toContain("sk-test");
  });
});

describe("generateNarrative", () => {
  const env = { ANTHROPIC_API_KEY: "sk-test" };
  it("returns text on success", async () => {
    const client: MessagesClient = { messages: { create: async () => fakeMessage({}) } };
    const r = await generateNarrative(request, { env, client });
    expect(r).toMatchObject({ ok: true, text: "Delivery was 11 matches [M-C001-VERIFIED].", model: "claude-opus-5" });
  });
  it("maps API failures to explicit errors instead of fake narratives", async () => {
    const auth: MessagesClient = { messages: { create: async () => { throw new Anthropic.AuthenticationError(401, { error: { type: "authentication_error", message: "bad key" } }, "bad key", new Headers()); } } };
    expect(await generateNarrative(request, { env, client: auth })).toMatchObject({ ok: false, kind: "auth" });
    const net: MessagesClient = { messages: { create: async () => { throw new Anthropic.APIConnectionError({ message: "offline" }); } } };
    expect(await generateNarrative(request, { env, client: net })).toMatchObject({ ok: false, kind: "network" });
    const refusal: MessagesClient = { messages: { create: async () => fakeMessage({ stop_reason: "refusal", content: [] }) } };
    expect(await generateNarrative(request, { env, client: refusal })).toMatchObject({ ok: false, kind: "refusal" });
    const empty: MessagesClient = { messages: { create: async () => fakeMessage({ content: [] }) } };
    expect(await generateNarrative(request, { env, client: empty })).toMatchObject({ ok: false, kind: "empty" });
  });
});

describe("narrative request schema", () => {
  it("rejects malformed payloads", () => {
    expect(NarrativeRequestSchema.safeParse({ ...request, as_of: "2026-02-30" }).success).toBe(false);
    expect(NarrativeRequestSchema.safeParse({ ...request, commitments: [{ ...request.commitments[0], status: "Done" }] }).success).toBe(false);
    expect(NarrativeRequestSchema.safeParse(request).success).toBe(true);
  });
});
