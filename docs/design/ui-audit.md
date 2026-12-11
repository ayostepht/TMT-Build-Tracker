# UI audit: workshop-tool direction (pilot)

The app works, but much of it reads like a generic SaaS dashboard: bordered cards inside
bordered cards, tinted panels, chips for static facts and generous padding everywhere. The
direction is a **workshop tool**: one box per job, hairline-separated rows, status carried by a
thin coloured rule and a word, and numbers set in mono like a maker's log. Fonts, colour tokens,
themes, behaviour and accessibility rules stay as they are.

**How to read this.** Each screen has a "Before" pair (desktop 1440 px, phone 390 px), concrete
problems, a proposal and a priority:

- **P1**: do in the pilot (`feat/ui-pilot`) or the round right after it.
- **P2**: next round, once the P1 patterns are proven.
- **P3**: later, or only when the screen is touched for other reasons.

Measurements come from a DOM pass over every screen at 1440 px in the light theme (a "box" is
anything with a visible border, shadow or a background that differs from its parent, wider than
120 px and taller than 40 px). Padding is written top/right/bottom/left. Phone full-page
screenshots show the fixed bottom bar half-way down the page: that is a capture artifact, not a
bug. Likewise the "Skip to content" link visible in one dark phone shot is a focus artifact.

---

## Design principles

1. **One box per job.** A surface has at most one border. Inside it, sections are separated by a
   1 px hairline (`border-top: 1px solid var(--line)`), never by another tinted or bordered box.
   A `.card` inside a `.card` is a bug.
2. **Lists are one box.** A list is one bordered container with hairline-separated rows
   (`.ds-list`), not a stack of N bordered cards with gaps between them.
3. **Status is colour plus a word, not a container.** A 3 px rule on the left edge of a row or
   block (`--run` printing, `--ok` printed, `--bad` reprint, `--line` to print) and a coloured
   status word. No halo shadows, no tinted status panels.
4. **Details read like a maker's log.** Grams, hours, temperatures, layers, file names and slicer
   settings are IBM Plex Mono 12-13 px with `tabular-nums`, joined with " · ". Not chips.
5. **One label style.** Small caps labels are Plex Sans 600, 11 px (`--fs-label`), line-height
   1.3, letter-spacing 0.08em, uppercase, `--muted` (`.ds-label`). Today there are three.
6. **Density for the workshop.** Section padding 12-14 px on desktop, 12 px on phone; row padding
   8-10 px vertical; gaps 8-12 px. Nothing wider or taller than its content needs: the camera
   preview is capped, a one-checkbox setting is a row, not a card.
7. **Chips only for things you press or filter.** Static metadata is text.
8. **Headings carry hierarchy, boxes don't.** Barlow Condensed for names and titles, Plex Sans for
   prose, Plex Mono for values. Heading levels match their visual size.

---

## Top 10 findings

Ranked by how much screen and attention they cost the person at the printer.

1. **Now printing card is a box in a box in a box**: `nc-card` (14 px, halo shadow) > `.live`
   tinted panel (10/12) > 640x360 camera viewport, plus a tinted `.now-step` form panel; 857 px
   tall at 1440 (95% of a 900 px viewport) and about 970 px on a phone, with the status action
   below the fold.
2. **Print → Parts rows are separate cards**: every part is its own bordered `.row` (9 px radius,
   5 px left rule, 6 px gap), 61-71 px tall, with a "Plate 12" chip that repeats the group heading
   right above it; 24 plates make a page over 2,600 px tall at 1440.
3. **Build header eats the top of every build tab**: kicker, title, phase pill, "3 printing · 1 to
   reprint" line, four boxed KPI tiles and the tab bar end at 265 px on desktop (29% of 900 px) and
   about 238 px on a phone (28% of 844 px), before any content.
4. **Build Stats tab repeats the header KPIs**: the same four numbers (printing time, filament
   used, parts printed, projected finish) appear twice on one screen, eight boxed tiles on a phone.
5. **Static facts dressed as chips**: slicer settings ("2 walls", "15%", "supports"), part names
   on the Now card, "≤ 2,253 g spare", "Needs the app on your own network", "Export · Orca". The
   eye cannot tell what is pressable.
6. **Three label styles, cramped kicker**: label tracking 0.2 px (`.st-label`), 0.72 px
   (`.now-step-title`, 0.06em) and 0.96 px (`.kicker`, 0.08em); the kicker is 12 px with
   line-height 1, so the two-line build kicker on desktop has touching lines.
7. **Finish tab is 18 stacked cards**: each assembly step is a bordered `article.astep`
   (12/14 padding) 347-550 px tall with an always-open notes textarea and a full "Mark step done"
   button; the checklist runs to roughly 8,000 px on desktop.
8. **Status colour is inconsistent**: "Printing" is `--run` blue on the Print tab, `--warn`
   amber on Finish, `--accent` indigo on the Now card's left edge; left rules are 4 px (printer
   card), 5 px (part row) and 6 px (Now card).
9. **Chapter Members page is unstyled**: native role `<select>` about 22 px tall (below the 44 px
   touch target and the 16 px field rule) and a full-width "Remove" button per member.
10. **Settings and integrations wrap single controls in cards**: "Automatic print logging" is a
    146 px card for one checkbox; Spoolman nests a bordered "How to set it up" box and a bordered
    fieldset inside its card; build Settings repeats "Starting spools (kg)" four times with the
    input 850 px away from its filament.

---

## Screen by screen

### Landing & workspace (01, 02)

Before: [01 landing 1440](ui-audit/before/01-landing-1440.jpg) · [01 landing 390](ui-audit/before/01-landing-390.jpg) · [02 workspace 1440](ui-audit/before/02-workspace-1440.jpg) · [02 workspace 390](ui-audit/before/02-workspace-390.jpg)

What's wrong:

- Workspace (chapter home) stacks four box types: build rows (`li.ds-card--compact`, 14 px), the
  Now printing card (`nc-card` 14 px + halo) holding the `.live` panel (10/12, `--accent-soft`
  fill) holding the camera viewport (depth 3), then a separate "Next up" card.
- The Now card carries the same problems as on the build Overview (see below); here it is the
  main thing on the page and takes 760 px of a 1,560 px page.
- "Now printing" heading, then a bare "Demo chair A" line, then the card whose kicker says
  "PLATE 12": the build name floats between heading and card as an orphan link.
- Build rows say "printing" (chip) "36% printed (12/33)" and on desktop "→" in the far top-right
  corner, 1,000 px from the name. The phase is a static chip (principle 7).
- "Next up" card: build name, plate line, "1 part to print", filament chip, grams and hours each on
  their own line on phone (five lines for one plate).
- Chapter tabs (Builds, Members, Printers, Stats, Integrations) plus the "CHAPTER (OWNER)" kicker
  and a 34 px h1 take 178 px before the first build.

Proposal:

- Builds as one `.ds-list`: name (display font), phase as a coloured word, progress in mono
  ("12/33 · 36%"), the whole row is the link.
- Now printing uses the reworked compact Now card (one box, no nested panel), with the build name
  inside the card header, not above it.
- "Next up" becomes one row in the same list style: "Plate 11 · Seat Center" then a mono line
  "1 part · Navy PETG · ~180 g · ~5.5 h", actions right.
- Sign-in page is fine as a centred card; on phone drop the card border and its 28 px padding so
  fields use the full width (see Login & Signup).

