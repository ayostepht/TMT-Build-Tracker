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
  state:
    fontFamily: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '13px'
    fontWeight: 600
    lineHeight: 1.3
  facts:
    fontFamily: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '13px'
    fontWeight: 400
    fontFeature: "'tnum'"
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
    textColor: '{colors.muted}'
    rounded: '{rounded.pill}'
    padding: '6px 14px'
    height: '36px'
  segmented-selected:
    backgroundColor: '{colors.accent-soft}'
    textColor: '{colors.accent}'
    rounded: '{rounded.pill}'
    padding: '6px 14px'
  state-word:
    textColor: '{colors.run}'
    typography: '{typography.state}'
  ruled-list:
    backgroundColor: '{colors.card}'
    textColor: '{colors.ink}'
    rounded: '{rounded.lg}'
  ruled-list-row:
    textColor: '{colors.ink}'
    padding: '4px 10px 4px 14px'
    height: '38px'
  facts:
    textColor: '{colors.muted}'
    typography: '{typography.facts}'
  info-tip:
    backgroundColor: '{colors.card}'
    textColor: '{colors.muted}'
    rounded: '{rounded.pill}'
    size: '20px'
  info-tip-open:
    backgroundColor: '{colors.accent-soft}'
    textColor: '{colors.accent}'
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
  toast:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.paper}'
    rounded: '{rounded.lg}'
    padding: '10px 12px 10px 16px'
---

# Design System: TMT Build Tracker

This file records the interface **as it is in the code on `edge`** (December 2026, after the
design refresh of the Print tab, the Overview and the printer screens), including where it is
not uniform. It is a description, not a plan: nothing here proposes a redesign. The source of
every value is `src/app.css` (tokens and shared classes) and the `<style>` blocks of the
Svelte components; where this file and the code disagree, the code is right and this file
needs a refresh. Who the app is for and what it must never do is in `PRODUCT.md`.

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
things that float above the page (menus, tips, toasts, dialogs, bottom sheets). The same holds
in dark mode, which is a full second colour set that follows the operating system. There is no
theme switch in the interface.

The sheet is kept quiet. A group of things is one surface with ruled lines inside it, not a
stack of boxes; a status is a small dot and a word; and text that explains or documents waits
behind a small "i" or in a sheet, so the page shows what to do next.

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
- One surface per group, with hairline-ruled lines inside it; helper text behind an "i" and
  reference details in a sheet.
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
| `accent-soft`        | `#e7eafb`             | `#232a4d`             | Hover fill, the pill of a selected segment, selected menu item            |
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
  item, and the pill behind the selected option of a segmented control.

### Neutral

- **Paper** and **Card**: two surface levels only. Fields sit on a card with a paper fill, so
  they read as recessed.
- **Ink** and **Muted**: two text levels only.
- **Line** and **Field line**: `line` is decorative (cards, dividers); `field-line` is the
  darker border used where the border is the only sign that something is a control.

### Status

- **OK green**, **Warn amber**, **Bad red**, **Run blue**: used as the dot and word of a
  state (`.ds-state`), as text on their soft tint (badges, banners, error boxes), and as
  progress fills. They are never used for decoration.

### Domain colours

Outside the core set, `src/app.css` defines small groups for specific drawings, each with
light and dark values: the plate bed (`--bed`, `--bed-dot`, `--bed-line`, `--bed-edge`,
`--bed-text`), charts (`--chart-good`, `--chart-bad`, `--chart-todo`, `--chart-grid`), the
print planner's bands and bars (`--plan-band`, `--plan-band-edge`, `--plan-bar`,
`--plan-bar-edge`, `--plan-bar-pinned`) and the planner timeline (`--ptl-idle`, `--ptl-other`,
`--ptl-other-edge`, `--ptl-now`, `--ptl-edge`, `--ptl-on-light`, `--ptl-on-dark`). Filament
colours are data: they come from the filament catalogue and the maker's design, shown through
swatches with a 1px inner ring (`--ring-swatch`: black at 12% in light, white at 40% in dark)
and a diagonal stripe for TPU (`--tpu-stripe`).

Colours reported by a printer or by Spoolman are untrusted data. Before one reaches a `style`
attribute it goes through `src/lib/printers/safe-color.ts`: only a plain hex colour passes
(`safeCssColor`), and anything else becomes a token (`colorOrToken`, `line` unless the caller
names another). `Swatch.svelte` does this for every swatch it draws.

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
  for the camera stage (deliberately dark in both themes), and `#fff` / `#000` in about two
  dozen places.
- `on-fill` exists for text on solid fills, but the "now" label of the planner chart
  (`src/lib/components/PlanGantt.svelte`) uses `paper` on its solid red.
