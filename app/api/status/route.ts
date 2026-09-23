import { NextResponse } from "next/server";
import { getModel, isLiveConfigured } from "@/lib/anthropic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tells the browser whether Live mode is available. Never exposes the key. */
export async function GET() {
  return NextResponse.json({ liveConfigured: isLiveConfigured(), model: getModel() });
}