Priority: **P1** for the workspace Now card and Next up (shares the Overview work); P2 for the
build list.

### Builds list (03)

Before: [03 builds 1440](ui-audit/before/03-builds-list-1440.jpg) · [03 builds 390](ui-audit/before/03-builds-list-390.jpg)

What's wrong:

- Each build is a separate `li.ds-card.ds-card--compact` (14 px padding, 9 px radius) about 87 px
  tall for two short lines; two builds already show the "stack of cards" pattern.
- "printing" and "36% printed (12/33)" are both drawn as chips; only "Setup: step 1 of 5 →" is
  pressable, but all three look alike.
- The build name is underlined display text (a text link outside a sentence).
- "Demo Chapter 2" group heading puts the count in an unlabelled grey number.

Proposal:

- One `.ds-list` per chapter, rows 10 px vertical padding: name left, phase word coloured by
  status, mono "12/33 printed" right, a 3 px status rule on the left. Whole row clickable.
- Keep "Setup: step 1 of 5" as the only chip (it is an action).
- Group heading "Demo Chapter · 2 builds".

Priority: **P2**.

### Build Overview, incl. Now printing (04, 04b), filament rows, Print time

Before: [04 overview 1440](ui-audit/before/04-overview-1440.jpg) · [04 overview 390](ui-audit/before/04-overview-390.jpg) · [04 dark 1440](ui-audit/before/04-overview-1440-dark.jpg) · [04 dark 390](ui-audit/before/04-overview-390-dark.jpg)

After (pilot): [390](ui-audit/after/04-overview-390.jpg) · [390 dark](ui-audit/after/04-overview-390-dark.jpg) · [1440](ui-audit/after/04-overview-1440.jpg) · [1440 dark](ui-audit/after/04-overview-1440-dark.jpg) · [1920](ui-audit/after/04-overview-1920.jpg) · [1920 dark](ui-audit/after/04-overview-1920-dark.jpg) · [2560](ui-audit/after/04-overview-2560.jpg) · [2560 dark](ui-audit/after/04-overview-2560-dark.jpg) · [1440 at 150%](ui-audit/after/04-overview-1440@150.jpg)

What's wrong (page):

- Header block (see "Nav, header and phone bottom bar") ends at 265 px; the four KPI tiles are
  `div.ds-card--compact.st-tile` boxes, 154x93 px each, 8 px padding, 6 px radius.
- "3 printing · 1 to reprint" under the title and "3 parts on the printer" next to the "Now
  printing" heading say the same thing twice within 110 px.
- "Printers" chip beside the "Now printing" heading is a link styled like a status chip.
- Below the filament box: "Last change: …" line, an "All activity →" chip and a two-line muted
  footnote on how estimates work (12 px). The footnote is reference text, not status.

What's wrong (filament rows, `section[filament-tiles].ft-card`):

- Desktop table header uses the 12 px / 0.72 px label style ("FILAMENT", "USED", "TO PRINT",
  "SPARE", "SPOOLS"), a fourth variant next to the KPI labels.
- "≤ 2,253 g spare" is a green `--ok-soft` pill: static data as a chip.
- Every row has a 44x44 bordered "+" button and a "Not on hand…" underlined link; four rows show
  four identical bordered squares in a column.
- Rows 79 and 61 px tall at desktop; the "1 part without weight, not counted: …" sentence sits
  under the row at a different indent.