- `color-mix()` is used ad hoc (23 places, three of them in `src/app.css` for the ruled
  list's hover and inset tints) for one-off tints that have no token.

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
- **Label** (`.sect-h`: 15px display face, uppercase, 0.05em, muted): the small heading of a
  group inside a panel. There is no caption above a page or panel title: a page opens with its
  heading, and what a caption used to carry (the chapter role, the template name, the step of
  the setup) sits in the muted sub line under it. The sign-in, sign-up, invite, reset and legal
  cards open with the brand lock-up instead (`.brand-lockup`: the app mark and the name, 18px
  display face, 700, 0.02em, `ink`).
- **Mono** (400, 13px, line-height 1.3): file names in a `code` chip on paper, and small
  technical values.
- **State** (`.ds-state`: 600, 13px, line-height 1.3, in the status colour): the word of a
  status next to its dot.
- **Facts** (`.ds-facts`: 400, 13px, muted, tabular numerals): the line of figures after a
  heading (grams, time, counts). The figure itself may be set in ink at weight 600.
- **Numbers**: `font-variant-numeric: tabular-nums` (`.num`, and directly on timers, weights
  and counts) so figures line up.

Weights in use are 400, 500, 600 and 700; 600 is the workhorse (about three quarters of all
explicit weights), used for names, buttons that navigate, selected states and headings.

### Named Rules

**The 16 Pixel Field Rule.** On a coarse pointer every text field, select and textarea is
16px, set globally with `!important`. Never work around it with a smaller size.

### As built, not uniform

- `h3` has no global size: it takes the browser default (about 17.5px) unless a component
  sets one, and components set 12, 13, 14, 15 and 18px in different places. The plate and
  printer headings of the refreshed screens all use 18px (`--fs-lg`).
- Uppercase labels use four letter-spacings (0.04, 0.05, 0.06 and 0.08em) for what is the
  same role.
- Font sizes below the scale are written as literals in dense drawings: 10 and 11px in the
  planner views (`src/lib/components/PlanAgenda.svelte`,
  `src/lib/components/PlanCalendar.svelte`, `src/lib/components/PlanGantt.svelte`), 6 to 7px
  inside the plate diagram SVG, and 44 / 56px for the error page's code.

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
page. Repeating content uses `repeat(auto-fit, minmax(…, 1fr))` or `auto-fill` (filament
tiles 190px, "now printing" cards 300px, the plan list's printer blocks 640px). Two-column
forms (`.form-grid`) collapse to one column at the phone breakpoint. A ruled line sets its
own columns in the component: the part line has five on desktop (name, settings, weight,
count, chevron) and three on phones; the plan line has four on desktop (time, name, length,
actions) and two lines with one menu button on phones.

**App shell.** Desktop: one top row with the brand, the main navigation (Builds menu, Studio,
Designs, Printers, Stats, Help), the chapter selector and the account menu. Inside a build, a
sticky tab row under it (Overview, Design, Print, Files, Finish, Activity, Stats, Settings)
and, on the Print tab, a sticky toolbar under that. Phone: one row (brand, chapter selector,
menu button) with everything else in a panel; the build's tabs move to a fixed bottom bar
(56px plus the safe area, icons over 12px labels). `--bottom-bar-h` tells anything fixed to
the bottom how much room the bar takes. While that bar is present the root also sets
`scroll-padding-bottom: calc(var(--bottom-bar-h) + var(--palette-bar-h, 0px) + var(--sp-3))`
(phone only), so a focused
field or a scrolled-to anchor stops above it. The palette panel's sticky Apply / Cancel bar
is a second bottom layer: while it is shown, `PalettePanel` publishes its measured height as
`--palette-bar-h` on the root, and the phone scroll padding adds it.

**Sticky bars.** A bar that stays in view while content scrolls under it always has an opaque
surface in the colour of what it sits on (`paper` on the page, `card` in a dialog) and a 1px
`line` hairline on its scrolled edge, drawn as a border or as a `0 1px 0` line shadow, so the
content ends cleanly instead of showing through. The build's tab row, the Print toolbar
(`.ptb` in `src/lib/components/PrintToolbar.svelte`), the Design tab's tab strip and a
dialog's sticky head and footer are built this way. The surface belongs to whatever makes the bar
sticky: a `.ds-seg` has no track of its own, so the wrapper that pins it gives it the surface,
a little padding and the hairline (`.dw-tabs` in
`src/lib/components/build/DesignWorkspace.svelte`).

**Mobile-first rules in force.**

- Pressable things are at least 44px tall on a coarse pointer (`.btn`, `.btn.sm`, both sizes
  of `.ds-seg`, menu items, status badges; a ruled line is 46px), and 40px at phone width for
  the remaining small controls. A control that keeps a small look gets its 44px hit area from
  a pseudo-element or padding with a negative margin (a compact `.pill-link`, the 20px "i" of
  `InfoTip`, the inline text buttons of the plate heading and the Now printing card). For an
  icon-only close or dismiss button the shared helper is `.ds-hit` (`src/app.css`): on a
  coarse pointer it adds a centred `::after` box of at least 44px and leaves the look alone;
  the caller keeps a gap of at least 8px to the neighbours.
- A phone shows less, not smaller: the plate heading drops its filament and printer facts, a
  part line drops settings and weight, the build header's numbers show on Overview only, and
  a plan line's actions fold into one "⋯" menu. What is dropped stays one tap away (the
  plate's menu, the part's sheet, the header's tip).
- Sideways scrollers (tabs, tables, timelines) set `overscroll-behavior-x: contain` so a
  swipe does not drag the page or trigger the browser's back gesture.
- Safe-area insets are respected at the bottom (tab bar, sheet footers).
- Screens are checked at 390px and at 1440, 1920 and 2560px (also at 125 and 150% scale), in
  light and dark.

### As built, not uniform

- Despite the rule, other widths are in use: 400, 480, 520 (four places), 560, 640, 720 (two
  places), 901, 1000 (two places) and 1024px, mostly on the stats pages, setup, the pieces
  library, the plan timeline and a few pickers.
- Touch minimums vary: 44px is the most common, but 40, 36 and 32px minimum heights are all
  widespread, and the phone-width rules (40px) and coarse-pointer rules (44px) overlap.
- About a quarter of the padding, gap and margin declarations use literal pixels instead of
  `--sp-*` (the toast and the app shell's top bar are written entirely in literals).
- Dialog widths have no scale: 460, 520 (the default), 620, 760, 900, 960, 980 and 1100px are
  all set per component.
- Stacking order has no tokens. Values in use: 1 to 6 inside components, 10 (tab row), 15 and
  20 (design panel, bottom tab bar), 30, 40 (menus), 100, 1000 (drag ghost), 2000 (toasts),
  3000 (navigation progress line), 4000 (skip link). Dialogs, the status menu, tips and the
  plan line's menu avoid the question by using the browser's top layer.

## Elevation & Depth

The page is flat. Surfaces are separated by tone (card on paper) and a 1px `line` border, not
by shadow. Shadow means "this floats above the page", and there are four levels. In dark mode
the shadows are close to invisible, so nothing relies on a shadow alone: floating layers also
have a border, and selection is a filled shape (the `accent-soft` pill of a segment), never a
raised one.

### Shadow Vocabulary

- **Level 1** (`--shadow-1`: `0 2px 8px rgb(0 0 0 / 0.2)`): small floating chips and cards
  in the design workspace.
- **Level 2** (`--shadow-2`: `0 8px 24px rgb(0 0 0 / 0.2)`): menus, the status menu, the
  plan line's menu, the popover of an `InfoTip`, toasts, sticky floating bars.
- **Level 3** (`--shadow-3`: `0 20px 60px rgb(0 0 0 / 0.35)`): modal dialogs.
- **Sheet** (`--shadow-sheet`: `0 -6px 30px rgb(0 0 0 / 0.3)`): a dialog anchored to the
  bottom edge on a phone.
- **Swatch ring** (`--ring-swatch`: `inset 0 0 0 1px rgb(0 0 0 / 0.12)` in light,
  `inset 0 0 0 1px rgb(255 255 255 / 0.4)` in dark): keeps a pale filament swatch visible on
  a pale card and a dark one visible on a dark card. Not elevation.
- **Inset outlines**: `inset 0 0 0 1px` or `2px` in `accent` or `bad` mark a selected or
  invalid tile without changing its size; `inset 0 -2px 0 var(--accent)` underlines the
  current navigation link.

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
`--r-pill` is for badges, pill links and the options of a segmented control; full circles are
for dots, swatches and the "i" button. 6px and 9px account for most corners in the app.

Borders are 1px `line` on surfaces and 1px `field-line` on controls. Inside a surface, a 1px
`line` rule separates one line from the next (`.ds-rules__row`); the area under an opened
line is tinted slightly towards paper with a rule above it, not boxed. A 3px bottom (desktop)
or top (phone) edge marks the current tab, and a dashed border marks an empty state.

Thin meters show progress without taking a row: 4px tall in `line` with status-coloured
fills, full width under the build header and 56px wide next to a plate's "Printing 42%".

Icons are few and drawn as lines: 24px viewBox, stroke 1.8, round caps and joins,
`currentColor`. `src/lib/components/Icon.svelte` holds the shared set (`layers`, `clock`,
`nozzle`, `bed`, `chamber`, `chevron`, `chevron-left`, `chevron-down`, `chevron-up`, `check`,
`more`, `pin`, `camera`, `close`, `reset`, `edit`, `trash`); a new glyph is added there as a path. An icon is
decoration (`aria-hidden`) unless it is given a `label`. The phone tab bar and the menu
button draw their own SVGs in the same style. There is no icon library.

### Named Rules

**The One Icon Method Rule.** An icon is a path in `Icon.svelte`, never a text character.
Close and remove buttons, disclosure and menu chevrons, previous and next, and done ticks all
use it. Characters that stay are not icons: the arrows of `.btn-arrow` (`→`, `←`), which are
part of the button pattern, the italic "i" of `InfoTip`, `×` as a multiplication sign
("220 × 220 mm", "×2"), and the browser's own markers on `<summary>` and `<select>`.

### As built, not uniform

- Some components write radii as literals (1, 2, 3, 4, 5, 7, 8, 10 and 999px) or give a token
  a wrong fallback (`var(--r-md, 8px)` on the help page, though `--r-md` is 6px).
- Two text glyphs are still used as icons: the gear before "Settings" on the build tab bar
  (`src/lib/components/TabBar.svelte`) and the "!" tag on a swatch that palettes never pick
  (`src/lib/components/design/SwatchPicker.svelte`). Two disclosures draw their caret as a rotated CSS border instead of the
  `chevron` icon (`src/lib/components/PlanPrinters.svelte`,
  `src/lib/components/PrinterPrefsEditor.svelte`).
- Some notice boxes still mark themselves with a 4px coloured left edge
  (`src/lib/components/UnloggedNotice.svelte`, `src/lib/components/PrinterForm.svelte`,
  `src/lib/components/PlanTimeline.svelte`, `src/lib/components/PrinterPrefsEditor.svelte`),
  where the refreshed screens use a state word. Two neutral left edges in `line` also remain:
  5px on the action rows of `src/lib/components/kit/KitFilesImport.svelte` (kept from the old
  part row) and 3px on the note of `src/lib/components/SpoolmanSlotLine.svelte`.

## Components

Seven shared primitives carry the `ds-` prefix in `src/app.css`: the segmented control
(`.ds-seg`), the state word (`.ds-state`), the ruled list (`.ds-rules`), the facts line
(`.ds-facts`), the card (`.ds-card`, alias of `.card`), the badge (`.ds-badge`) and the modal
(`.ds-modal`). They replace older per-component versions, and `src/app.css` says not to bring
the old names back. Buttons, pill links, fields and tabs are older global classes without a
prefix. Two small shared components sit beside them: `src/lib/components/InfoTip.svelte` and
`src/lib/components/Icon.svelte`, and one helper class, `.ds-hit`, gives an icon-only button
its touch hit box (see Layout). Component styles use their own prefixed class names
(`plv-`, `ph-`, `nc-`, `pr-`, `pds-`, `prm-`, `sb-`, `tb-`, `cpl-`, `pj-`), because short
global names such as `.bar`, `.head`, `.dot`, `.brand` and `.tabs` leak into components.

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
- **Status badge (`src/lib/components/StatusBadge.svelte`):** a badge that opens a menu to
  change a part's status. The menu is a manual popover in the top layer: card fill, 9px
  radius, level 2 shadow, items 36px tall (44px on touch) with an `accent-soft` hover. In a
  plate heading the same menu opens from a "more" icon button instead, and the state is shown
  beside it as a state word.
- **Role chip, swatch (`RoleChip`, `Swatch`, `.sw`, `.mini`):** round filament swatches (30px
  with a 2px border, or 10px inline), striped for TPU, next to the filament's name.

### Segmented control

The quiet switch: a row of plain words, one of them on a pill.

`.ds-seg` has no track, no raised option and no shadow. Options are muted words (15px, weight
600, padding 6px 14px, at least 36px tall, 2px apart) that turn ink on hover; the selected one
sits on an `accent-soft` pill with `accent` text, so the cue is a filled shape as well as a
colour. Selection is marked with `aria-pressed`, `aria-selected` or `aria-current`, never a
class. By default each option is as wide as its words; `--fill` stretches the control to the
full width with equal options. `--sm` is the compact form (13px, padding 4px 10px, 28px tall;
four short options fit a 360px phone row). Both sizes are 44px tall on a coarse pointer.
Disabled options are at 55% opacity. In forced-colours mode the selected option becomes
Highlight / HighlightText. It is used for the Print tab's Parts / Plan switch, the design
workspace's tabs, the plan settings, gallery filters and the planner's `TpuSwitch` ("Prints
TPU": Not set, Yes, No; a labelled `.ds-seg--sm`). Because it has no track, a `.ds-seg` that
is made sticky gets its surface and hairline from the rule that pins it (see "Sticky bars" in
Layout); on its own it would let the content scroll through between the words.

### State word

`.ds-state`: a status as an 8px dot and a word (13px, weight 600), both in the status colour,
for places that used a tinted pill only to say a status. Tones: `--run`, `--ok`, `--bad`,
`--warn`, and `--todo` (muted, hollow dot with a 1.5px ring). The word carries the state; the
dot is decoration. A badge is still the right thing when the label needs a container (a
count, a link, a toggle). Used for a plate's state, a build's phase, a printer's state and
the camera's "Streaming".

### Ruled lists and facts

One flat surface, lines inside it.

- **Ruled list (`.ds-rules`):** card fill, 1px `line` border, 9px radius, no padding, content
  clipped to the corners. Its children are lines separated by a 1px rule, instead of a card
  per row.
- **Head (`.ds-rules__head`):** the first line: a heading and its facts, wrapping, padding
  8px 8px 8px 14px, no rule above it.
- **Line (`.ds-rules__row`):** at least 38px tall (46px on a coarse pointer), padding 4px 10px
  4px 14px, a 10px gap, a rule above. It works on a `div`, `li`, `a` or `button`; a link or
  button line fills the width and tints on hover (`accent-soft` at 45%). The component sets
  the columns.
- **Sub (`.ds-rules__sub`):** the inset area under an opened line: a rule above, a fill
  slightly towards paper, no dashed border.
- **Facts (`.ds-facts`):** a muted 13px inline run of figures with tabular numerals that may
  wrap; it follows a heading on the same line.
- **A line that is a link** ends in a muted chevron (`Icon.svelte`), as on the Kits list
  (`src/routes/(app)/admin/templates/+page.svelte`): name, figures, state word, chevron.
- **A line with a status** (`src/lib/components/kit/KitStatus.svelte`): title, a muted
  one-line description, a state word, then an `InfoTip` with the detail. What the maker has to
  act on stays in view under the line as plain 13px text (notes muted, hints in ink), with no
  box and no coloured edge.
- **A selected line** in a list of pressable lines is a `button` with `aria-pressed="true"`:
  an `accent-soft` fill, a 1px inset `accent` outline and weight 600 (the parts list of
  `src/lib/components/PlacementEditor.svelte`). A long list scrolls inside its own column
  instead of stretching the surface.

### Info tip

`src/lib/components/InfoTip.svelte`: helper text behind a small round "i" (20px, 1px `line`
border, card fill, muted italic "i"; `accent` border and text on `accent-soft` when hovered or
open). The text is a native popover in the top layer: card fill, 1px border, 9px radius, level
2 shadow, 13px text, at most 280px wide, placed under the button (above when it does not fit)
and kept inside the viewport. It opens on click or tap; on a fine pointer also on hover and
keyboard focus; a second tap, Escape or a press outside closes it. The button has an
accessible name (`label`) and a 44px hit area on a coarse pointer. It is placed beside a
heading, as its sibling, never inside the heading element: the heading and the tip share a
small flex row (centred, 6px gap).

A panel that owns its heading takes the tip from its parent as a `help` snippet and renders it
beside its `h2`, so the parent keeps the wording (`SlotPanel` and `PartList` in
`src/lib/components/design/`).

On a selectable card the tip is a sibling of the `<label>`, never inside it, so a tap on the
"i" does not select the option. The sentence stays in the label as `.sr-only` text, so the
control's accessible name is the same as when the sentence was visible.

In the `<summary>` of a disclosure the tip sits beside the heading in the summary row, and a
click on the tip must not open or close the `<details>`: the summary's click handler cancels
the default when the click came from inside `.info-tip` (Part placement in
`src/routes/(app)/admin/templates/[id]/+page.svelte`).

### Icons

`src/lib/components/Icon.svelte`: see Shapes. 16px by default; 14px for a chevron or tick
beside text (the top navigation's menu chevrons sit in a `.nav-caret` span), 15px in the
printer stats line, 18 to 20px inside an icon-only button, which always has an `aria-label`.
A close or dismiss button is the `close` icon in a small borderless button with `.ds-hit`.

### Cards

`.card` (the name to use; `.ds-card` is an alias): card fill, 1px `line` border, 9px radius,
18px padding, a grid with a 12px gap so children stack. Modifiers: `--compact` (14px padding,
10px gap), `--flush` (no padding, for lists and media), `--dashed` (empty state). Cards are
never nested for decoration and carry no shadow. A list of like things is a `.ds-rules`
surface, not a column of cards.

### Dialogs and sheets

`.ds-modal` on a native `<dialog>` opened with `showModal()`, so the focus trap, Escape, the
inert page and the top layer come from the browser. Card fill, 1px border, 14px radius, level
3 shadow, 520px wide (or the viewport minus 32px), scrolls as a whole with a sticky
`__head` (a hairline under it) and a sticky `__foot` (right-aligned buttons above a hairline). `--sheet` turns it
into a bottom sheet at 760px and below: full width, rounded top corners only, the sheet
shadow, footer padded for the home indicator. Most task dialogs in the app are sheets.
`AskDialog` is the shared confirm / prompt.

Reference and bookkeeping live in a sheet, not on the page. "Guide and files"
(`src/lib/components/PartDetailsSheet.svelte`, 620px wide on desktop) holds everything about
a part that is not printing: maker-guide pages, notes, the file name and its copy button,
print settings, the status badge, the weight, the assignee and the print log. Its sections
have small uppercase headings (12px, weight 600, 0.08em, muted) and its close button is the
`close` icon in a ghost button. Toasts are a manual popover: an ink-filled bar
with paper text and a pill-shaped action, bottom centre above the tab bar on phones (moved to
the top while a dialog is open), bottom left on desktop.

### Forms

- **Field (`label.field`):** the label text (13px, muted) stacked 4px above the control.
  Inputs and selects: 1px `field-line` border, 6px radius, paper fill, 10px padding, 15px
  text (16px on touch). `form.stack` spaces fields 12px apart; `.form-grid` makes two columns
  that collapse on phones.
- **Selects, checkboxes, radios, file and colour inputs** are native controls. `<select>` is
  used widely (about 58 in 34 files); there is no custom dropdown.
- **Option card (`src/lib/components/VariantChooser.svelte`):** one bordered card per choice
  in a `fieldset` with its `legend`: a `div.opt` (card fill, 1px `line` border, 8px radius;
  `accent` border on `accent-soft` when chosen) holding a `label.opt-pick` (the native radio,
  the name in bold, a muted "Prints: …" line) and, beside the label, an `InfoTip` with the
  option's description.
- **Errors (`.error`):** `bad` text on `bad-soft`, 6px radius, 14px text, placed with the form.
  **Banners (`.banner`, `.banner.bad`):** the same idea for page-level messages, on
  `warn-soft` by default.
- **Hints and empty states:** explanation of a section goes behind an `InfoTip` beside its
  heading. `.muted` (14px, muted) is for a short line that the maker needs in view, under or
  beside a control; `.empty` for "nothing here yet" lines, sometimes inside a dashed card.

### Navigation

- **Top bar (`.topbar`, `.navlink`):** 15px weight-600 links, 40px tall, `accent-soft` hover;
  the current one is accent with a 2px underline. Dropdown menus are card panels (9px radius,
  level 2 shadow, 44px items).
- **Build tabs (`.tabs`, `TabBar.svelte`):** sticky row of 18px display-face links with a 3px
  accent underline on the current one, fading at the edges when it scrolls; on phones a fixed
  bottom bar with an icon over a 12px label and a 3px accent top edge.
- **Print toolbar (`src/lib/components/PrintToolbar.svelte`):** a sticky paper-coloured strip
  under the tabs on the Print tab: the Parts / Plan switch, a muted one-line summary of the
  filters in force, a "Filter" button that opens them in a sheet (toggle badges for filament,
  a checkbox, native selects), and "Open build guide".

### Build header

`src/lib/components/BuildHeader.svelte`: one line and a meter. The build's name (28px display
face, 22px below 900px and on the Design tab, cut with an ellipsis), its phase as a state
word, an `InfoTip` with the chapter, template, recipient and the full sentences behind the
numbers, then, pushed to the right, a facts line (parts printed, hours, filament, projected
finish; the figure in ink at weight 600, the rest muted, separated by middle dots, each a
link to Stats) and the live-sync dot. Under it a 4px meter in ok, run and bad. On phones the
facts take a second line, on Overview only (without the filament figure); on every other tab
they are in the tip, and the sync text is hidden behind its dot.

### Lists and rows

- **Plate block (Print tab):** one `.ds-rules` surface per plate. Its head
  (`src/lib/components/PlateHead.svelte`) is "Plate N · Name" in the display face at 18px
  (the number muted, weight 500), then a facts line led by the plate's state word (with a
  percent and a 56px meter while a printer reports progress): grams, time, failed prints,
  filament swatches, the planned printer. On the right, one primary button that fits the
  state and a "more" icon menu with everything else. On phones the title and actions share
  the first line and the facts take the second, without filament and printer.
- **Part line (`src/lib/components/PartRow.svelte`):** a `.ds-rules__row` button under the
  plate's head: name (weight 600, quantity muted, a state word beside it when the part's
  state differs from its plate's), settings and weight in muted 13px, a piece count (`warn`,
  `ok` when complete), and a chevron that turns 90° when the line is open. A part with pieces
  opens its tick boxes in a `.ds-rules__sub`, with a "Guide and files" button under them; a
  part without pieces opens the sheet directly. The status badge and everything that is
  reference live in that sheet.
- **Now printing card (`src/lib/components/NowCard.svelte`):** a flat `.ds-rules` surface,
  not a tinted or stepped card: a head with the plate title (18px), a facts line and a muted
  line of filament swatches and part names (quiet dotted-underline buttons that open the
  build guide); then ruled lines for the printer's live block and for one sentence about the
  run ("Edit" opens the start, grams and time fields in place) with the plate's action on the
  right.
- **Printer card and stats (`src/lib/components/PrinterCard.svelte`,
  `src/lib/components/PrinterStats.svelte`):** a `.ds-rules` surface with the printer's name
  (18px), its kind in muted 12px and its state as a state word pushed right; an 8px
  progress bar; then one line of icon and value pairs (layer, time left, nozzle, bed,
  chamber; icon muted, value in ink with tabular numerals; the nozzle in use at weight 600).
  A value the printer does not report is left out. Each pair has a hidden full name and a
  `title`. The same stats line is used in the Now printing card.
- **Plan list (`src/lib/components/PlanView.svelte`):** a `<details>` titled "List view" with
  one `.ds-rules` block per printer (blocks at least 640px wide on desktop). Head: printer
  name (18px) and a facts line. Desktop: one line per plate (time range with the start in
  ink, plate name at weight 600 with a "Moved by hand" accent badge, length, then a small
  primary "Start…", an `InfoTip` "Why here", a pin icon toggle and "Move…"). Phone: the name on
  the first line, time and length on the second, and one "⋯" button
  (`src/lib/components/PlanRowMenu.svelte`: a 44px ghost icon button opening a native
  popover menu with 44px items) holding Move, Pin and Why here; the reason then shows in a
  `.ds-rules__sub`.
- **Print-log blocks (`src/lib/components/ConfirmPrintLog.svelte`,
  `src/lib/components/PrinterJobs.svelte`):** a finished printer job waiting to be confirmed
  (`.cpl`) and a job not yet linked to a plate (`.pj`) are flat blocks, not boxes: a 1px
  `line` hairline on top, no fill, no coloured edge. The sentence carries the state as a
  state word ("finished" in ok, "failed" in bad, "was stopped" and "Not linked to a plate
  yet." in warn) and the file name in mono. The confirmation has an 18px display-face
  heading with an `InfoTip` for the note on estimated grams, and its fields are shared
  `label.field`s in an auto-fit grid. The parts of a partly finished plate
  (`src/lib/components/PartialParts.svelte`) are tick rows between hairlines (40px, 44px on
  a coarse pointer), not a box per row.
- **Activity list (`.activity`):** one bordered card with hairline-separated lines, text on
  the left and a muted time on the right.
- **Disclosure:** native `<details>` / `<summary>` is the standard way to tuck away secondary
  content (34 uses).
- **Tables:** rare (five); 13px, hairline rows, inside a sideways scroller (`.log`, and the
  pieces table of the "Guide and files" sheet).
- **Progress (`.bar`):** a 10px rounded track in `line` with status-coloured segments; the
  refreshed screens use 4px and 8px meters instead.

### Signature components

The 3D chair viewer (`ChairViewer`, three.js) and the plate diagrams (`PlateDiagram`,
`PlateArrangement`: an SVG print bed in the `--bed-*` colours with part outlines and labels)
are what make the app look like itself. The camera tile and printer cards frame live printer
pictures on a fixed dark stage.

### As built, not uniform

- **The refresh is partial.** The Print tab, the Overview's header and Now printing card, the
  Printers page, the plan list, the print-log blocks and the kit admin pages use the ruled
  list, state word, facts line and `InfoTip`. Other screens keep the older look:
  `src/lib/components/NowPrinting.svelte` and `src/lib/components/build/PlatesPanel.svelte`
  still use old global classes (`.now-top`, `.now-cards`, `.now-parts`, `.now-part`,
  `.group-head`), and the notice boxes listed under Shapes keep a coloured left edge.
- **Helper paragraphs are still on the page** where an `InfoTip` is used elsewhere: the
  Spoolman picker and the setup steps carry their explanation as paragraphs
  (`src/lib/components/SpoolmanFilamentPicker.svelte`,
  `src/routes/(app)/builds/[id]/setup/+page.svelte`). The Design tab's panels (colors, parts,
  options, palettes, custom parts, save a copy) and the kit admin pages have moved theirs
  behind tips.
- **Two clickable pills.** `.pill-link` and `a.ds-badge` / `button.ds-badge` do the same job
  with slightly different padding; both are in current use (about 20 and 90 mentions).
- **Two card names.** `.card` and `.ds-card` are one definition; markup mixes them, and
  modifiers exist under both prefixes.
- **Local buttons.** Some buttons have a component-local class and their own styling instead
  of `.btn`: the toast action, the top bar's `.navlink`, the menu items of `PlanRowMenu`
  (`.prm-item`), and the inline text buttons of the refreshed screens (`.nc-part`,
  `.nc-editbtn`, `.ph-plan`).
- **Field styling is repeated.** The same border, radius and fill are written out for
  `label.field input`, `.form-grid`, `.fil-edit`, `.logform`, `.spools`, `.slicer-in`,
  `.chapter select`, `.detail select`, and in components (`.nc-edit`, `.ptb-tog select`, and
  `.sel select` in `src/lib/components/PrinterJobLink.svelte`), with paddings from 4 to 10px
  and both paper and card fills. The two selects of `src/lib/components/JobLinkControl.svelte`
  use the shared `label.field` look. Textareas are styled per component.
- **`.btn` is defined in three places** in `src/app.css` (base, states, touch sizes), so its
  full behaviour is not readable in one spot.
- **Historical section names.** The global rules that had lost their markup (the old part
  row, `.toolbar`, `.group`, `.more`, `.pbtn`, five `.now-*` rules, `.rows`, `.tog`, `.psub`,
  `.settings` and `.kicker`) are gone from
  `src/app.css`; the section names in the file are still the old ones ("build page",
  "groups", "now printing").
- **One switch.** A single `role="switch"` exists (`FilamentOnHand`); elsewhere on/off is a
  checkbox, a toggle badge or a two-option segmented control.

## Do's and Don'ts

These restate rules that already exist in `CLAUDE.md` ("Conventions"), in the comments of
`src/app.css` and in the header comments of the shared components. They describe the
incumbent system; they are not new decisions.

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
- **Do** put a list of like things on one `.ds-rules` surface with `.ds-rules__row` lines, and
  follow a heading with its figures in a `.ds-facts` line.
- **Do** say a status with `.ds-state` (dot and word); keep `.ds-badge` for a label that needs
  a container (a count, a link, a toggle).
- **Do** put explanation behind an `InfoTip` beside the heading it explains, and reference
  or bookkeeping in a sheet.
- **Do** give a sticky bar an opaque surface in the colour behind it and a 1px `line` hairline
  on its scrolled edge; when the bar is a `.ds-seg`, the rule that pins it adds both.
- **Do** draw every icon with `Icon.svelte` (add a path there for a new glyph), never with a
  text character; give an icon-only button an `aria-label`, and `.ds-hit` when it is smaller
  than 44px on a coarse pointer.
- **Do** pass a colour reported by a printer or Spoolman through `safeCssColor` or
  `colorOrToken` (`src/lib/printers/safe-color.ts`) before it reaches a `style` attribute.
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
- **Don't** reuse the short global names (`.bar`, `.head`, `.dot`, `.brand`, `.tabs`) as
  component class names.
- **Don't** set `display` on `.ds-modal` (it defeats the closed state) or give a dialog a
  `z-index` (it is in the top layer).
- **Don't** use `line` as the only border of a control; that is what `field-line` is for.
- **Don't** rely on a shadow alone to show selection or elevation; it disappears in dark mode.
- **Don't** give each row of a list its own card, or box the area under an opened line.
- **Don't** put an `InfoTip` inside a heading element; it sits beside it.
- **Don't** put an `InfoTip` inside the `<label>` of a selectable card; it is the label's
  sibling, and the sentence stays in the label as `.sr-only` text so the accessible name does
  not change.
- **Don't** add an icon library or an icon font.
- **Don't** hide an action in the interface as a substitute for a permission check; access is
  decided on the server.
- **Don't** load fonts or other assets from a third-party service; they are self-hosted.
