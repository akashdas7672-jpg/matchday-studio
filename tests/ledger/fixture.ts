import { addDeal, addOrganisation, addSponsor, confirmDeliverables, type Clock, type ConfirmedLine } from "@/lib/ledger/actions";
import { seededRandom } from "@/lib/ledger/ids";
import { emptyLedger, type Ledger } from "@/lib/ledger/schema";

/** A clock that ticks one minute per call from a fixed start, with seeded ids. */
export function testClock(start = "2026-03-01T09:00:00.000Z", seed = 11): Clock {
  let t = Date.parse(start);
  return {
    now: () => {
      t += 60_000;
      return new Date(t).toISOString();
    },
    random: seededRandom(seed),
  };
}

export function must<T>(r: { ok: true; ledger: Ledger; value: T } | { ok: false; error: string }): { ledger: Ledger; value: T } {
  if (!r.ok) throw new Error(r.error);
  return r;
}

export const CONTRACT = `Bramley's Bakery sponsorship, 2026 season.
3.1 The Club will publish 8 Instagram posts featuring the Sponsor during the season.
3.2 The Sponsor's logo will appear on all matchday graphics.
3.3 The Sponsor's name will be shown on the LED board at every home game.`;

/** League -> club -> team, one sponsor, one club deal with three confirmed promises. */
export function smallSeason(clock: Clock = testClock()) {
  let l = emptyLedger();
  const league = must(addOrganisation(l, { kind: "league", name: "Riverside & District Sunday League", parentId: null }, clock));
  l = league.ledger;
  const club = must(addOrganisation(l, { kind: "club", name: "Riverside Athletic", parentId: league.value.id }, clock));
  l = club.ledger;
  const team = must(addOrganisation(l, { kind: "team", name: "First XI", parentId: club.value.id }, clock));
  l = { ...team.ledger, settings: { ...team.ledger.settings, clubId: club.value.id } };
  const sponsor = must(addSponsor(l, { name: "Bramley's Bakery", wording: "", logo: null }, clock));
  l = sponsor.ledger;
  const deal = must(
    addDeal(l, { sponsorId: sponsor.value.id, orgId: club.value.id, title: "Main club partner 2026", termStart: "2026-03-01", termEnd: "2026-08-31", valuePence: 150_000, primary: true, contract: { name: "bramleys.txt", text: CONTRACT, sha256: "0".repeat(64) }, result: null }, clock),
  );
  l = deal.ledger;
  const base = { periodStart: "2026-03-01", periodEnd: "2026-08-31", confirmedBy: "Sam Rivera" };
  const lines: ConfirmedLine[] = [
    { ...base, what: "Instagram posts featuring the sponsor", channel: "instagram", quantity: 8, unit: "posts", counts: ["feed", "story"], clause: { ref: "3.1", quote: "The Club will publish 8 Instagram posts featuring the Sponsor during the season." } },
    { ...base, what: "Logo on all matchday graphics", channel: "matchday_graphics", quantity: null, unit: "graphics", counts: ["feed", "story"], clause: { ref: "3.2", quote: "The Sponsor's logo will appear on all matchday graphics." } },
    { ...base, what: "Name on the LED board at home games", channel: "led_board", quantity: 10, unit: "home games", counts: [], clause: { ref: "3.3", quote: "The Sponsor's name will be shown on the LED board at every home game." } },
  ];
  const confirmed = must(confirmDeliverables(l, deal.value.id, lines, clock));
  return { ledger: confirmed.ledger, league: league.value, club: club.value, team: team.value, sponsor: sponsor.value, deal: deal.value, deliverables: confirmed.value, clock };
}
