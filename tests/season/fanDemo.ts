import { readFileSync } from "node:fs";
import readXlsxFile from "read-excel-file/universal";
import { confirmDeliverables, detectFanMade, setUpClub, startDeal, type Clock } from "@/lib/ledger/actions";
import { sha256Hex } from "@/lib/ledger/hash";
import { seededRandom } from "@/lib/ledger/ids";
import { emptyLedger, type Ledger } from "@/lib/ledger/schema";
import { suggestPromises } from "@/lib/contract/suggest";
import { addTeam, confirmDrafts, ensureCompetition, selectTeam } from "@/lib/season/actions";
import type { SheetRows } from "@/lib/sponsors/importSheet";
import { readFootballPaste } from "@/lib/sport/football/read";

/**
 * The fan-made demo pack (tests/fixtures/fan-demo, supplied with the brief):
 * the same steps the walkthrough takes in the browser, as pure actions.
 */

export const FAN = "tests/fixtures/fan-demo";
export const PASTE = readFileSync(`${FAN}/arsenal-results-paste.txt`, "utf8");
export const CONTRACT = readFileSync(`${FAN}/halden-bank-contract-DEMO.txt`, "utf8");
export const TODAY = "2026-09-28";

export function clockAt(iso: string): Clock {
  let t = Date.parse(iso);
  return { now: () => new Date((t += 1000)).toISOString(), random: seededRandom(4242) };
}

export async function workbook(): Promise<SheetRows[]> {
  const buf = readFileSync(`${FAN}/arsenal-demo-2026-27.xlsx`);
  const sheets = await readXlsxFile(new Blob([buf]));
  return sheets.map((s) => ({ name: s.sheet, rows: s.data as unknown as SheetRows["rows"] }));
}

const must = <T,>(r: { ok: true; ledger: Ledger; value: T } | { ok: false; error: string }) => {
  if (!r.ok) throw new Error(r.error);
  return r;
};

/** Step 1: the club and team, then the pasted results through the review step. */
export function withResults(clock = clockAt("2026-09-28T09:00:00.000Z")): Ledger {
  let l = emptyLedger();
  const club = must(setUpClub(l, "Arsenal", "Premier League", clock));
  l = { ...club.ledger, settings: { ...club.ledger.settings, clubId: club.value.clubId, reviewerName: "Demo reviewer" } };
  const team = must(addTeam(l, { clubId: club.value.clubId, name: "First Team", sport: "football" }, clock));
  l = detectFanMade(selectTeam(team.ledger, team.value.id));
  const read = readFootballPaste(PASTE, { clubName: "Arsenal", teamName: "First Team", aliases: [], seasonLabel: "2026/27", today: TODAY });
  const comp = must(ensureCompetition(l, { sport: "football", name: "Premier League", kind: "league", season: "2026/27", leagueId: club.value.leagueId }, clock));
  return must(confirmDrafts(comp.ledger, read.drafts, { teamId: team.value.id, competitionId: comp.value.id, reviewer: "Demo reviewer" }, clock)).ledger;
}

/** Step 2: Halden Bank's deal from its contract, with the suggested promises confirmed. */
export async function withContract(l: Ledger, clock = clockAt("2026-09-28T09:10:00.000Z")): Promise<Ledger> {
  const deal = must(startDeal(l, { sponsorName: "Halden Bank", wording: "Full-time, presented by Halden Bank", covers: "club", title: "", termStart: "2026-08-01", termEnd: "2027-05-31", valuePence: 120_000_000, primary: true, contract: { name: "halden-bank-contract-DEMO.txt", text: CONTRACT, sha256: await sha256Hex(CONTRACT) } }, clock));
  const lines = suggestPromises(CONTRACT).map(({ what, channel, quantity, unit, counts, clause }) => ({ what, channel, quantity, unit, counts, clause, periodStart: "2026-08-01", periodEnd: "2027-05-31", confirmedBy: "Demo reviewer" }));
  return detectFanMade(must(confirmDeliverables(deal.ledger, deal.value.id, lines, clock)).ledger, [CONTRACT]);
}
