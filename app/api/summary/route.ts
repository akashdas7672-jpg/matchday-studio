import { NextResponse } from "next/server";
import { generateNarrative } from "@/lib/proof/ai";
import { NarrativeRequestSchema, type NarrativeResponse } from "@/lib/proof/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 400_000;

/**
 * Optional AI summary for a sponsor report, using Sponsor Proof's adapter
 * unchanged. The body is only calculated figures, promise names and ids (no
 * links, notes or contract text). Without ANTHROPIC_API_KEY it answers 503
 * and nothing is sent. The browser claim-checks whatever comes back before
 * it can be used. Nothing is logged.
 */
export async function POST(request: Request): Promise<NextResponse<NarrativeResponse>> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) return NextResponse.json({ ok: false, kind: "invalid_request", error: "Request body is too large." }, { status: 413 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, kind: "invalid_request", error: "Request body must be JSON." }, { status: 400 });
  }
  const parsed = NarrativeRequestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, kind: "invalid_request", error: "That isn't a summary request." }, { status: 400 });
  const result = await generateNarrative(parsed.data);
  const status = result.ok ? 200 : result.kind === "template_mode" ? 503 : result.kind === "rate_limit" ? 429 : 502;
  return NextResponse.json(result, { status });
}
