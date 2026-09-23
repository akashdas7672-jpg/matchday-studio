# Matchday Studio: handoff brief for review

Prepared 23 September 2026. Status: local MVP, not deployed, no real users yet. Everything below was built between 9 and 20 September 2026 in three passes (build, repair, redesign). Where I say "verified", the README's "What was tested, and how" section has the specifics.

## 1. The problem and who it is for

A volunteer running social media for a grassroots football club has, after every match, the same forty-minute chore: turn a handful of facts (score, scorers, venue, next fixture, sponsor) into a result graphic, a story graphic, a caption, a short voiceover script and a "come to the next game" line. They usually do it on a phone, late, with no design skills, and they get it wrong in embarrassing ways: wrong score on the graphic, misspelt sponsor, a scorer credited who did not score.

Matchday Studio turns a **checked** set of facts into that five-item publishing pack. The design bet is that the risky part is not the design, it is the facts. So the tool forces a review step, draws the graphics deterministically from the validated inputs, and lets AI write prose only, with the prose checked back against the facts before it is shown.

It is single-user, single-session and local. It is not a scheduling tool, a CMS or a social client.

## 2. What is built and working, versus stubbed or planned

### Working (verified in a browser)

- **Full flow, sample mode:** enter facts → live artwork → review checkpoint → generate copy → edit → export. No API key needed.
- **Two graphics** drawn on canvas at export size (1080×1350 result, 1080×1920 story). Preview and downloaded PNG are the same pixels; I decoded the exported bytes to confirm dimensions and content. Deterministic layouts, long names wrap to two lines, optional photo composition with consent gate, club colours applied to artwork only.
- **Sample-mode copy** from deterministic templates that respond to every input.
- **Pre-generation checks:** final-score contradictions block; in-game scores ("1-0 down at half-time") pass; impossible scores block; dates and clock times are masked so they are never read as scores; instruction-like text in notes is flagged and always treated as data; real calendar-date validation (30 February is rejected).
- **Post-generation consistency guard** on both sample and live output: rejects numbers not in the brief, quotations, statistics vocabulary, reversed or missing scoreline, misspelt or unapproved sponsor, altered names.
- **Copy editor** with spoken-duration estimate, live consistency panel distinguishing the originally checked output from the current edited text, stale-copy banner when facts change after generation, inline warning before regeneration replaces edits.
- **Export tray** with formats, dimensions, per-item downloads, gated on fonts and canvas render; copy pack as plain text with provenance and check results.
- **Privacy controls:** photo never leaves the browser, API disclosure before live generation, nothing logged server-side except error codes, no posting anywhere.
- **Responsive UI** at 375, 768 and 1440, keyboard focus, 44px touch targets, reduced-motion support, skip link.
- **Tooling:** typecheck clean, 83 vitest tests passing, production build compiles.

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
| UI primitives | Radix (Tabs, ToggleGroup, Dialog, FocusScope) with custom CSS | No component framework. |
| Third-party UI | Two Rare UI components (MIT) in `components/ui` | These pull in Tailwind v4 (imported without preflight) and Motion. They are the only users of both. |
| Tests | Vitest | Unit and logic only. |
| Design guidance | `taste-skill` and `redesign-skill` (MIT) in `.claude/skills` | Markdown only, used during development, no runtime effect. |

**Paid or external services**

- **Anthropic API** for live copy only. Billed to whoever's key is in `ANTHROPIC_API_KEY`. Separate from any Claude subscription. Not required for anything else.
- **Google Fonts** at runtime. Offline, the fallback stack renders and the graphics look slightly different.
- No database, no analytics, no other external calls. Nothing is scraped.

**Data sources:** only what the user types or uploads. The fictional Riverside Athletic example is hard-coded and labelled fictional in the UI, the copy pack and on the graphics themselves.

## 4. The core user flow

