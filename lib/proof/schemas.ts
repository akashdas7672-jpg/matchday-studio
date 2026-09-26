// Ported from Sponsor Proof (akashdas-dasnogood/sponsor-proof-with-git@d6f5cf3, lib/schemas.ts): the date/id primitives
// and the AI narrative request/response contracts only. Logic unchanged.
import { z } from "zod";
import { parseISODate } from "./dates";

export const IsoDateSchema = z
  .string()
  .trim()
  .refine((s) => parseISODate(s) !== null, { message: "must be a real calendar date in YYYY-MM-DD format" });

export const IdSchema = z
  .string()
  .trim()
  .min(1, { message: "is required" })
  .max(64, { message: "must be 64 characters or fewer" })
  .regex(/^[A-Za-z0-9._:/-]+$/, { message: "may only contain letters, numbers and . _ : / -" });

/* ---------- AI narrative request / response contracts ---------- */

export const NarrativeCommitmentSchema = z.object({
  commitment_id: IdSchema,
  description: z.string().max(1000),
  quantity_promised: z.number(),
  unit: z.string().max(40),
  due_date: IsoDateSchema,
  status: z.enum(["Met", "Partial", "Missing Evidence", "Not Yet Due"]),
  verified_quantity: z.number(),
  unverified_quantity: z.number(),
  fulfillment_pct: z.number(),
  overdelivery: z.number(),
  verified_evidence_ids: z.array(IdSchema).max(500),
  unverified_evidence_ids: z.array(IdSchema).max(500),
  metric_ids: z.array(z.string().max(120)).max(20),
});

export const NarrativePlatformSchema = z.object({
  platform: z.string().max(40),
  posts: z.number(),
  impressions: z.number(),
  engagements: z.number(),
  clicks: z.number(),
  metric_ids: z.array(z.string().max(120)).max(10),
});

export const NarrativeRequestSchema = z.object({
  club_name: z.string().max(200),
  sponsor_name: z.string().max(200),
  period_start: IsoDateSchema,
  period_end: IsoDateSchema,
  as_of: IsoDateSchema,
  synthetic: z.boolean(),
  summary: z.object({
    total: z.number(),
    met: z.number(),
    partial: z.number(),
    missing_evidence: z.number(),
    not_yet_due: z.number(),
    metric_ids: z.array(z.string().max(120)).max(20),
  }),
  commitments: z.array(NarrativeCommitmentSchema).max(500),
  platforms: z.array(NarrativePlatformSchema).max(50),
  open_flags: z.array(z.string().max(300)).max(200),
  valid_ids: z.array(z.string().max(120)).max(5000),
});
export type NarrativeRequest = z.infer<typeof NarrativeRequestSchema>;

export const NarrativeSuccessSchema = z.object({
  ok: z.literal(true),
  text: z.string(),
  model: z.string(),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).optional(),
});
export const NarrativeFailureSchema = z.object({
  ok: z.literal(false),
  kind: z.enum(["template_mode", "invalid_request", "auth", "rate_limit", "network", "refusal", "api", "empty"]),
  error: z.string(),
});
export const NarrativeResponseSchema = z.union([NarrativeSuccessSchema, NarrativeFailureSchema]);
export type NarrativeResponse = z.infer<typeof NarrativeResponseSchema>;

export const AiModeSchema = z.union([
  z.object({ mode: z.literal("live"), model: z.string() }),
  z.object({ mode: z.literal("template"), reason: z.string() }),
]);
export type AiMode = z.infer<typeof AiModeSchema>;