- Phone: mono line "394 g used · ≥ 1,353 g to print · 4 kg of spools" wraps mid-phrase ("4 kg of /
  spools") because the whole sentence is mono at 13 px.
- "Track these filaments' grams in Spoolman. Connect Spoolman" is its own hairline row; the Design
  tab repeats the same sentence once per colour (4x).

What's wrong (Print time row, `li.ft-time`, 108 px):

- A 32 px outlined clock icon used nowhere else, a heading "Print time", the right-aligned
  "~238 h left (est.)", a green bar, a mono line and a muted line: five layers for one number.
- "~238 h left" here, "~238 h left" in the Projected finish KPI tile 1,450 px above.

Proposal:

- Header: see the header section (compact KPI strip, no boxes).
- Drop "3 parts on the printer" (the card lists them) or drop the header line; keep one.
- Filament: one `.ds-list` (already one box) with 3 px swatch-coloured rule or the swatch dot,
  name in display font, values in mono columns on desktop, spare as a coloured word
  ("2,253 g spare" in `--ok`, short in `--bad`). "+" becomes a 32 px ghost icon button (44 px hit
  area on coarse pointers).
- On phone keep the collapsed row but set only the numbers in mono:
  `394 g used · ≥1,353 g to print · 4 kg spools`, with units not wrapping (`white-space: nowrap`
  per segment).
- Print time collapses into one row: label, mono "136.4 h logged · ~372 h total · ~238 h left",
  thin bar. The calibration note moves into a disclosure or the Help page.
- The estimate footnote moves under a "How these are counted" disclosure.

Priority: **P1** (pilot).

#### Now printing card (04b)

Before: [04b now card 1440](ui-audit/before/04b-now-card-1440.jpg) · [04b now card 390](ui-audit/before/04b-now-card-390.jpg) · [04b dark 1440](ui-audit/before/04b-now-card-1440-dark.jpg) · [04b dark 390](ui-audit/before/04b-now-card-390-dark.jpg)

After (pilot): [390](ui-audit/after/04b-now-card-390.jpg) · [390 dark](ui-audit/after/04b-now-card-390-dark.jpg) · [1440](ui-audit/after/04b-now-card-1440.jpg) · [1440 dark](ui-audit/after/04b-now-card-1440-dark.jpg) · [1920](ui-audit/after/04b-now-card-1920.jpg) · [1920 dark](ui-audit/after/04b-now-card-1920-dark.jpg) · [2560](ui-audit/after/04b-now-card-2560.jpg) · [2560 dark](ui-audit/after/04b-now-card-2560-dark.jpg)

What's wrong:

- Three levels of boxes: `article.nc-card` (14 px padding, 6 px `--accent` left border,
  `box-shadow: 0 0 0 3px var(--run-soft)` halo) > `div[printer-live].live` (10/12 padding,
  `--accent-soft` fill, own border, 9 px radius, 1,013x550 px) > `div.viewport` (640x360 px). A
  fourth tinted box, `.now-step` (10 px, `--paper` fill, 1,013x98 px), holds the start-time form.
- Card height 857 px at 1440; camera alone is 360 px (42% of the card) even when it only says
  "Camera unavailable". On a 390 phone the card is about 970 CSS px, taller than the screen, and the
  only status action ("Printing ▾") is at the very bottom.
- The camera is capped at 640 px wide but the panel is 1,013 px: 373 px of tinted empty space to
  its right.
- "Printing" appears three times: top right of the live panel (`--accent` text), the status badge
  at the bottom, and the phase pill in the header. "42%" and "58 min left" (printer) sit next to
  "43m elapsed · ~57m left, done around 12:49 AM Thu" (app estimate): two remaining times.
- Part names ("Connectors", "Hub Caps ×2", "Front Caster Mount ×2") are bordered `.now-part`
  boxes (`--paper` fill, 6 px radius): they are links but look like static chips. On phone they
  wrap into three rows of boxes.
- Meta line: "Navy PETG" chip, "≥ 460 g ·", "1 part without weight" chip, "~1.7 h": two chips
  and two text items with inconsistent separators; on phone "~1.7 h" wraps alone onto a line.
- Printer telemetry ("Layer 168 / 400", "Nozzle 25°", "Bed 24°", "Chamber 28°") is body text with
  wide gaps, not mono; it wraps to two lines on phone.
- Labels: "PLATE 12" (12 px, 0.96 px tracking, `--run`), "1 · SENT TO PRINTER" (12 px, 0.72 px
  tracking), "Live camera: Demo printer" is an `h2` at 14 px while "Now printing" is an `h2` at
  22 px and "Connectors" an `h3` at 22 px.
- "Live" and "Updates every 5 s" under the camera: a bordered toggle and a sentence for a setting
  most people never change.
- The started-time form (date, slicer grams, slicer time) is always open, adding 98 px for data
  that is usually right.

Proposal:

- One box. `nc-card` keeps its single border and a 3 px `--run` left rule; no halo, no tinted
  panel. The printer block becomes a `.ds-rule` section inside the card.
- Header line: "PLATE 12" (`.ds-label`, `--run`) and plate name; right side the status word
  "Printing" in `--run` once.
- One mono log line under the title:
  `Navy PETG · ≥460 g · ~1.7 h · 1 part without weight` (the last item coloured `--warn` and a
  link).
- Parts as a comma-separated line of links ("Connectors, Hub Caps ×2, Front Caster Mount ×2"),
  not boxes.
- Printer section: name, a 6 px progress bar with "42%" in mono, then one mono line
  `L168/400 · 58 min left · nozzle 25° · bed 24° · chamber 28°`. Keep one "time left": the
  printer's when a printer follows the job, the app's estimate otherwise.
- Camera: a 16:9 thumbnail capped at 320 px wide on desktop, beside the telemetry; on phone
  collapsed by default to a "Camera" row with a chevron (decision below). "Camera unavailable"
  is one muted line, not a 360 px black block.
- Start time, slicer grams and slicer time collapse behind an "Edit start" disclosure showing the
  values in mono when closed.
- Status action ("Printing ▾") and "Details" sit in the card header on phone so they stay above
  the fold. Target height: under 360 px desktop with camera, under 480 px on phone collapsed.

Priority: **P1** (pilot).

### Design (05)

Before: [05 design 1440](ui-audit/before/05-design-1440.jpg) · [05 design 390](ui-audit/before/05-design-390.jpg)

What's wrong:

- Each colour slot is a bordered card (about 190 px tall) with a 52 px swatch, role, filament,
  "PETG · 18 parts · 4,412 g", "Needs 4.41 kg, have 6 kg ok", "Track this filament's grams in
  Spoolman.", a "Connect Spoolman" link and a "Change filament" button: seven lines per slot, the
  Spoolman sentence repeated four times.
- On desktop the right column scrolls inside a fixed-height panel, so only 1.8 slot cards are
  visible next to the viewer.
- Three bordered buttons ("Saved designs", "Share a picture", "Share / Save as design") plus a
  four-option `.ds-seg` with shadow, plus a "Try a palette →" link above the slots: four control
  rows before the content.
- On phone the viewer card has its own border with the licence credit in a hairline footer, then
  wraps the three share buttons onto two lines.
- This tab switches the page to full-bleed width (brand name visible, "Chapter settings" instead
  of "Settings", "1 printing" next to Printers): the top bar changes between tabs.

Proposal:

- Colour slots as one `.ds-list`: swatch dot 28 px, role label (`.ds-label`), filament name,
  mono "18 parts · 4,412 g · need 4.41 kg / have 6 kg" with "have" coloured `--ok`/`--bad`, a
  "Change" ghost button right. One Spoolman hint under the list, not per slot.
- Share actions in one overflow menu ("Share ▾").
- Keep the viewer as the single bordered surface; credit as a muted mono line under it.
- Make the top bar identical across tabs (see header).

Priority: **P2**.

### Print → Parts (06) and Plan (07)

Before: [06 parts 1440](ui-audit/before/06-print-parts-1440.jpg) · [06 parts 390](ui-audit/before/06-print-parts-390.jpg) · [06 dark 1440](ui-audit/before/06-print-parts-1440-dark.jpg) · [06 dark 390](ui-audit/before/06-print-parts-390-dark.jpg) · [07 plan 1440](ui-audit/before/07-print-plan-1440.jpg) · [07 plan 390](ui-audit/before/07-print-plan-390.jpg)

After (pilot, Parts): [390](ui-audit/after/06-print-parts-390.jpg) · [390 dark](ui-audit/after/06-print-parts-390-dark.jpg) · [1440](ui-audit/after/06-print-parts-1440.jpg) · [1440 dark](ui-audit/after/06-print-parts-1440-dark.jpg) · [1920](ui-audit/after/06-print-parts-1920.jpg) · [1920 dark](ui-audit/after/06-print-parts-1920-dark.jpg) · [2560](ui-audit/after/06-print-parts-2560.jpg) · [2560 dark](ui-audit/after/06-print-parts-2560-dark.jpg)

What's wrong (Parts):

- Every part is its own card: `.row` with `background: var(--card)`, 1 px border, 5 px left
  status border, 9 px radius, `.rows` gap 6 px; 61-71 px per row at 1440, about 90 px on phone.
  A plate with three parts is three boxes under a heading; 31 boxes on the first screenful.
- Each row repeats "Plate 12" as a mono chip directly under the "Plate 12 · Connectors" heading.
- Slicer settings are five separate bordered mono chips ("×2", "15 walls", "15%", "no supports",
  "0/7 pieces"), each with its own padding and border; on desktop they float in the middle of a
  1,048 px row with 300 px of empty space on either side.
- Plate headings carry up to eight items on one line: "0/2 printed", "~239 g per print · ~954 g
  total", "~9.7 h per print (estimate)· 39 h total", a "To print ▾" badge, "Log a print…",
  "History (1)". On phone they wrap into three lines before the first part.
- "Add weight" is a bordered pill inside the meta line, the same weight as the status badge.
- "Next up" box (`section[next-up].nu`, 10/12 padding, 14 px radius: the only 14 px radius on the
  app besides one other) sits above the toolbar with its own border.
- Toolbar: five filament filter chips, a checkbox, two native selects and "Open build guide"
  wrapping to a second line at 1440.
- The `.ds-seg` Parts/Plan switch (300x48 px, raised option with `--shadow-1` and inset
  underline) reads like a pair of buttons, not tabs.

Proposal:

- One `.ds-list` per plate: plate heading row (display font, mono summary
  `0/3 printed · ≥460 g · ~1.7 h`), then part rows separated by hairlines, each with a 3 px status
  rule (`--run`, `--ok`, `--bad`, `--line`).
- Part row: name (600), filament dot + name, then one mono line
  `×2 · 15 walls · 15% · no supports`; pieces "0/7 pieces" coloured `--warn` as text. Drop the
  per-row "Plate N" chip (shown only in "Group by filament/printer" views where it adds
  information).
- Status badge and "+" stay as the only controls on the row; row padding 8-10 px vertical.
- "Add weight" becomes a text link in `--warn`.
- Next up: a single line above the list with a `--run` rule, no box.
- Parts/Plan: underline tabs matching the build tabs, or `.ds-seg--sm` without the shadow.

What's wrong (Plan):

- "Plan" h2 + description + "Projected: …" + "Plan settings" bordered button + "Not set: always
  available": five rows before the timeline.
- Timeline is a bordered box; the "List view" below it is a second bordered card (515 px wide,
  half the page) with its own hairline sections and link-style actions "Pin to this printer",
  "Move to…" with extra inline padding.
- Legend swatches (green "someone can be there", amber, pink) use 10 px boxes with borders.
- Gantt bars use the plate's main filament colour; dark navy and charcoal bars read as identical.

Proposal:

- Header row: "Projected finish Sat 19 Dec 23:27" (mono time) and "Accept plan (13 plates)" on one
  line; plan settings as a ghost button.
- List view as a full-width `.ds-list` with mono start/done times; actions as icon buttons on
  desktop, a "…" menu on phone.
- Gantt bars get a 3 px top stripe in filament colour on a neutral bar with the plate number in
  mono, so dark filaments stay legible.

Priority: **P1** for Parts (pilot); **P2** for Plan.

### Files and plates (08)

Before: [08 files 1440](ui-audit/before/08-files-plates-1440.jpg) · [08 files 390](ui-audit/before/08-files-plates-390.jpg)

What's wrong:

- 33 boxes on the page. Two dashed `section.card.sliced-card` (18 px padding, 518x141 px) for
  "Use my own sliced file" and "Add a custom part" sit above everything, even after the plates are
  set.
- `section.card.layout-card` (18 px) nests a bordered `div.bed.summary` (10 px, 9 px radius)
  holding two buttons, plus a `--warn-soft` banner, a select and two muted notes: depth 2.
- Each plate is a `section.ds-card--compact.plate-card` 754-830 px tall. The bed diagram is
  432 px square on the left; the right column holds three lines and leaves an empty area about
  530x360 px.
- Per plate there are four more chip-like controls ("Seat Center · Reprint", "Export · Orca",
  grams input, slicer time input) each on its own line, and a "Per printer" disclosure.
- Run history (`RunTable`) inside the plate card uses a fifth table style; on phone the note column
  wraps one word per line ("Spaghetti / after / layer 40, …").
- "Show 10 printed plates" button and "Export format" select float between the layout card and
  the plates.
- Jump links "Printer and plates", "Export", "Print settings" are `.pill-link` chips; the Finish
  tab uses the same pattern. Both are fine as anchors but look like filters.

Proposal:

- "Use my own sliced file" and "Add a custom part" become two rows in a "More" `.ds-list` at the
  bottom, or one "Add files ▾" menu in the page header.
- Layout card: flatten `bed.summary` into a `.ds-rule` section; the warning is a single `--warn`
  line with a 3 px rule, not a filled banner.
- Plate block: bed diagram 280-320 px on desktop with legend, bed use bar and grams/time inputs in
  the right column; part chips become a legend list; history collapsed by default and shown as
  mono rows (`2026-12-09 · failed · Demo printer · 22 g · 2.5 h`) with the note below.
- Plates as one list of sections divided by hairlines, not separate cards.

Priority: **P2** (after the list pattern lands on Print).

### Finish (09)

Before: [09 finish 1440](ui-audit/before/09-finish-1440.jpg) · [09 finish 390](ui-audit/before/09-finish-390.jpg)

What's wrong:

- 56 boxes. 18 assembly steps, each a bordered `article.astep` (12/14 padding, 9 px radius),
  347-550 px tall at 1440. The list is roughly 8,000 px long; on phone much longer.
- Each step shows a notes textarea (62 px, always open) and a full primary "Mark step done"
  button, so 18 primary buttons are on one page.
- "Connectors · Printing · Connectors isn't printed yet": the status chip and the sentence say
  the same thing; "Printing" here is `--warn` amber (`.pst.warnchip`), blue everywhere else.
- The summary card (`div.card.sum`, 18 px, 500 px tall) lists eight "X isn't printed yet (To
  print)" lines in amber plus "and 13 more", then "Open the Print tab →", a guide note and a
  progress bar.
