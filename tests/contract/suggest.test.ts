import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { clauseRefAt, locateQuote, readableContractFile, trimSpan } from "@/lib/contract/document";
import { draftFromSelection, sentences, suggestPromises } from "@/lib/contract/suggest";
import { quoteOccursIn } from "@/lib/contract/validate";
import { DEMO_CONTRACT, DEMO_LEAGUE_TERMS } from "@/lib/demo/contract";
import { addDeal, addSponsor, confirmDeliverables } from "@/lib/ledger/actions";
import { must, smallSeason } from "../ledger/fixture";

const one = (text: string) => {
  const s = suggestPromises(text);
  expect(s).toHaveLength(1);
  return s[0];
};

describe("the demo contract", () => {
  it("is the same text as the downloadable .txt", () => {
    expect(readFileSync(path.join(__dirname, "../../public/demo/bramleys-bakery-sponsorship-2026-27.txt"), "utf8")).toBe(DEMO_CONTRACT);
  });

  it("gives exactly its seven promises, each quoting its own clause word for word", () => {
    const s = suggestPromises(DEMO_CONTRACT);
    expect(s.map((d) => [d.clause.ref, d.channel, d.quantity])).toEqual([
      ["3.1", "instagram", 16],
      ["3.2", "matchday_graphics", null],
      ["3.3", "facebook", 8],
      ["3.4", "x", 4],
      ["3.5", "led_board", 12],
      ["3.6", "programme", 12],
      ["3.7", "website", 1],
    ]);
    for (const d of s) {
      expect(DEMO_CONTRACT.slice(d.start, d.end)).toBe(d.clause.quote);
      expect(d.clause.quote).not.toMatch(/^\d/); // the clause number is the ref, not part of the quote
    }
    expect(s.find((d) => d.channel === "matchday_graphics")?.counts).toEqual(["feed", "story"]);
    expect(s.find((d) => d.channel === "led_board")?.counts).toEqual([]);
  });

  it("never suggests fees, term, approvals or legal clauses", () => {
    const quotes = suggestPromises(DEMO_CONTRACT).map((d) => d.clause.quote).join(" ");
    expect(quotes).not.toMatch(/£2,400|payable|30 days|approval|logo files/);
  });

  it("confirmed suggestions go straight into the season", () => {
    const s = smallSeason();
    const sponsor = must(addSponsor(s.ledger, { name: "Bramley's Bakery 2", wording: "", logo: null }, s.clock));
    const deal = must(addDeal(sponsor.ledger, { sponsorId: sponsor.value.id, orgId: s.club.id, title: "2026/27", termStart: "2026-07-01", termEnd: "2027-06-30", valuePence: 240_000, primary: true, contract: { name: "c.txt", text: DEMO_CONTRACT, sha256: "0".repeat(64) }, result: null }, s.clock));
    const lines = suggestPromises(DEMO_CONTRACT).map(({ what, channel, quantity, unit, counts, clause }) => ({ what, channel, quantity, unit, counts, clause, periodStart: "2026-07-01", periodEnd: "2027-06-30", confirmedBy: "Priya Shah" }));
    const r = confirmDeliverables(deal.ledger, deal.value.id, lines, s.clock);
    expect(r.ok && r.value).toHaveLength(7);
  });

  it("finds the league sponsor's promise in pasted email text, past the 'Co.'", () => {
    const d = one(DEMO_LEAGUE_TERMS);
    expect(d.channel).toBe("matchday_graphics");
    expect(d.clause.quote).toBe("Every member club will show the Millbrook Hardware Co. logo on all matchday graphics.");
  });
});

