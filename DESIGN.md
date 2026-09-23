# Matchday Studio: design system, "Floodlit"

## Direction
A matchday production tool that looks like it belongs at the ground under the lights: a night-time pitch for the workspace, the club's own graphic as the brightest thing on screen, paper documents for the facts and the words, and one volt accent for "do this next". It borrows from stadium scoreboards and team sheets, not from software dashboards. No chat surface, no avatars, no sparkles, no purple.

Volunteers do this on a phone at 10pm, so it is designed phone-first and dark by default.

## Surfaces
| Surface | Where | Feel |
|---|---|---|
| **Night** | Header, tab strip, stage, match details form, download panel | Green-black pitch (`#0A110E`), faint mowing stripes (2% white, 88px bands), two soft floodlight pools from the top corners. |
| **Paper** | Check the facts, the caption editor | White sheet on the pitch, like a team sheet on the dugout bench. |

Components use semantic tokens only (`--bg`, `--surface`, `--text`, `--text-2`, `--line`, `--field-bg`, `--danger`, `--warn`, `--ok`, `--btn-bg`). The `.paper` class re-points them, so any component reads correctly on either surface. Tokens and scales are listed at the top of `app/globals.css`.

## Tokens
| Token | Night | Paper | Use |
|---|---|---|---|
| background | `#0A110E` | `#F1F4F2` | page |
| surface | `#0F1814` | `#FFFFFF` | header, strip, form / sheets |
| surface-2 | `#16221C` | `#F1F4F2` | fields, raised rows |
| text | `#EDF2EE` | `#0E1512` | primary text |
| text-2 | `#A7B7AE` | `#4A5A52` | labels, secondary |
| line | 10% white | `#D6DED9` | hairlines |
| accent | `#D7FF3F` | same | main action, selection, focus. Never in exported artwork unless the club picks it. |
| warn | `#F5C542` | `#7A5D00` | "Check this" / "Needed" highlights, warnings |
| danger | `#FF8A7A` | `#B42318` | errors |
| ok | `#7EE2A0` | `#1B7F4C` | saved confirmations |

Contrast: text-2 on night surface 8.9:1, text on paper 17:1, accent ink on volt 15.5:1. All AA.

## Type
- UI: Instrument Sans, scale 12 · 13 · 14 · 16 · 18 · 20 · 24 · 32. Field labels sentence case, 13px 600.
- Display: Barlow Condensed 800–900, uppercase: wordmark 22, tabs 18, group heads 17, sheet titles 32, start headline 72 (48 on phones).
- Numbers that line up (scoreboard, times, dimensions) use tabular figures.

## Space and shape
- Spacing: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 48 · 64.
- Radius rule: 6px for controls and chips, 12px for panels and sheets, 20px for the top of the phone bottom sheet. Pills (999px) only for transient status: the stage notice, the saved stamp and the toast.
- Touch targets: 48px on phones.

## Composition
**Header.** The wordmark carries one volt kit stripe. Once a match exists, the header becomes a scoreboard: team, two score tiles, team. On the start screen the header sits transparently on the floodlights.

**Start screen (desktop).** Split: headline, one line of help (under 20 words), Your club, What happened?, Make my post and two text links on the left; the live Scoreline example on the right, turned 1.5°, over a faint centre circle (the only pitch marking). Phones stack it: form first, example below.

**Workspace (desktop ≥ 900px).** Header 60px · tab strip 48px (Feed post · Story · Caption & script, plus Style and Actual size) · floodlit stage with the graphic · match details panel 360px on the right.

**Phones.** The graphic fills the screen. A sticky bottom bar holds **Edit details** and the one primary button. The form is a bottom sheet (86% height, handle, backdrop, Done, Escape). On Check the facts the sheet's own action row is the sticky bar. The primary button leaves the header on phones so there is only ever one.

## Graphics: two styles, one set of facts
- **Scoreline** (default): a scoreboard. Result word first in the club accent, one row per team with the score in a block (winner's block in the accent), the first match moment (after Make my post, the scorers), the next game bar, the sponsor strip.
- **Classic**: the original centred composition. Its export is pixel-stable, and a draw-call trace test proves it.

The Style toggle switches both graphics. Both styles use the same fitting rules and are deterministic. The preview canvas is the export.

## Motion
- **The build (the demo moment).** After Make my post the frame settles in (420ms), then the graphic builds: score (0–280ms), scorers (180–440ms), next game (340–600ms). Each layer fades in and rises 36px. It is drawn by the renderer itself, so the final frame is exactly the export. The "We filled in N details" notice slides in once the build ends.
- Panels and sheets 260ms; hover and selection 160ms; buttons press down 1px.
- `prefers-reduced-motion` removes all of it: the graphic appears complete and the toast simply shows.

## States
- **Empty:** the start screen; "Some details are missing, so placeholders are shown" as a quiet pill under a draft graphic.
- **Needs attention:** amber field highlights ("Needed", "Check this") and "N to check" on collapsed groups.
- **Loading:** while AI writing runs, the sheet shows the shape of the three text boxes.
- **Error:** a titled block ("Couldn't write the post") with the specific reason.
- **Success:** a volt toast ("Feed post image saved", "Post written…") and a green "Downloaded at 21:04" stamp on the row. The toast text also goes to the screen-reader status region.

## Rules that stay
- One primary (volt) button per screen: Make my post → Next: write the post → Write the post → Download.
- Hide what isn't needed yet. Warnings only when something is wrong, next to the thing that is wrong.
- Plain English. No internal terms (brief, fixture, schema, guard, CTA).
- The visible control count of each screen must not go up. It is measured with the same script before and after every design change.
- The artwork uses the middle dot as its only separator.
