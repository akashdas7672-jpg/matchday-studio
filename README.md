# Matchday Studio

A local Next.js app that turns a **checked match brief** into an **editable publishing pack** for a grassroots football club's volunteer social lead.

**Workflow:** enter match facts in the inspector → artwork updates live on the stage → review the facts → generate copy → edit → export.

The interface is "The Matchday Press": an artwork-first workspace with a compact toolbar, one large stage, a narrow inspector and an output strip (Result · Story · Copy). See [DESIGN.md](DESIGN.md) for the design plan and token system.

**Outputs**

| # | Output | How it is made |
|---|--------|----------------|
| 1 | 1080 × 1350 result graphic (PNG) | Deterministic canvas layout, drawn locally |
| 2 | 1080 × 1920 story graphic (PNG) | Deterministic canvas layout, drawn locally |
| 3 | Match recap caption | Template (Sample mode) or Claude (Live mode) |
| 4 | ~30-second voiceover script | Template or Claude |
| 5 | Next-fixture call to action | Template or Claude |

AI is used for **copy only**. Scores, dates, names and sponsor spelling are tied to the validated inputs and checked after generation.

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
npm test            # vitest (46 tests)
npm run build       # production build
npm start           # serve the production build
```

## Enable Live AI

1. Copy `.env.example` to `.env.local`.
2. Set `ANTHROPIC_API_KEY` to a key from the [Anthropic Console](https://console.anthropic.com/).
3. Optionally set `ANTHROPIC_MODEL` (defaults to `claude-opus-5`).
4. Restart `npm run dev`. The header badge changes to “Live AI available”.

**Billing:** Live mode calls the Anthropic API with *your* key. Usage is billed to your Anthropic Console account. This is **separate from Claude Code, Claude Pro/Max or any Claude.ai subscription**, which do not cover application API calls.

The key is read on the server only ([lib/anthropic.ts](lib/anthropic.ts)). It is never sent to the browser, never logged, and `.env.local` is git-ignored.

## Interface

- **Toolbar**: wordmark, current match status, generation mode as plain text, Fictional match / Start blank, Export.
- **Stage**: one graphic at a time, Fit or 100% zoom. Result ↔ Story reframes the same match into a new composition (180ms). Clicking a labelled artwork region focuses the matching inspector field; every field is also a normal form control.
- **Inspector**: Match facts, Match story, Next fixture, Brand & sponsor (collapsed; colours and photo behind a disclosure). Artwork updates as you type. Copy is never generated from here.
- **Copy tab**: the review checkpoint (facts table, contradiction checks, confirmation, mode and API disclosure) and then the copy editor with duration estimate, live consistency check and the originally checked output.
- **Export tray**: format, dimensions and explicit downloads. Disabled until fonts have settled and both canvases have rendered. Notes edited copy, consistency issues and fictional data.
- **Mobile** (< 900px): preview first, with an Edit action that opens the inspector as a full-screen panel (44px targets, Escape or Done to close).
- Deep links for recordings: `/?example=1` loads the fictional match, `&view=story` or `&view=copy` opens that tab.

App chrome uses the product palette (cool grey, white, near-black, electric yellow for selection and the main action). Artwork uses the club's own colours and is never recoloured to match the app.

### Third-party UI libraries considered

| Library | Licence | React 19 / Next 15 | Decision |
|---|---|---|---|
| shadcn/ui | MIT | Yes | **Adopted the primitive layer only.** shadcn components are Tailwind-styled wrappers over Radix; we don't use Tailwind, so we use the Radix primitives directly with our own CSS: Tabs (output strip: roving focus, arrow keys), ToggleGroup (zoom), Dialog (export tray: focus trap, Escape, scroll lock, aria wiring), FocusScope (mobile inspector focus trap). No template markup or styling copied. |
| Motion (motiondivision/motion) | MIT | Yes | **Used only inside the two Rare UI components below.** The app's own transitions (tab selection, Result↔Story reframe, export tray) remain CSS. Motion was first tried for those and removed; it returned on 2026-09-20 solely as the Rare UI dependency. |
| React Bits | MIT + Commons Clause | Copy-paste, React 19 OK | **Not adopted.** Its catalogue is animated text, backgrounds and 3D effects, which conflicts with the brief (no glow, gradients or decorative motion). The Commons Clause forbids reselling the components themselves; fine for an app, but there was nothing that improved this design. |

| Rare UI (swamimalode07/rare-ui) | MIT | shadcn registry, needs Tailwind + Motion | **Two of 22 components adopted**, copied into [components/ui](components/ui): `delete-button` (in-place confirmation for "Start over", replacing a `window.confirm` popup) and `animated-counter` (rolling score in the toolbar, spoken-seconds estimate in the copy editor). Both respect reduced motion and ship screen-reader text. `delete-button` was retuned to the app tokens (no orange, no dark variants, 4-6px radii, 44px pixel hit areas, label props); `animated-counter` is unmodified. The other 20 (orbs, gooey nav, emoji reactions, sidebars, OTP, GitHub heatmap…) were rejected as off-brief. |
| taste-skill (leonxlnx/taste-skill) | MIT | n/a (agent skill, markdown only) | **Installed** to [.claude/skills](.claude/skills) (`taste-skill`, `redesign-skill`) and its redesign audit applied. Its `skill.sh` installer was not run. Advice that contradicts the design brief (glassmorphism, grain overlays, parallax, mandatory dark mode) was deliberately not followed. |

Install notes worth keeping:
- **Tailwind v4 is present only for the Rare UI components.** `app/globals.css` imports `tailwindcss/theme.css` and `tailwindcss/utilities.css` into cascade layers and deliberately skips preflight, so none of the app's own styles are reset and every unlayered app rule beats a utility on conflict.
- The app root font size is 14px, so rem-based Tailwind sizes shrink. Use pixel values (`h-[44px]`) for touch targets.
- `npx shadcn@latest add swamimalode07/rare-ui/delete-button` wrote a **corrupted** file (SVG attributes such as `viewBox="0 0 24 24"` collapsed to `"0 24"`). The file in this repo was restored verbatim from the registry JSON in the Rare UI repository and then customised. If you add more components, diff them against `public/r/<name>.json`.
- The CLI also generated `lib/utils.ts` re-exporting from the new `cn` npm package. That was replaced with the conventional `clsx` + `tailwind-merge` helper the registry item declares, and `cn` was uninstalled.

### Changes from the taste-skill redesign audit (2026-09-20)

Pressed state on buttons and tabs; hover state on tabs; tabular figures on counters; balanced/pretty text wrapping; field and table labels in sentence case (condensed caps kept for group heads and tabs); duplicate "Fictional match" / "Blank" actions removed from the desktop inspector (they remain in a mobile-only inspector footer); `window.confirm` removed from Start over and from generate/regenerate (the review step now warns inline and offers "Keep current copy"); em-dashes removed from UI strings, the copy pack and the sponsor strip (now `wording · name`); favicon; skip link; the Radix focus scope no longer steals focus on desktop load. One `window.confirm` remains: loading the fictional match over hand-edited copy.

## Modes, clearly labelled

| Badge | Meaning |
|-------|---------|
| **Fictional example data** | The brief was loaded from the built-in Riverside Athletic example. Every club, person, sponsor and result in it is invented. Graphics carry a small “FICTIONAL EXAMPLE” tag. |
| **Sample mode · template output** | Copy came from deterministic templates in [lib/templates.ts](lib/templates.ts). No AI was called. Editing an input changes the output predictably. |
| **Live AI output · model** | Copy came from the Anthropic API. It passed the shared output schema and the heuristic consistency checks before it was shown. Those checks do not prove the copy is true. |
| **Edited** | You changed the copy after generation. |

Live mode never silently falls back to templates. If the API call fails, or the output fails validation, you see an error and can retry or switch modes.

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

### Consistency feedback while editing

Step 3 shows a live **Consistency check** panel with two lines: the result for the originally generated output (with the time it was checked) and the result for your current edited text. Editing in a number, a quotation or a statistics word turns the panel amber and lists the problems; "Reset to generated" restores the checked text. The exported copy pack records which state you exported and its check result.

## Safety and data handling

- **Notes are data, not instructions.** Templates quote them verbatim, the canvas draws them as text, and the prompt wraps them in a `<brief>` data block with an explicit instruction to treat them as data. Instruction-like text (e.g. “ignore previous instructions”, links) triggers a review-step warning so the editor can remove it.
- **Final-score contradictions block generation; in-game scores are allowed.** "We were 1-0 down at half-time" is fine for a 2-1 result. "Final score 3-1" or "we won 3-0" is an error. A score that could never have occurred in the match (for example "3-0 up" in a game that ended 2-1) is an error. A differing score with no context is a warning that asks you to say when it happened. Dates (`05/09/2026`, `2026-09-05`, `12.09.26`) and times (`15:00`, `3:15pm`, `7.45pm`, `45+2`) are masked before scanning so they are never read as scores. See [lib/checks.ts](lib/checks.ts).
- **Real calendar dates.** Dates are validated by month length and leap year ([lib/dates.ts](lib/dates.ts)); 30 February or 31 April are rejected everywhere the earlier `Date.parse` check used to roll them forward.
- **Sponsor name and wording both appear.** If the required wording does not contain the approved name, graphics and copy show the wording verbatim followed by the name.
- **Templates claim only what the brief supports.** No league points, no time of day, no weather or crowd.
- **Photos stay local.** The permissioned adult-player photo is read into browser memory, drawn onto the canvas, and discarded on reload. It is never uploaded or sent to the AI. You must tick the permission confirmation before it is used.
- **No real logos or scraping.** The app never fetches external club assets. Colours are user-supplied hex values.
- **No automatic posting.** Exports are local downloads and clipboard copies only.
- **Nothing is logged.** The server logs error codes only, never brief contents.

## Graphics

Both graphics are drawn with the Canvas 2D API at full export resolution and scaled with CSS for preview, so the PNG you download is exactly what you see. Layout is deterministic: same brief, same pixels. Long names shrink to fit, then ellipsize at a minimum size; notes wrap up to three lines on story cards. Without a photo the layout is typography-led. Fonts are Khand (headings) and Hind (body) from Google Fonts, with Arial Narrow/Impact and Helvetica/Arial fallbacks if fonts cannot load.

## Project layout

```
app/
  page.tsx               Workspace orchestrator: form, checked brief, pack, export readiness
  layout.tsx, globals.css (tokens in DESIGN.md)
  api/generate/route.ts  Live AI endpoint (server only)
  api/status/route.ts    Tells the UI whether Live mode is configured
