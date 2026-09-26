# Matchday Studio: handoff brief for review

Prepared 23 September 2026, updated the same day after the simplification pass. Status: local MVP, not deployed, no real users yet. Built between 9 and 23 September 2026 in four passes (build, repair, redesign, simplification). The code is in git: `550da47` is the pre-simplification snapshot. Where I say "verified", the README's "What was tested, and how" section has the specifics.

## Update, 26 September 2026: the sponsor loop

Matchday Studio is now one loop: **contract → content → proof → renewal**. It has a second area, **Sponsors**, and the plan is in `PLAN.md`.

- **The season.** Deals, promises, what was made, live links and who checked them are kept in IndexedDB on the device. Export and import move it as a versioned season file.
- **Contracts.** Promises are drawn from the contract, word for word, and a person confirms each one.
- **Content.** Every Matchday download is recorded against the promises it counts towards. Graphics add partner sponsors and logos from the deals.
- **Proof.** A pasted live link (never fetched) plus a named person's one-tap check proves each post.
- **Renewal.** A per-sponsor report as of a date exports as self-contained HTML and Markdown.
- **Reused code.** The status calculation, report and claim-checks were ported from Sponsor Proof, and contract chunking, quote validation and the injection scan from Club Desk. Their tests came too.
- **Verification.** 354 tests pass, typecheck and build are clean, and the full loop was recorded on the example season.
- **Control counts.** Every Matchday screen has +1 control (the Sponsors link). The "Posted it?" prompt adds +1 after a download that counts for a sponsor.
- **Untested:** the two new AI paths (promise suggestions, report summary) have never run against a real key.

Everything below is the 23 September brief, unchanged.

## 1. The problem and who it is for

A volunteer running social media for a grassroots football club has, after every match, the same forty-minute chore: turn a handful of facts (score, scorers, venue, next fixture, sponsor) into a result graphic, a story graphic, a caption, a short voiceover script and a "come to the next game" line. They usually do it on a phone, late, with no design skills, and they get it wrong in embarrassing ways: wrong score on the graphic, misspelt sponsor, a scorer credited who did not score.

Matchday Studio turns a **checked** set of facts into that five-item publishing pack. The design bet is that the risky part is not the design, it is the facts. So the tool forces a review step, draws the graphics deterministically from the validated inputs, and lets AI write prose only, with the prose checked back against the facts before it is shown.

It is single-user, single-session and local. It is not a scheduling tool, a CMS or a social client.

## 2. What is built and working, versus stubbed or planned

### Working (verified in a browser)

- **Full flow without AI:** enter match details → images update live → check the facts → write the post from built-in templates → edit → download. No API key needed. One primary button per step: Make my post → Next: write the post → Write the post → Download.
- **Two graphics** drawn on canvas at export size (1080×1350 result, 1080×1920 story). Preview and downloaded PNG are the same pixels; I decoded the exported bytes to confirm dimensions and content. Deterministic layouts, long names wrap to two lines, optional photo composition with consent gate, club colours applied to artwork only.
- **Template-written text** (caption, voiceover script, next game post) from deterministic templates that respond to every input.
- **Pre-generation checks:** final-score contradictions block; in-game scores ("1-0 down at half-time") pass; impossible scores block; dates and clock times are masked so they are never read as scores; instruction-like text in notes is flagged and always treated as data; real calendar-date validation (30 February is rejected).
- **Post-writing fact checks** (`lib/factGuard.ts`) on both template and AI text: reject numbers not in the match details, quotations, statistics vocabulary, reversed or missing scoreline, misspelt or unapproved sponsor, altered names.
- **Caption editor** with a read-aloud time estimate. Warnings appear only when the current text has a problem. "Edited by you", Undo my edits and Show the original version appear only after an edit. A note appears if the match details change after writing, and the review step warns before rewriting replaces edits.
- **Download dialog** for the feed image, story image and a text file, disabled until fonts have settled and both canvases have rendered. The text file records how it was written, whether it was edited and what the checks found.
- **Privacy controls:** photo never leaves the browser, API disclosure before live generation, nothing logged server-side except error codes, no posting anywhere.
- **Simple, responsive UI** at 375, 768 and 1440: the form is hidden on the start screen, form groups open one at a time, fact problems appear inside the row they concern, plain-English labels, keyboard focus, 44px touch targets, skip link. No decorative animation.
- **Describe your match** (added 23 Sept, evening): one or two typed sentences fill the form deterministically; blanks and anything interpreted are highlighted; Check the facts is unchanged. See the README for what it reads and what it leaves blank.
- **Design pass "Floodlit"** (23 Sept, evening): night workspace with paper documents, scoreboard header, split start screen with the live example, a second graphic style (Scoreline, now the default) behind a Style toggle, a 600ms build animation after Make my post, phone-first bottom bar and bottom sheet, designed loading/error/success states. Classic exports are proven unchanged by a draw-call trace snapshot. See DESIGN.md.
- **Tooling:** typecheck clean, 130 vitest tests passing, production build compiles.

