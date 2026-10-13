# Matchday Studio: handoff

Updated 13 October 2026. Read this, then `CLAUDE.md` (standing rules), then `README.md` (how everything works). Status: a local MVP. Not deployed, no accounts, no real users yet. All code, tests, demo data and docs are in git; nothing in this file depends on chat history.

## 1. Start on a new machine

```bash
git clone https://github.com/akashdas-dasnogood/matchday-studio.git
cd matchday-studio
npm ci                       # exact versions from package-lock.json
npm run dev                  # http://localhost:3000
npm test && npm run typecheck
```

- Built and tested with **Node 24.17 / npm 11.13** on macOS. Next.js 15 needs Node 18.18 or newer.
- **No environment variables are needed** for anything except two optional paths, both in `.env.example`: `ANTHROPIC_API_KEY` (AI copy, promise suggestions and report summary, billed to the key's owner) and `PLAY_CRICKET_*` (a club's own token). Put them in `.env.local`, which git ignores. Neither exists today.
- **To re-record the walkthroughs** you also need Google Chrome and ffmpeg: start the dev server, then `node scripts/record/walkthrough.mjs <fan-demo|example|scratch|football-pack|cricket-pack>`. Videos land in `recordings/` (git-ignored).
- The data lives in the browser (IndexedDB, per origin). A new machine starts empty: use **Load the example season** or the fan-made demo files (section 5).

## 2. What it is now

One app, two areas.

- **Matchday:** one match in, a checked publishing pack out: feed graphic (1080×1350), story (1080×1920), caption, voiceover script, next-game post. Deterministic canvas graphics in two styles (Classic, Scoreline); template copy by default, AI copy only with a key, always fact-checked.
- **Season** (header link): three sections.
  - **Results:** the season's results, read from what the club already has, through one review step.
  - **Sponsors:** what each sponsor was promised, what they got and who checked it.
  - **Pack:** one button for any date range: a ZIP of every unposted result graphic, player-of-the-match and season cards, captions, sponsor tallies and a one-page committee summary.

What is built, by area:

