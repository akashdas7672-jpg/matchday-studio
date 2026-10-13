# Matchday Studio

A local Next.js app that turns a **checked match brief** into an **editable publishing pack** for a grassroots football club's volunteer social lead.

**Workflow:** describe the match in a sentence (or fill in the details) → the images update as you type → check the facts → write the post → edit → download.

The screen shows one next step at a time (Make my post → Next: write the post → Write the post → Download). See [DESIGN.md](DESIGN.md) for the visual system.

**Season** (the second area, header link) holds each team's results, season stats and milestones, its sponsors (**contract → content → proof → renewal**), and **the pack**: a ZIP of every result graphic the club never posted, player of the match and season cards, captions, what sponsors received, and a one-page summary for the committee. See [Season](#season-results-stats-and-the-pack) and [Sponsors](#sponsors-contract--content--proof--renewal) below.

**Outputs**

| # | Output | How it is made |
|---|--------|----------------|
| 1 | 1080 × 1350 result graphic (PNG) | Deterministic canvas layout, drawn locally |
| 2 | 1080 × 1920 story graphic (PNG) | Deterministic canvas layout, drawn locally |
| 3 | Match recap caption | Template (Sample mode) or Claude (Live mode) |
| 4 | ~30-second voiceover script | Template or Claude |
| 5 | Next-fixture call to action | Template or Claude |

AI is used for **copy only**. Scores, dates, names and sponsor spelling are tied to the validated inputs and checked after generation.

**New here, or on a new machine?** Start with [HANDOFF.md](HANDOFF.md) (state, decisions, the demo script, open items, gotchas) and [CLAUDE.md](CLAUDE.md) (standing rules). Sources for the rules the app follows are in [docs/RESEARCH.md](docs/RESEARCH.md).

---

## Run it

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. Without an API key the app runs in **Sample mode** (deterministic templates, no AI, no cost).

