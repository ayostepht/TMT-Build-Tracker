---
name: TMT Build Tracker
description: Build tracker for makers 3D-printing MakeGood TMT chairs; the design system as built on edge, December 2026.
colors:
  paper: '#f4f5f8'
  card: '#ffffff'
  ink: '#161a2b'
  muted: '#5b6276'
  line: '#dde0e8'
  field-line: '#7a8196'
  accent: '#2b3f9e'
  accent-soft: '#e7eafb'
  ok: '#1e764b'
  ok-soft: '#e1f3e9'
  warn: '#9c5600'
  warn-soft: '#fbeedb'
  bad: '#b3261e'
  bad-soft: '#fbe5e3'
  run: '#196cab'
  run-soft: '#e0eefa'
  on-fill: '#ffffff'
typography:
  display:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', system-ui, sans-serif"
    fontSize: '34px'
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: '0.01em'
  headline:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', system-ui, sans-serif"
    fontSize: '22px'
    fontWeight: 600
    letterSpacing: '0.01em'
  title:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', system-ui, sans-serif"
    fontSize: '18px'
    fontWeight: 600
    lineHeight: 1
    letterSpacing: '0.02em'
  body:
    fontFamily: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '15px'
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '12px'
    fontWeight: 600
    lineHeight: 1
    letterSpacing: '0.08em'
  mono:
    fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, monospace"
    fontSize: '13px'
    fontWeight: 400
    lineHeight: 1.3
rounded:
  sm: '4px'
  md: '6px'
  lg: '9px'
  xl: '14px'
  pill: '999px'
spacing:
  sp-1: '2px'
  sp-2: '4px'
  sp-3: '6px'
  sp-4: '8px'
  sp-5: '10px'
  sp-6: '12px'
  sp-7: '14px'
  sp-8: '16px'
  sp-9: '18px'
  sp-10: '24px'
components:
  button:
    backgroundColor: '{colors.card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.md}'
    padding: '8px 14px'
  button-hover:
    backgroundColor: '{colors.accent-soft}'
  button-primary:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.on-fill}'
    rounded: '{rounded.md}'
    padding: '8px 14px'
  button-ghost:
    textColor: '{colors.accent}'
    rounded: '{rounded.md}'
    padding: '8px 14px'
  button-ghost-hover:
    backgroundColor: '{colors.accent-soft}'
  button-danger:
    backgroundColor: '{colors.card}'
    textColor: '{colors.bad}'
    rounded: '{rounded.md}'
    padding: '8px 14px'
  button-danger-solid:
    backgroundColor: '{colors.bad}'
    textColor: '{colors.on-fill}'
    rounded: '{rounded.md}'
    padding: '8px 14px'
  badge:
    backgroundColor: '{colors.card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.pill}'
    padding: '6px 12px'
  badge-ok:
    backgroundColor: '{colors.ok-soft}'
    textColor: '{colors.ok}'
    rounded: '{rounded.pill}'
  badge-pressed:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.paper}'
    rounded: '{rounded.pill}'
  pill-link:
    backgroundColor: '{colors.card}'
    textColor: '{colors.accent}'
    rounded: '{rounded.pill}'
    padding: '4px 12px'
  segmented:
    backgroundColor: '{colors.accent-soft}'
    textColor: '{colors.ink}'
    rounded: '{rounded.lg}'
    padding: '4px'
  segmented-selected:
    backgroundColor: '{colors.card}'
    textColor: '{colors.accent}'
    rounded: '{rounded.md}'
    padding: '12px 16px'
  card:
    backgroundColor: '{colors.card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.lg}'
    padding: '18px'
  modal:
    backgroundColor: '{colors.card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.xl}'
    padding: '16px'
    width: 'min(520px, calc(100vw - 32px))'
  input:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.ink}'
    rounded: '{rounded.md}'
    padding: '10px'
  part-row:
    backgroundColor: '{colors.card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.lg}'
    padding: '10px 12px'
  toast:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.paper}'
    rounded: '{rounded.lg}'
    padding: '10px 12px 10px 16px'
---

# Design System: TMT Build Tracker

