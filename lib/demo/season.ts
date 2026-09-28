import { suggestPromises } from "../contract/suggest";
import { addOrganisation, confirmDeliverables, logByHand, recordDownload, recordLink, reviewLink, setResult, setSponsorLogo, setUpClub, startDeal, type Clock, type Result } from "../ledger/actions";
import { sha256Hex } from "../ledger/hash";
import { seededRandom } from "../ledger/ids";
import { emptyLedger, type Ledger } from "../ledger/schema";
import { sponsorsFor } from "../ledger/status";
import { selectTeam } from "../season/actions";
import { DEMO_CONTRACT, DEMO_CONTRACT_NAME, DEMO_LEAGUE_TERMS, DEMO_LEAGUE_TERMS_NAME } from "./contract";
import { addDemoCricket } from "./cricket";
import { addDemoFootball } from "./football";
import { MILLBROOK_MARK_PNG } from "./millbrookMark";

/**
 * The example season. FICTIONAL: Riverside Athletic, the Riverside &
 * District League, Bramley's Bakery, Millbrook Hardware Co., every opponent,
 * person and link are invented. Links use made-up post ids and the reserved
 * .example domain, and the app never makes them clickable in the example.
 *
 * It is built with the same actions the screens use, so it can only contain
 * what the app itself could have recorded: eight matchdays of the 2026/27
 * season with posts at every stage, one turned-down link and one measured
 * result. The next match, Riverside Athletic v Harbourside Rovers on
 * 5 September 2026, is the Matchday example, so the loop continues there.
 */

export const DEMO_REVIEWER = "Priya Shah";

interface Matchday {
  date: string;
  home: boolean;
  opponent: string;
  us: number;
  them: number;
  links: Array<{ platform: "instagram" | "facebook" | "x"; review: "confirmed" | "rejected" | "pending"; note?: string }>;
}

const CLUB = "Riverside Athletic";

const MATCHDAYS: Matchday[] = [
  { date: "2026-07-18", home: true, opponent: "Kingsbridge Town", us: 3, them: 0, links: [{ platform: "instagram", review: "confirmed" }, { platform: "facebook", review: "confirmed" }, { platform: "x", review: "confirmed" }] },
  { date: "2026-07-25", home: false, opponent: "Eastfield United", us: 1, them: 1, links: [{ platform: "instagram", review: "confirmed" }, { platform: "facebook", review: "confirmed" }] },
  { date: "2026-08-01", home: true, opponent: "Northgate", us: 2, them: 2, links: [{ platform: "instagram", review: "confirmed" }, { platform: "x", review: "confirmed" }] },
  { date: "2026-08-08", home: true, opponent: "Westmoor Wanderers", us: 2, them: 0, links: [{ platform: "instagram", review: "confirmed" }, { platform: "facebook", review: "confirmed" }] },
  { date: "2026-08-15", home: false, opponent: "St Anne's", us: 0, them: 1, links: [{ platform: "instagram", review: "confirmed" }, { platform: "facebook", review: "rejected", note: "The link goes to the line-up post, not the result graphic." }] },
  { date: "2026-08-19", home: true, opponent: "Brookside", us: 2, them: 1, links: [{ platform: "instagram", review: "pending" }, { platform: "facebook", review: "pending" }] },
  { date: "2026-08-22", home: true, opponent: "Millford Albion", us: 4, them: 2, links: [{ platform: "instagram", review: "pending" }] },
  { date: "2026-08-29", home: false, opponent: "Castleview", us: 1, them: 2, links: [] },
];