- Section labels "PARTS", "CHECKS", "HARDWARE", "NOTES" use yet another small label; "FRAME" group
  label uses Barlow.
- "Guide p. 14" is a pill button in the top right of every step.

Proposal:

- Steps as one `.ds-list` per group (Frame, Seat, …): collapsed rows by default showing number,
  title, mono "parts 4/5 printed · checks 0/2", "Guide p. 14" as a text link; expand to see
  parts, checks and notes. The next step not done is open.
- Part status as a coloured word with the shared status tones (`--run` for Printing); drop the
  "isn't printed yet" sentence.
- Notes: an "Add note" text button that reveals the textarea.
- "Mark step done" as a secondary button, or the step checkbox itself in the row.
- Summary: one line "12 of 33 parts printed · 0 of 18 steps done" with a bar, and a "21 parts
  still to print" disclosure.

Priority: **P2**.

### Activity (10)

Before: [10 activity 1440](ui-audit/before/10-activity-1440.jpg) · [10 activity 390](ui-audit/before/10-activity-390.jpg)

What's wrong:

- Already the right shape: one `ul.activity` box with hairline rows (10/14 padding). It is the
  reference for the list pattern.
- Every row says "1 min ago" in body text; no day grouping, no absolute time on hover.
- Failed and successful prints look the same ("logged a failed print of plate 11 (22 g)").
- Long filament edits read as one run-on sentence ("renamed it to … set the material to … changed
  the color to #2b2b30 and set spools to 2").

Proposal:

- Group by day with a `.ds-label` header; time in mono at the right (`23:09`).
- 3 px left rule on print rows: `--ok` success, `--bad` failed.
- Hex colours shown with a swatch dot; grams in mono.

Priority: **P3** (small CSS change; good candidate to ride along with P2).

### Stats (11, 16d)

Before: [11 build stats 1440](ui-audit/before/11-stats-1440.jpg) · [11 build stats 390](ui-audit/before/11-stats-390.jpg) · [16d chapter stats 1440](ui-audit/before/16d-team-stats-1440.jpg) · [16d chapter stats 390](ui-audit/before/16d-team-stats-390.jpg)

What's wrong:

- Build Stats: four `st-tile` KPI cards (14 px padding, 250x129 px) repeat the four header
  tiles (8 px, 154x93) directly above them. On phone that is eight boxed tiles before the first
  chart.
- Every chart is a `figure.ds-card.cf-fig` (18 px padding); "Failures" is a 339x232 card for one
  bar; "Filament by colour" is a 516 px card leaving 520 px of empty page to its right.
- Each chart ends with "Tap the chart for a value." and a "Show data" link, each on its own line.
- Chapter Stats: a 6-month weekly chart where only the last two bars have data; "Plates that fail
  most" is a card for an empty-state sentence; "Per chair: Not yet" is a full KPI tile.
- Time range `.ds-seg` (3/6/12/24 months) uses the raised shadow style.

Proposal:

- Build Stats: hide the header KPI strip on this tab, or replace the Stats tiles with the charts
  that explain them (decision below). Keep KPI values in mono.
- Charts as sections of one page separated by hairlines and `h2`s, not cards; two-up on desktop
  only when both halves are filled.
- Empty states as one muted line under the heading.
- "Show data" as a small text button in the section header.

Priority: **P2**.

### Printers (12) and Integrations (13)

Before: [12 printers 1440](ui-audit/before/12-printers-1440.jpg) · [12 printers 390](ui-audit/before/12-printers-390.jpg) · [12 dark 1440](ui-audit/before/12-printers-1440-dark.jpg) · [12 dark 390](ui-audit/before/12-printers-390-dark.jpg) · [13 integrations 1440](ui-audit/before/13-integrations-1440.jpg) · [13 integrations 390](ui-audit/before/13-integrations-390.jpg)

After (pilot, Printers): [390](ui-audit/after/12-printers-390.jpg) · [390 dark](ui-audit/after/12-printers-390-dark.jpg) · [1440](ui-audit/after/12-printers-1440.jpg) · [1440 dark](ui-audit/after/12-printers-1440-dark.jpg) · [1920](ui-audit/after/12-printers-1920.jpg) · [1920 dark](ui-audit/after/12-printers-1920-dark.jpg) · [2560](ui-audit/after/12-printers-2560.jpg) · [2560 dark](ui-audit/after/12-printers-2560-dark.jpg)

What's wrong (Printers):

- The printer card (`article.pc`, 14/16 padding, 4 px left border) is 341 px wide in a 1,048 px
  column: 700 px of empty page beside one printer.
- File name is mono, but "Layer 168 / 400 · 58 min left · 42 min elapsed" and "Nozzle 25° · Bed
  24° · Chamber 28°" are body text on two lines with wide gaps.
- "Printing" is a `--run-soft` pill top right and the left border colours too: two cues, fine, but
  the pill is static.
- "Manage" is an underlined text link at the bottom right of the card, outside a sentence; "Add or
  manage printers" is also a button in the page header: two routes to the same place.
- "When can someone be here?" is a bordered button in the card with "No schedule set: counts as
  always attended." above it: 65 px of schedule UI in a live-status card.
- "Recent prints" is a separate card per job (`li.ds-card--compact.jobrow`, 14 px) with a "Plate
  12" chip and "Unlink"; timestamp "12/9/2026, 11:09:19 PM" is locale-default with seconds.
- The 2-3 line description paragraph repeats on Printers and Integrations.

Proposal:

- Printers as a responsive grid of compact panels (min 320 px, fill the row) or, with one
  printer, a full-width row: name, type, status word, bar, and one mono telemetry line
  `L168/400 · 58 min left · 42 min in · nozzle 25° · bed 24° · chamber 28°`.
- Schedule as a muted line with an inline "Set hours" text button.
- Recent prints as one `.ds-list`, mono time `09 Dec 23:09`, plate as a link, "Unlink" as a ghost
  button.
- One sentence of description; the read-only note goes into Help.

What's wrong (Integrations):

- "Automatic print logging": a 146 px `section.card` (18 px) for one checkbox and its hint.
- Spoolman card nests a bordered "How to set it up" box (`ti-steps`, 10/12) and a bordered
  fieldset (`ti-kept`, 8/12/10/12): depth 2.
- "Needs the app on your own network" is a static chip.
- Printer list rows have three bordered buttons ("Edit", "Stop monitoring", "Remove…") at the
  same weight.

Proposal:

- One settings page of `.ds-rule` sections: Printers (list), Print logging (one row with a
  switch), Spoolman (address field, radio group without its own border, steps as a numbered
  list without a box).
- Requirement as muted text under the heading.
- Printer row actions: "Edit" button, the rest in a "…" menu; "Remove…" stays `--bad` inside it.

Priority: **P1** for Printers (pilot); **P2** for Integrations.

### Studio (14) and Designs gallery (15)

Before: [14 studio 1440](ui-audit/before/14-studio-1440.jpg) · [14 studio 390](ui-audit/before/14-studio-390.jpg) · [15 gallery 1440](ui-audit/before/15-designs-gallery-1440.jpg) · [15 gallery 390](ui-audit/before/15-designs-gallery-390.jpg)

What's wrong:

- Studio drafts are `li.ds-card.draft` (18 px padding) with a 70 px swatch bar, but "Shared
  designs" below are bare swatch tiles with no card: two treatments on one page.
- Draft card holds three buttons ("Open" primary, "Rename", "Delete" in `--bad` outline).
- Gallery cards (`li.ds-card.design`, 18 px, 340 px wide) have a 225 px swatch block, a role list
  and a primary "Use this design" on every card: several primary buttons per row.
- Design names are underlined display-font links.
- "private" is a static chip.

Proposal:

- One tile style for drafts and designs: swatch strip 96-120 px, name, mono "4 colours · Navy
  PETG, Sky PETG …"; whole tile opens it; secondary actions in a "…" menu.
- "Use this design" as a secondary button, or moved to the design's detail page.
- "Private" as muted text after the author.

Priority: **P3**.

### Settings (16, 16b, 16c, 16e, 16f), Setup wizard (17), Help (18) and About (19), Login & Signup (20, 21)

Before: [16 build settings 1440](ui-audit/before/16-settings-1440.jpg) · [16 build settings 390](ui-audit/before/16-settings-390.jpg) · [16b account 1440](ui-audit/before/16b-account-1440.jpg) · [16b account 390](ui-audit/before/16b-account-390.jpg) · [16c members 1440](ui-audit/before/16c-team-members-1440.jpg) · [16c members 390](ui-audit/before/16c-team-members-390.jpg) · [16e custom parts 1440](ui-audit/before/16e-team-pieces-1440.jpg) · [16e custom parts 390](ui-audit/before/16e-team-pieces-390.jpg) · [16f summary 1440](ui-audit/before/16f-summary-1440.jpg) · [16f summary 390](ui-audit/before/16f-summary-390.jpg) · [17 wizard 1440](ui-audit/before/17-setup-wizard-1440.jpg) · [17 wizard 390](ui-audit/before/17-setup-wizard-390.jpg) · [18 help 1440](ui-audit/before/18-help-1440.jpg) · [18 help 390](ui-audit/before/18-help-390.jpg) · [19 about 1440](ui-audit/before/19-about-1440.jpg) · [19 about 390](ui-audit/before/19-about-390.jpg) · [20 login 1440](ui-audit/before/20-login-1440.jpg) · [20 login 390](ui-audit/before/20-login-390.jpg) · [21 signup 1440](ui-audit/before/21-signup-1440.jpg) · [21 signup 390](ui-audit/before/21-signup-390.jpg)

What's wrong:

- **Build Settings (16):** four stacked `.card`s (18 px). Filament section: "Starting spools (kg)"
  label repeated on each of four rows; each row 104 px tall with the swatch at the far left and a
  160 px input at the far right (about 850 px apart at 1440). "Delete build" is a full card with a
  red border.
- **Account (16b):** three cards in a 560 px column; "Site admins" is a 110-word paragraph before
  the search; two `--bad-soft` filled banners stacked inside the red "Delete my account" card
  (depth 2).
- **Members (16c):** role `<select>`s are browser-default (about 22 px tall, no app styling), under
  the 44 px touch target and the 16 px field size on phone. Each member is a card with a
  full-width "Remove" button (1,018 px wide at desktop). The "Invite" form stretches the email
  field and role select across 1,010 px.
- **Custom parts (16e):** a "Builds" button next to "Add a custom part" with no clear purpose;
  the empty state is a bordered card for one sentence.
- **Summary (16f):** already close to the direction (tables, plain lists, no cards). The
  "Print / Save as PDF" button is aligned to an 820 px column while the page is 1,048 px.
- **Setup wizard (17):** the step bar is five tinted boxes with a 3 px top border; on phone only
  the current step shows its name and the others are bare numbers in boxes. The template choice
  nests `div.opt` (12 px, bordered, one tinted) inside `section.ds-card` (18 px). "Ready" is a
  static green chip. The page footer bar with "Continue" has its own top rule plus the site footer
  rule 80 px below.
- **Help (18):** each section is a `.ds-card` (18 px) holding long ordered lists and nested
  `details` boxes (8/12); a 690 px text column inside a 1,048 px page; the jump chips look like
  filters.
- **About (19):** three cards in a 704 px column for three short paragraphs.
- **Login & Signup (20, 21):** `div.card.auth` with 28 px padding, the only 28 px padding in the
  app; on phone the 16 px page gutter plus 28 px padding leave 300 px wide fields. The "Forgot
  your password?" note, "No account? Create one" and the terms line are separated by 40-60 px gaps.

Proposal:

- Settings pages become one column of `.ds-rule` sections with `h2`s; no section cards. Danger
  zone: a section with a `--bad` heading and outline button, no red box; blockers as `--bad`
  text lines.
- Build Settings filament: a compact table (swatch, name, mono "kg" input 96 px) with the label
  once in the header.
- Members: one `.ds-list`; name, email (muted), styled role select (44 px on coarse pointers,
  16 px text) and a "Remove" ghost button sized to its text. Invite form: email and role on one
  row on desktop.
- Custom parts: drop or relabel the "Builds" button; empty state as a muted line.
- Wizard: step bar as a plain numbered line with an underline on the current step and labels
  visible on phone ("1 Template · 2 Options …", scrollable); template options as radio rows in a
  `.ds-list`, no nested card.
- Help and About: no cards; `h2` sections with hairlines; Help text column 70ch.
- Login/Signup: keep the card on desktop, drop border and padding below 480 px.

Priority: **P1** for Members (touch target and field-size rule broken); **P2** for build Settings,
Account, wizard; **P3** for Help, About, Login/Signup, Custom parts, Summary.

### Nav, header and phone bottom bar (22)

Before: [22 phone bottom bar 390](ui-audit/before/22-nav-phone-390.jpg) · [04 overview 1440 (header)](ui-audit/before/04-overview-1440.jpg) · [04 overview 390 (header)](ui-audit/before/04-overview-390.jpg) · [05 design 1440 (wide header)](ui-audit/before/05-design-1440.jpg)

After (pilot, build header): [22 phone bottom bar 390](ui-audit/after/22-nav-phone-390.jpg) · header in the 04 overview shots above

What's wrong:

- **Three tab levels** on chapter pages: top nav (Builds, Studio, Designs, Printers, Stats,
  Help), chapter tabs (Builds, Members, Printers, Stats, Integrations) and, inside a build, build
  tabs (Overview … Settings). "Stats", "Printers" and "Builds" each appear at two levels.
- **Build header (desktop):** kicker "DEMO CHAPTER · MAKEGOOD 3D TMT · SAMPLE RECIPIENT · SAMPLE
  CHILDREN'S CLINIC" wraps to two lines at 12 px with line-height 1 (lines touch); h1 34 px;
  phase pill; "3 printing · 1 to reprint"; four boxed KPI tiles (154x93, 8 px padding, 6 px
  radius) in a 640 px column; a "Live" dot; then the 48 px tab bar. Content starts at 283 px.
- **Build header (phone):** title, phase pill, a lone "▾" caret 130 px right of the title, a green
  dot; then four boxed tiles about 85 px wide with labels cut to "PARTS / TIME / FILAMENT /
  FINISH"; content starts at about 238 px of 844.
- The "⚙Settings" build tab has a text-glyph icon with no space; no other tab has an icon.
- Chapter switcher is a native `<select>` (148 px) between nav and "Settings ▾"; on the Design tab
  the bar becomes full-bleed and "Settings" turns into "Chapter settings".
- **Phone bottom bar:** eight items in 390 px (about 48 px each) with 11-12 px labels; it is the
  only place with a consistent line icon set (grid, drop, layers, file, check, clock, bars,
  sliders). The active marker is a 2 px bar on top. Eight is the upper limit; labels already
  touch ("Activity", "Settings").

Proposal:

- Header: one line on desktop: kicker (`.ds-label`, line-height 1.3, single line with ellipsis,
  full text in a tooltip), title + phase word, and a flat KPI strip on the right: four
  label/value pairs separated by hairline dividers, values in Barlow or mono (decision below),
  thin progress bars, no boxes. Target: tab bar ends by 180 px on desktop.
- Phone: title row with phase word and live dot; KPI strip as one line of four mono values
  (`12/33 · 136 h · 937 g · Dec 27`) that expands on tap; caret next to the title.
- Remove "3 printing · 1 to reprint" from the header (the Overview shows it).
- Build tabs: same icon set as the bottom bar at 16 px on desktop, or no icons at all; drop the
  "⚙" glyph either way.
- Keep the top bar identical on every page (same width rules, same labels).
- Bottom bar: keep eight for now; consider moving Stats and Settings under a "More" item if a
  ninth tab ever comes.

Priority: **P1** for the build header (pilot); **P2** for nav consistency and tab icons.

### Dialogs and sheets (23)

Before: [23 dialog 1440](ui-audit/before/23-dialog-1440.jpg) · [23 dialog 390](ui-audit/before/23-dialog-390.jpg)

What's wrong:

- Mostly sound: `.ds-modal` on desktop (520 px), bottom sheet on phone, header and footer rules,
  44 px buttons, 16 px fields.
- The Success/Failed `.ds-seg` uses the raised `--shadow-1` option plus inset underline; in a
  dialog it reads like two buttons.
- "Marks Seat Center printed." is a tinted `--accent-soft` box: a box for one sentence.
- The hint "Estimate from MakeGood's X/P/A times; edit if different." is 12 px under the field,
  smaller than everything else in the dialog.
- Field values (date, "5h 32m", grams) are in Plex Sans, while the same values elsewhere move to
  mono.
- On phone the sheet is about 760 px tall; "Save" is reachable but the sheet nearly fills the
  screen for five fields.

Proposal:

- Result as two large radio rows or a flat segmented control without shadow, "Failed" turning
  `--bad` when chosen.
- Outcome sentence as a plain line with a 3 px `--ok` (or `--bad`) rule.
- Numeric inputs (time, grams) in mono.
- Notes field collapsed to one line until focused.

Priority: **P3**.

---

## Cross-cutting: tokens

### Spacing

- Scale in `src/app.css`: `--sp-1` 2, `--sp-2` 4, `--sp-3` 6, `--sp-4` 8, `--sp-5` 10, `--sp-6`
  12, `--sp-7` 14, `--sp-8` 16, `--sp-9` 18, `--sp-10` 24 px. Ten steps, fine-grained enough;
  the problem is which ones are used for boxes.
- Most common paddings on boxes across all screens: 0 (x55), **18 px all round (x44)**, 8 px
  (x40), **14 px (x31)**, 10/16 (x27, mostly the skip link), 10 px (x22), 10/14 (x22), 12/14
  (x21), 8/10 (x19).
- Card padding today comes in three sizes: `.card`/`.ds-card` 18 px (`--sp-9`), `--compact` 14
  px (`--sp-7`), and the header `st-tile` 8 px; plus the one-off 28 px auth card and 14/16 on the
  printer card.
- Proposal: `.card` 14 px desktop / 12 px at ≤760 px; `.card--compact` 10 px; no other card
  padding. Rows: 8-10 px vertical, 12 px horizontal. Section gaps inside a card: 10 px; between
  page sections 16-24 px. `--sp-9` (18 px) stops being a padding value.

### Radii

- Tokens: `--r-sm` 4, `--r-md` 6, `--r-lg` 9, `--r-xl` 14, `--r-pill` 999 px.
- Measured on boxes: **9 px x196**, **6 px x100**, 0 x79, 14 px x2. In source, `var(--r-lg)` is
  declared 84 times and `var(--r-md)` 117 times.
- Cards, rows, panels and the segmented control use 9 px; inputs, buttons and KPI tiles 6 px;
  the Next up box 14 px. Nested 9-in-9 corners read soft and "app-like".
- Proposal: one surface radius, 6 px, for cards, lists, inputs and buttons; pills stay 999 px;
  `--r-xl` only for the phone sheet's top corners. (Decision below.)

### Borders vs shadows

- Halo: `nc-card` has `box-shadow: 0 0 0 3px var(--run-soft)` on top of its border and a 6 px
  left border. `StatusBadge` uses `inset 0 0 0 2px var(--accent)`; `PlanGantt` uses a 2 px
  accent ring for selection.
- The selected `.ds-seg` option uses `--shadow-1` plus `inset 0 -2px 0 var(--accent)` (the
  shadow disappears in dark mode, the underline carries it).
- Tinted panels used as boxes: `.live` (`--accent-soft`), `.now-step` and `.now-part`
  (`--paper`), wizard `.opt`, Finish summary, dialog outcome line.
- Proposal: surfaces get a 1 px `--line` border and no shadow. Shadows only on things that float
  (menus, dialogs, sheets, toasts). Focus rings stay as they are. The `.ds-seg` selected state
  keeps the underline and drops the shadow.

### Card usage rules

- `.card` / `.ds-card` appears about 99 times in 47 files.
- A card is allowed for: a top-level page section that holds a form, a media surface (3D viewer,
  bed diagram), a list container (`.ds-list`), a floating panel.
- A card is not used for: a single sentence, a single control, an empty state, one item of a
  list, a KPI value, a group inside another card.
- Never nest: a card inside a card becomes a `.ds-rule` section. The box dump finds depth 2-3
  nesting on the workspace, Overview, Files, Finish, Integrations, Account, Settings, wizard and
  Help.

### Density targets

| Element                       | Today                          | Target                                              |
| ----------------------------- | ------------------------------ | --------------------------------------------------- |
| Card padding                  | 18 / 14 / 8 px                 | 14 px (12 px phone), compact 10 px                  |
| Part row height (Print)       | 61-71 px desktop, ~90 px phone | 44-52 px desktop, ≤ 72 px phone                     |
| Gap between list items        | 6 px between separate cards    | 0, hairline                                         |
| Now card height               | 857 px desktop, ~970 px phone  | ≤ 360 px desktop, ≤ 480 px phone (camera collapsed) |
| Build header (to end of tabs) | 265 px desktop, ~238 px phone  | ≤ 180 px desktop, ≤ 150 px phone                    |
| Camera preview                | 640x360 px                     | ≤ 320 px wide desktop, collapsed on phone           |

Touch targets stay at 44 px on coarse pointers; density comes from padding and boxes, not from
smaller hit areas.

### Typography scale

- Sizes: `--fs-xs` 12, `--fs-sm` 13, `--fs-md` 14, `--fs-base` 15, `--fs-lg` 18, `--fs-xl` 22,
  `--fs-2xl` 28, `--fs-3xl` 34, `--fs-field` 16, and the new `--fs-label` 11 px.
- Three label trackings on one screen (Overview): `.st-label` 12 px / 0.2 px (KPI tiles),
  `.now-step-title` and filament table headers 12 px / 0.72 px (0.06em), `.kicker` and
  `.now-plate` 12 px / 0.96 px (0.08em). Across `.svelte` files there are nine distinct
  `letter-spacing` values (0.2px, 0.3px, 0.01em-0.08em).
- `.kicker` is `600 12px/1`: line-height 1 makes a wrapped kicker's lines touch.
- Heading levels do not match size: "Now printing" `h2` 22 px, "Connectors" `h3` 22 px, "Live
  camera: Demo printer" `h2` 14 px.
- Proposal: all small-caps labels use `.ds-label` (11 px, line-height 1.3, 0.08em). Headings: h1
  34 px (28 px phone), h2 22 px, h3 18 px, all Barlow Condensed 600; component titles that are
  not page sections are not headings, or are `h3` styled at 14-15 px. Values: `.ds-mono` 13 px,
  `.ds-mono--xs` 12 px, `tabular-nums`.

### Iconography

- Today: the phone bottom bar has a consistent 20-24 px line icon set (overview grid, design drop,
  print layers, file, check, clock, bar chart, sliders). Elsewhere icons are text glyphs: "⚙" on
  the Settings tab, "→" in buttons ("Setup: step 1 of 5 →", "All activity →", "Open the Print tab
  →"), "▾" for menus and status badges, "×" for close, "+" for add spool, "✓" for "Saved
  automatically". One-off SVGs: the 32 px clock on Print time, the rotate arrow on "rotated 44°".
- Proposal: one line icon set (the bottom bar's), stroke matched, at 16 px inline and 20 px for
  icon buttons, `currentColor`, always with a text label or `aria-label`. Replace the text glyphs
  for chevrons, close, add, settings and arrows. Arrows in buttons only where the button leaves
  the page.

### Where colour carries status

- Tokens: `--run` / `--run-soft` printing, `--ok` / `--ok-soft` printed or fine, `--bad` /
  `--bad-soft` failed or reprint, `--warn` / `--warn-soft` needs attention, `--accent` brand and
  links, `--line` neutral.
- Today the same state uses different tones: "Printing" is `--run` on Print rows and status
  badges, `--warn` on Finish (`.pst.warnchip`), `--accent` text in the live panel, and the Now
  card's left edge is `--accent` (6 px) while part rows use `--run` (5 px) and the printer card
  `--run` (4 px).
- Soft fills are used as containers for status (`--ok-soft` spare pills, `--warn-soft` banners,
  `--bad-soft` blockers, `--run-soft` halo).
- Proposal: a status always uses its one tone; a 3 px left rule (`[data-status]`) plus a coloured
  word; soft fills only inside small badges that are also buttons (the status menu), never as
  panel backgrounds. `--warn` is for "needs attention" (missing weight, unlinked spool, a plate
  that cannot be re-arranged), not for "in progress".

---

## What the pilot changed

The pilot branch (`feat/ui-pilot`) applies the direction to the P1 surfaces only. Behaviour, test
ids, roles, labels, focus, both themes and the touch rules (44 px targets, 16 px fields on touch
screens) are unchanged. Before and after screenshots share file names under `ui-audit/before/` and
`ui-audit/after/` (after: 390, 1440, 1920 and 2560 px, light and dark, plus 1440 at 150%).

- **Shared primitives in `src/app.css`:** `--fs-label` and `.ds-label` (the one small-caps label
  style), `.ds-mono` / `.ds-mono--xs` (log-style values), `.ds-rule` (a section that starts with a
  hairline) and `.ds-list` (one bordered box, hairline-separated rows). `.card` padding went from
  18 to 14 px (12 px on phones), its gap from 12 to 10 px and its radius from 9 to 6 px. The kicker
  uses the label style with a 1.3 line-height.
- **Now printing card:** one block with a 3 px `--run` rule; no halo, no tinted printer panel, no
  tinted "Sent to printer" panel. Part names are text buttons separated by middots. The status
  action now sits right under the part names (at every width, in DOM order), so on a phone it is
  above the camera. The printer's live state is one mono log line ("Layer 168 / 400 · 58 min left
  · nozzle 25° · …") with a 4 px progress bar; the camera is capped at 360 px and sits beside the
  details and the start form on desktop. Height at 1440: 857 px before, 466 px after (the phone card is about the same height, but its status action now comes first).
- **Build header:** the four KPI tiles are a flat strip with hairline dividers, 3 px bars and mono
  sub-lines; they are still links to Stats. On desktop the strip has its own full-width row under
  the title, so a 20-plus character build name stays on one line (beside the title it squeezed the
  name onto two lines); the tab bar now starts about 28 px lower than before. Phone is unchanged.
- **Filament rows and Print time:** spare grams are coloured mono text instead of a pill, rows are
  44 px instead of about 70 px on desktop (the "+" button is 32 px on a mouse, 44 px on touch), and
  Print time is a hairline section in the same box.
- **Print → Parts:** each plate group is one `.ds-list` box; rows carry a 3 px status rule and are
  42-43 px tall on desktop (61-71 px before). Slicer settings are mono text, not chips. A part on a
  single plate no longer repeats the "Plate N" chip under its plate heading (split parts keep it).
- **Printers:** printers and recent prints are `.ds-list` rows with a 3 px status rule, mono file
  names and times; the explainer is muted and capped at 70 characters. Integrations' nested boxes
  (Spoolman steps, printer list) became hairline sections.
- **One e2e change:** `e2e/log-plate.spec.ts` finds a part row inside its plate group instead of
  by the dropped "Plate N" chip text.

Not in the pilot (P2/P3 above): Finish, Files, Activity, Stats, Studio and Designs, settings
pages, the wizard, Members, dialogs, the role chip and "parts without weight" chip, and icons.

## Round 2

Feedback on round 1 (reviewed in the live preview): "a small step in the right direction but the
UI still feels inefficient". Round 2 cuts space, boxes and words harder, with the same fonts and
colour tokens. Before and after screenshots share file names under `ui-audit/round2/before/` and
`ui-audit/round2/after/` (390, 1440 and 1920 px, light and dark): `r2-now-card`, `r2-overview`,
`r2-part-expanded`, `r2-print-seg`, `r2-printers`, `r2-finish`, `r2-settings`, `r2-members`; after
only: `r2-guide-sheet`, `r2-infotip`, `r2-now-edit`.

- **Helper text behind an "i".** One shared component, `ui/InfoTip.svelte`: a small line "i"
  button with an accessible label; the text shows on hover and keyboard focus, toggles on tap, and
  closes on Esc or a tap outside. It stays in the DOM as the button's accessible description, and
  the button gets a 44 px hit area on touch screens. Used on the Now card, Print rows, filament
  block, Printers, Integrations, Overview, Finish, Settings and Account. `e2e/infotip.spec.ts`
  covers mouse, keyboard and touch.
- **Printer stats with icons.** `ui/Icon.svelte` (original line icons) and `ui/IconStat.svelte`
  (icon, mono value, label for screen readers). The live line reads `168 / 400 · 58m · 25° · 24° ·
28°` with layer, time, nozzle, bed and chamber icons, and fits one line at 360 px (294 px used).
- **"Sent to printer" is one line**: "Started 11:54 AM · ~460 g · 1h 40m · 46m in, done ~1:34 PM",
  with Edit (editors only) opening the three fields in place. 110 → 41 px at 1440, 165 → 97 px at 390.
- **Print → Parts row is about printing.** File, notes, per-piece walls, infill and STEP names, and
  the guide pages moved into a Guide pop-up (`PartGuideSheet`: a bottom sheet on phones, a dialog on
  desktop), opened from a "Guide" control on each row. Piece tick boxes stay on the row, as name and
  count in a grid; Log a print, weight and Assigned to share one line. The expanded "Connectors" row
  went from 893 to 147 px at 1440 and from 1259 to 545 px at 390.
- **Segmented controls and tabs** (`.ds-seg` and every user of it): plain text labels; the
  selected one is accent with a 2 px underline. No track, no pill, no shadow; 44 px tap height on
  touch screens. Build tabs and the phone bar use the same 2 px cue.
- **Now card**: 466 → 396 px at 1440 and 994 → 737 px at 390, camera included.
- **Finish**: the checklist is one list of step rows; only the next open step is expanded (its
  instruction visible), notes open behind "+ Note" (and open on their own when a note exists).
- **Settings, Members, Account**: flat sections with label-left, control-right rows; the starting
  spool inputs sit on each filament's row under one column header; Members is one list with styled
  role selects (44 px and 16 px on touch screens) and text-button Remove.
- **Specs updated for intended changes**: `now-job-split-plate`, `plate-retry`, `log-plate`,
  `print-start`, `viewer`, `assembly-handoff` (open the Edit control, the plate heading or a step
  first; assertions keep their intent).

Left for a later round: the Finish handoff cards (recipient, safety checks, photos), the role chip
and "parts without weight" pill on the Now card head (they still take two lines on a phone), and a
Guide control on the plate heading.

## Decisions for the maintainer

1. **Card radius 9 → 6 px.** One radius for cards, inputs and buttons makes the app read sharper
   and more tool-like. It touches every card at once; the alternative is to keep 9 px and only
   stop nesting.
2. **Camera on the Now card.** Collapsed by default on phone (a "Camera" row that opens a 16:9
   view), and a 320 px thumbnail on desktop? Or open by default everywhere, capped smaller?
3. **KPI tiles: boxed or flat?** Proposal is a flat strip with hairline dividers in the build
   header. Related: on the build Stats tab, hide the header strip or drop the Stats tab's own
   tiles?
4. **Mono for all numbers?** Grams, hours, temperatures, layers and times in Plex Mono everywhere
   (lists, header values, dialog inputs), or mono only in log lines and keep Barlow for the large
   KPI values?
5. **Roll the list pattern next to Files, Finish and Activity?** After the pilot (Overview, Now
   card, Print → Parts, Printers, header), which screen gets one-box-per-list next: Finish (the
   longest page), Files (the most boxes) or the settings pages?
6. **Finish steps collapsed by default?** Showing only the next open step expanded shortens the
   page a lot, but hides checks and notes until tapped.
7. **Icons on the desktop build tabs?** Use the bottom bar's icon set at 16 px on desktop tabs
   too, or keep desktop tabs text-only and drop the "⚙" glyph?
8. **Tab levels.** Keep the top nav "Stats" and "Printers" alongside the chapter tabs of the same
   name, or let the chapter tabs be the only route on chapter pages?
9. **Status action position on the Now card.** The pilot moves the Printing/Printed control up,
   right under the part names, so it is reachable without scrolling past the camera. Keep it there,
   or back at the bottom of the card?
10. **Header height on desktop.** Keep the KPI strip on its own row (cleaner, 28 px taller), or
    put it back beside the title with shorter sub-lines?
11. **Pilot to hosted.** Which of the pilot's changes should carry over to the hosted edition, and
    whether to roll the next round (P2) on self-hosted first again.