This file records the interface **as it is in the code on `edge`** (December 2026), including
where it is not uniform. It is a description, not a plan: nothing here proposes a redesign.
The source of every value is `src/app.css` (tokens and shared classes) and the `<style>`
blocks of the Svelte components; where this file and the code disagree, the code is right and
this file needs a refresh. Who the app is for and what it must never do is in `PRODUCT.md`.

## Overview

**Creative North Star: "The Workshop Clipboard"**

The app looks like a job sheet clipped next to a printer. Headings are set in a condensed
face like the labels on a form, the page is cool grey paper with white cards on it, and the
ink is a dark navy. Colour is kept for meaning: one blue for what you can press and where you
are, and four status colours (green printed, blue printing, amber needs attention, red failed
or destructive), each with a pale tint for backgrounds. Nothing is decorative; there are no
gradients, illustrations or images apart from the 3D chair, the plate diagrams, camera
pictures and makers' photos.

Depth is almost absent on the page. Cards are flat with a 1px hairline; shadows appear only on
things that float above the page (a selected segment, menus, toasts, dialogs, bottom sheets).
The same holds in dark mode, which is a full second colour set that follows the operating
system. There is no theme switch in the interface.

The system is built phone first, because the maker is standing at the printer with one hand
free. On a phone a build's sections become a fixed bottom tab bar, dialogs become bottom
sheets, grids stack, and everything pressable is at least 40 to 44px tall. The desktop keeps a
denser layout with smaller controls for the chapter lead planning a build.

**Key Characteristics:**

- Condensed headings (Barlow Condensed 600) over a plain humanist body (IBM
  Plex Sans 15px); IBM Plex Mono only for file names and small technical values.
- One accent (`accent`) for actions, links, selection and focus; four status colours with
  soft tints; state is always also written in words.
- Flat bordered surfaces on paper; shadow only on floating layers.
- Small radii that grow with the size of the thing: 4px, 6px, 9px, 14px, plus full pills.
- A tight 2 to 24px spacing scale; dense rows on desktop, 44px touch targets on touch screens.
- Light and dark themes with the same roles, both checked for contrast by a unit test.
- Native platform pieces (`<dialog>`, popover, `<details>`, `<select>`) instead of custom
  overlays and dropdowns.

## Colors

A cool grey-and-navy base with one blue accent and four status colours; every solid colour has
a pale "soft" partner used as its background tint.

The frontmatter holds the light theme. The dark theme uses the same token names with these
values (`src/app.css`, written twice: once for the OS preference and once for
`data-theme="dark"`; `src/lib/domain/design-tokens.test.ts` fails if the two differ).

| Token                | Light                 | Dark                  | Role                                                                      |
| -------------------- | --------------------- | --------------------- | ------------------------------------------------------------------------- |
| `paper`              | `#f4f5f8`             | `#0f1220`             | Page background; also the fill of form fields and inset panels            |
| `card`               | `#ffffff`             | `#181c2e`             | Cards, rows, dialogs, menus, buttons                                      |
| `ink`                | `#161a2b`             | `#e8eaf3`             | Text; the fill of toasts and of a pressed toggle badge                    |
| `muted`              | `#5b6276`             | `#9aa1b8`             | Secondary text, labels, hints, inactive tabs                              |
| `line`               | `#dde0e8`             | `#2a3047`             | Hairlines of cards and dividers, progress track (decorative, about 1.3:1) |
| `field-line`         | `#7a8196`             | `#6c748f`             | Border of inputs and selects (3:1 on paper and card)                      |
| `accent`             | `#2b3f9e`             | `#8ea0ff`             | Primary buttons, links, selected tab and segment, focus ring              |
| `accent-soft`        | `#e7eafb`             | `#232a4d`             | Hover fill, segmented track, selected menu item                           |
| `ok` / `ok-soft`     | `#1e764b` / `#e1f3e9` | `#5fd39a` / `#173327` | Printed, done, connected                                                  |
| `warn` / `warn-soft` | `#9c5600` / `#fbeedb` | `#f0b05a` / `#3a2c15` | Needs attention, banners, offline                                         |
| `bad` / `bad-soft`   | `#b3261e` / `#fbe5e3` | `#ff8a80` / `#3d1c1a` | Failed, reprint, errors, destructive actions                              |
| `run` / `run-soft`   | `#196cab` / `#e0eefa` | `#6cb8f5` / `#16304a` | Printing now                                                              |
| `on-fill`            | `#ffffff`             | `#0f1220`             | Text and icons on a solid accent, ok, bad or run fill                     |

