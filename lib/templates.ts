import type { Brief, PackCopy } from "./schemas";
import { friendlyTime, hashtagFor, longDate, resultKind, scoreline, sponsorLine } from "./format";

/**
 * SAMPLE MODE: deterministic templates. No AI is called. Every sentence is
 * assembled from the validated brief, so editing an input changes the output
 * predictably. Notes are inserted verbatim as data — never interpreted.
 *
 * The templates state only what the brief supports: no league points, no
 * time of day, no attendance, no weather.
 */

function sentence(s: string): string {
  const t = s.trim();
  if (!t) return "";
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

function resultPhrase(brief: Brief): string {
  const kind = resultKind(brief.clubScore, brief.opponentScore);
  const where = brief.homeAway === "home" ? "at home" : "away";
  switch (kind) {
    case "win":
      return `${brief.clubName} beat ${brief.opponent} ${where}`;
    case "loss":
      return `${brief.clubName} were beaten by ${brief.opponent} ${where}`;
    default:
      return brief.clubScore === 0
        ? `${brief.clubName} and ${brief.opponent} played out a goalless draw ${where}`
        : `${brief.clubName} and ${brief.opponent} drew ${where}`;
  }
}

function nextFixtureWhen(brief: Brief): string {
  const nf = brief.nextFixture;
  const time = friendlyTime(nf.time);
  return time ? `${longDate(nf.date)} at ${time}` : longDate(nf.date);
}

export function templateCaption(brief: Brief): string {
  const parts: string[] = [];
  parts.push(`FULL TIME: ${brief.clubName} ${scoreline(brief)} ${brief.opponent}.`);
  parts.push(`${resultPhrase(brief)} at ${brief.venue} on ${longDate(brief.matchDate)}.`);
  parts.push("");
  parts.push("How it happened:");
  brief.notes.forEach((n) => parts.push(`• ${sentence(n)}`));
  parts.push("");
  const nf = brief.nextFixture;
  parts.push(
    `Next up: ${nf.homeAway === "home" ? "we host" : "we travel to"} ${nf.opponent} on ${nextFixtureWhen(brief)} (${nf.venue}).`,
  );
  const sponsor = sponsorLine(brief);
  if (sponsor) {
    parts.push("");
    parts.push(sponsor);
  }
  parts.push("");
  parts.push([hashtagFor(brief.clubName), "#GrassrootsFootball", "#Matchday"].filter(Boolean).join(" "));
  return parts.join("\n");
}

/** Aimed at a ~30 second read for typical notes; long notes make it longer rather than dropping facts. */
export function templateVoiceover(brief: Brief): string {
  const kind = resultKind(brief.clubScore, brief.opponentScore);
  const opener =
    kind === "win"
      ? `Full time at ${brief.venue}, and it's a ${scoreline(brief)} win for ${brief.clubName} over ${brief.opponent}.`
      : kind === "loss"
        ? `Full time at ${brief.venue}. ${brief.clubName} ${scoreline(brief)} ${brief.opponent}, a result that went against us this time.`
        : `Full time at ${brief.venue}, and it finishes ${scoreline(brief)} between ${brief.clubName} and ${brief.opponent}.`;
  const nf = brief.nextFixture;
  const sponsorSpoken = brief.sponsorWording
    ? sentence(brief.sponsorWording) +
      (brief.sponsorName && !brief.sponsorWording.includes(brief.sponsorName) ? ` Thank you to ${brief.sponsorName}.` : "")
    : brief.sponsorName
      ? `Thank you to ${brief.sponsorName} for supporting the club.`
      : "";
  const lines = [
    opener,
    ...brief.notes.map((n) => sentence(n)),
    `Next up, ${brief.clubName} ${nf.homeAway === "home" ? "host" : "travel to"} ${nf.opponent} on ${nextFixtureWhen(brief)} at ${nf.venue}.`,
    sponsorSpoken,
    "See you there.",
  ];
  return lines.filter(Boolean).join(" ");
}

export function templateCta(brief: Brief): string {
  const nf = brief.nextFixture;
  const vs = nf.homeAway === "home" ? "v" : "at";
  const verb = nf.homeAway === "home" ? "Come along and back the team." : "Make the trip and support the team.";
  return `Next up: ${brief.clubName} ${vs} ${nf.opponent}, ${nextFixtureWhen(brief)}, ${nf.venue}. ${verb}`;
}

export function generateTemplatePack(brief: Brief): PackCopy {
  return {
    caption: templateCaption(brief),
    voiceover: templateVoiceover(brief),
    cta: templateCta(brief),
  };
}
