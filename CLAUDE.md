# CLAUDE.md: standing rules for this repo

Read `HANDOFF.md` first (state, decisions, demo script, open items, gotchas), then `README.md`.

## Standing rules (from the owner; they apply to every session)

- **Ask before any paid service or API.** That includes the Anthropic API (only ever with the owner's own key, and only when asked), Apify, hosting, image or video services, and anything billed per call. Free, keyless, local work needs no ask.
- **Never kill processes by name.** No `pkill`, `killall` or `kill $(pgrep …)`. Stop only processes you started, by their own ID (or the tool's task id). If a port is busy, report it and ask.
- **Never scrape FA Full-Time** (it has no API and the FA acts against scraping), or any other site. Football results come only from what the club pastes, types or uploads.
- **Play-Cricket: documented endpoints only, with a club's own token.** Tokens live in `.env.local` on the server, never in the browser, logs, git or the cache. No real club token is used until the club's written consent covers us acting for it (see HANDOFF, open items).
- **Commit after each change** with a clear message. **Push to origin/main only when the owner says "push"** (or a brief explicitly says "push when green").
- **Don't run `npm audit fix --force`.** The two remaining advisories are in Next.js's bundled postcss; fixing them means a major Next upgrade, which needs the owner's say-so.
- **Keep all existing logic, checks and tests.** Don't delete or weaken a test to get green; if a test's expectation must change, keep its intent and say why.
- **Never post to any platform.** The app makes files; people post them.
- **No heavy libraries without justifying them** (size, maintenance, why nothing smaller works). Write the justification in the README.
- **Don't modify the Sponsor Proof or Club Desk repos.** Code from them is copied into `lib/proof` and `lib/contract` with an origin line.
- **Fictional stays labelled.** The built-in example is marked fictional everywhere; a fan-made demo (a real club's results, fictional sponsors) carries its notice on every export. No crests or club logos. Formula 1 marks (including "Grand Prix") and WWE names and marks are hard-blocked.

## Working in this repo

```bash
npm ci                 # install exactly what package-lock.json pins
npm run dev            # http://localhost:3000
npm run typecheck      # tsc --noEmit
npm test               # vitest (tests/**/*.test.ts)
npm run build          # stop the dev server first: both use .next
npm run check:bundle -- <canary-token>   # after a build made with that token: proves no Play-Cricket token reaches the browser
node scripts/record/walkthrough.mjs fan-demo   # re-record a walkthrough (needs the dev server, Chrome and ffmpeg)
```

- Graphics are deterministic canvas renderers guarded by draw-call snapshots (`tests/**/__snapshots__`). A snapshot change means the exported pixels changed: only update one on purpose.
- Every word the season engine writes comes from `lib/i18n/en-GB.ts`; a pseudo-locale test fails on any string that bypasses it.
- The season lives in the browser (IndexedDB, per origin). `LEDGER_VERSION` is 2; new fields are optional with defaults, and a version bump needs a migration in `lib/ledger/migrate.ts` plus a fixture test.
- Plain British English in the UI and docs. One primary action per screen.