### Primary

- **Accent blue** (`accent`): the only colour that means "you can act here" or "you are
  here". Primary buttons are filled with it; ghost buttons, sentence links, the selected tab,
  the selected segment and the 2px focus ring are drawn in it.
- **Accent soft** (`accent-soft`): hover background of every secondary button, badge and menu
  item, and the track of the segmented control.

### Neutral

- **Paper** and **Card**: two surface levels only. Fields sit on a card with a paper fill, so
  they read as recessed.
- **Ink** and **Muted**: two text levels only.
- **Line** and **Field line**: `line` is decorative (cards, dividers); `field-line` is the
  darker border used where the border is the only sign that something is a control.

### Status

- **OK green**, **Warn amber**, **Bad red**, **Run blue**: used as text on their soft tint
  (badges, banners, error boxes), as a 5px left edge on part rows, as dots, and as progress
  fills. They are never used for decoration.

### Domain colours

Outside the core set, `src/app.css` defines small groups for specific drawings, each with
light and dark values: the plate bed (`--bed`, `--bed-dot`, `--bed-line`, `--bed-edge`,
`--bed-text`), charts (`--chart-good`, `--chart-bad`, `--chart-todo`, `--chart-grid`), the
print planner's bands and bars (`--plan-band`, `--plan-band-edge`, `--plan-bar`,
`--plan-bar-edge`, `--plan-bar-pinned`) and the planner timeline (`--ptl-idle`, `--ptl-other`,
`--ptl-other-edge`, `--ptl-now`, `--ptl-edge`, `--ptl-on-light`, `--ptl-on-dark`). Filament
colours are data: they come from the filament catalogue and the maker's design, shown through
swatches with a 1px inner ring (`--ring-swatch`) and a diagonal stripe for TPU
(`--tpu-stripe`).

### Named Rules

**The Words With Colour Rule.** A status colour never carries meaning alone: the state is
also in the text ("Printed", "Reprint", "Not connected"). This is written into the badge's
own comment in `src/app.css` and holds across the app.

**The Tested Contrast Rule.** Text on surfaces reaches 4.5:1, the focus ring and field borders
3:1, in both themes; `design-tokens.test.ts` enforces it. A new colour token goes through
that test.

### As built, not uniform

- A few colours are written as literals in components instead of tokens: `#1b2033` for the
  ink of plate diagrams and legends (`PlateDiagram.svelte`, `PlateLegend.svelte`), `#0c0e16`
  for the camera stage (deliberately dark in both themes), and `#fff` / `#000` in about a
  dozen places.