/** Things the app didn't make, logged by hand: the LED board, programme adverts and the website listing. */
const BY_HAND: Array<{ channel: "led_board" | "programme" | "website"; date: string; note: string; link: string | null; review: "confirmed" | "pending" }> = [
  { channel: "website", date: "2026-07-02", note: "Sponsors page", link: "https://riverside-athletic.example/sponsors", review: "confirmed" },
  { channel: "led_board", date: "2026-07-18", note: "LED board v Kingsbridge Town", link: "https://www.instagram.com/p/RA-demo-led-0718/", review: "confirmed" },
  { channel: "led_board", date: "2026-08-08", note: "LED board v Westmoor Wanderers", link: "https://www.instagram.com/p/RA-demo-led-0808/", review: "confirmed" },
  { channel: "led_board", date: "2026-08-19", note: "LED board v Brookside", link: "https://www.instagram.com/p/RA-demo-led-0819/", review: "pending" },
  { channel: "led_board", date: "2026-08-22", note: "LED board v Millford Albion", link: null, review: "pending" },
  { channel: "programme", date: "2026-08-08", note: "Programme v Westmoor Wanderers", link: "https://riverside-athletic.example/programme/2026-08-08", review: "confirmed" },
  { channel: "programme", date: "2026-08-19", note: "Programme v Brookside", link: "https://riverside-athletic.example/programme/2026-08-19", review: "confirmed" },
  { channel: "programme", date: "2026-08-22", note: "Programme v Millford Albion", link: "https://riverside-athletic.example/programme/2026-08-22", review: "pending" },
];

const postUrl = (platform: "instagram" | "facebook" | "x", date: string) => {
  const code = date.slice(5).replace("-", "");
  if (platform === "instagram") return `https://www.instagram.com/p/RA-demo-${code}/`;
  if (platform === "facebook") return `https://www.facebook.com/riversideathleticdemo/posts/demo-${code}`;
  return `https://x.com/riverside_demo/status/900000000${code}`;
};

const label = (m: Matchday) => (m.home ? `${CLUB} ${m.us}–${m.them} ${m.opponent}` : `${m.opponent} ${m.them}–${m.us} ${CLUB}`);

function must<T>(r: Result<T>): { ledger: Ledger; value: T } {
  if (!r.ok) throw new Error(`Example season: ${r.error}`);
  return r;
}

/** A clock the builder moves to each moment of the season, with seeded ids so the example is the same every time. */
function seasonClock(seed = 2026): Clock & { at: (iso: string) => void } {
  let t = 0;
  return {
    at: (iso) => {
      t = Date.parse(iso);
    },
    now: () => {
      t += 1000;
      return new Date(t).toISOString();
    },
    random: seededRandom(seed),
  };
}

