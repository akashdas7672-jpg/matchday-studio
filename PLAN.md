# Plan: contract → content → proof → renewal

Matchday Studio already makes the club's posts. This turns it into one loop that keeps a season-long, checkable record of what each sponsor was promised and what they actually got. The posts are the sensor: every download is logged, every live link is recorded, and a named person confirms it.

## The rule everything hangs on
Status is derived, never typed, and nothing counts as delivered without a checkable link.

| Stage | Means | Needs |
|---|---|---|
| Promised | A line in a confirmed deal | A person confirmed it against the contract text |
| Planned | A post was made for it | A download that shows the sponsor |
| Posted | It went live | A live link, format-checked for its platform (never fetched) |
| Proven | Someone checked the link | A named reviewer confirmed it |

Per promise, the as-of result (Met, Partial, Missing evidence, Not yet due) comes from Sponsor Proof's calculation: exact sums, due dates versus an as-of date, only Proven items count.

## Ported code (copied, not linked; source repos untouched)
- **Sponsor Proof → `lib/proof/`**: dates (as-of rules), decimal (exact sums), calc (status calculation and evidence assessment), review (confirm/reject), report (Markdown and print-first HTML), narrative (claim-checked summary). Its tests come with it, on the same fictional sample.
- **Club Desk → `lib/contract/`**: chunking, verbatim-quote validation, injection scan, with their tests.
- Their UI is not ported; screens are rebuilt in the Floodlit system with the motion tokens.

## Steps (one commit each)
1. **Data model, `lib/ledger/`.** Organisation (league → club → team via parent id), Sponsor, Deal (a club or a whole league; term; optional value; optional contract; one optional measured result), Deliverable (what, channel, quantity or "every", period, clause reference and verbatim quote, which asset types count), Asset (every graphic or caption made: id, content hash, style, sponsors shown), Placement (asset × deliverable), Evidence (live link, posted-at, optional session-only photo, reviewer, reviewed-at). Prefixed, time-sortable ids so records can move to a server unchanged. Zod schemas. Derived statuses with tests for "no link, no delivery".
2. **Persistence.** IndexedDB (no library) holds the season; photos stay in memory only. "Export season file" and "Import season file" (versioned JSON, Zod-validated, migrations hook) and "Delete all data on this device".
3. **Contract → promises.** Paste or upload .txt/.md. Without a key: highlight contract text to make a promise, plus deterministic suggestions for common phrasing, each carrying its verbatim clause. With `ANTHROPIC_API_KEY`: the model proposes promises; any whose quote isn't found verbatim in the contract is rejected (Club Desk validator); the contract is scanned for injected instructions and treated as data. A person confirms every line. PDF: skipped unless a small, reputable text-layer library exists (pdf.js is ~2 MB, so not now).
4. **Sponsors in every asset.** Primary plus partners, optional logo, picked automatically from active deals that cover the asset type and match date. Every download writes an Asset and its Placements. One text sponsor and no logo renders exactly as today (existing trace snapshots must pass); new sponsor layouts get new snapshots.
5. **Proof capture.** After a download, one quiet prompt: "Posted it? Paste the link". Also a "Waiting for links" list under Sponsors. Per-platform link checks, deterministic, never fetched. Confirming is one tap by a named reviewer; rejecting sends it back.
6. **Sponsor report and renewal pack.** Per sponsor, read-only, as of a date: promised vs got vs proven per promise, with links, plus one optional measured result per deal (entered by hand). Export as a self-contained HTML file and as Markdown, methodology in the footer. Optional AI summary, claim-checked (every figure must cite an id that exists).

## Screens
- Two areas: **Matchday** (as now) and **Sponsors**. Matchday gains only the "Posted it?" prompt.
- One header link switches areas. It is one extra control on every Matchday screen; the two-area brief needs it. Flagged in the report.
- Sponsors: **Add a deal → Confirm what was promised → Watch it fill → Share the report**. One primary action per screen. Plain English: the words ledger, placement and evidence never appear in the UI ("promise", "post", "link", "checked").

## Demo data
The fictional Riverside Athletic example gains a fictional league (Riverside & District League, teams under the club), two fictional sponsors (Bramley's Bakery, club deal with a fictional contract .txt of 7 promises; Millbrook Hardware Co., league-wide deal), and the first eight matchdays of 2026/27 (pre-season plus August) with posts at every stage, so the deal is part-delivered. The Matchday example (5 Sep 2026 v Harbourside Rovers) is the next match, so the loop continues from there. Everything is labelled fictional.

## Not now, designed for
Hosted sponsor links, accounts, a brand's view across many clubs, auto-posting. Ids, the org tree and the season file format are server-ready.

## Never
Post to any platform, fetch or scrape links, call the Anthropic API without a key, use any paid service, or add heavy libraries without saying why.

## Done means
All existing and ported tests green, plus new tests for derived statuses and "no link, no delivery"; typecheck and build; control counts on existing screens unchanged except the prompt (and the area link, flagged); Sponsors screenshots at 375 and 1440; a recorded run of the full loop on demo data; pushed.

## Outcome (26 Sep 2026)
All six steps shipped as planned, one commit each.
- **Area link:** it adds 1 control to every Matchday screen, as flagged above.
- **The "Posted it?" prompt:** it adds 1 control, only after a download that counts for a sponsor.
- **Report:** it uses Sponsor Proof's calculation, and its claim-checker for the AI summary. The recap template (`lib/proof/report.ts`) is ported and tested but isn't the export, because:
  - it says "commitments" and "evidence";
  - it loads Google Fonts, and the brief asked for plain English and a self-contained file.
  - `lib/sponsors/report.ts` renders the same figures in plain words instead.
- **"Half a season":** read as a part-delivered deal, because the example match (5 Sep 2026) had to fall inside the deal's term for the loop to continue. The example has eight matchdays (July–August), with every promise part-way.
- **Not built:** PDF reading, as planned. The AI paths are tested only with a stubbed model: no key was available, and none was used.