Other commands:

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run build       # production build (stop the dev server first: both use .next)
npm start           # serve the production build
node scripts/record/walkthrough.mjs fan-demo   # record a walkthrough (needs the dev server, Chrome, ffmpeg)
```

## Enable Live AI

1. Copy `.env.example` to `.env.local`.
2. Set `ANTHROPIC_API_KEY` to a key from the [Anthropic Console](https://console.anthropic.com/).
3. Optionally set `ANTHROPIC_MODEL` (defaults to `claude-opus-5`).
4. Restart `npm run dev`. The header badge changes to “Live AI available”.

**Billing:** Live mode calls the Anthropic API with *your* key. Usage is billed to your Anthropic Console account. This is **separate from Claude Code, Claude Pro/Max or any Claude.ai subscription**, which do not cover application API calls.

The key is read on the server only ([lib/anthropic.ts](lib/anthropic.ts)). It is never sent to the browser, never logged, and `.env.local` is git-ignored.

## Interface

- **Start screen**: a headline, a short **Your club** field and a large **What happened?** box, one primary button (**Make my post**) and two links (**Fill in the details myself**, **See an example**). The details form stays hidden until you start.
- **Make my post** runs a deterministic reader ([lib/describe.ts](lib/describe.ts), no AI, works without a key) over the description and lands on the graphic with the form open beside it. A line says how many details were filled in; blank required fields are highlighted "Needed" and anything the reader had to interpret (relative dates like "Saturday", inferred years, names re-cased from lowercase, sponsor spelling, a score with no result word) is highlighted "Check this". A highlight clears when that field is edited. The reader only fills the form: Check the facts still runs before anything is written.
- **Top bar**: wordmark and a scoreboard for the current match, a small "Fictional example" tag when relevant, **Start over** (confirmed in place: "Clear everything? Clear / Keep"), and the single primary action for the current step.
- **Tabs**: Feed post · Story · Caption & script, plus **Style** (switches both graphics between Scoreline and Classic) and, on desktop, **Actual size** to inspect the image at 100%; phones always fit. Clicking part of an image opens and focuses the matching field (mouse shortcut; the form is the keyboard route).
- **The build**: after Make my post the graphic builds in over 600ms (score, then scorers, then next game). Reduced motion shows it complete.
- **Match details** panel: four groups (Result, What happened, Next game, Sponsor/colours/photo). One group is open at a time; the others show a one-line summary. A group with a problem shows "N to fix"; one with highlights from Make my post shows "N to check".
- **Caption & script tab**: first *Check the facts* (a table of exactly what the post will be written from, with any problem shown in the row it concerns, a "These facts are correct" tick, and **Write the post**), then the editor.
- **Editor**: caption, voiceover script (with "about N seconds read aloud"), next game post. Warnings appear only when the current text has a problem. "Edited by you", **Undo my edits** and **Show the original version** appear only after you edit.
- **Download** dialog: feed image, story image, text file, copy text. A status line appears only while images are getting ready or fonts failed. Each download stamps a "Downloaded at" check on its row, and a toast confirms it.
- **Phones** (< 900px): the graphic fills the screen; a sticky bottom bar holds **Edit details** and the one primary button; the form is a bottom sheet (handle, backdrop, Escape or Done to close, 48px targets); Start over sits at the bottom of the form.
- Deep links for recordings: `/?example=1` loads the fictional match; `&view=story` or `&view=copy` opens that tab.
- **Demo mode** for recording the demo video: `/?demo=1` waits for the floodlights, types "Riverside Athletic" and "We drew 2–2 with Oakfield. Sam and Priya scored. Next game Saturday at home vs Hillside." at a human pace (seeded, so every take has the same timing), then presses Make my post. Any real key or tap stops it; with reduced motion the fields fill at once. The build finishes about 13 seconds after load.

App colours come from the "Floodlit" palette in [DESIGN.md](DESIGN.md): a night-time pitch for the workspace, paper for the facts and the text, one volt accent. Image colours are the club's own and are never recoloured to match the app.

### Third-party UI libraries considered

| Library | Licence | React 19 / Next 15 | Decision |
|---|---|---|---|
| shadcn/ui | MIT | Yes | **Adopted the primitive layer only.** shadcn components are Tailwind-styled wrappers over Radix; we don't use Tailwind, so we use the Radix primitives directly with our own CSS: Tabs (output strip: roving focus, arrow keys), ToggleGroup (zoom), Dialog (export tray: focus trap, Escape, scroll lock, aria wiring), FocusScope (mobile inspector focus trap). No template markup or styling copied. |
| Motion (motiondivision/motion) | MIT | Yes | **Not used.** Tried for transitions and removed; returned briefly as a Rare UI dependency; removed again in the 2026-09-23 simplification pass. |
| React Bits | MIT + Commons Clause | Copy-paste, React 19 OK | **Not adopted.** Its catalogue is animated text, backgrounds and 3D effects, which conflicts with the brief (no glow, gradients or decorative motion). The Commons Clause forbids reselling the components themselves; fine for an app, but there was nothing that improved this design. |

| Rare UI (swamimalode07/rare-ui) | MIT | shadcn registry, needs Tailwind + Motion | **Removed on 2026-09-23.** Two components (`delete-button`, `animated-counter`) were adopted on 2026-09-20, then removed in the simplification pass as decorative motion: Start over is now a plain in-place confirmation and scores are plain text. Tailwind, Motion, `clsx` and `tailwind-merge` went with them. |
| taste-skill (leonxlnx/taste-skill) | MIT | n/a (agent skill, markdown only) | **Installed** to [.claude/skills](.claude/skills) (`taste-skill`, `redesign-skill`) and its redesign audit applied. Its `skill.sh` installer was not run. Advice that contradicts the design brief (glassmorphism, grain overlays, parallax, mandatory dark mode) was deliberately not followed. |

If you ever re-add a shadcn-registry component: the CLI corrupted SVG attribute strings in one Rare UI file and rewrote `lib/utils.ts` to a new `cn` package. Diff what it writes against the registry JSON before trusting it.

### Simplification pass (2026-09-23)

Goal: a first-time user knows what to do within five seconds. No logic, validation, check or test was removed; things were relocated or hidden until needed.

| Screen | Controls before | Controls after | Primary buttons |
|---|---|---|---|
| Start, 1440px | 30 | 3 | 2 → 1 |
| Main (example loaded), 1440px | 28 | 19 | 1 → 1 |
| Check the facts, 1440px | 30 | 20 | 2 → 1 |
| Start, 375px | 11 | 3 | 2 → 1 |
| Main, 375px | 9 | 7 | 1 → 1 |

Counts are visible buttons, links, fields and tabs, including the skip link and form fields below the fold, excluding the six invisible click areas on the image. Measured with the same headless-Chrome script before and after.

## Describe your match: what the reader extracts

Only what is clearly stated: result (won / drew / lost / beat / lost to / got battered), score (`2-2`, `2–2`, `2 all`, `two-one`, `3 nil`, `goalless`), opponent, scorers (`X and Y scored`, `X scored twice`, `goals from X (2) and Y`, own goals), home or away, match date, next opponent, next date and kick-off, sponsor. Scores are read from the club's point of view (`we lost 1-3` and `we lost 3-1` are both club 1, opponent 3). Scorers go into Moment 1 as `Scorers: Sam (2), Priya.` A scorer is listed only when nothing says they play for someone else: `Oakfield's Jones`, `their striker Jones`, `Jones scored for Oakfield` and players of any other named team are left out (`Riverside's Sam`, `our striker Sam` and `Sam scored for us` are kept). The brief has no ground name in a sentence, so Ground and the other two moments are always left for the volunteer.

Anything unclear stays blank: a draw with unequal scores, two different opponents, a run-on sentence where a scorer and the opponent can't be told apart, "next week", a weekday that disagrees with a date, "Sam scored an own goal". [tests/describe.test.ts](tests/describe.test.ts) states, for each phrasing, what must be read and what must stay blank.

## Labels

| Label | Meaning |
|-------|---------|
| **Fictional example** (small tag in the top bar; burned into the images) | Loaded from the built-in Riverside Athletic example. Every club, person, sponsor and result in it is invented. |
| **Written from templates** | Text came from [lib/templates.ts](lib/templates.ts). No AI was called. |
| **Written by AI (model)** | Text came from the Anthropic API and passed the same length and fact checks. The checks do not prove the text is true. |
| **Edited by you** | You changed the text after it was written. |

AI never silently falls back to templates. If the call fails, or the text fails the checks, you see a plain-English error and can try again.

## What happens in Live mode

Before you press Generate, the review step lists exactly what is sent:

- club name, opponent, home/away, score
- match date, venue
- the three notes, verbatim
- next fixture details
- approved sponsor name and wording, if supplied

Never sent: the photo, club colours, anything you type after generation.

The server ([app/api/generate/route.ts](app/api/generate/route.ts)):

1. Validates the brief with Zod ([lib/schemas.ts](lib/schemas.ts)).
2. Re-runs the contradiction checks ([lib/checks.ts](lib/checks.ts)).
3. Calls Claude with a structured-output schema so the reply is always `{ caption, voiceover, cta }`.
4. Runs the **consistency guard** ([lib/factGuard.ts](lib/factGuard.ts)): rejects any number not present in the brief, any quotation, statistics vocabulary (attendance, possession, man of the match…), a missing or reversed scoreline, a misspelt or unapproved sponsor, or an altered club/opponent name.
5. Returns the copy, or a specific error code and message.

The browser validates the result against the same `PackCopySchema` and runs the guard again before showing it. Sample-mode output goes through exactly the same schema and guard. The guard is heuristic: it cannot detect a false claim written only with words and numbers that appear in the brief.

### Checks while editing

Nothing is shown while the text is fine. Editing in a number, a quotation or a statistics word that isn't in the match details shows "Check these before posting" with the specific problems; **Undo my edits** restores the checked version. The downloaded text file records whether it was edited and what the checks found.

## Season: results, stats and the pack

The Season area has three sections: **Results**, **Sponsors** and **Pack**. Each team plays one sport, set when the team is added (a club can have a football side and a cricket XI); nothing asks for a sport per match, and the Matchday screens are unchanged apart from the header link now saying "Season".

**Football results in** (never fetched or scraped: England has no official grassroots results feed, FA Full-Time has no API and its terms forbid scraping):
- **Paste your season so far**: one result per line, as copied from the club's own results page, a spreadsheet or WhatsApp ("Sat 8 Aug: Riverside Athletic 2-0 Westmoor Wanderers (Okafor, Elsworth pen)", "Castleview 2 Riverside Athletic 1", "12 Sep Oakfield Town v Riverside Athletic - postponed", "[19/09/2026, 17:12] Sam: FT Riverside 3-3 Kingsbridge! Goals Okafor 2 (1 pen), Lee"). Headings are skipped; anything else unreadable is listed, never guessed.
- **One result**: the Matchday one-sentence reader (unchanged), plus postponed/abandoned/walkover and penalties/assists.
- **A league secretary's CSV** ([template](lib/sport/football/csv.ts), downloadable in the app): every club's results at once. Only with someone confirming "this file has every result in the competition" can a league table be worked out.

**Cricket results in**:
- **From Play-Cricket**: the club's own results and scorecards through the documented Play-Cricket API, fetched server-side with the club's own token (see below).
- **Paste your season so far**: "25/04/2026 Riverside CC 212/7 (45 ov) v Harbourside CC 189 (43.1 ov), won by 23 runs", "2 May: Won by 4 wickets at Eastfield CC. They were all out for 156, we made 157/6", "23 May: washed out v Millford CC".
- **One result**: "Won by 5 wickets chasing 187. Sam 64 not out, Priya 3-22". Totals use the UK/India notation, runs/wickets (187/6); the Australian 6/187 is read the UK way and flagged "Check this". A total that isn't given stays blank (never worked out from the margin), wickets from "by N wickets" are flagged, and totals that disagree with a runs margin are flagged, not corrected.
- **Type in a scorecard**: date, opponent, result, both totals with overs, our batting (runs, balls, 4s, 6s, not out) and bowling (O-M-R-W). The margin is worked out from the totals, so it can't disagree with them.

Everything goes through the same **review step**, behind one adapter interface per sport ([lib/sport/adapter.ts](lib/sport/adapter.ts)): each result as read, what the reader was unsure of ("Check this") or couldn't find ("Missing"), and a named person confirming. Missing things must be fixed or left out. Results already in the season are shown and skipped. For cricket, the reviewer can also mark a hat-trick (scorecards, including Play-Cricket's, don't record one).

**Football result types**: played (win/draw/loss), abandoned (a score at the time is kept for the record but counts for nothing), postponed, awarded/walkover. Scorers with own goals (credited to the team, never a player) and penalties; assists if given.

**Cricket result types** (MCC Laws, Law 16, plus how leagues record the rest): won by runs, won by wickets, tie, draw, no result (started, not finished), abandoned (no ball bowled, e.g. a washout), conceded, and DLS (a win, tie or no result reached with DLS; the margin is kept if known, never computed). Innings totals as runs/wickets/overs; batting runs, balls, 4s, 6s and not out; bowling O-M-R-W. Default league points are the Kent Cricket League 2026 playing conditions (win 18, tie 10, abandoned 9, incomplete 6, conceded 18/0), set per competition.

**Season memory** (deterministic, from confirmed results only): W/D/L, goals for and against, clean sheets, form (last five), streaks (longest unbeaten, longest winning, current), top scorers, assists, and milestones: hat-tricks, 10th/20th/… goal of the season, and first goal for the club (only when the club ticks "new this season"; the results alone can't know). **League tables** only from complete results (never one club's partial data), with the FA Standard Code of Rules: 3/1/0 points (Rule 22(A)), ties broken by goal difference, goals scored, then wins (anything still level is marked for the league), and walkovers giving points "without the awarding of goals" (Rule 20(E)). Youth competitions use no goal difference.

**Cricket season memory**: won/lost/tied/drawn/no result/abandoned (DLS and conceded counted too), form, streaks (a washout or no result neither extends nor breaks a run; a tie or draw keeps a side unbeaten), runs, batting average (runs ÷ dismissals, so not-outs are handled; a batter never out has no average), strike rate (only over innings with balls recorded), highest score, 4s and 6s; wickets, overs (in balls, six to an over), bowling average, economy (per six-ball over, only over spells with overs and runs), best figures; leaders (top run-scorer, top wicket-taker) and milestones: 50, 100, five-for and hat-trick. No cricket league table is computed: league tables add bonus points the results don't carry, so the league's own table is the one to use.

**The pack** (one button, any date range): "Catch up this season so far" for a season in progress, "Rebuild a finished season" for one that's over (its window has ended, or it's the window's last month and the last result is a fortnight old), and a weekly pack for the last seven days on the team's chosen day (Monday by default; football runs August–May, UK cricket April–September). The ZIP holds `results/` (every result graphic not already posted, feed and story, Scoreline or Classic), `players/` (player of the match cards, `stats.csv`), `season/` (season in numbers, top scorer or top run-scorer and top wicket-taker, milestones), `sponsors/` (each sponsor's report and a list of pack graphics carrying them), `captions.csv`, a one-page `summary.html` for the committee (record, leaders, milestones, per sponsor what they received or would have received, results, a league table only if complete) and `README.txt`. A result more than a week old is a catch-up: "SEASON CATCH-UP · POSTED NOW" on the graphic, "posted now" in the captions. Pack graphics are recorded against the sponsor promises they carry, like any download.

**Sponsorship tiers**: title, "powered by", associate and official partner, each with a placement per kind of graphic ([lib/sport/sponsorship.ts](lib/sport/sponsorship.ts)), chosen on the deal's screen, which also suggests what else clubs of that sport sell. Football: pitchside boards, shirt sleeve, player-of-the-match sponsor. Cricket: boundary boards, sight screens, match-ball sponsor (thanked in the caption of each home match).

**Cricket graphics**: Result in feed (1080×1350) and story (1080×1920), Classic and Scoreline: the result word, the margin (and DLS), each innings' total and overs in batting order, and our best performances (a player who batted and bowled well is one line, "31* · 4-18"). Same rules as football: deterministic, every number from the scorecard (tested), draw-call snapshots, and the same build animation (word, then totals, then performers), which plays in the result preview under Season › Results › Graphic. A washout or conceded match is a caption only. Player of the match and the season cards are shared by both sports.

**Rules the engine obeys** ([lib/sport/rights](lib/sport/rights)): graphics from data only (a test draws every pack graphic and checks each number on it traces to a confirmed result); no broadcast footage; league and governing-body marks only with written permission; a club's own marks only when it's the customer; Formula 1 marks (including "Grand Prix") and WWE names and marks hard-blocked from every template, graphic, caption and pack. **Junior teams**: no player names, photos or individual stats until the club confirms consent; for FA U7–U11 no results, scores or tables are published at all (FA Youth Standard Code of Rules, Rule 21(D)).

**Words**: every caption, graphic label, milestone and summary line comes from a locale catalog ([lib/i18n](lib/i18n)), en-GB only for now; a test renders everything with a pseudo-locale to prove nothing bypasses it. (The original Matchday renderers' labels, like FULL TIME, are still in code.)

**Example**: "Load the example season" (Season › Results, empty device) adds two fictional clubs. Riverside Athletic's 2026/27 football league season so far: six matches, one postponed, one with an own goal, a hat-trick and a first goal for the club, pasted through the real reader and confirmed. Riverside CC 1st XI's full 2026 cricket season: 18 Saturdays, ten wins (one on DLS), five defeats, a tie, a washout and a no result, with a century, a five-for and a hat-trick added at review, generated as Play-Cricket-shaped data ([lib/demo/cricket.ts](lib/demo/cricket.ts)) and read through the real Play-Cricket mapper and review step, with a title sponsor and a match-ball sponsor. Switch between the teams at the top of Season.

### Play-Cricket

The ECB doesn't onboard start-ups; each club gives us its own token. **How a club gets one**: the club's main admin or a committee member asks the Play-Cricket help desk (https://play-cricket.ecb.co.uk/hc/en-us/requests/new) for API access, signs the agreement on the club's behalf and authorises access; the ECB then issues an API key. The site ID is in the footer of the club's Play-Cricket site.

**Where tokens go**: the server's `.env.local`, one block per pilot club (see [.env.example](.env.example)): `PLAY_CRICKET_CLUBS=riverside`, `PLAY_CRICKET_RIVERSIDE_SITE_ID`, `PLAY_CRICKET_RIVERSIDE_TOKEN`, `PLAY_CRICKET_RIVERSIDE_NAME`. Tokens are read only by [lib/server/playCricket.ts](lib/server/playCricket.ts) (`server-only`), never sent to the browser, never logged (URLs are redacted), never cached, never in errors. `npm run check:bundle -- <token>` after a build made with a canary token proves the token isn't in anything the browser loads.

**Endpoints used, checked against the official API documentation** (Play-Cricket help centre, "API – Experienced Developers Only", https://play-cricket.ecb.co.uk/hc/en-us/sections/360000978518):
- `GET /api/v2/sites/{site_id}/teams.json?api_token=` → `teams[]` (id, team_name, nickname): to choose the team.
- `GET /api/v2/result_summary.json?api_token=&site_id=&season=&team_id=` (site_id and season required) → `result_summary[]`: result, result_description, result_applied_to, innings (team_batting_id, runs, wickets, overs, declared, revised_target_runs/overs), last_updated (dd/mm/yyyy).
- `GET /api/v2/match_detail.json?api_token=&match_id=` → `match_details[]`: innings with `bat[]` (batsman_name, how_out, "no" = not out, runs, fours, sixes, balls) and `bowl[]` (bowler_name, overs, maidens, runs, wickets), no_of_players.

Also verified but not used: matches.json, players, league_table.json, competition_teams.json, competitions.json, clubs.json. Not verified (no documentation found): deleted_matches.

**Polite by design**, as the documentation asks (no fixed rate limit, but the ECB reserves the right to limit and revokes access for irregular patterns; fetch after play and cache): one request at a time at least 1.1 s apart; a season's result summary reused for six hours unless "Ask Play-Cricket again"; a scorecard fetched only when that match's `last_updated` changed (the documented pattern), from a local cache in `.cache/play-cricket` (git-ignored; match data only); a 429 stops the run. Values arrive as strings and blanks as ""; a blank stays blank and is flagged. Play-Cricket gives no DLS margin and records no hat-tricks, so neither is worked out. A mock Play-Cricket server ([tests/season/playCricketMock.ts](tests/season/playCricketMock.ts)) checks all of this in the tests.

**Terms to settle before using a real club's token**: Play-Cricket's general terms (https://www.play-cricket.com/terms_and_conditions) forbid commercial use "including to provide services to any third party", combining its content with other software, and access "using automated means", without the ECB's written consent. The API agreement a club signs is separate and wasn't available to read. Before a paid pilot, the club's agreement (or the ECB help desk, in writing) should confirm that we may fetch and use the club's data on its behalf.

## Sponsors: contract → content → proof → renewal

Two areas share one page: **Matchday** (unchanged, plus one prompt) and **Sponsors**. Switching keeps the match you're working on.

1. **Add a deal.** Sponsor, your club or the whole league, term, optional value, and the contract: paste it, or upload `.txt`/`.md`. PDFs and Word files are refused with a "copy and paste the text" instruction: no PDF library (pdf.js is about 2 MB) and never OCR. No written contract? Paste the email where it was agreed.
2. **Confirm what was promised.** The contract sits on paper beside suggested lines.
   - Suggestions come from common phrasing, without AI: "sixteen (16) Instagram posts", "4 posts on X", "logo on all matchday graphics", "LED board at 12 home games", programme, website, newsletter, kit.
   - Select any other words in the contract to add them, or type or paste them.
   - Every line quotes its clause word for word, and a person ticks each one and gives their name.
   - With `ANTHROPIC_API_KEY`, **Suggest with AI** also appears. Any proposal whose quote isn't in the contract is rejected (Club Desk's validator). The contract is scanned for instruction-like text and sent as data.
3. **Watch it fill.**
   - Every download from Matchday is recorded (SHA-256 of the file) against the promises it counts towards: the sponsors shown on it, their active deals, that kind of post.
   - Graphics add partner sponsors and optional logos from the deals automatically. A graphic with one text sponsor and no logo draws exactly as before.
   - After a download that counts, the download panel asks **"Posted it? Paste the link"**. The link is checked by its shape for its platform and never visited.
   - Under Sponsors, **Links to check** takes one tap to confirm (as a named person) or turn down, with Undo. **Waiting for links** lists what's made but not live.
   - Things the app doesn't make (LED board, programme) are logged by hand on the deal.
4. **Share the report.** One sponsor, read-only, figures as of a date:
   - promised, made, posted and checked per promise, every post with its link and who checked it, and one measured result per deal (entered by hand with its source);
   - renewal questions, and a methodology footer;
   - downloads as a self-contained HTML file (no scripts or remote loads; prints to PDF) and as Markdown.
   - With a key, an AI summary is available but only used if every sentence with a figure cites a row (Sponsor Proof's claim-checker).

**Import from spreadsheet** (Sponsors › Import from spreadsheet): the club's own workbook (.xlsx), or one .csv per sheet, read in the browser and never uploaded. Sheets and columns match the template exactly (a trailing note in brackets, like `post_url (fictional)`, may be left off):
- **Sponsors**: sponsor_id, sponsor, category, tier (title, powered by, associate, official partner), what they get (headline), term_start, term_end, season_fee_gbp, contact. Words in quotes in the headline become the wording on graphics; category and contact aren't kept.
- **Deliverables**: deliverable_id, sponsor_id, promise, channel, asset_type, season_target, pace (per match, per home match, per month, per season), clause_ref. A sponsor whose deal came from a contract keeps the contract's promises: a row is matched to the confirmed promise by its clause number (`Sch. 1, cl. 2.1` → 2.1), never added beside it.
- **Posts**: post_id, posted_on, match_no, asset_type, channel, post_url, sponsors_shown, deliverables_covered, posted_by, checked_by, checked_on, notes. Posts are evidence: a post counts toward a promise only if that promise is listed in deliverables_covered, and counts as proven only if it has checked_by. Without it, it waits under Links to check. Links pass the same platform check as any other (Instagram story links are single posts). A Results sheet, if present, only dates posts by match_no.
- **Outcomes**: sponsor_id, metric, code_or_link, value, as_of, source: one measured result per deal.

Before anything is added, the import shows every sheet's rows read, added, matched and skipped, with each skipped row and why, plus columns it didn't use. Importing the same workbook twice adds nothing twice. The .xlsx reader is [read-excel-file](https://www.npmjs.com/package/read-excel-file) 9.3.10 (MIT, read-only; its browser build bundles only fflate for unzipping): about 50 KB minified, 15.5 KB gzipped, loaded only when an .xlsx file is chosen. SheetJS was ruled out: its npm release is stuck at 0.18.5 with published advisories, and bundles to about 340 KB minified (113 KB gzipped), seven times the size; ExcelJS is larger still and also writes files, which isn't needed.

**Pacing and gaps**: a promise with a pace shows what's due so far (a match played, a month finished) against what's posted and checked. For promises made per match, each match with no post that counts is listed, with the club's note for any post for that match that doesn't count ("P-019 (result graphic) was posted but doesn't count toward this: Logo missing from the graphic"). The Sponsors screen lists every gap; the report shows them per promise and raises them for the renewal conversation.

**Fan-made demos**: when a professional club's results are used without it as the customer (the rights rulebook lists the clubs), or a contract or workbook says it's fan-made, the season carries the line "Fan-made demo — sponsors and figures are fictional; not affiliated with …". It shows under the app's header and on every export: every graphic (above the strip), every caption, the pack's README, summary and CSVs, the sponsor report (HTML and Markdown) and the Matchday caption file. Its links are shown as made up, never clickable. No crests or club logos: there's nowhere in the season to hold one. The demo pack supplied for this (fictional sponsors, the paste file, Halden Bank's contract and the workbook) is in [tests/fixtures/fan-demo](tests/fixtures/fan-demo).

**The rule:** stages are derived, never typed. Promised → Made → Posted (a live link) → Checked (a named person confirmed it). Nothing counts as delivered without a checkable link.

**Where the data lives:** the season (deals, promises, what was made, links, checks, logos) is kept in this browser's IndexedDB and survives a reload. **Export season file / Import season file** move it between devices as versioned, Zod-validated JSON. **Delete all data on this device** wipes it. Photos are never stored. Ids are prefixed ULIDs so the same records can move to a server later.

**Example season:** **Load the example season** (Sponsors, empty device) loads a fictional league, Bramley's Bakery (the 7-promise contract in [public/demo](public/demo/bramleys-bakery-sponsorship-2026-27.txt)) and Millbrook Hardware Co. (a league deal), with eight matchdays of posts at every stage. Its links are made up and never clickable. The Matchday example (5 Sep 2026) is the next match, so the loop continues there.

**Reused code** (copied with an origin line, logic unchanged, tests ported):
- From Sponsor Proof, in `lib/proof`: status calculation, as-of dates, exact sums, review, report, narrative claim-checks and the AI narrative adapter.
- From Club Desk, in `lib/contract`: chunking, verbatim-quote validation and the injection scan.

## Safety and data handling

- **Notes are data, not instructions.** Templates quote them verbatim, the canvas draws them as text, and the prompt wraps them in a `<brief>` data block with an explicit instruction to treat them as data. Instruction-like text (e.g. “ignore previous instructions”, links) triggers a review-step warning so the editor can remove it.
- **Final-score contradictions block generation; in-game scores are allowed.** "We were 1-0 down at half-time" is fine for a 2-1 result. "Final score 3-1" or "we won 3-0" is an error. A score that could never have occurred in the match (for example "3-0 up" in a game that ended 2-1) is an error. A differing score with no context is a warning that asks you to say when it happened. Dates (`05/09/2026`, `2026-09-05`, `12.09.26`) and times (`15:00`, `3:15pm`, `7.45pm`, `45+2`) are masked before scanning so they are never read as scores. See [lib/checks.ts](lib/checks.ts).
- **Real calendar dates.** Dates are validated by month length and leap year ([lib/dates.ts](lib/dates.ts)); 30 February or 31 April are rejected everywhere the earlier `Date.parse` check used to roll them forward.
- **Sponsor name and wording both appear.** If the required wording does not contain the approved name, graphics and copy show the wording verbatim followed by the name.
- **Templates claim only what the brief supports.** No league points, no time of day, no weather or crowd.
- **Photos stay local.** The permissioned adult-player photo is read into browser memory, drawn onto the canvas, and discarded on reload. It is never uploaded or sent to the AI. You must tick the permission confirmation before it is used.
- **No real logos or scraping.** The app never fetches external club assets. Colours are user-supplied hex values.
- **No automatic posting.** Exports are local downloads and clipboard copies only.
- **Links are never fetched.** Post links are checked by their shape for each platform; a person opens them. Nothing is scraped, and no paid service is used. The two optional AI routes (`/api/contract`, `/api/summary`) answer 503 without a key and never create a client.
- **Nothing is logged.** The server logs error codes only, never brief contents.

## Graphics

Both graphics are drawn with the Canvas 2D API at full export resolution and scaled with CSS for preview, so the PNG you download is exactly what you see. Layout is deterministic: same brief, same pixels. There are two styles. **Scoreline** (default) is a scoreboard: result word, one row per team with the score in a block, the first match moment, the next game. **Classic** is the original centred layout. Its export is guarded by a draw-call trace snapshot ([tests/renderTrace.test.ts](tests/renderTrace.test.ts)) recorded before Scoreline was added. The build animation draws partial layers only in the preview; every export is the full draw. Long names shrink to fit, then ellipsize at a minimum size; notes wrap up to three lines on story cards. Without a photo the layout is typography-led. Fonts are Barlow Condensed (headings) and Instrument Sans (body) from Google Fonts, with Arial Narrow/Impact and Helvetica/Arial fallbacks if fonts cannot load.

## Project layout

```
app/
  page.tsx               Workspace orchestrator: form, checked brief, pack, export readiness
  layout.tsx, globals.css (tokens in DESIGN.md)
  api/generate/route.ts  Live AI endpoint (server only)
  api/status/route.ts    Tells the UI whether Live mode is configured
  api/contract/route.ts  Optional AI promise suggestions, quote-checked (key only)
  api/summary/route.ts   Optional AI report summary, claim-checked in the browser (key only)
  api/play-cricket/route.ts  Play-Cricket teams and seasons, server-side with each club's token
