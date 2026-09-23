import { z } from "zod";
import { isValidIsoDate } from "./dates";

/**
 * Schemas shared by the browser form, the sample-mode templates and the
 * server-side AI adapter. Everything the AI sees is validated here first.
 * The permissioned photo is deliberately NOT part of the brief: it stays in
 * browser memory and is only ever drawn onto the local canvas.
 */

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date picker (YYYY-MM-DD)")
  .refine(isValidIsoDate, "Not a real calendar date (check the day and month)");

const shortText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be ${max} characters or fewer`);

const hexColour = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex colour like #14213D");

export const HomeAwaySchema = z.enum(["home", "away"]);

export const NoteSchema = shortText("Match note", 220);

export const NextFixtureSchema = z.object({
  opponent: shortText("Next opponent", 60),
  date: isoDate,
  time: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 15:00")
    .or(z.literal(""))
    .default(""),
  venue: shortText("Next venue", 80),
  homeAway: HomeAwaySchema,
});

export const BriefSchema = z.object({
  clubName: shortText("Club name", 60),
  opponent: shortText("Opponent", 60),
  homeAway: HomeAwaySchema,
  clubScore: z.coerce.number().int("Score must be a whole number").min(0).max(99),
  opponentScore: z.coerce.number().int("Score must be a whole number").min(0).max(99),
  matchDate: isoDate,
  venue: shortText("Venue", 80),
  notes: z.tuple([NoteSchema, NoteSchema, NoteSchema]),
  nextFixture: NextFixtureSchema,
  sponsorName: z.string().trim().max(60).default(""),
  sponsorWording: z.string().trim().max(200).default(""),
  colours: z
    .object({ primary: hexColour, accent: hexColour })
    .default({ primary: "#14213D", accent: "#F26B38" }),
  /** True when the brief started from the fictional Riverside Athletic example. */
  demo: z.boolean().default(false),
});

export type Brief = z.infer<typeof BriefSchema>;
export type BriefInput = z.input<typeof BriefSchema>;

/**
 * Hard limits for the three copy items. Sample and live output are validated
 * against the same schema. The caps are sized so a maximum-length valid brief
 * (three 220-character notes, 200-character sponsor wording, long names) still
 * fits without any required fact being dropped; the ~30 second voiceover
 * target is shown in the editor as guidance, not enforced here.
 */
export const COPY_LIMITS = { caption: 2200, voiceover: 2000, cta: 500 } as const;

/** The copy the AI (or the template engine) must return. Graphics are never AI-generated. */
export const PackCopySchema = z.object({
  caption: z
    .string()
    .trim()
    .min(40, "Caption is too short")
    .max(COPY_LIMITS.caption, `Caption must be ${COPY_LIMITS.caption} characters or fewer`),
  voiceover: z
    .string()
    .trim()
    .min(120, "The voiceover script is too short to read aloud")
    .max(COPY_LIMITS.voiceover, `The voiceover script must be ${COPY_LIMITS.voiceover} characters or fewer`),
  cta: z
    .string()
    .trim()
    .min(10, "The next game post is too short")
    .max(COPY_LIMITS.cta, `The next game post must be ${COPY_LIMITS.cta} characters or fewer`),
});

/** Human-readable schema problems, used for both sample and live output. */
export function describeCopyIssues(copy: unknown): string[] {
  const r = PackCopySchema.safeParse(copy);
  return r.success ? [] : r.error.issues.map((i) => i.message);
}

export type PackCopy = z.infer<typeof PackCopySchema>;

export type PackSource = "sample-template" | "live-ai";

export interface Pack {
  copy: PackCopy;
  source: PackSource;
  model?: string;
  generatedAt: string;
}

/** Shape of a successful /api/generate response. */
export const GenerateResponseSchema = z.object({
  pack: PackCopySchema,
  model: z.string(),
  usage: z
    .object({ inputTokens: z.number(), outputTokens: z.number() })
    .optional(),
});

export type GenerateResponse = z.infer<typeof GenerateResponseSchema>;

export const GenerateErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