- `--scrim-strong` is defined in all three colour blocks and used nowhere.
- `on-fill` exists for text on solid fills, but some newer components use `paper` for the
  same job (for example the planner list's Start button).
- `color-mix()` is used ad hoc (14 places) for one-off tints that have no token.

## Typography

**Display Font:** Barlow Condensed (500, 600, 700), with Arial Narrow and system-ui as
fallback. Used for `h1` to `h3`, the brand, the build tabs and a few figures.
**Body Font:** IBM Plex Sans (variable, 400 to 600), with the system UI font as fallback.
**Mono Font:** IBM Plex Mono (400, 500), with ui-monospace and Menlo as fallback.

All three are self-hosted from `static/fonts/` (SIL OFL); the app makes no request to a font
service. The condensed display face gives headings the look of printed form labels and lets
long plate and part names fit a phone width; the body stays plain and legible at small sizes.

### Type scale

Eight steps, as custom properties in `src/app.css`: `--fs-xs` 12px, `--fs-sm` 13px, `--fs-md`
14px, `--fs-base` 15px, `--fs-lg` 18px, `--fs-xl` 22px, `--fs-2xl` 28px, `--fs-3xl` 34px.
`--fs-field` (16px) is not a step: it is the floor for form fields on touch screens, because
iOS zooms the page when a focused field is smaller.

### Hierarchy

- **Display** (`h1`: 600, 34px, line-height 1.05, 0.01em; 28px at 760px and below): one page
  title per screen.
- **Headline** (`h2`: 600, 22px, 0.01em): section and card titles, dialog titles.
- **Title** (build tabs and some `h3`: 600, 18px, line-height 1, 0.02em): the tab bar; card
  sub-headings.
- **Body** (400, 15px, line-height 1.45): everything else. 14px (`--fs-md`) for buttons,
  hints (`.muted`), banners and list text; 13px (`--fs-sm`) for field labels, badges, metadata
  and small buttons.
- **Label** (`.kicker`: 600, 12px, line-height 1, 0.08em, uppercase, muted): the small
  caption above a heading or group. `.sect-h` is a second label style (15px display face,
  uppercase, 0.05em, muted).
- **Mono** (400, 13px, line-height 1.3): file names in a `code` chip on paper, and small
  technical values.
- **Numbers**: `font-variant-numeric: tabular-nums` (`.num`, and directly on timers, weights
  and counts) so figures line up.

Weights in use are 400, 500, 600 and 700; 600 is the workhorse (about three quarters of all
explicit weights), used for names, buttons that navigate, selected states and headings.

### Named Rules

**The 16 Pixel Field Rule.** On a coarse pointer every text field, select and textarea is
16px, set globally with `!important`. Never work around it with a smaller size.

### As built, not uniform

- `h3` has no global size: it takes the browser default (about 17.5px) unless a component
  sets one, and components set 14px, 18px and 22px in different places.
- Uppercase labels use four letter-spacings (0.04, 0.05, 0.06 and 0.08em) for what is the
  same role.
- Font sizes below the scale are written as literals in dense drawings: 10 and 11px in the
  planner views (`PlanAgenda`, `PlanCalendar`, `PlanGantt`), 6 to 7px inside the plate diagram
  SVG, and 44 / 56px for the error page's code.
- `var(--f-head)` is used in two landing components (`landing/LandingBoard.svelte`,
  `landing/NextUpCard.svelte`) but no such token exists, so those `font` declarations are
  dropped by the browser and the text inherits its font.
- One weight of 800 (`PlanAgenda`) although no 800 font file is shipped.

## Layout

**Container.** Every signed-in page sits in `.wrap`: one column, 1080px maximum, centred,
16px side padding, 18px between blocks and 64px at the bottom. The Design tab of a build is
the exception: it widens the same container to 1680px and turns the page into a fixed work
area on desktop. Narrow single-purpose pages use `.narrow` (560px); the sign-in card is 440px.
Reading text is capped between 62ch and 52rem depending on the page.

**Breakpoints.** Three constants, stated in `src/app.css` with the note "Do not add other
widths":

- **phone**: `max-width: 760px` / `min-width: 761px`. Phone shell, bottom tab bar, bottom
  sheets, stacked grids, smaller `h1`.
- **desktop**: `min-width: 900px` / `max-width: 899px`. The two-column design workspace and
  side panels.
- **wide**: `min-width: 1440px`. Extra room for the viewer and galleries (used once today).

Two more conditions matter as much as width: `(pointer: coarse)` decides touch sizes (it is
the most used media query in the code, ahead of the phone width), and the top bar uses a
container query on its own width to decide what to shorten.

**Spacing.** Ten steps: `--sp-1` 2px, `--sp-2` 4, `--sp-3` 6, `--sp-4` 8, `--sp-5` 10,
`--sp-6` 12, `--sp-7` 14, `--sp-8` 16, `--sp-9` 18, `--sp-10` 24. Hairlines (1px) and layout
sizes above 24px are written as literals by design. Gaps inside a control are 6 to 8px, inside
a card 10 to 12px, between cards and page blocks 18px.

**Grids.** Layout is CSS grid with `minmax(0, 1fr)` columns so long names cannot widen the
page. Repeating content uses `repeat(auto-fit, minmax(…, 1fr))` (filament tiles 190px, "now
printing" cards 300px, planner printer cards 420px). Two-column forms (`.form-grid`) and the
part row's four columns collapse to one or two at the phone breakpoint.

**App shell.** Desktop: one top row with the brand, the main navigation (Builds menu, Studio,
Designs, Printers, Stats, Help), the chapter selector and the account menu. Inside a build, a
sticky tab row under it (Overview, Design, Print, Files, Finish, Activity, Stats, Settings)
and, on the Print tab, a sticky toolbar under that. Phone: one row (brand, chapter selector,
menu button) with everything else in a panel; the build's tabs move to a fixed bottom bar
(56px plus the safe area, icons over 12px labels). `--bottom-bar-h` tells anything fixed to
the bottom how much room the bar takes.

**Mobile-first rules in force.**

- Pressable things are at least 44px tall on a coarse pointer (`.btn`, `.btn.sm`, menu items,
  status badges), and 40px at phone width for the remaining small controls. A compact
  `.pill-link` keeps its small look and gets a 44px hit area from a pseudo-element.
- Sideways scrollers (tabs, tables, timelines) set `overscroll-behavior-x: contain` so a
  swipe does not drag the page or trigger the browser's back gesture.
- Safe-area insets are respected at the bottom (tab bar, sheet footers).
- Screens are checked at 390px and at 1440, 1920 and 2560px (also at 125 and 150% scale), in
  light and dark.

### As built, not uniform

- Despite the rule, other widths are in use: 400, 480, 520 (five places), 560, 640, 720, 901
  and 1000px (three places), mostly on the stats pages, setup, the pieces library and a few
  pickers.
- Touch minimums vary: 44px is the most common, but 40, 36 and 32px minimum heights are all
  widespread, and the phone-width rules (40px) and coarse-pointer rules (44px) overlap.
- About a quarter of the padding, gap and margin declarations in components use literal
  pixels instead of `--sp-*` (the toast and the app shell's top bar are written entirely in
  literals).
- `.wrap` is declared twice in `src/app.css` with identical values.
- Dialog widths have no scale: 460, 520 (the default), 760, 900, 960, 980 and 1100px are all
  set per component.
- Stacking order has no tokens. Values in use: 1 to 6 inside components, 10 (tab row), 15 and
  20 (design panel, bottom tab bar), 30, 40 (menus), 100, 1000 (drag ghost), 2000 (toasts),
  3000 (navigation progress line), 4000 (skip link). Dialogs and the status menu avoid the
  question by using the browser's top layer.

## Elevation & Depth

The page is flat. Surfaces are separated by tone (card on paper) and a 1px `line` border, not
by shadow. Shadow means "this floats above the page", and there are four levels. In dark mode
the shadows are close to invisible, so nothing relies on a shadow alone: floating layers also
have a border, and the selected segment also has an accent underline.

### Shadow Vocabulary

- **Level 1** (`--shadow-1`: `0 2px 8px rgb(0 0 0 / 0.2)`): the selected option of a
  segmented control, small floating chips and toggles.
- **Level 2** (`--shadow-2`: `0 8px 24px rgb(0 0 0 / 0.2)`): menus, the status menu, toasts,
  sticky floating bars.
- **Level 3** (`--shadow-3`: `0 20px 60px rgb(0 0 0 / 0.35)`): modal dialogs.
- **Sheet** (`--shadow-sheet`: `0 -6px 30px rgb(0 0 0 / 0.3)`): a dialog anchored to the
  bottom edge on a phone.
- **Swatch ring** (`--ring-swatch`: `inset 0 0 0 1px rgb(0 0 0 / 0.12)`): keeps a pale
  filament swatch visible on a pale card. Not elevation.
- **Inset outlines**: `inset 0 0 0 1px` or `2px` in `accent` or `bad` mark a selected or
  invalid tile without changing its size; `inset 0 -2px 0 var(--accent)` underlines the
  current navigation link and segment.

The backdrop of a dialog is `--scrim` (black at 50%).

### Motion

Motion is small and functional: 0.12 to 0.18s transforms on button arrows and disclosure
carets, 0.15s opacity fades, 0.3s on progress bar widths, a 2s outline fade (`.flash`) when
the app scrolls to a row, and a sliding 3px line at the top during navigation. There are no
easing or duration tokens. Every animation has a `prefers-reduced-motion` override.

## Shapes

Corners are slightly rounded and get rounder as the object gets bigger: 4px (`--r-sm`) for
code chips and tiny tags, 6px (`--r-md`) for buttons, inputs, menu items and small tiles, 9px
(`--r-lg`) for cards, rows, banners, menus and toasts, 14px (`--r-xl`) for dialogs and sheets.
`--r-pill` is for badges and pill links; full circles are for dots, swatches and the "i"
button. 6px and 9px account for most corners in the app.

Borders are 1px `line` on surfaces and 1px `field-line` on controls. Thicker strokes carry
meaning: a 5px left edge on a part row shows its status, a 3px bottom (desktop) or top (phone)
edge marks the current tab, a 2px top rule separates printers in the planner list, and a
dashed border marks an empty state or a secondary detail area.

Icons are few: inline SVG line icons (stroke 1.8, round caps, `currentColor`) in the phone tab
bar and the menu button, and text glyphs elsewhere (`→`, `←`, `▾`, `×`, an italic "i").
There is no icon library.

### As built, not uniform

- Some components write radii as literals (1, 2, 4, 7, 8 and 999px) or give a token a wrong
  fallback (`var(--r-md, 8px)`, though `--r-md` is 6px).

## Components

Four shared primitives carry the `ds-` prefix (segmented control, card, badge, modal). They
were introduced to replace older per-component versions, and `src/app.css` says not to bring
the old names back. Buttons, pill links, fields, tabs and rows are older global classes
without a prefix. Component styles use their own prefixed class names (`plv-`, `sb-`, `tb-`,
`tpu-sw-`), because short global names such as `.bar`, `.head`, `.chip`, `.group`, `.dot`,
`.more`, `.brand` and `.tabs` leak into components.

### Buttons

Plain and compact: a bordered white rectangle that tints blue on hover.

- **Shape and size:** 6px radius, 1px border, padding 8px 14px, 14px text, inline-flex with a
  6px gap. `.btn.sm`: padding 4px 10px, 13px text. At least 44px tall on a coarse pointer
  (both sizes), 40px at phone width.
- **Default (`.btn`):** card fill, `line` border, ink text. Hover: `accent` border,
  `accent-soft` fill.
- **Primary (`.btn.primary`):** `accent` fill and border, `on-fill` text. Hover: 12% brighter.
- **Ghost (`.btn.ghost`):** no border or fill, `accent` text, weight 600. Hover: `accent-soft`.
- **Danger (`.btn.danger`, `.btn.danger.solid`):** `bad` border and text, or a solid `bad`
  fill for the final confirmation. `.danger-zone` gives a card a `bad` border.
- **Go and back (`.btn.go`, `.btn.back`):** weight 600 with a `.btn-arrow` (`→` after the
  label, `←` before it) that slides 2px on hover. `.step-next` right-aligns the forward
  button at the end of a step.
- **Disabled:** 55% opacity, default cursor.
- **Focus:** the global ring, 2px `accent` with a 2px offset, on every focusable element.

Actions are buttons or clickable badges; text links appear only inside sentences (underlined
with a 35% tint that becomes solid on hover).

### Badges and pill links

- **Badge (`.ds-badge`):** a pill with 13px text, weight 500, padding 6px 12px, card fill and
  `line` border. `--sm` is 12px with 2px 8px padding. Tones `--accent`, `--ok`, `--warn`,
  `--bad`, `--run` put the colour on its soft tint with no border; `--solid` is a filled
  accent. As a `<button>` it is a toggle (`aria-pressed="true"` fills it with ink) and as an
  `<a>` a link; both tint on hover.
- **Pill link (`.pill-link`):** an older clickable pill with nearly the same look (padding
  4px 12px, weight 500, accent text when it is a link).
- **Status badge (`StatusBadge.svelte`):** a badge that opens a menu to change a part's
  status. The menu is a manual popover in the top layer: card fill, 9px radius, level 2
  shadow, items 36px tall (44px on touch) with an `accent-soft` hover.
- **Role chip, swatch (`RoleChip`, `Swatch`, `.sw`, `.mini`):** round filament swatches (30px
  with a 2px border, or 10px inline), striped for TPU, next to the filament's name.

### Segmented control

`.ds-seg`: an `accent-soft` track (9px radius, 4px padding) holding equal-width options (15px,
weight 600, at least 40px tall). The selected option is raised onto the card colour with the
level 1 shadow, accent text and a 2px accent underline; selection is marked with
`aria-pressed`, `aria-selected` or `aria-current`, never a class. `--fill` stretches it to the
full width; `--sm` is the compact form (13px, 32px tall, 40px on touch). It has its own
forced-colours styling. The planner's `TpuSwitch` ("Prints TPU": Not set, Yes, No) is a
labelled `.ds-seg--sm` with a muted hint under it.

### Cards

`.card` (the name to use; `.ds-card` is an alias): card fill, 1px `line` border, 9px radius,
18px padding, a grid with a 12px gap so children stack. Modifiers: `--compact` (14px padding,
10px gap), `--flush` (no padding, for lists and media), `--dashed` (empty state). Cards are
never nested for decoration and carry no shadow.

### Dialogs and sheets

`.ds-modal` on a native `<dialog>` opened with `showModal()`, so the focus trap, Escape, the
inert page and the top layer come from the browser. Card fill, 1px border, 14px radius, level
3 shadow, 520px wide (or the viewport minus 32px), scrolls as a whole with a sticky
`__head` and a sticky `__foot` (right-aligned buttons above a hairline). `--sheet` turns it
into a bottom sheet at 760px and below: full width, rounded top corners only, the sheet
shadow, footer padded for the home indicator. Most task dialogs in the app are sheets.
`AskDialog` is the shared confirm / prompt. Toasts are a manual popover: an ink-filled bar
with paper text and a pill-shaped action, bottom centre above the tab bar on phones (moved to
the top while a dialog is open), bottom left on desktop.

### Forms

- **Field (`label.field`):** the label text (13px, muted) stacked 4px above the control.
  Inputs and selects: 1px `field-line` border, 6px radius, paper fill, 10px padding, 15px
  text (16px on touch). `form.stack` spaces fields 12px apart; `.form-grid` makes two columns
  that collapse on phones.
- **Selects, checkboxes, radios, file and colour inputs** are native controls. `<select>` is
  used widely (about 58 in 34 files); there is no custom dropdown.
- **Errors (`.error`):** `bad` text on `bad-soft`, 6px radius, 14px text, placed with the form.
  **Banners (`.banner`, `.banner.bad`):** the same idea for page-level messages, on
  `warn-soft` by default.
- **Hints and empty states:** `.muted` (14px, muted) under or beside a control; `.empty` for
  "nothing here yet" lines, sometimes inside a dashed card.

### Navigation

- **Top bar (`.topbar`, `.navlink`):** 15px weight-600 links, 40px tall, `accent-soft` hover;
  the current one is accent with a 2px underline. Dropdown menus are card panels (9px radius,
  level 2 shadow, 44px items).
- **Build tabs (`.tabs`, `TabBar.svelte`):** sticky row of 18px display-face links with a 3px
  accent underline on the current one, fading at the edges when it scrolls; on phones a fixed
  bottom bar with an icon over a 12px label and a 3px accent top edge.
- **Toolbar (`.toolbar`):** a sticky paper-coloured strip of filters and toggles under the
  tabs on the Print tab.

### Lists and rows

- **Part row (`.row`):** a card-coloured row (9px radius) with a 5px left edge in the status
  colour (`data-s`: Printing run, Printed ok, Reprint bad). Four columns on desktop (name,
  settings, status badge, "more" button), two on phones. The part name is a button styled as
  bold underlined text (`.pbtn`); "more" opens a detail area below a dashed divider.
- **Groups (`.group`, `.group-head`, `.rows`):** a heading line with a `.meta` count, then
  rows 6px apart.
- **Activity list (`.activity`):** one bordered card with hairline-separated lines, text on
  the left and a muted time on the right.
- **Planner list view (`PlanView.svelte`):** a `<details>` titled "List view" with one block
  per printer (a 2px top rule, no card) and plain rows separated by hairlines: plate name,
  duration and time range, a "Moved by hand" tag, a round italic "i" button that reveals why
  the planner placed the plate there, and text-style action buttons.
- **Disclosure:** native `<details>` / `<summary>` is the standard way to tuck away secondary
  content (33 uses).
- **Tables (`.log`):** rare (four); 13px, hairline rows, inside a sideways scroller.
- **Progress (`.bar`):** a 10px rounded track in `line` with status-coloured segments.

### Signature components

The 3D chair viewer (`ChairViewer`, three.js) and the plate diagrams (`PlateDiagram`,
`PlateArrangement`: an SVG print bed in the `--bed-*` colours with part outlines and labels)
are what make the app look like itself. The camera tile and printer cards frame live printer
pictures on a fixed dark stage.

### As built, not uniform

- **Two clickable pills.** `.pill-link` and `a.ds-badge` / `button.ds-badge` do the same job
  with slightly different padding; both are in current use (about 32 and 121 occurrences).
- **Two card names.** `.card` and `.ds-card` are one definition; markup mixes them, and
  modifiers exist under both prefixes.
- **Local buttons.** Roughly one button in nine has a component-local class and its own
  styling instead of `.btn` (the planner list's `.plv-act` and `.plv-go`, the toast action,
  the top bar's `.navlink`, `.more`, `.pbtn`, `.now-part`). The planner list also draws its
  own tags (`.plv-tag`, `.plv-hand`) instead of `.ds-badge`.
- **Field styling is repeated.** The same border, radius and fill are written out for
  `label.field input`, `.form-grid`, `.fil-edit`, `.logform`, `.now-grid`, `.spools`,
  `.slicer-in`, `.tog select`, `.chapter select` and `.detail select`, with paddings from 4
  to 10px and both paper and card fills. Textareas are styled per component.
- **`.btn` is defined in three places** in `src/app.css` (base, states, touch sizes), so its
  full behaviour is not readable in one spot.
- **Section names in `src/app.css` are historical** ("build page", "now printing"): many
  classes under them are used across the app, and some may no longer be used at all.
- **One switch.** A single `role="switch"` exists (`FilamentOnHand`); elsewhere on/off is a
  checkbox, a toggle badge or a two-option segmented control.

## Do's and Don'ts

These restate rules that already exist in `CLAUDE.md` ("Conventions") and in the comments of
`src/app.css`. They describe the incumbent system; they are not new decisions.

### Do:

- **Do** use the tokens for colour, type size, spacing, radius and shadow (`--fs-*`,
  `--sp-*`, `--r-*`, `--shadow-*`); `src/app.css` says not to write pixel sizes for these.
- **Do** design for the phone at the printer first: check 390px, then 1440, 1920 and 2560px,
  in light and dark.
- **Do** keep pressable things at least 44px tall on a coarse pointer, and form fields at 16px
  there.
- **Do** make every action a button (`.btn`, `.btn.primary`, `.btn.go` with `.btn-arrow`,
  `.btn.back`, `.btn.ghost`) or a clickable badge; keep text links inside sentences.
- **Do** put the state in words next to its colour, and use `on-fill` for text on a solid
  accent, ok, bad or run fill.
- **Do** use `.card`, `.ds-seg`, `.ds-badge` and `.ds-modal` for a card, a segmented control,
  a badge and a dialog, and mark selection with `aria-pressed`, `aria-selected` or
  `aria-current`.
- **Do** open dialogs with `showModal()` on a native `<dialog>` and use `.ds-modal--sheet` for
  task dialogs so they become bottom sheets on phones.
- **Do** give component styles their own prefixed class names.
- **Do** add a `prefers-reduced-motion` override with every transition or animation.
- **Do** add both a light and a dark value for a new colour token, in both dark blocks, and
  let `design-tokens.test.ts` check its contrast.

### Don't:

- **Don't** add breakpoints other than 760 / 761, 899 / 900 and 1440px.
- **Don't** reintroduce the removed class names (`.seg`, `.chip`, `.tile`, `.verdict`, `.tpl`,
  `.set`, `.phase`, `.plate-card`, `.now-card`, `.now-run`, `.placeholder`, `.gbtn`,
  `.viewer`, `.vbox`, `.vhead`, `.vtabs`, `.vtab`) or add card-like rules to a component's
  styles.
- **Don't** reuse the short global names (`.bar`, `.head`, `.chip`, `.group`, `.dot`, `.more`,
  `.brand`, `.tabs`, `.seg button`) as component class names.
- **Don't** set `display` on `.ds-modal` (it defeats the closed state) or give a dialog a
  `z-index` (it is in the top layer).
- **Don't** use `line` as the only border of a control; that is what `field-line` is for.
- **Don't** rely on a shadow alone to show selection or elevation; it disappears in dark mode.
- **Don't** hide an action in the interface as a substitute for a permission check; access is
  decided on the server.
- **Don't** load fonts or other assets from a third-party service; they are self-hosted.