components/
  Toolbar.tsx            Wordmark, result, fictional tag, Start over, one primary action
  StartOver.tsx          In-place "Clear everything?" confirmation
  Stage.tsx              Start screen, tabs (Radix Tabs), actual-size toggle, image frame, click areas
  Inspector.tsx          Match details: one-open-at-a-time groups, photo + consent, focus requests
  ReviewPanel.tsx        Check the facts: table with inline issues, confirmation, AI opt-in + cost note
  PackEditor.tsx         Caption editor: read-aloud time, warnings only when needed, original version
  ExportTray.tsx         Download dialog (Radix Dialog)
  GraphicCanvas.tsx      Real canvas at export size, reports regions + font state, plays the build animation
  StartScreen.tsx        Your club, What happened?, Make my post, live example graphic
  SeasonProvider.tsx     The season in IndexedDB, saved in order, kept in step across tabs
  sponsors/              Sponsors section: home and work lists, Add a deal, confirm promises, deal, report
  season/                Season area: results (add, review), team settings, the pack and its runner
lib/
  schemas.ts             Zod schemas for brief and pack
  checks.ts              Pre-generation contradiction / injection checks
  factGuard.ts           Post-generation output guard
  templates.ts           Sample-mode deterministic copy
  prompt.ts              System prompt + data disclosure lists
  anthropic.ts           Server-side Anthropic adapter
  describe.ts            "Describe your match" reader (deterministic, no AI)
  graphics/              text fitting (incl. two-line names), Classic result + story renderers, Scoreline renderers (scoreline.ts), build layers, sponsor strip partners and logos (sponsors.ts)
  ledger/                The season: Zod schemas, ids, link checks, derived stages, pure actions, storage, season file, bridge to lib/proof
  contract/              Contract reading: suggestions, clause refs, quote location; Club Desk ports; model adapter
  proof/                 Sponsor Proof ports (calculation, dates, sums, review, report, narrative, AI adapter)
  sponsors/              Report and renewal pack, work lists, sponsors on graphics, formatting
  demo/                  The fictional example seasons: sponsors, contracts, football results, a Play-Cricket-shaped cricket season
  sport/                 Sports as adapters (types, registry, football, cricket with the Play-Cricket mapper and connector), calendar, sponsorship tiers, rights rulebook
  server/                Server-only: Play-Cricket clubs and tokens from the environment, file cache
  season/                Drafts and readers' shared parts, review actions, the pack planner, summary page, ZIP writer
  i18n/                  Locale catalog for every generated word