### Built but never exercised end to end

- **Live AI mode.** The server adapter, structured-output schema, error mapping (auth, rate limit, model not found, network, refusal, truncation, schema mismatch) and the UI states for all of them exist and are unit-level sound. **No request has ever been made with a real API key.** The default model ID (`claude-opus-5`) was checked against the official models page on 9 September. Treat live mode as untested until one paid call has been run.

### Not built

- Persistence of any kind. Reloading loses everything by design.
- Accounts, multi-user, sharing.
- Posting or scheduling to any platform.
- Alternative layouts or templates per graphic (one composition family each, plus a photo variant).
- Any language other than British English.
- Automated browser tests. All browser verification was scripted ad hoc during development and the scripts were deleted; only the unit suite is in the repo.

## 3. Tech stack and dependencies

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 15 (App Router), React 19, TypeScript 5 | One client page plus two API routes. |
| Validation | Zod 4 | Shared schemas for the brief, the copy pack and API responses. |
| Graphics | Canvas 2D, hand-written layout engine | No image libraries. Fonts: Barlow Condensed and Instrument Sans from Google Fonts with system fallbacks. |
| UI primitives | Radix (Tabs, Dialog, FocusScope) with hand-written CSS | No component framework, no Tailwind, no animation library. |
| Removed on 23 Sept | Two Rare UI components, Tailwind v4, Motion, `clsx`, `tailwind-merge`, Radix ToggleGroup | Taken out in the simplification pass as decorative. First-load JS went from 233 kB to 167 kB. |
| Tests | Vitest | Unit and logic only. |
| Design guidance | `taste-skill` and `redesign-skill` (MIT) in `.claude/skills` | Markdown only, used during development, no runtime effect. |

**Paid or external services**

- **Anthropic API** for live copy only. Billed to whoever's key is in `ANTHROPIC_API_KEY`. Separate from any Claude subscription. Not required for anything else.
- **Google Fonts** at runtime. Offline, the fallback stack renders and the graphics look slightly different.
- No database, no analytics, no other external calls. Nothing is scraped.

**Data sources:** only what the user types or uploads. The fictional Riverside Athletic example is hard-coded and labelled fictional in the UI, the copy pack and on the graphics themselves.

## 4. The core user flow

1. **Open the app.** A headline, a **Your club** field, a **What happened?** box, **Make my post** (primary), and links to **Fill in the details myself** or **See an example**. The form stays hidden until you choose. `/?example=1` deep-links to the example for recordings.
2. **Fill in Match details.** Four groups (Result, What happened, Next game, and the optional Sponsor, colours & photo), one open at a time with "Next: …" links between them. The feed image redraws as you type. While details are missing, placeholders are drawn and a small note says so. Clicking part of the image opens the matching field.
3. **Look at Feed post and Story** in the tabs. Same match, recomposed for each format. On desktop, an Actual size toggle shows the image at 100%.
4. **Press Next: write the post.** If details are missing you get a list with links to each field. Otherwise **Check the facts**: a table of exactly what the post will be written from. Any contradiction appears in the row it concerns, and a blocking one disables writing. Then tick "These facts are correct."
5. **Choose how it is written.** Templates by default. If an API key is configured, a small "Write with AI instead of templates" checkbox appears, with a one-line billing note and a "What is sent" disclosure.
6. **Press Write the post.** Templates or AI produce the caption, voiceover script and next game post. Either way the text passes the length and fact checks, or it is rejected with a plain-English message.
7. **Edit.** Warnings appear only if the edited text has a problem. Undo my edits returns to the checked version.
8. **Press Download.** Feed image (1080 × 1350), story image (1080 × 1920), text file, or copy text. Files are saved to the device; nothing is posted.