export async function buildDemoSeason(): Promise<Ledger> {
  const clock = seasonClock();
  let l: Ledger = { ...emptyLedger(), settings: { reviewerName: DEMO_REVIEWER, clubId: null, demo: true, teamId: null, fanMade: null } };

  clock.at("2026-06-20T10:00:00.000Z");
  const club = must(setUpClub(l, CLUB, "Riverside & District League", clock));
  l = club.ledger;
  for (const name of ["Harbourside Rovers", "Oakfield Town"]) l = must(addOrganisation(l, { kind: "club", name, parentId: club.value.leagueId }, clock)).ledger;
  const team = must(addOrganisation(l, { kind: "team", name: "First Team", parentId: club.value.clubId, sport: "football" }, clock));
  l = team.ledger;

  // Bramley's Bakery: the club's main sponsor, with a written contract.
  clock.at("2026-06-28T18:00:00.000Z");
  const bramleys = must(
    startDeal(l, { sponsorName: "Bramley's Bakery", wording: "Proudly supported by Bramley's Bakery", covers: "club", title: "", termStart: "2026-07-01", termEnd: "2027-06-30", valuePence: 240_000, primary: true, contract: { name: DEMO_CONTRACT_NAME, text: DEMO_CONTRACT, sha256: await sha256Hex(DEMO_CONTRACT) } }, clock),
  );
  l = bramleys.ledger;
  const lines = (text: string, start: string, end: string) =>
    suggestPromises(text).map(({ what, channel, quantity, unit, counts, clause }) => ({ what, channel, quantity, unit, counts, clause, periodStart: start, periodEnd: end, confirmedBy: DEMO_REVIEWER }));
  l = must(confirmDeliverables(l, bramleys.value.id, lines(DEMO_CONTRACT, "2026-07-01", "2027-06-30"), clock)).ledger;

  // Millbrook Hardware Co.: the league's sponsor. Its terms were pasted from an email.
  clock.at("2026-07-14T12:00:00.000Z");
  const millbrook = must(
    startDeal(l, { sponsorName: "Millbrook Hardware Co.", wording: "", covers: "league", title: "", termStart: "2026-08-01", termEnd: "2027-05-31", valuePence: null, primary: false, contract: { name: DEMO_LEAGUE_TERMS_NAME, text: DEMO_LEAGUE_TERMS, sha256: await sha256Hex(DEMO_LEAGUE_TERMS) } }, clock),
  );
  l = millbrook.ledger;
  l = must(setSponsorLogo(l, millbrook.value.sponsorId, { dataUrl: MILLBROOK_MARK_PNG, alt: "Millbrook Hardware Co. logo" })).ledger;
  l = must(confirmDeliverables(l, millbrook.value.id, lines(DEMO_LEAGUE_TERMS, "2026-08-01", "2027-05-31"), clock)).ledger;

  const clubId = club.value.clubId;
  const toReview: Array<{ id: string; review: "confirmed" | "rejected"; note?: string; on: string }> = [];
  const nextDay = (date: string, hour: number, days = 1) => new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000 + hour * 3_600_000).toISOString();

  for (const m of MATCHDAYS) {
    clock.at(`${m.date}T17:30:00.000Z`);
    const shown = sponsorsFor(l, clubId, m.date, "feed");
    const made = must(
      recordDownload(l, { kind: "feed", contentHash: await sha256Hex(`example:${m.date}:feed`), style: "scoreline", clubId, matchDate: m.date, label: label(m), sponsorIds: [shown.primary, ...shown.partners].filter((x): x is string => Boolean(x)) }, clock),
    );
    l = made.ledger;
    for (const link of m.links) {
      clock.at(`${m.date}T19:00:00.000Z`);
      const posted = must(recordLink(l, made.value.placements.map((p) => p.id), postUrl(link.platform, m.date), m.date, clock));
      l = posted.ledger;
      if (link.review !== "pending") toReview.push({ id: posted.value.created[0].id, review: link.review, note: link.note, on: nextDay(m.date, 9, 2) });
    }
  }

  for (const h of BY_HAND) {
    const d = l.deliverables.find((x) => x.channel === h.channel && x.dealId === bramleys.value.id);
    if (!d) throw new Error(`Example season: no ${h.channel} promise`);
    clock.at(`${h.date}T21:00:00.000Z`);
    const logged = must(logByHand(l, d.id, h.note, clock));
    l = logged.ledger;
    if (!h.link) continue;
    const posted = must(recordLink(l, [logged.value.id], h.link, h.date, clock));
    l = posted.ledger;
    if (h.review === "confirmed") toReview.push({ id: posted.value.created[0].id, review: "confirmed", on: nextDay(h.date, 10, 2) });
  }

  for (const r of toReview.sort((a, b) => a.on.localeCompare(b.on))) {
    clock.at(r.on);
    l = must(reviewLink(l, r.id, r.review, DEMO_REVIEWER, clock, r.note ?? "")).ledger;
  }

  l = setResult(l, bramleys.value.id, { label: "Discount code RIVERSIDE10 redemptions", value: 37, unit: "redemptions", source: "Bramley's Bakery till report, emailed by Tom Bramley", recordedAt: "2026-09-01" });

  // The league results so far, pasted in by the club's admin and confirmed.
  clock.at("2026-09-20T10:00:00.000Z");
  l = addDemoFootball(l, { clubId: club.value.clubId, teamId: team.value.id, leagueId: club.value.leagueId }, DEMO_REVIEWER, clock);
  l = selectTeam(l, team.value.id);
  return l;
}

/**
 * The example the app loads: the season above plus a second, separate club,
 * Riverside CC, with its finished 2026 cricket season from (fictional)
 * Play-Cricket data and its own sponsors.
 */
export async function buildExampleSeasons(): Promise<Ledger> {
  const l = await buildDemoSeason();
  const clock = seasonClock(2027);
  clock.at("2026-09-12T10:00:00.000Z");
  return addDemoCricket(l, DEMO_REVIEWER, clock);
}
