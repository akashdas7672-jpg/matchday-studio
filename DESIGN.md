# Matchday Studio — design plan: "The Matchday Press"

## Direction
An artwork-first editing workspace that borrows the hierarchy of independent football magazines, printed team sheets and a professional image editor: oversized condensed sports type on the artwork, compact editorial controls in the chrome, one big canvas to judge, and a narrow inspector. No chat surface, no avatars, no welcome hero above the tool.

## Composition (desktop ≥ 900px)
```
┌──────────────────────────────────────────────────────────────┐
│ TOOLBAR  wordmark · match status · mode text · Export        │ 52px
├───────────────────────────────────────┬──────────────────────┤
│ OUTPUT STRIP  Result · Story · Copy   │ INSPECTOR            │ 44px
├───────────────────────────────────────┤  Match facts         │
│                                       │  Match story         │
│           ARTWORK STAGE               │  Next fixture        │
│      (one graphic, fit / 100%)        │  Brand & sponsor ▸   │
│                                       │                      │ 340px
└───────────────────────────────────────┴──────────────────────┘
```
Mobile (< 900px): toolbar, output strip, full-width stage, bottom bar with Preview / Edit. Edit opens the inspector as a full-screen panel with a 44px close control.

Start screen: the headline, a **Your club** field, a **What happened?** box, one primary button (**Make my post**) and two links (**Fill in the details myself**, **See an example**), next to a live render of the fictional example labelled "Example" (with its burned-in fictional tag). Nothing pretends to be the user's own result.

## Signature moment
Result ↔ Story reframes the same match. The frame animates its aspect ratio (180ms) while the incoming composition fades in (180ms, 0.985 → 1 scale). Output strip, zoom and inspector do not move. Each composition is laid out for its ratio: the story uses the vertical room for the three match notes and the next fixture; the result puts everything on the score.

## Tokens
| Token | Value | Use |
|---|---|---|
| `--ws` | `#E9EDF0` | workspace background |
| `--surface` | `#FFFFFF` | editing surfaces, inspector, sheets |
| `--ink` | `#111827` | primary text, wordmark, primary buttons |
| `--ink-2` | `#52606D` | secondary text, labels |
| `--accent` | `#D7FF3F` | selection (active tab, hit-region hover, focus) and the main action only |
| `--line` | `#CBD2D9` | hairlines |
| `--line-strong` | `#9AA5B1` | borders on controls |
| `--danger` / `--danger-bg` | `#B42318` / `#FDECEC` | errors |
| `--warn` | `#8A6A00` | warnings (left border only; surfaces stay white) |
| `--ok` | `#1B7F4C` | success |
| `--radius` / `--radius-sm` | `6px` / `4px` | corners |
| `--font-ui` | Instrument Sans, system sans | all UI text |
| `--font-display` | Barlow Condensed 700–900, Arial Narrow, Impact | wordmark, tab labels, artwork headlines |
| `--t-fast` | `160ms` | selection, hover |
| `--t-reframe` | `180ms` | Result ↔ Story reframing, panel changes |

Type scale (UI): 12 / 13 / 14 / 16 / 20 (Instrument Sans). Display (chrome): 22 wordmark, 18 tab labels. Long text is always in the UI font.

Contrast: ink on workspace 14.6:1, ink-2 on white 6.0:1, ink on accent 15.5:1, white on ink 17.6:1. All AA.

## App colours vs club colours
The chrome uses the tokens above. The artwork uses the club's chosen background and accent colours plus fixed white/near-black for legibility. The product accent yellow never appears in exported artwork unless the user picks it.

## Editing
- Inspector groups: Match facts, Match story, Next fixture, Brand & sponsor (collapsed; holds sponsor, then "Colours and photo" disclosure).
- Clicking a labelled region on the artwork focuses the matching field (and opens the inspector on mobile). The same fields are always reachable as normal form controls.
- Artwork updates immediately from the form. Copy generation is a separate, deliberate step behind the review checkpoint; changing colours or facts never calls the API. If facts change after copy was checked, the Copy tab says so and offers "Re-check facts".
- Export tray: format, dimensions, explicit download per item; disabled until fonts have settled and both canvases have rendered; warns about edited copy and fictional data.

## Motion & states
150–220ms only; `prefers-reduced-motion` collapses to near-zero. Meaningful loading (fonts, live generation), error (validation, API), empty and export-started states. No fake delays.

## Simplification rules (2026-09-23)
- One primary (yellow) button per screen: Make my post → Next: write the post → Write the post → Download.
- Hide what isn't needed yet: the form is hidden on the start screen; one form group open at a time with summaries; edit tools appear only after an edit.
- Warnings appear only when something is wrong, next to the thing that is wrong. No "all clear" panels.
- Plain English in the UI: no internal terms such as brief, fixture, schema, guard, provenance, CTA.
- No decorative motion. The only animation is the loading spinner. No third-party UI components beyond Radix primitives.

Field labels are sentence case. Condensed caps are reserved for the wordmark, group heads and sheet titles. The artwork uses the middle dot as its only separator.
