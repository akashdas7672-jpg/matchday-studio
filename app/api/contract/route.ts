import { NextResponse } from "next/server";
import { z } from "zod";
import { LiveError, isLiveConfigured } from "@/lib/anthropic";
import { MAX_CONTRACT_CHARS, cleanContractText, contractChunks } from "@/lib/contract/document";
import { scanForInjection } from "@/lib/contract/guards";
import { proposeWithModel } from "@/lib/contract/model";
import { checkProposals } from "@/lib/contract/proposals";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({ text: z.string().min(1).max(MAX_CONTRACT_CHARS) });

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * Optional AI suggestions for a contract. Without ANTHROPIC_API_KEY it
 * answers 503 before anything is sent anywhere. With a key, the contract is
 * scanned for instruction-like text, chunked, sent as data, and every
 * proposal is checked against the contract before it's returned. Nothing is
 * stored or logged.
 */
export async function POST(req: Request) {
  if (!isLiveConfigured()) return fail("LIVE_NOT_CONFIGURED", "AI suggestions are off because no ANTHROPIC_API_KEY is set. Highlight the contract instead.", 503);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("BAD_JSON", "Request body was not valid JSON.", 400);
  }
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) return fail("INVALID", "Send the contract text (up to 200,000 characters).", 400);
  const text = cleanContractText(parsed.data.text);
  const injection = scanForInjection(text);
  const chunks = contractChunks(text);
  try {
    const result = await proposeWithModel(chunks);
    const checked = checkProposals(result.proposals, text, chunks);
    return NextResponse.json({ ...checked, injection: injection.matches, model: result.model });
  } catch (err) {
    if (err instanceof LiveError) {
      console.error(`[contract] ${err.code}`);
      return fail(err.code, err.message, err.status);
    }
    console.error("[contract] unexpected error");
    return fail("UNKNOWN", "AI suggestions failed unexpectedly.", 500);
  }
}
