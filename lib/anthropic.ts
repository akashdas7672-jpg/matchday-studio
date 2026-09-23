import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { PackCopySchema, type Brief, type PackCopy } from "./schemas";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt";

/**
 * Server-side Anthropic adapter. The API key is read from the environment on
 * the server only and is never sent to the browser. Brief contents are not
 * logged. Billing for these calls goes to the Anthropic Console account that
 * owns the key — separate from any Claude Code or Claude.ai subscription.
 */

export const DEFAULT_MODEL = "claude-opus-5";

export function getModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
}

export function isLiveConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

export class LiveError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "LiveError";
  }
}

export interface LiveResult {
  copy: PackCopy;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

export async function generateLiveCopy(brief: Brief): Promise<LiveResult> {
  if (!isLiveConfigured()) {
    throw new LiveError(
      "LIVE_NOT_CONFIGURED",
      "Live AI is not configured. Add ANTHROPIC_API_KEY to .env.local and restart the server, or use Sample mode.",
      503,
    );
  }
  const model = getModel();
  const client = new Anthropic({ timeout: 90_000, maxRetries: 1 });

  let response: Awaited<ReturnType<typeof client.messages.parse>>;
  try {
    response = await client.messages.parse({
      model,
      max_tokens: 8000,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildUserMessage(brief) }],
      output_config: { effort: "medium", format: zodOutputFormat(PackCopySchema) },
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new LiveError("AUTH", "The Anthropic API rejected the key in ANTHROPIC_API_KEY.", 401);
    }
    if (err instanceof Anthropic.PermissionDeniedError) {
      throw new LiveError("PERMISSION", "This API key is not permitted to use the configured model.", 403);
    }
    if (err instanceof Anthropic.NotFoundError) {
      throw new LiveError("MODEL_NOT_FOUND", `Model "${model}" was not found. Check ANTHROPIC_MODEL.`, 404);
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new LiveError("RATE_LIMIT", "The Anthropic API rate limit was hit. Wait a moment and try again.", 429);
    }
    if (err instanceof Anthropic.BadRequestError) {
      throw new LiveError("BAD_REQUEST", `The Anthropic API rejected the request: ${err.message}`, 400);
    }
    if (err instanceof Anthropic.APIConnectionError) {
      throw new LiveError("NETWORK", "Could not reach the Anthropic API. Check your connection and try again.", 502);
    }
    if (err instanceof Anthropic.InternalServerError) {
      throw new LiveError("UPSTREAM", "The Anthropic API returned a server error. Try again shortly.", 502);
    }
    if (err instanceof Anthropic.APIError) {
      throw new LiveError("API_ERROR", `Anthropic API error (${err.status ?? "unknown"}): ${err.message}`, 502);
    }
    throw new LiveError("UNKNOWN", "Live generation failed for an unknown reason.", 500);
  }

  if (response.stop_reason === "refusal") {
    const detail = response.stop_details?.explanation ? ` ${response.stop_details.explanation}` : "";
    throw new LiveError("REFUSED", `The model declined to write this pack.${detail}`, 422);
  }
  if (response.stop_reason === "max_tokens") {
    throw new LiveError("TRUNCATED", "The model's response was cut off before it finished.", 502);
  }
  const parsed = PackCopySchema.safeParse(response.parsed_output);
  if (!parsed.success) {
    throw new LiveError(
      "SCHEMA",
      `The model's output did not match the expected shape: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
      502,
    );
  }
  return {
    copy: parsed.data,
    model: response.model,
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    },
  };
}