**Start over** (top bar on desktop, bottom of the form on mobile) asks "Clear everything?" in place and clears the details, photo, consent and text together.

## 5. Biggest risks and unknowns

1. **Live mode has never run.** This is the single largest unknown. The prompt, structured-output call, error mapping and the guard's tolerance for real model output are all untested against a live response. Expect at least one round of prompt and guard tuning once a key is available; the guard may reject good output (for example, a legitimate paraphrase that introduces a number like "three" spelled out is fine, but "first" and "second" are not digits and pass; a model writing "90 minutes" would be rejected because 90 is not in the brief).
2. **The fact checks are heuristic and easy to over-trust.** It catches invented digits, quotes, stats words and misspellings. It cannot detect a false claim written with words already in the brief; a test documents that swapping the scorer's name passes. The editor says "Read it through before you post. Automatic checks can miss mistakes." A reviewer should decide whether that wording is strong enough for volunteers, especially now that nothing is shown when the checks pass.
3. **The score-context check is regex over nearby words.** It is right on every case I tested, including tricky date/time strings, but unusual phrasing will produce false warnings or, less likely, miss a final-score claim. It never lets an impossible score through.
4. **Font dependence.** Graphics depend on Google Fonts loading. The Download dialog waits for fonts to settle but will export with fallbacks if they fail, and says so. Self-hosting the fonts would remove the dependency.
5. **Canvas text measurement varies by browser.** Layout is deterministic per browser, not across browsers. Two people on different browsers could export slightly different line breaks for very long names. Tested only in Chromium.
6. **Third-party registry components are a trap.** When Rare UI was briefly added, the shadcn CLI corrupted one component's SVG attributes and swapped in an unexpected `cn` package. Those components are gone, but anyone re-adding registry components must diff them against the source JSON.
7. **No persistence means no recovery.** A dropped tab loses the pack. Acceptable for an MVP, likely the first complaint from a real volunteer.
8. **Photo handling is trust-based.** The consent checkbox is a declaration, not verification. There is no image moderation.
9. **No end-to-end tests in the repo.** The browser flows, including the simplified UI, were verified by scripted sessions that are not checked in, so regressions in the UI wiring would only be caught by hand.
10. **The simplified UI has not been tried by a real volunteer.** The five-second goal was judged by control counts (start screen 30 → 3, main screen 28 → 19) and screenshots, not by user testing.

## 6. What I would build next, in order

1. **Run live mode with a real key** on the fictional example and on three or four real-looking briefs, then tune the prompt and the guard's number rule (allow spelled-out small numbers and durations that appear in notes as words).
2. **Watch two or three volunteers use it** on their own match, without help, to test the five-second goal properly.
3. **Check in a Playwright or puppeteer suite** covering the eight flow steps above, Start over, and PNG dimension and font assertions, so the browser verification is repeatable.
4. **Local persistence** (IndexedDB) of the brief and pack with an explicit "clear" so a reload is not fatal, keeping the photo session-only.
5. **Self-host the two font families** and pin the canvas rendering to them.
6. **A second layout family per graphic** so clubs are not all publishing the same composition, still deterministic and still driven by the same facts.
7. **Multi-match memory of club identity** (name, colours, sponsor wording) so the volunteer types it once.
8. Only after all of that, and only with the club's explicit consent flow designed: export to a scheduling tool. Direct posting stays out.

## Where to look

- `README.md` for run instructions, the safety model, the simplification before/after counts, the third-party library decisions and the tested-versus-inferred record.
- `DESIGN.md` for the visual system and tokens.
- `lib/checks.ts`, `lib/factGuard.ts`, `lib/templates.ts`, `lib/anthropic.ts` for the logic that matters.
- `tests/` for what is actually asserted.
- `.env.example` for the two environment variables. No secrets are in the repo.