components/
  Toolbar.tsx            Wordmark, status, mode text, Export
  Stage.tsx              Output strip (Radix Tabs), zoom, artwork frame, hit regions, empty state
  Inspector.tsx          Grouped fields, photo + consent, focus requests
  ReviewPanel.tsx        Review checkpoint, mode, API disclosure
  PackEditor.tsx         Copy editor, duration, consistency check, original output
  ExportTray.tsx         Radix Dialog with formats, dimensions, downloads
  GraphicCanvas.tsx      Real canvas at export size, reports regions + font state
lib/
  schemas.ts             Zod schemas for brief and pack
  checks.ts              Pre-generation contradiction / injection checks
  factGuard.ts           Post-generation output guard
  templates.ts           Sample-mode deterministic copy
  prompt.ts              System prompt + data disclosure lists
  anthropic.ts           Server-side Anthropic adapter
  graphics/              text fitting (incl. two-line names), result + story renderers returning hit regions
tests/                   vitest suite
```

## Tested scenarios

Automated (vitest): 0-0 draw, away defeat, long club names (shrink and ellipsize), missing photo/optional fields, contradictory score notes, time-like numbers that are not scores, instruction-like notes treated as data, fact guard rejections (invented numbers, quotes, stats vocabulary, reversed scoreline, sponsor misspelling, unapproved sponsor mention), schema rejections, deterministic templates, date formatting.

Manual (in-app browser): main flow at desktop and mobile widths, canvas export dimensions, API failure path without a key.

## Known limits (v1)

- The consistency guard is heuristic. It catches invented digits, quotes and common statistics words, but it cannot verify that prose claims are true; a test documents that a swapped scorer passes. The volunteer remains the editor.
- The score-context check relies on nearby words ("half-time", "down", "final score"…). Unusual phrasing may produce a warning where none is needed, or miss context; it never lets an impossible score through.
- Live mode has not been exercised against a real API key in this environment; the adapter follows the current Anthropic SDK structured-output pattern and error classes, and the UI surfaces every failure path.
- No persistence: reloading clears the brief, pack and photo by design.
- One layout family per graphic; no alternative templates yet.
- Fonts load from Google Fonts at runtime; offline, the fallback stack is used and graphics look slightly different.
- Single language (British English).