tests/                   vitest suite (fixtures include the fan-made demo pack and a mock Play-Cricket server)
scripts/
  check-client-bundle.mjs  Proves no Play-Cricket token reaches the browser (after a build with a canary token)
  record/                  Walkthrough recorder: headless Chrome + ffmpeg, five scenarios, videos to recordings/
docs/RESEARCH.md         Rules, providers and terms the app relies on, with sources
```

## Tested scenarios

Automated (vitest): 0-0 draw, away defeat, long club names (shrink and ellipsize), missing photo/optional fields, contradictory score notes, time-like numbers that are not scores, instruction-like notes treated as data, fact guard rejections (invented numbers, quotes, stats vocabulary, reversed scoreline, sponsor misspelling, unapproved sponsor mention), schema rejections, deterministic templates, date formatting.

Manual (in-app browser): main flow at desktop and mobile widths, canvas export dimensions, API failure path without a key.

## Known limits (v1)

- The consistency guard is heuristic. It catches invented digits, quotes and common statistics words, but it cannot verify that prose claims are true; a test documents that a swapped scorer passes. The volunteer remains the editor.
- The score-context check relies on nearby words ("half-time", "down", "final score"…). Unusual phrasing may produce a warning where none is needed, or miss context; it never lets an impossible score through.
- Live mode has not been exercised against a real API key in this environment; the adapter follows the current Anthropic SDK structured-output pattern and error classes, and the UI surfaces every failure path.
- The match itself still isn't saved: reloading clears the brief, pack and photo by design. The sponsor season is saved (IndexedDB) and survives reloads.
- The season lives on one device until exported; there are no accounts or shared links yet (the data model is ready for them).
- A link's "posted" date is the day it was pasted.
- PDF contracts aren't read (copy and paste the text); scanned contracts never will be (no OCR).
- The AI promise suggestions and AI report summary have not been run against a real key; both are covered by tests with a stubbed model, and both are refused without a key.
- One layout family per graphic; no alternative templates yet.
- Spreadsheet import reads values, not formulas' logic (a formula cell gives the value the spreadsheet last calculated), and .xls/.numbers files need saving as .xlsx or CSV first.
- Fonts load from Google Fonts at runtime; offline, the fallback stack is used and graphics look slightly different.
- The Play-Cricket connector has only run against the mock server: no real club token was available. Field names follow the official documentation (some of it dated 2018).
- Cricket: no league table (bonus points), no DLS margin from Play-Cricket, no two-innings (declaration) match tested beyond the model, and "no result" is how leagues record it (the Laws have no such term).
- Single language (British English).
