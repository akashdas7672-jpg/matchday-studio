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

**Sponsors area.** Same night workspace, a column up to 1040px. Screen titles are display type (44, 34 on phones) with a back link above. The contract is a **paper** sheet (sticky beside the lines on desktop, a capped scrolling panel on phones); suggested promises are marked in warn-amber, ticked ones in volt (a selection), confirmed ones in green. Promise lines are raised night panels with one tick each: "Matches the contract". Progress is a **fill bar**: solid green = checked, green stripes = live and waiting for a check, outline = made but not posted, empty track = still to do; the same facts are always written underneath, so colour is never the only signal. Checked tallies use display numerals like the scoreboard, and green, never volt, since volt stays for the one main action. The report is a document: a night cover with the volt kit stripe, then paper.

## Graphics: two styles, one set of facts
- **Scoreline** (default): a scoreboard. Result word first in the club accent, one row per team with the score in a block (winner's block in the accent), the first match moment (after Make my post, the scorers), the next game bar, the sponsor strip.
- **Sponsor strip with partners.** When the season's deals put more sponsors on a graphic, the strip keeps the main sponsor's line (with its logo, if any) on the left, and the partners on the right after a hairline, under a small tracked PARTNER(S) label: logo, then name, separated by middle dots. With one text sponsor and no logo the strip is untouched.
- **Classic**: the original centred composition. Its export is pixel-stable, and a draw-call trace test proves it.

The Style toggle switches both graphics. Both styles use the same fitting rules and are deterministic. The preview canvas is the export.

## Motion
Matchday Studio should move like a broadcast graphics package: things arrive with weight, land on a beat and then stay still. **Every animation has one job**: guide attention, confirm an action, or show cause and effect. If a movement can't name its job, it doesn't ship.

### Tokens
Defined once in `lib/motion.ts` and mirrored in `app/globals.css` (a test keeps them identical). No one-off durations or curves anywhere else.

| Token | Value | Use |
|---|---|---|
| `--dur-fast` | 150ms | Hover, press, selection, small confirmations, every exit |
| `--dur-base` | 280ms | One thing arriving or moving: flaps, the result word, panels, sheet snaps, cross-morphs |
| `--dur-hero` | 800ms | One-off scene moments: floodlights warming up, start screen to stage |
| `--ease-out` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Snappy: presses, hovers, exits, small slides |
| `--ease-spring` | `linear(…)` from a damped spring (stiffness 200, damping 17, ~9% overshoot) | Arrivals that land: result word, flaps, stamp, toast, sheet snap. Falls back to `cubic-bezier(0.34, 1.4, 0.64, 1)` without `linear()` support |
| `--ease-inout` | `cubic-bezier(0.65, 0, 0.35, 1)` | Large moves: shared-element morph, wipes, style cross-morph |

Derived, not new tokens: sequences step on a **75ms stagger grid** (half of fast). The sheet's fling uses the same spring, seeded with the finger's velocity. The loading skeleton cycles every 2 × hero.

### Rules
- Animate only `transform` and `opacity` (and pixels inside the canvas). Nothing animates size, position or colour through layout.
- Nothing blocks input. Every sequence can be interrupted: clicking the graphic skips the build, typing cancels demo mode, a drag grabs the sheet mid-flight.
- Nothing loops forever except the loading skeleton while AI writing runs.
- The export never contains motion. The build plays over the canvas, and its final frame is the export draw itself.
- `prefers-reduced-motion`: everything is instant, or a single fast fade where a change would otherwise be missed. Demo mode fills the text at once.
- Budget: steady ~60fps with Chrome CPU throttling at 4× on a 375px viewport. Sequences run on the compositor (Web Animations on transform and opacity), so main-thread work never stalls a moment in flight.

### Measured
Production build, headless Chrome, 375px with 4× CPU throttling, frames timed with `requestAnimationFrame` and long-animation-frame entries:
- Header flaps, sheet drags and flings: steady 16.7ms, no long frames.
- The build, the style and view cross-morphs: steady 16.7ms once moving; the click itself costs one 60–85ms frame (the React update inside the view-transition callback) before anything moves.
- Floodlight warm-up: one 53ms frame at page load (hydration), which doesn't affect the compositor-driven fade.
- The build's final frame is pixel-identical to a reduced-motion run of the same input (at 375 and 1440).

### Tech
CSS transitions and keyframes for states, the Web Animations API for sequences and physics, the View Transitions API for shared-element and cross-morph moments (with a Web Animations fallback), and the existing canvas renderer for everything inside the graphic. No animation library.

### The moments
| # | Moment | Job | Motion |
|---|---|---|---|
| 1 | **The build** after Make my post | Show cause and effect: your sentence becomes this graphic | A broadcast reveal, 1200ms, click to skip. Score tiles flip like a scoreboard (base, spring, one stagger apart) · the result word slams in (base, spring, from 150% scale) · scorers slide in one by one (base, out, one stagger apart) · the next-game bar wipes across (base, in-out) · one volt flash sweeps the frame, "full time" (fast). Coming from the start screen it starts as the morphing frame lands (7 stagger steps in). A stand-in shows the base image while the real canvas does its normal export draw underneath; at the end the overlays are removed, so what stays is the export draw itself. |
| 2 | **Start → stage** | Guide attention: the example you looked at becomes your post | The example graphic morphs into the stage graphic's position and size (hero, in-out), a shared-element view transition. Fallback: the same move with Web Animations. |
| 3 | **Scoreboard header** | Confirm the edit: the header follows the score as you type | Each score tile is a split-flap: the old number's top flap falls, the new one's bottom flap drops into place (fast + base, spring). |
| 4 | **Style toggle** | Show cause and effect: same facts, new composition | Classic ↔ Scoreline cross-morph: the old style scales up slightly and fades, the new one settles in from 98% (base, in-out). Feed ↔ Story ↔ Caption and Actual size use the same cross-morph, reshaping the frame (this replaced the old width/height transitions). |
| 5 | **The pitch** | Set the scene once, then add depth | Floodlights warm up on first load (hero: a quick sodium flicker, then full). Desktop with a mouse only: stripes and floodlights drift a few px with the pointer (4px stripes, 8px lights). Never on phones or touch. |
| 6 | **Micro-interactions** | Confirm actions | Buttons compress to 97% on press (fast, out) and spring back. "Check this" fields pulse once when they appear, then stay still. The Downloaded ✓ stamp lands with weight (base, spring, from 160% and −6°). The toast slides up and settles (base, spring), then leaves (fast). |
| 7 | **Phone bottom sheet** | Direct manipulation: the form is a physical sheet | Follows the finger 1:1 with rubber-banding past the top; on release it projects the fling and snaps to closed, half or full with a velocity-seeded spring (base). The backdrop tracks the sheet. |
| 8 | **Demo mode** `/?demo=1` | For recording the demo video | After the floodlights warm up, types "Riverside Athletic" and the example sentence at human speed (one stagger step per character, uneven, a fast beat at punctuation; seeded so every take is identical), visibly presses Make my post, and the morph and build play: about 13s from load to the finished graphic. Only with the URL flag. Any real key or tap cancels it. |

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