1. **Open the app.** The stage shows "No artwork yet" with two choices: *Try a fictional match* or *Create my match*. `/?example=1` deep-links to the example for recordings.
2. **Enter facts in the inspector** (Match facts, Match story, Next fixture, Brand & sponsor). The result graphic redraws as you type; blanks show placeholders and the stage is labelled "Draft". Clicking a region on the artwork focuses its field.
3. **Switch Result ↔ Story** to see the same match recomposed for the vertical format. Fit or 100% zoom.
4. **Open the Copy tab.** If facts are incomplete you get a list of what is missing with links to the fields. Otherwise a facts table, the contradiction findings, and a checkbox: "I have checked these facts against the match record."
5. **Choose Sample or Live.** Live shows exactly which fields will be sent and states that the call is billed. Live is disabled when no key is configured.
6. **Generate.** Sample builds from templates; live calls the API. Either way the output is schema-validated and run through the consistency guard, and rejected with a specific message if it fails.
7. **Edit.** Caption, voiceover (with word count and ~seconds), CTA. The consistency panel shows the checked output's result and your edited text's result separately. Reset to checked output is one click.
8. **Export.** Result PNG, Story PNG, copy pack `.txt`, or copy all text. Downloads only; nothing is sent anywhere.

Start over is confirmed in place (no popup) and clears facts, photo, consent and copy together.

## 5. Biggest risks and unknowns

1. **Live mode has never run.** This is the single largest unknown. The prompt, structured-output call, error mapping and the guard's tolerance for real model output are all untested against a live response. Expect at least one round of prompt and guard tuning once a key is available; the guard may reject good output (for example, a legitimate paraphrase that introduces a number like "three" spelled out is fine, but "first" and "second" are not digits and pass; a model writing "90 minutes" would be rejected because 90 is not in the brief).
2. **The consistency guard is heuristic and easy to over-trust.** It catches invented digits, quotes, stats words and misspellings. It cannot detect a false claim written with words already in the brief; a test documents that swapping the scorer's name passes. The UI says this repeatedly, but a reviewer should decide whether the wording is strong enough for volunteers.
3. **The score-context check is regex over nearby words.** It is right on every case I tested, including tricky date/time strings, but unusual phrasing will produce false warnings or, less likely, miss a final-score claim. It never lets an impossible score through.
4. **Font dependence.** Graphics depend on Google Fonts loading. The export tray waits for fonts to settle but will export with fallbacks if they fail, and says so. Self-hosting the fonts would remove the dependency.
5. **Canvas text measurement varies by browser.** Layout is deterministic per browser, not across browsers. Two people on different browsers could export slightly different line breaks for very long names. Tested only in Chromium.
6. **The Rare UI install path is fragile.** The shadcn CLI corrupted one component's SVG attributes and swapped in an unexpected `cn` package; both were fixed by hand and documented. Anyone adding more registry components must diff against the source JSON. Those two components also raised first-load JS from 169 kB to 233 kB, mostly Motion.
7. **No persistence means no recovery.** A dropped tab loses the pack. Acceptable for an MVP, likely the first complaint from a real volunteer.
8. **Photo handling is trust-based.** The consent checkbox is a declaration, not verification. There is no image moderation.
9. **No end-to-end tests in the repo.** The browser flows were verified by scripted sessions that are not checked in, so regressions in the UI wiring would only be caught by hand.

## 6. What I would build next, in order

1. **Run live mode with a real key** on the fictional example and on three or four real-looking briefs, then tune the prompt and the guard's number rule (allow spelled-out small numbers and durations that appear in notes as words).
2. **Check in a Playwright or puppeteer suite** covering the eight flow steps above, the start-over control, and PNG dimension assertions, so the browser verification is repeatable.
3. **Local persistence** (IndexedDB) of the brief and pack with an explicit "clear" so a reload is not fatal, keeping the photo session-only.
4. **Self-host the two font families** and pin the canvas rendering to them.
5. **A second layout family per graphic** so clubs are not all publishing the same composition, still deterministic and still driven by the same facts.
6. **Multi-match memory of club identity** (name, colours, sponsor wording) so the volunteer types it once.
7. Only after all of that, and only with the club's explicit consent flow designed: export to a scheduling tool. Direct posting stays out.

## Where to look

- `README.md` for run instructions, safety model, the third-party library decisions and the tested-versus-inferred record.
- `DESIGN.md` for the visual system and tokens.
- `lib/checks.ts`, `lib/factGuard.ts`, `lib/templates.ts`, `lib/anthropic.ts` for the logic that matters.
- `tests/` for what is actually asserted.
- `.env.example` for the two environment variables. No secrets are in the repo.
