import { NextResponse } from "next/server";
import { BriefSchema } from "@/lib/schemas";
import { hasErrors, runChecks } from "@/lib/checks";
import { factGuard } from "@/lib/factGuard";
import { LiveError, generateLiveCopy } from "@/lib/anthropic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * Live AI generation. Validates the brief, re-runs the fact checks, calls the
 * Anthropic adapter, and refuses to return copy that fails the fact guard.
 * Nothing about the brief is logged.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("BAD_JSON", "Request body was not valid JSON.", 400);
  }
  const parsed = BriefSchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    return fail("INVALID_BRIEF", `Brief failed validation: ${msg}`, 400);
  }
  const brief = parsed.data;
  const findings = runChecks(brief);
  if (hasErrors(findings)) {
    return fail(
      "FACT_CHECK",
      findings.filter((f) => f.level === "error").map((f) => f.message).join(" "),
      400,
    );
  }
  try {
    const result = await generateLiveCopy(brief);
    const guard = factGuard(brief, result.copy);
    if (!guard.ok) {
      return fail(
        "FACT_GUARD",
        `Live output failed fact checks and was discarded: ${guard.problems.join(" ")} Try again or use Sample mode.`,
        422,
      );
    }
    return NextResponse.json({ pack: result.copy, model: result.model, usage: result.usage });
  } catch (err) {
    if (err instanceof LiveError) {
      console.error(`[generate] ${err.code}`);
      return fail(err.code, err.message, err.status);
    }
    console.error("[generate] unexpected error");
    return fail("UNKNOWN", "Live generation failed unexpectedly.", 500);
  }
}
