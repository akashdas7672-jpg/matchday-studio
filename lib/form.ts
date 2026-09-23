import { BriefSchema, type Brief, type BriefInput } from "./schemas";
import { isValidIsoDate } from "./dates";

/** Form state keeps scores as strings so the inputs can be cleared while typing. */
export type FormState = Omit<BriefInput, "clubScore" | "opponentScore"> & {
  clubScore: string;
  opponentScore: string;
};

export function toForm(input: BriefInput): FormState {
  return {
    ...input,
    notes: [...input.notes] as [string, string, string],
    nextFixture: { ...input.nextFixture },
    colours: input.colours ? { ...input.colours } : { primary: "#14213D", accent: "#F26B38" },
    clubScore: String(input.clubScore),
    opponentScore: String(input.opponentScore),
  };
}

export interface ParseResult {
  brief: Brief | null;
  errors: Record<string, string>;
}

export function parseForm(form: FormState): ParseResult {
  const result = BriefSchema.safeParse({
    ...form,
    clubScore: form.clubScore === "" ? undefined : form.clubScore,
    opponentScore: form.opponentScore === "" ? undefined : form.opponentScore,
  });
  if (result.success) return { brief: result.data, errors: {} };
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".");
    if (!errors[key]) {
      errors[key] =
        issue.code === "invalid_type" && issue.message.includes("undefined")
          ? "Required"
          : issue.message;
    }
  }
  return { brief: null, errors };
}

const TODAY = () => new Date().toISOString().slice(0, 10);

/**
 * A lenient brief used ONLY for the live preview while the user is still
 * typing. Blanks are replaced with obvious placeholders so the graphic can
 * be seen taking shape. Never used for copy generation.
 */
export function draftBrief(form: FormState): Brief {
  const num = (s: string) => {
    const n = Number(s);
    return Number.isInteger(n) && n >= 0 && n <= 99 ? n : 0;
  };
  const isoOk = (s: string) => isValidIsoDate(s);
  const hex = (s: string, fallback: string) => (/^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback);
  return {
    clubName: form.clubName.trim() || "Club name",
    opponent: form.opponent.trim() || "Opponent",
    homeAway: form.homeAway,
    clubScore: num(form.clubScore),
    opponentScore: num(form.opponentScore),
    matchDate: isoOk(form.matchDate) ? form.matchDate : TODAY(),
    venue: form.venue.trim() || "Venue",
    notes: form.notes.map((n, i) => n.trim() || `Match note ${i + 1}`) as [string, string, string],
    nextFixture: {
      opponent: form.nextFixture.opponent.trim() || "Next opponent",
      date: isoOk(form.nextFixture.date) ? form.nextFixture.date : TODAY(),
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(form.nextFixture.time ?? "") ? (form.nextFixture.time as string) : "",
      venue: form.nextFixture.venue.trim() || "Next venue",
      homeAway: form.nextFixture.homeAway,
    },
    sponsorName: (form.sponsorName ?? "").trim(),
    sponsorWording: (form.sponsorWording ?? "").trim(),
    colours: {
      primary: hex(form.colours?.primary ?? "", "#14213D"),
      accent: hex(form.colours?.accent ?? "", "#F26B38"),
    },
    demo: Boolean(form.demo),
  };
}