- **Football engine.** Inputs: paste a season, one sentence, or a league secretary's CSV. Result types: win/draw/loss, postponed, abandoned, awarded/walkover, with own goals and penalties. Season memory: record, form, streaks, scorers, assists, clean sheets, and milestones (hat-trick, 10th goal, first for the club). League tables only from complete results, using FA Standard Code rules. Juniors: names and individual stats only with consent; FA U7–U11 results never published.
- **Cricket engine.** Inputs:
  - Play-Cricket (server-side, the club's own token, documented endpoints only, throttled and cached);
  - paste, one sentence ("Won by 5 wickets chasing 187…"), or a scorecard form.

  Totals are written 187/6; 6/187 is flagged "Check this". Result types: won by runs/wickets, tie, draw, no result, abandoned, conceded, DLS. Batting and bowling stats handle not-outs. Milestones: 50, 100, five-for, hat-trick. Graphics in feed and story, Classic and Scoreline, with the same build animation. No cricket league table (bonus points vary by league).
- **Sponsor loop:** contract → content → proof → renewal.
  - Promises are drawn from the contract word for word, and a person confirms each one.
  - Every graphic downloaded is recorded against the promises it counts towards.
  - A pasted live link (never fetched) is proof once a named person checks it.
  - Each sponsor gets a report as of a date (self-contained HTML and Markdown).
  - Deals have tiers (title, powered by, associate, official partner), with placement rules per kind of graphic, plus per-sport suggestions of what else to sell.
- **Spreadsheet import** (Sponsors › Import from spreadsheet, .xlsx or one .csv per sheet). It reads the Sponsors, Deliverables, Posts and Outcomes sheets by their exact names.
  - A post counts toward a promise only if its `deliverables_covered` lists it, and is proven only with `checked_by`.
  - A contract's promises are matched by clause number, never duplicated.
  - Before anything is added, a summary shows rows read, added, matched and skipped, and why.
  - Promises paced "per match" list every match with no post that counts.
- **Fan-made demo (Arsenal 2026/27).** Real results from the paste file, fictional sponsors (Halden Bank, Voltrix EV, Stride Health, Maple & Rye Coffee).
  - The line "Fan-made demo — sponsors and figures are fictional; not affiliated with Arsenal FC" shows under the header and on every export.
  - Links are shown as made up. No crests or club logos anywhere.
  - Files: `tests/fixtures/fan-demo/`.
- **Built-in fictional example** (Load the example season): Riverside Athletic (football, sponsor loop with eight matchdays of posts at every stage) and Riverside CC 1st XI (a full 18-match 2026 cricket season as Play-Cricket-shaped data).

**Verified on 13 October 2026:**
- Typecheck clean; 507 tests passing; production build green.
- Bundle check: a build made with a canary Play-Cricket token, then `npm run check:bundle`, finds no token in anything the browser loads.
- All five walkthroughs recorded with `scripts/record/walkthrough.mjs`; the pack ZIPs pass `unzip -t`.

## 3. Decisions, and why

| Decision | Why |
|---|---|
| Facts first: a review step before anything is written or counted | The risk for volunteers is a wrong score or sponsor, not the design. |
| Graphics are deterministic canvas renderers, guarded by draw-call snapshots | The same facts always give the same pixels; any change to exported pixels fails a test. |
| AI writes prose only, never facts, and its output is checked back against the facts | Invented numbers or names are the failure that matters. Live AI has never been run (section 6). |
| The season is one Zod-validated document in IndexedDB, with a versioned season file and migrations | No server or accounts yet; the file moves a season between devices; ids are prefixed ULIDs, so records can move to a server later. |
| Stages are derived, never typed: promised → made → posted (a live link) → checked (a named person) | Nothing counts as delivered without a checkable link and a name. |
| No scraping. Football results come from paste, sentence or CSV | FA Full-Time has no API and the FA acts against scraping. |
| Play-Cricket: documented endpoints only, the club's own token, server-side, throttled ≥1.1 s, cached, a scorecard re-fetched only when `last_updated` changes, stop on 429 | The ECB doesn't onboard start-ups, reserves the right to limit and revokes irregular use; tokens must never reach the browser. |
| Blanks stay blank and are flagged ("Check this" / "Missing") | Never guess. A DLS margin, a hat-trick or a missing total is never computed. |
| League tables only from complete results; no cricket tables | One club's results can't make a table; cricket bonus points differ per league. |
| A sport is set per team, never per match; sports are adapters (`lib/sport/registry.ts`) | Matchday stays simple; kabaddi (stage 2) is a new adapter. |
| Every generated word comes from a locale catalog (`lib/i18n/en-GB.ts`) | Another language is a new catalog; a pseudo-locale test catches anything that bypasses it. |
| Rights rulebook per sport (`lib/sport/rights`) | Graphics from data only; no broadcast footage; league and governing-body marks only with written permission; a club's marks only when it's the customer; F1 and WWE hard-blocked. |
| Catch-ups say "posted now" on the graphic and in the caption | A graphic made weeks later shouldn't pass as made on the day. |
| Spreadsheet import matches the workbook's exact sheet and column names | A predictable template for clubs; anything that doesn't match is reported, not guessed. |
| read-excel-file for .xlsx (about 15.5 KB gzipped, loaded only when an .xlsx is chosen) | SheetJS's npm build is 7× larger with published advisories; ExcelJS is larger still. |
| A fan-made notice, triggered by a professional club that isn't the customer or by files that say so | A real club's results with fictional sponsors must never look official. |
| Off-season, the Results and Pack screens open on the latest season that has results | Otherwise a cricket club sees an empty "2027" from October to March. |

## 4. The 60-second demo (fan-made demo pack)

Use a fresh browser profile or a private window (the season is per browser), with the dev server running and the three files in `tests/fixtures/fan-demo/` to hand. The recorded version is `node scripts/record/walkthrough.mjs fan-demo`.

| Time | Do | Say |
|---|---|---|
| 0:00 | **Season**: Club "Arsenal", League "Premier League", Team "First Team", then **Start the season**. | "The fan-made line appears straight away and follows every export." |
| 0:06 | **Add results**, paste the text from `arsenal-results-paste.txt`, then **Read the results**. | "Five results, nothing to check, names intact." |
| 0:14 | Confirmed by: your name, then **Confirm 5 results**. Open **Graphic** on Arsenal 3–0 Coventry City. | "Every result is a graphic, built from the data." |
| 0:22 | **Sponsors**, then **Add a deal**: Halden Bank, 1 Aug 2026 to 31 May 2027. Upload `halden-bank-contract-DEMO.txt`, then **Next: what was promised**. | "It finds the three promises in the contract: 2.1, 2.2, 2.3." |
| 0:30 | Tick all three, then **Add 3 promises**. | |
| 0:34 | **← Sponsors**, then **Import from spreadsheet**. Choose `arsenal-demo-2026-27.xlsx`. | "Every row accounted for; Halden is matched to its contract, not duplicated." |
| 0:40 | **Add to the season**. Scroll to **Gaps** and **Links to check**. | "Brighton went out without Halden's logo, so it doesn't count. Sunderland's player-of-the-match card was never posted. Brighton's posts aren't checked yet." |
| 0:50 | Open **Halden Bank**. | "Five due, four posted: one behind, and here's why." |
| 0:55 | **Share the report**, then **Download report**. | "The sponsor gets every post, who checked it, and the gaps." |

Shorter demos:
- **Sponsor loop in 30 s** (`walkthrough.mjs example`): Sponsors › **Load the example season** → **Confirm** one link under Links to check → open **Bramley's Bakery** → **Share the report**.
- **Cricket** (`walkthrough.mjs cricket-pack`): Load the example season → switch the team to Riverside CC 1st XI → Add results › From Play-Cricket › the fictional example data → **Graphic** on any result → **Pack** › **Rebuild the 2026 season**.
- **Matchday alone**: `DEMO.md`.

## 5. Demo data

- **Fan-made demo pack** (`tests/fixtures/fan-demo/`, supplied by the owner):
  - `arsenal-results-paste.txt`: five Premier League results to 19 Sep 2026.
  - `halden-bank-contract-DEMO.txt`: a fictional contract with three promises.
  - `arsenal-demo-2026-27.xlsx`: four fictional sponsors, nine deliverables, 22 posts, four outcomes, with deliberate gaps:
    - Brighton's result graphic posted without Halden's logo;
    - no Sunderland POTM card;
    - the Chelsea POTM caption missing its tag;
    - the Brighton-week posts unchecked.
  - `tests/season/fanDemo.ts` replays the same steps as pure actions.
- **Built-in example**: `lib/demo/season.ts` (`buildDemoSeason` is the sponsor-loop example the older tests pin; `buildExampleSeasons` adds the cricket club and is what the app loads), `lib/demo/football.ts`, `lib/demo/cricket.ts` (seeded, consistent scorecards).
- **Bramley's Bakery contract**: `public/demo/bramleys-bakery-sponsorship-2026-27.txt`.

## 6. Open items

1. **Play-Cricket written consent is pending; no real club token until then.** The general terms forbid commercial use "(including to provide services to any third party)", integration with other software and automated access without written consent. The club's own API agreement wasn't available to read. Get written confirmation (the club's agreement, or the ECB help desk) that we may fetch and use the club's data on its behalf. The connector has only run against the mock server in `tests/season/playCricketMock.ts`. Setup steps for a club are in the README (Play-Cricket section).
2. **Live AI has never run with a real key** (copy, promise suggestions, report summary). Expect a round of prompt and fact-check tuning. Ask before running it: it's billed.
3. **No real volunteer or club has used it.** The five-second goal was judged from control counts and screenshots.
4. **Not deployed; one device per season.** No accounts or sharing; the season file is the only way to move data.
5. **`npm audit`: two advisories in Next.js's bundled postcss.** The fix is a major Next upgrade, so it needs a decision (and never `npm audit fix --force`).
6. **Fonts load from Google at runtime.** Offline, the graphics fall back and look slightly different. Self-hosting would remove that.
7. **Cricket gaps:** no league table, no DLS margin from Play-Cricket, and two-innings (declaration) matches are only modelled, not exercised.
8. **Small UI edges:**
   - Matchday's renderer labels (FULL TIME, WIN) are still in code rather than the catalog.
   - Before any sponsor exists, a fan-made graphic's strip says "GRASSROOTS FOOTBALL".
   - There's no button to clear the fan-made notice short of deleting the season.
9. **The professional-clubs list** (`lib/sport/rights/football.json`) is a hand-kept heuristic for the fan-made notice; extend it as needed.
10. **Kabaddi** is stage 2: a new adapter, rules file and match-schema branch.

## 7. Gotchas

- **The season is per browser origin.** `localhost:3000`, `127.0.0.1:3000` and `[::1]:3000` are three separate seasons. The in-app browser's `localhost:3000` still holds early test data, so demo from a fresh profile or private window.
- **Stop the dev server before `npm run build`.** Both write `.next`. Stop it with Ctrl-C or the tool that started it, never by process name.
- **Next dev warns about cross-origin requests** when opened as `127.0.0.1` or `[::1]` (`allowedDevOrigins`). It still works; it's a warning.
- **Dates matter.** Pack contents (catch-up tags, date ranges, "finished season") depend on today's date, and the demo data is fixed in 2026. Tests pin `today`; the app uses the real date.
- **Snapshots are deliberate.** `tests/**/__snapshots__` hold draw-call traces. Changing a renderer means updating them on purpose, and only when the pixels should change.
- **New ledger fields** must be optional with defaults (still `LEDGER_VERSION` 2). A breaking change needs a migration in `lib/ledger/migrate.ts` and a fixture test (`tests/ledger/fixtures/season-v1.json` shows how).
- **Two example builders.** Older tests assert `buildDemoSeason()` has exactly two sponsors; the app loads `buildExampleSeasons()`.
- **Recordings scroll the content area, not the page.** `scrollIntoView` also scrolls the app frame and hides the header; the recorder's `__into` helper avoids that.
- **Temporary folders get wiped.** The first recordings and research notes lived in a temporary folder and were lost. Keep anything that matters in the repo (`docs/`, `scripts/`) or `recordings/`.
- **The .xlsx reader is a separate lazy chunk.** If it ever shows up in the first-load JS, the dynamic import in `components/sponsors/ImportSheet.tsx` was broken.
- **Instagram story links** (`instagram.com/stories/<account>/<id>/`) count as single posts; highlights and profiles don't.
- **The Play-Cricket throttle test** times when each request is sent, not when it arrives (arrival includes network jitter). The connector's clock has 1 ms resolution, hence the 28 ms tolerance on a 30 ms gap.

## 8. Not in git, and whether it matters

| What | Where | Matters? |
|---|---|---|
| Installed packages, build output, caches | `node_modules/`, `.next/`, `next-env.d.ts`, `tsconfig.tsbuildinfo` | No: `npm ci` and `npm run build` recreate them. |
| Walkthrough videos and pack ZIPs | `recordings/` | No: regenerate with `scripts/record/walkthrough.mjs`. Copy them somewhere if you want these exact files. |
| Secrets | `.env.local` (doesn't exist yet) | Yes, once created: an Anthropic key and club Play-Cricket tokens. Never commit; recreate on each machine from `.env.example`. |
| Play-Cricket cache | `.cache/play-cricket/` (doesn't exist yet) | No: match data only, refetched as needed. |
| Seasons entered in the app | Browser IndexedDB, per origin | Only if real club data is entered: use **Export season file** to move it. Today it's demo data, all reproducible. |
| Chat history and Claude memory | `~/.claude/projects/…` | No: this file, `CLAUDE.md` and `docs/RESEARCH.md` replace it. |

## 9. Where to look

- `app/page.tsx` (Matchday and the area switch); `app/api/` (generate, status, contract, summary, play-cricket).
- `components/season/`: Results, Add results (including the cricket sources), Review, Pack, previews.
- `components/sponsors/`: Sponsors home, deal, promises, import, report.
- `lib/sport/`: adapters for football and cricket, calendar, sponsorship tiers, the rights rulebook.
- `lib/season/`: drafts, the review step, the pack planner, the summary, the ZIP writer.
- `lib/ledger/`: schema, actions, derived stages, storage, migrations, links.
- `lib/sponsors/`: report, gaps and pacing, spreadsheet import, work lists.
- `lib/graphics/`: renderers (result, story, scoreline, cards, cricket); `lib/i18n/` (the catalog).
- `lib/server/playCricket.ts` (server-only token handling); `lib/sport/cricket/connector.ts` (throttle and cache).
- `tests/`: everything asserted, including fixtures and the Play-Cricket mock.
- `scripts/check-client-bundle.mjs` (token check); `scripts/record/` (walkthrough recorder).
- `docs/RESEARCH.md`: the rules, providers and terms behind the decisions, with sources.
- `DESIGN.md` (visual system), `PLAN.md` (the sponsor-loop plan), `DEMO.md` (Matchday-only demo).

## 10. History

| Date | What |
|---|---|
| 9–23 Sep 2026 | Matchday MVP: build, repair, the "Floodlit" redesign, simplification; describe-your-match reader. `550da47` is the pre-simplification snapshot. |
| 26 Sep | Motion pass (eight moments, demo mode). Sponsor loop, steps 1–6 (`53bbd1a`…`5dba1e8`). Season engine: football (`00f7f71`), cricket and Play-Cricket (`79a15cb`). |
| 28 Sep | Fan-made demo: reader fixes, spreadsheet import, pacing and gaps, fan-made notice (`e68dd12`…`08e06e7`). |
| 13 Oct | Portability: this handoff, `CLAUDE.md`, `docs/RESEARCH.md`, the walkthrough recorder in the repo, the off-season fix, a steadier throttle test. |
