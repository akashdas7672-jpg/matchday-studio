import type { BriefInput } from "./schemas";

/**
 * FICTIONAL EXAMPLE DATA.
 * Riverside Athletic, Harbourside Rovers, Oakfield Town, Bramley's Bakery and
 * every person named here are invented for demonstration. No real club, person,
 * sponsor or result is referenced.
 */
export const RIVERSIDE_EXAMPLE: BriefInput = {
  clubName: "Riverside Athletic",
  opponent: "Harbourside Rovers",
  homeAway: "home",
  clubScore: 2,
  opponentScore: 1,
  matchDate: "2026-09-05",
  venue: "Meadow Lane Recreation Ground",
  notes: [
    "Harbourside took the lead in the first half from a corner.",
    "Priya Okafor equalised early in the second half with a header.",
    "Tom Elsworth scored the winner with ten minutes to play.",
  ],
  nextFixture: {
    opponent: "Oakfield Town",
    date: "2026-09-12",
    time: "15:00",
    venue: "Oakfield Park",
    homeAway: "away",
  },
  sponsorName: "Bramley's Bakery",
  sponsorWording: "Proudly supported by Bramley's Bakery",
  colours: { primary: "#14213D", accent: "#F26B38" },
  demo: true,
};

export const BLANK_BRIEF: BriefInput = {
  clubName: "",
  opponent: "",
  homeAway: "home",
  clubScore: 0,
  opponentScore: 0,
  matchDate: "",
  venue: "",
  notes: ["", "", ""],
  nextFixture: { opponent: "", date: "", time: "", venue: "", homeAway: "home" },
  sponsorName: "",
  sponsorWording: "",
  colours: { primary: "#14213D", accent: "#F26B38" },
  demo: false,
};