describe("common phrasing", () => {
  it("reads counts written as digits, words, or both", () => {
    expect(one("The Club will publish eight Instagram posts.").quantity).toBe(8);
    expect(one("The Club will publish twelve (12) Facebook posts about the Sponsor.").quantity).toBe(12);
    expect(one("We'll do 6 Instagram stories.").unit).toBe("stories");
    expect(one("We'll do 6 Instagram stories.").counts).toEqual(["story"]);
    expect(one("At least 10 dedicated Instagram posts will be published.").quantity).toBe(10);
  });

  it("knows X the platform from x the letter", () => {
    expect(one("The Club will publish 4 posts on X.").channel).toBe("x");
    expect(one("The Club will publish 3 tweets on Twitter.").channel).toBe("x");
    expect(suggestPromises("Posters: 6 x posts printed on A3.")).toEqual([]);
  });

  it("recognises logo, LED, programme, website, newsletter and kit wording", () => {
    expect(one("The sponsor's logo will be on every match-day graphic.").channel).toBe("matchday_graphics");
    const led = one("Sponsor name on the LED board at all home games.");
    expect([led.channel, led.quantity]).toEqual(["led_board", null]);
    expect(led.check).toMatch(/How many home games/);
    expect(one("LED perimeter advertising at ten home league matches.").quantity).toBe(10);
    expect(one("A full-page advert in the matchday programme.").channel).toBe("programme");
    expect(one("Logo and link on the club website.").channel).toBe("website");
    expect(one("Three mentions in the club newsletter.").quantity).toBe(3);
    expect(one("Logo on the front of the first-team shirt.").channel).toBe("kit");
  });

  it("flags a rate so the person checks the total", () => {
    const d = one("The Club will publish 2 Instagram posts per month.");
    expect(d.quantity).toBe(2);
    expect(d.check).toMatch(/per month/);
  });

  it("reads hard-wrapped text files as whole sentences", () => {
    const text = "3.1 The Club will publish\n8 Instagram posts featuring\nthe Sponsor.\n3.2 Something else.";
    const d = one(text);
    expect(d.clause.ref).toBe("3.1");
    expect(d.clause.quote).toBe("The Club will publish\n8 Instagram posts featuring\nthe Sponsor.");
    expect(sentences(text)).toHaveLength(2);
  });

  it("leaves ordinary sentences alone", () => {
    expect(suggestPromises("The Club is a friendly community club. Training is on Tuesdays.")).toEqual([]);
  });
});

describe("highlighting the contract", () => {
  const text = "## 4. Extras\n\n4.1 Players will wear Bramley's aprons at the annual bake-off.\n4.2 The Club will publish 3 Facebook posts.";

  it("uses the exact words selected, trimmed to the text, with the clause they sit in", () => {
    const start = text.indexOf("Players") - 1;
    const end = text.indexOf("bake-off.") + "bake-off.".length + 1;
    const d = draftFromSelection(text, start, end)!;
    expect(d.clause).toEqual({ ref: "4.1", quote: "Players will wear Bramley's aprons at the annual bake-off." });
    expect(d.channel).toBe("other");
    expect(d.check).toMatch(/how many/);
  });

  it("pre-fills what it recognises", () => {
    const start = text.indexOf("The Club will publish 3");
    const d = draftFromSelection(text, start, text.length)!;
    expect([d.channel, d.quantity, d.clause.ref]).toEqual(["facebook", 3, "4.2"]);
  });

  it("ignores a stray click or a word or two", () => {
    expect(draftFromSelection(text, 5, 5)).toBeNull();
    expect(draftFromSelection(text, text.indexOf("aprons"), text.indexOf("aprons") + 6)).toBeNull();
  });
});

describe("clauses and quotes", () => {
  it("finds the clause number in force at any point", () => {
    expect(clauseRefAt(DEMO_CONTRACT, DEMO_CONTRACT.indexOf("sixteen"))).toBe("3.1");
    expect(clauseRefAt(DEMO_CONTRACT, DEMO_CONTRACT.indexOf("£2,400"))).toBe("2.1");
    expect(clauseRefAt(DEMO_CONTRACT, 0)).toBe("");
    expect(clauseRefAt("Clause 7 Kit\nLogo on shirts.", 15)).toBe("7");
  });

  it("maps a loosely copied quote back to the contract's exact words", () => {
    const text = "3.2 The Sponsor’s logo will appear on  all matchday\ngraphics — every one.";
    const loose = "the sponsor's logo will appear on all matchday graphics - every one";
    expect(quoteOccursIn(loose, text)).toBe(true);
    const at = locateQuote(loose, text)!;
    expect(at.exact).toBe("The Sponsor’s logo will appear on  all matchday\ngraphics — every one");
    expect(text.slice(at.start, at.end)).toBe(at.exact);
    expect(locateQuote("logo will appear on some graphics", text)).toBeNull();
    expect(locateQuote("logo", text)).toBeNull(); // too short to prove anything, as in Club Desk
  });

  it("trims a selection to the words inside it", () => {
    expect(trimSpan("  hello  ", 0, 9)).toEqual({ start: 2, end: 7 });
    expect(trimSpan("abc", 3, 0)).toEqual({ start: 0, end: 3 });
  });
});

describe("contract files", () => {
  it("reads text and Markdown, and says plainly what to do with anything else", () => {
    expect(readableContractFile("contract.txt", 2000).ok).toBe(true);
    expect(readableContractFile("Contract.MD", 2000).ok).toBe(true);
    const pdf = readableContractFile("contract.pdf", 2000);
    expect(!pdf.ok && pdf.reason).toMatch(/copy it and paste/);
    const word = readableContractFile("contract.docx", 2000);
    expect(!word.ok && word.reason).toMatch(/plain text/);
    const photo = readableContractFile("scan.jpg", 2000);
    expect(!photo.ok && photo.reason).toMatch(/not photos/);
  });
});
