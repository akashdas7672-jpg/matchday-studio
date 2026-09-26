import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { recordDownload, recordLink } from "@/lib/ledger/actions";
import { LEDGER_VERSION, emptyLedger } from "@/lib/ledger/schema";
import { SEASON_FORMAT, exportSeason, importSeason, seasonFileName } from "@/lib/ledger/seasonFile";
import { SEASON_KEY, deleteAllData, loadLedger, memoryStore, saveLedger } from "@/lib/ledger/storage";
import { must, smallSeason } from "./fixture";

function postedSeason() {
  const s = smallSeason();
  const made = must(recordDownload(s.ledger, { kind: "feed", contentHash: "a".repeat(64), style: "scoreline", clubId: s.club.id, matchDate: "2026-04-11", label: "Riverside Athletic 2–1 Harbourside Rovers", sponsorIds: [s.sponsor.id] }, s.clock));
  return must(recordLink(made.ledger, made.value.placements.map((p) => p.id), "https://www.instagram.com/p/Cx1abcDEF/", "2026-04-11", s.clock)).ledger;
}

describe("the season survives a reload", () => {
  it("saves and loads back exactly", async () => {
    const store = memoryStore();
    const l = postedSeason();
    await saveLedger(store, l);
    const back = await loadLedger(store);
    expect(back).toEqual({ status: "ok", ledger: l });
  });

  it("an empty device loads as empty, and a damaged record is reported rather than trusted", async () => {
    expect(await loadLedger(memoryStore())).toEqual({ status: "empty" });
    const damaged = memoryStore({ [SEASON_KEY]: { version: 1, organisations: "nope" } });
    const r = await loadLedger(damaged);
    expect(r.status).toBe("unreadable");
  });

  it("delete all data empties the device", async () => {
    const store = memoryStore();
    await saveLedger(store, postedSeason());
    await deleteAllData(store);
    expect(await loadLedger(store)).toEqual({ status: "empty" });
  });
});

describe("season file", () => {
  it("round-trips a whole season, versioned", () => {
    const l = postedSeason();
    const text = exportSeason(l, "2026-05-01T12:00:00.000Z");
    const file = JSON.parse(text);
    expect(file).toMatchObject({ format: SEASON_FORMAT, version: LEDGER_VERSION, exportedAt: "2026-05-01T12:00:00.000Z" });
    const back = importSeason(text);
    expect(back.ok && back.ledger).toEqual(l);
  });

  it("names the file after the club and date", () => {
    expect(seasonFileName(postedSeason(), "2026-05-01")).toBe("riverside-athletic-season-2026-05-01.json");
    expect(seasonFileName(emptyLedger(), "2026-05-01")).toBe("season-season-2026-05-01.json");
  });

  it("refuses files that aren't season files, or come from a newer version", () => {
    expect(importSeason("not json").ok).toBe(false);
    expect(importSeason(JSON.stringify({ hello: 1 })).ok).toBe(false);
    const newer = importSeason(JSON.stringify({ format: SEASON_FORMAT, version: 99, ledger: {} }));
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.problems[0]).toMatch(/newer version/);
  });

  it("refuses a file with a link-less delivery, a bad record or broken references, and says where", () => {
    const l = postedSeason();
    const noLink = JSON.parse(exportSeason(l, "2026-05-01T12:00:00.000Z"));
    noLink.ledger.evidence[0].url = "";
    const r1 = importSeason(JSON.stringify(noLink));
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.problems.join(" ")).toMatch(/evidence › 0 › url/);

    const broken = JSON.parse(exportSeason(l, "2026-05-01T12:00:00.000Z"));
    broken.ledger.placements[0].deliverableId = "dlv_01J0000000000000000000000Z";
    const r2 = importSeason(JSON.stringify(broken));
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.problems).toContain("A post counts towards a promise that isn't in the season.");
  });

  it("photos are never part of the season", () => {
    expect(exportSeason(postedSeason(), "2026-05-01T12:00:00.000Z")).not.toMatch(/photo|blob:/i);
  });
});

describe("older seasons upgrade", () => {
  const v1 = readFileSync(path.join(__dirname, "fixtures/season-v1.json"), "utf8");

  it("a version 1 season file imports as version 2: teams are football sides, results start empty", () => {
    const r = importSeason(v1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ledger.version).toBe(LEDGER_VERSION);
    expect(r.ledger.organisations.find((o) => o.kind === "team")?.sport).toBe("football");
    expect(r.ledger.organisations.filter((o) => o.kind !== "team").every((o) => o.sport === null)).toBe(true);
    expect([r.ledger.competitions, r.ledger.matches, r.ledger.players]).toEqual([[], [], []]);
    // Nothing from version 1 is lost.
    const old = JSON.parse(v1).ledger;
    expect(r.ledger.evidence.map((e) => e.url)).toEqual(old.evidence.map((e: { url: string }) => e.url));
    expect(r.ledger.deals[0].tier).toBeNull();
  });

  it("a version 1 season saved on this device loads upgraded", async () => {
    const store = memoryStore({ [SEASON_KEY]: JSON.parse(v1).ledger });
    const r = await loadLedger(store);
    expect(r.status).toBe("ok");
    if (r.status === "ok") expect(r.ledger.version).toBe(LEDGER_VERSION);
  });
});
