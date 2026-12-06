# Changelog

All notable changes to TMT Build Tracker are listed here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project aims to follow [Semantic Versioning](https://semver.org/) once 1.0.0 is out.

To update an install, see [Backup and upgrade](docs/guides/backup-and-upgrade.md). Take a backup first: database migrations run automatically at start and cannot be undone.

## [Unreleased]

## [0.10.0] - 2026-12-06

**Upgrading:** back up your `/data` folder first. This release adds two database migrations (0005 and 0006, both additive: a "not printing" flag on a build's parts and a table for a build's custom parts, and a table for the custom parts a workspace saves for new builds; existing data is not rewritten). They run automatically when the container starts and cannot be undone, so to go back to 0.9.4 you restore the backup. See [Backup and upgrade](docs/guides/backup-and-upgrade.md).

### Added

- **Centauri Carbon with COSMOS (self-hosted only).** A new option, **Centauri Carbon (COSMOS)**, connects an Elegoo Centauri Carbon (first generation) that runs OpenCentauri's COSMOS firmware: enter its address (leave the port empty: the app tries 80, then 7125; no API key is needed on your network) and you see state, file, progress, layers, time left, bed, nozzle and chamber temperatures. The camera is COSMOS's always-on stream, found through the printer's webcam list, with no wake-up call. Read-only, and run on a real Centauri Carbon with COSMOS. See the [printers guide](docs/guides/printers.md#centauri-carbon-with-cosmos).
- **Centauri Carbon (COSMOS), Klipper and its OctoEverywhere link no longer Experimental.** Run on a real Centauri Carbon with COSMOS: the Centauri Carbon (COSMOS) option, Klipper (Moonraker) on your network, Klipper through an OctoEverywhere shared link, and changing a printer's connection type. The Experimental tag is gone from these three options; other Klipper printers have not been tried by the project. OctoPrint and Bambu Lab stay Experimental. See the [printers guide](docs/guides/printers.md#what-works-how-well).
- **Change a printer's connection type without losing its history.** Edit a printer on the Integrations page and choose **Change connection type…** (for example from Elegoo on your network to Centauri Carbon (COSMOS), or from an Elegoo OctoEverywhere link to a Klipper one). The printer keeps its name, print history, plate links and Spoolman choice; the connection details are entered again and nothing of the old connection (port, key, camera address, last status) is carried over. Between OctoEverywhere link types the saved shared link is reused unless you paste a new one, and "Not connected" can be chosen in both directions. See the [printers guide](docs/guides/printers.md#changing-a-printers-connection-type).
- **Chamber temperature for Klipper printers.** A Klipper (Moonraker) printer that has a chamber temperature sensor named `chamber` now shows it on its card, also through an OctoEverywhere link.
- **Spoolman: choose per printer who updates the weights.** On the Integrations page, each printer now has its own "Spoolman weights for prints on this printer" choice: same as the chapter, this app, or something else. Use it when your slicer or printer already updates Spoolman for one printer but not for another: set that printer to "Something else" and the app never changes a weight for prints logged on it, while prints on the other printers are still taken off the linked spool. Spare only subtracts prints the app is responsible for, so nothing is counted twice. A print logged without a printer follows the chapter's choice. Changing a printer's choice does not change what was already taken off a spool. Owners only; no database migration.
- **Snapmaker U1 camera (stock firmware, self-hosted only).** A U1 added with the Snapmaker U1 option now shows its built-in camera on the Now printing card: a picture that updates about once a second, with nothing installed on the printer and no camera address to type. While someone watches, the app sends the printer one camera-on call (`camera.start_monitor`, the same kind of call as Elegoo's camera-on) about every 5 seconds and nothing else; with nobody watching it sends nothing. Seen working on a real stock U1. See the [printers guide](docs/guides/printers.md#snapmaker-u1).
- **Snapmaker U1 (self-hosted only).** A new option under printers on your network works on stock firmware, with nothing installed on the printer: enter its address (leave the port empty and the app tries 80, then 7125; an API key is only needed if the printer asks) and you see state, file, progress, time left, bed and nozzle temperatures, with all four nozzles as T1 to T4 and the active one highlighted. There is no OctoEverywhere link for a stock U1. Run on a real stock U1: status, a print linked to its plate and time left work as for an Elegoo printer; the progress percentage is the app's own, from the slicer's time estimate, and can differ by a few points from the printer's screen. See the [printers guide](docs/guides/printers.md#snapmaker-u1).
- **Klipper printers: time left and layers from the slicer's file.** For every Klipper (Moonraker) printer, also through an OctoEverywhere link, the app reads the slicer's time estimate and layer count from the printing file's metadata on the printer (one extra read-only request per print). Time left uses the slicer's estimate, and the card shows the layer total (for example "120 layers") when the printer does not report the current layer.
- **A plate of your sliced file can go on a custom part.** The upload review lists the build's custom parts in a "Custom parts" group, and suggests one when a name in the file matches it exactly. With "Use these plates" that plate takes its place at the file's plate number, so the build's plate numbers match your slicer's, and it replaces the custom part's earlier plate with the file's time, grams and picture; the part keeps its status, print logs and colors. With "Keep my plates" its time, grams and picture are updated in place. A plate that mixes a custom part with other parts is not accepted, and a custom part takes one plate. Choosing a plate layout or re-arranging later puts custom parts back after the kit's plates.
- **Mark a part or a plate as "Not printing".** For a part you leave out or replace with something else, the status menu of a part or a plate on the Print tab has "Not printing this part" / "Not printing this plate". The part leaves the build's progress, filament and time totals, the plate arranger and the 3MF export; its status and print logs are kept. A "Not printing" list at the bottom of the Print tab brings a part back as it was. A part that is on the printer cannot be marked. Print logs of a part that is not printing no longer count toward the filament used, as for a variant that is not chosen. A plate that keeps some of its parts still shows the time and grams of the whole plate; type your own if they matter.
- **Add a custom part from your own .3mf (prototype).** For an accessory or a beta replacement that is not in the kit, such as a one-plate push handle, a cup holder or an activity table: the Files tab has an "Add a custom part" card. Choose a sliced project (.3mf or .gcode.3mf), name it, pick which of its plates to add and how many times each prints, match its filaments to the build's colors, and tick the kit parts it replaces (they are marked "Not printing"). Its plates appear on the Print tab with the file's print time and grams and are tracked like any other plate: status, print logs, time, filament and the finish count. A custom part keeps its plates as sliced: it is not re-arranged with the kit's parts, is not in the app's 3MF export, has no part in a color design and is not shown on the 3D chair. A file that is not sliced can be added too; type its time and grams on the plate. Remove a custom part on the Files tab, with the option to bring back the parts it replaced; one that has print logs is marked "Not printing" instead. Up to 20 custom parts and 30 custom plates per build.
- **Save a custom part for new builds (prototype).** When you add a custom part, tick "Save for new builds", or use the button next to a custom part on the Files tab. The workspace keeps its plates, print time, grams, colors and the kit parts it replaces; the file itself is not kept. A saved part can be added to any other build of the workspace from the "Add a custom part" sheet, without the file. The new "Saved parts" page (button on the workspace's Builds page) renames and deletes saved parts and has an "Include in new builds" switch: a part with the switch on is added to every new build you start with the setup wizard, so the estimate counts it from the start, and the wizard's Options step lists the saved parts with Add and Remove. Deleting a saved part leaves the builds that use it as they are. Up to 50 saved parts per workspace.
- **Custom parts: your own name, typed time and grams, and a place to manage them.** When you add a custom part, the name is the first field (it starts as the file name) and you can rename the part later on the Files tab. Each plate has a "Print time" and a "Grams" field: they are filled in from a sliced file and empty for a file that carries no time or weight, such as a project saved from the slicer instead of an exported sliced file (the app now says so and how to export one). What you type counts in the build's time and filament. The Settings menu has a "Custom parts" entry (the page that was called "Saved parts"): add a custom part there from a .3mf or by hand, without a build, change a saved part's name, time and grams, set "Include in new builds", or remove it. A file you choose there is only read and is not kept. In a build, "Update saved part" copies the name, time, grams and colors you corrected there back to the saved part, so builds that add it later get them; builds that already have the part are not changed.
- **Custom parts: in the setup wizard and in Design studio drafts, with colors you can change.** The setup wizard's Options step always has a "Custom parts" card: add a part from your own .3mf there, or pick from the workspace's saved parts. A Design studio draft can take custom parts on its Files tab and mark kit parts "Not printing" from a part's sheet on the Design tab, so its filament figures are right; both stay when the draft becomes a build. A custom part's color can be changed on the Files tab or in the new "Custom parts" group at the end of the Design tab's part list (custom parts are still not shown on the chair). When a file holds a filament you do not want counted, such as PLA supports, set it to "Not used in this build": its grams are left out, the print time stays as sliced. Adding a saved part now first asks which kit parts to mark "Not printing", with the saved part's own choices ticked. On the Custom parts page a saved part has one Edit form for its name, each plate's name, time, grams, prints and color, the kit parts it replaces, and the switch that used to read "Include in new builds": it is now "Add to every new build automatically", because a saved part is always offered when you set up a build and the switch only adds it without asking.

### Fixed

- **A part sliced onto two plates: each plate shows its own time and grams.** When a build's plates came from a project saved without slicing and the sliced file was then uploaded with "Keep my plates, only learn times and grams", two plates holding pieces of the same part both showed half of the part's total. That option now also gives each of your uploaded plates the time and grams of its own plate in the file (a plate matches when it has the same number, parts and print count; grams or a time you typed are kept). Upload the sliced file once more to correct an existing build. A part on two plates that have no figures of their own is also no longer counted twice in the build's filament total.
- **Print tab: a part split over two plates shows under both.** With the list grouped by plate, a part whose pieces are on more than one plate (for example Harness and Straps sliced onto two plates) was listed under only one of them and the other plate was missing from the list. It is now listed under every plate that holds it, and the plate badge on its row names that plate. The part's status, weight and piece count are still those of the whole part.
- **Klipper cameras written as `:8080/stream`.** A webcam address that Moonraker reports in the port-relative form now resolves to the printer's own address on that port, instead of being read as a path.
- **Names and numbers read from an uploaded file are checked.** Plate, object and filament names are cleared of control and invisible characters and capped in length; a print time or weight outside a sane range is ignored instead of stored; and a file whose plates carry fractional, very large or repeated numbers is refused with a sentence instead of a server error. Discarding an upload can no longer undo one that was just applied.
- **Setup wizard: a quick double tap no longer repeats a step.** Tapping Continue or Back twice in a row could send the same step change twice and leave you on the step you were on. The buttons are now disabled until the step change has finished.
- **Print-geometry import (site admins): a large kit import is no longer reported as failed after six minutes.** The browser now waits up to 30 minutes for the answer, and if it gives up it says the import may still be finishing on the server.
- **A 3MF over the upload limit no longer freezes the upload.** A sliced project over `MAX_3MF_MB` (1024 MB by default, 256 in public mode) was refused by the server while the browser was still sending, and the bar stopped without a message. Such a file is now read on your device first: each plate's G-code is measured in the browser and only the small part the app needs (settings, plate previews and the measurements) is sent, so the review shows the same plate times, grams and per-part figures. A file that cannot be read this way gets a sentence that names its size and the limit, and any upload that stops making progress now ends with a message instead of hanging.
- **Plates from an unsliced project now get their print time from a print template.** If a build's plates came from a project saved without slicing and you then used the sliced file with "Keep my plates, only learn times and grams", the plates showed the learned grams but no time and dropped out of the build's total print time. They now take the learned time. The upload review also says how much of a sliced file's time the build will count when plates are skipped because no part matched.
- A sliced file's filament left on "Not tracked" was dropped from the per-color grams but still counted in the plate's total. The plate's grams now leave it out too.
- Typing grams or a print time on a plate is no longer lost when the page refreshes in the middle (for example when your previous change is still saving, or another member edits the build): the box keeps what you are typing. Escape drops the edit.
- **"Print some pieces…" is always in a part's status menu.** On the Print tab grouped by plate, a multi-piece part that was the only part of its plate left to start showed the entry only in the plate heading's menu, so the part's own menu looked like it was missing it. The part's menu now always offers it.
- **One status badge on a plate with a single part.** On the Print tab grouped by plate, a plate that holds just one part no longer shows a second status badge in its heading; the part's own badge (next to the plate info) does the job, including the log sheet when you pick Printed and the printer question when you pick Printing. The heading keeps "Log a print…", History, grams and time. Plates with several parts keep the badge in the heading.

## [0.9.4] - 2026-11-22

**Upgrading:** back up your `/data` folder first. This release adds database migration 0004 (additive: it records which pieces of a multi-piece part are on a print; existing data is not rewritten). It runs automatically when the container starts and cannot be undone, so to go back to 0.9.3 you restore the backup. See [Backup and upgrade](docs/guides/backup-and-upgrade.md).

### Added

- **Share a picture of a build's colors.** The Design tab has a "Share a picture" button that makes a PNG or JPEG of the chair in the build's colors. "For the family" is a calm card with a title and the colors as plain swatches, to send when a family wants to approve the colors. "For social media" comes in three sizes (square for a grid post, portrait for a feed post, tall for a story), and the portrait and tall sizes take optional text sections with a bold heading (one on portrait, up to three on tall), for example "About the recipient" or "How you can help". The picture uses the angle shown in the 3D view and holds only what you type, the chair, its colors and a credit to MakeGood: no build, team, recipient or filament names are filled in. It is made in your browser and nothing is uploaded. On a phone that supports it, Share hands the picture to the system share sheet; otherwise use Download.
- **Two more filament brands in the color picker: Space Coast 3D and Dancyn 3D Prints.** Both are official MakeGood suppliers and are listed right after Schoolhouse Spools. Space Coast 3D has 7 PETG and 4 TPU 95A colors; Dancyn 3D Prints has 24 PETG colors (they sell no TPU). Dancyn's colors are the store's own swatch values; Space Coast 3D's are estimated from product photos and marked "Approx. color", so check them against the spool. PLA and Space Coast 3D's foaming TPU (60–90A) are not included.
- **Print some pieces of a part.** A part made of several pieces (for example Harness and Straps, nine pieces on its own plate) now has a "Print some pieces…" entry in its status menu (the "To print" dropdown), on the part row or on its plate when it is the only part left to print. Pick the pieces that are on this print (all the ones not ticked yet are ticked to start with), and mark them as printing, or log them as a print without marking them first. Now printing shows the part with "3 of 9 pieces", their names, and their share of the grams and time (pieces have no weights of their own, so the share is by piece count and marked approximate). A successful print ticks exactly those pieces; when the last piece is ticked the part becomes Printed, until then it goes back to To print with its "3/9 pieces" count. A failed print ticks nothing and flags the part for reprint. Undo, editing or deleting such a log, ticking pieces by hand, and "Take off printer" all keep the ticks and the status in step, and the grams and time still to print count only the pieces left. Pieces that a successful print log covers are ticked and locked ("logged"): to untick one, delete or undo that log. The entry is not offered on plates that print more than once or one part per run, nor while another print of the part is on the printer.
- **Print some parts of a plate.** If you split a plate in your slicer (for example the straps on their own), a plate on the Print tab now has a "Print some parts…" entry in its status menu. Pick the parts that are on the printer (all are ticked to start with), and mark them as printing as one print, or log them as one print without marking them first. With a printer connected, "Where is it printing?" still asks, and that printer's job is linked to the picked parts only. The rest of the plate stays to do. Now printing shows only the parts you picked, with their share of the plate's grams and time.

### Changed

- **Uploading a sliced 3MF now replaces the plates unless you say otherwise.** The upload review preselects "Use these plates", so the file's plates, times and grams replace the build's plates, and marks it as the usual choice. The other choice now reads "Keep my plates, only learn times and grams" (it used to be the preselected one for a sliced file on a build with a printer, which brought in times and grams and left the plates as they were). A build that has already started printing shows a warning before its plates are replaced and renumbered.
- **The plate arranger follows the kit's layout.** Plates follow the kit's layout first (or your uploaded file's): a plate stays as the kit has it while its parts share a filament, a part that is alone on its plate stays alone, only parts whose filament no longer matches move, and brims count toward a part's space (for plates that are laid out new: the parts that move, a part that joins a plate and the plates added at the end; a kit plate that stays is placed as the kit authors it). A part that moves joins a kit plate of the same filament that already holds several parts when it fits without crowding it (at most 60% of the bed, the parts already there stay put); otherwise it gets a new plate at the end. A plate the kit prints several times with the same shape (the wheel rims) stays one plate and says how many times to print it, in which colors. Plates keep the kit's numbers, so a standard-palette build on a 256 mm bed has the kit's 24 plates. The 3MF export holds one copy of a repeat-printed plate with a note. Builds you already have keep their plates until they are re-arranged. An arranged build that has not started printing is re-arranged by itself, as before, when its colors, variant or printer change, and now gets the kit's layout and numbers; a plate that keeps the same parts keeps the time and grams you typed for it, also when its number changes. A build that has started printing keeps its plates until you choose Re-arrange.

### Fixed

- **Color picker: every swatch can be clicked with a mouse, and the picker is more compact.** Hovering a swatch that has a note ("Approx. color", "Palettes skip it") or other brands made the line above the swatches taller, so the swatches moved away from the pointer and the click did not land. That line now has a fixed height: a long note is cut to one line (hover it for the full text), "Other brands" opens over the swatches, and the brand buttons are one row you scroll sideways.
- Color picker: picking a color always shows the saved color afterwards (a pick could keep showing after its save was refused, and hide later changes to that color), a refused save now says so next to the picker, and a tap on a swatch on a phone is no longer treated as a hover.
- Replacing the plates of a build that has started no longer turns a "some pieces" print log into a log of the whole part; converted print logs keep their place in the history.
- On a plate the kit prints several times per part, such as the wheel rims, the grams and time are now per print, the counter counts prints ("0/4 printed"), the fields read "per print", the exported plate name says "(print x4)", and the tires diagram no longer quotes both runs' grams as one run. Tires keep "per run".

## [0.9.3] - 2026-11-19

**Upgrading:** back up your `/data` folder first. This release adds database migration 0003 (additive: a Spoolman filament link and cache, and a creation time on print logs, filled in for your existing prints). It runs automatically when the container starts and cannot be undone, so to go back to 0.9.2 you restore the backup. See [Backup and upgrade](docs/guides/backup-and-upgrade.md).

**Security:** this release adds resource limits for uploads, exports and 3D model conversion, so one request or one account cannot use up the server's memory, disk or time. They matter most for a server run in public mode (`TMT_MODE=public`); a normal self-hosted server keeps working as before, and the details are under Changed below and in the [environment reference](docs/guides/environment.md). Everyone on `latest` should update.

### Added

- Spoolman filaments: link each color of a build to its filament in Spoolman, from the Overview filaments, a new Spoolman step in the build setup, or a color slot on the Design tab. Matching filaments are suggested. While a color is linked, Spare counts what Spoolman says is left on all of that filament's open spools, and the build's own spools are hidden until you unlink (their history is kept).
- Choose who keeps Spoolman up to date (chapter Settings, Integrations): "This app" takes each logged print's grams off the linked spool and moves on to the next spool of that filament when one runs out; "Something else" only reads Spoolman. A chapter that sets up Spoolman for the first time starts with "This app"; chapters that already use Spoolman keep their setting.
- Prints logged before a color was linked are never taken off Spoolman by themselves. When you link, the app says how many grams were already logged and offers to subtract them once (with a way to give them back).
- Create filaments in Spoolman: when no Spoolman filament matches a color, the link picker offers "Create in Spoolman" with the vendor, name, material, color, density and weights filled in from the filament catalog (all editable). A missing vendor is created too, and the color is linked to the new filament.
- Add and archive spools in Spoolman: on a linked color the + adds a spool of that filament in Spoolman (weight and an optional note). It shows in the color's history as a Spoolman spool, and removing it asks whether to archive it in Spoolman as well.

### Changed

- The build header cards no longer cut their detail lines short on desktop: parts printed reads "30 to go · 1 failed" and projected finish "~337 h left". The full sentences, including your printing pace, are in each card's hover text.
- Limits on very large or unusual 3MF files: a 3MF whose settings, thumbnails or other contents are far larger than any real sliced project is refused with a message instead of being read. Real projects are accepted: up to 20,000 files, 8 MB of slicer settings (2 MB on a server in public mode) and thumbnails for up to 256 plates. Per-object filament measuring from G-code stops on very large files and falls back to sharing by volume; the upload still works.
- Limits on export and arrange requests: each person can prepare a few 3MF exports at once and a generous number per minute; past that the app asks you to wait a moment and says for how long. On a self-hosted server, plate and export-preview refreshes have their own, much higher limit that normal use never reaches; a server in public mode counts them with exports. Site admins are not limited. When asked to wait, the Files tab keeps its last export preview and Download button, and both it and the plates view try again by themselves.
- On a server running in public mode, only site admins can upload a STEP zip to convert a 3D model. Self-hosted servers in the default mode are unchanged. The converter now reads the zip one file at a time (up to 10,000 files), so it needs less memory.
- Form limits: build name, recipient and hospital are limited to 200 characters. The fields stop at 200 characters as you type; text sent another way is shortened (name) or refused with a message (recipient, hospital).
- Server error logs no longer include database query values.
- Dependencies updated to their latest compatible versions.

### Fixed

- A blank `ORIGIN=` (an empty `ORIGIN` environment variable, as some templates and compose files leave) no longer stops the server from starting. The app now keeps `ORIGIN` and `PUBLIC_URL` in step, so the two cannot disagree.

## [0.9.2] - 2026-11-16

**Upgrading:** back up your `/data` folder first. This release adds two database migrations (0001 and 0002, both additive: new columns for entered weights and spool adds). They run automatically when the container starts and cannot be undone, so to go back to 0.9.1 you restore the backup. See [Backup and upgrade](docs/guides/backup-and-upgrade.md).

### Added

- Stats: a Stats tab on every build (printing time and filament used, progress with a projected finish, failures per plate, filament by colour against your stock, plate time against the estimate, hours per day) and a Stats page for the workspace (hours per week, printers, most-used filaments, plates that fail most, a table of builds, over the last 3, 6, 12 or 24 months). Every chart has a sentence that says what it shows and a "Show data" table.
- An optional one-piece push handle for printers with a bed of about 340 x 320 mm (Bambu H2S, H2D): choose "One piece, H2 series" under the push handle option. It is an experimental community design by jeepxj (CC BY-NC, endorsed by MakeGood) that replaces the push handle top, bottom, brace and pin and keeps the soft grip. It ships in kit pack 1.0.2, which installs by itself on the next start; builds you already have do not change.
- Lock part color: a part can keep its filament when you choose a palette. Turn on "Lock part color" in the part card; locked parts show a lock in the part list and the card. A locked part stays on its exact color: if the palette changes its slot, the part moves to a slot that holds its old filament (added for you when needed).
- Remove a color that parts still use: Remove is now on every color you added. A dialog lists the affected parts and asks which of the design's other filaments replaces it; confirming reassigns them and removes the color in one step, in builds and in Studio drafts. The color's spools on hand and Spoolman link are dropped with it, and the activity log says what changed.

- Enter a part's weight yourself: a part without a weight (the rear caster mounts, for example) now shows "Add weight" in the part list; the grams you type count in the plate, the log sheet and the filament totals and are marked "your entry". Weights now read the same everywhere: your entry, then the weight from your slice, then MakeGood's estimate (marked "~").
- Plate weights next to the time: every plate header (Print tab, Files tab, the printing and next-up cards) shows its grams beside its hours, marked "~" for an estimate, "from file" for a sliced 3MF, or "your entry" for grams you typed. A plate with parts that have no weight shows the known total as "≥ 417 g · 1 part without weight"; tap the flag to add the missing weights on the spot. The grams you type for a plate now survive re-arranging, and the field on the Files tab says "overrides file 150 g" when it replaces the file's number.

- Applying a design to a build that has started printing now asks first. A dialog says what has started ("Plate 4 is printing; 22 of 64 parts printed; 18 prints logged") and offers "Colors only" (recommended: slot colors change; plates, print files, progress, logs, spools and locked parts stay) or "Colors and print files" (also moves parts to the design's slots; plates will need re-arranging). The colors-only choice lists slots it leaves alone (another material, or locked parts) and slots that change filament but keep their spools or Spoolman link. It is on the Design tab, on a design's page ("Copy into my build") and when applying a palette. After applying you get an Undo for a while.

- Add spools as you go: each color keeps its starting spools (kg) and you can add another spool any time with a dated history (who added it, how many kg, an optional note, removable). The stock is the starting spools plus every add, and Spare is that stock minus what is used and what is still to print.
- Partial prints with per-part results: when a plate with several parts does not fully succeed, choose Partial and tick the parts that printed OK. Those are marked printed and count as kept; the rest are flagged for reprint and count as lost. Grams (Kept and Lost) and hours are split between them by the parts' weights, and one Undo removes both logs. A failed print's grams are filled in from the printer's progress, or from "How far did it get?" when no printer reported it.

### Changed

- Filament and time now tell used from lost: "used" is split into what ended up in printed parts and what failed prints took (older Partial logs count as lost), and logged hours the same way. The totals are unchanged for existing builds. After a Partial, only the parts still to print count toward what is left.
- The build header shows four Stats cards (parts printed, printing time, filament used, projected finish) on every build tab, each linking to the Stats tab. On phones they sit four across under the build name, with a short "of ~382 h" estimate line under Time and Filament. The build details line (what is printing, parts to reprint, the deliver-by date) appears only when there is something to show, and still opens from the arrow beside the name on phones. The Design tab keeps its room for the chair: no cards there on phones.
- Recent activity has its own Activity tab (after Finish, before Settings). The Overview now shows only the last change with an "All activity" link, so it stays lighter. Studio drafts have no Activity tab.
- Choosing a palette now resets every part-level color change: unlocked parts go back to their kit colors, as the Apply bar says ("Resets N part changes · M locked kept"). Applying a palette is one saved change in the activity log, and Undo restores the colors and the parts together.
- Filament picker: a new Type filter replaces the "All types" checkbox. It defaults to the standard types, shown as "95A" for TPU and "PETG", and lists each other type present with its count (TPU hardness such as 85A or 98A, foaming, silk, matte, carbon-filled, ...), plus "All types".

### Fixed

- Stats: the dates along the bottom of a chart no longer run into each other.
- Stats: the "Show data" tables, and the table of builds on the workspace Stats page, scroll sideways inside their own card on phones instead of widening the page.
- Stats: the failures chart now counts failed prints of single parts too (they appear under their plate, or under "Not on a plate"), so its rows add up to the failed prints.
- Stats: hours are rounded the same way everywhere (whole hours from 100 h logged), so the Stats tab and the build header show the same numbers.
- Applying a design (or a palette that resets part colors) to a build that was already printing no longer happens without a warning, and no longer rebuilds its plates. "Colors and print files" is refused while a plate is printing or a printer job is running, and now keeps parts whose color is locked. The confirmations on the Design tab and on a design's page no longer claim plates are kept when they are re-arranged.
- Filament used: a print that was marked done with a failed attempt logged and the successful one logged without grams counted only the failed grams; it now uses the estimate for the kept print too. Parts with no weight at all are listed as missing instead of counting as 0 g.
- Lock part color: it locks only the part you tapped, even with "Both sides" on (it used to lock the matching parts too, such as a wheel rim on a different color). A slot added for a locked part now reads "Accent PETG · added" instead of repeating the kit slot's name.
- Filament picker: the number next to each Type now matches the swatches the picker lists for it (same-looking colors count once, as they are listed once), and a short list no longer repeats itself under "Closest to the current color" or hides its neutrals.
- Design: on phones the MakeGood and handle credit sits in its own band under the 3D view instead of running over the chair.
- Files: choosing one of MakeGood's plate layouts right after arranging plates for your own bed could be ignored (no "Replace plates?" question, the list snapped back). The choice now always applies.
- Now printing: moving from one build to another inside the app (for example from the builds menu) could leave the card without its live printer panel (printer name, progress, layer, temperatures, camera, "Not this plate") until you left and reopened the build. The panel now follows the build you are on.

## [0.9.1] - 2026-11-13

A patch release of the 0.9 pre-release: fixes from the first days of public testing. No database changes; update as usual (take a backup first).

### Added

- When a plate still has an earlier print that was never logged (for example a failed one), linking a new print to it says so, with a button that opens that print's log.

### Fixed

- Logging a failed or partial print no longer takes a plate off "Now printing" when the plate is already printing again on a connected printer. Deleting, editing or undoing an older print log keeps it printing too.
- A plate's start time and time left come from the printer when it is printing on a connected printer, also when you choose Printing after the print started or link a new print over an earlier one that was never logged.
- The "Where is it printing?" sheet no longer scrolls sideways on a phone when the printer shows a long file name.
- Choosing one of MakeGood's built-in plate layouts (for example Bambu X1 / P1 / A1) now counts as choosing the bed: the setup wizard continues without a printer, the plate layout card names the bed the profile is for, and its export works. Arranging plates for your own bed still needs your printer.

## [0.9.0] - 2026-11-12

The first public version: a pre-release for public testing; 1.0.0 will follow. Data formats are stable, but details may still change before 1.0.0.

### Added

**Builds and chapters**

- Plan a MakeGood 3D TMT chair as a **build**: every part, the print plates, filament colors and progress in one place. A guided setup walks through the kit, options, colors, printer and export, and you can reopen it later.
- Build in a personal workspace ("My builds") or with a **chapter**: members with owner, editor and viewer roles, invitation links you copy and send yourself (the app sends no email), and live updates so everyone sees changes as they happen.
- Pick the chair's variants (seat, rear caster, footrest, rim) and accessories; an activity feed records who changed what, and logging a print, starting a plate and part status changes can be undone.
- **Studio** drafts: try colors and options, lay out plates and export without creating a build, then turn a draft into a build.
- A **Help** page (getting started, printing day, glossary, FAQ), an **About** page, and **Privacy** and **Terms** pages. The build guide from MakeGood is linked, not included.

**Color designer**

- A 3D view of the chair that you can orbit, with a swatch picker per color role (primary, accent, soft, tires).
- A bundled filament catalog (from SpoolmanDB, MIT) with PETG, PCTG and TPU colors, a few extra vendor colors, and your own custom filaments.
- Palettes and a palette generator, color locks, and per-part color choices.
- Save a color design and share it; the designs gallery lets anyone apply a design to a build or draft.

**Plates and slicer export**

- Automatic **plate arranging** for your printer's bed, with keep-out zones (for example a filament cutter) and a printer catalog with about 70 models and bed presets. Parts only ever rotate flat about the vertical axis: the app never tilts a part or changes which face is down. A part that does not fit flat is reported as oversize, with advice.
- **3MF export** for Elegoo Slicer and OrcaSlicer, Bambu Studio, or a plain 3MF for other slicers, with each part's filament and MakeGood's per-part settings. Open the file in your slicer and check the plates before you print. So far it has been opened in Elegoo Slicer only.
- Upload your own sliced 3MF to read plate print times and filament use, or enter times by hand. The app shows expected hours and compares your pace with them.

**Print tracking**

- Start a plate in one tap and log the finish in two from the landing page ("Now printing" and "Next up"); the Print tab holds the full plate list, per-plate history and a log sheet for runs, failures and reprints, each with grams of filament used.
- Edit or delete a log entry, and undo recent changes. Filament use is counted per color role.
- Totals for time and filament per build.

**Printers (read-only)**

- Show a printer's live status (state, progress, temperatures, file, filament) next to your builds, link a running print job to a plate, and view the printer's camera. Elegoo (SDCP, for example the Centauri Carbon), Klipper (Moonraker), OctoPrint and Bambu Lab in LAN mode are supported. The Elegoo connection is the one in regular use on a real printer (Centauri Carbon); Klipper, OctoPrint and Bambu Lab LAN are newer and the project has not yet run them against real printers, so please report problems in the [issue tracker](https://github.com/ayostepht/TMT-Build-Tracker/issues).
- Printers are added, edited and removed on the workspace's **Integrations** page (**Add a printer**), with short setup steps for each kind. A chapter's Printers tab shows their status.
- Elegoo, Klipper (Moonraker) and OctoPrint printers can connect through an OctoEverywhere shared link instead of a local address (for Elegoo this also spares the printer's few direct connections). Elegoo, on your network or through a link, is the one in regular use; Klipper and OctoPrint through a link are expected to work from OctoEverywhere's documentation but have not been confirmed against real printers.
- A **Not connected** printer: a name only, for logging prints by hand. The app never contacts it.
- A plate is started and logged from its status badge: **Where is it printing?** picks the printer (or none), and **Printed** logs the result.
- The app never moves, heats, pauses, stops or starts a printer and never sends it a file. The one command it sends is Elegoo's "camera on". See [Printers](docs/guides/printers.md).
- Optional Spoolman link to show spool weight remaining and deduct filament. The Spoolman link is new and not yet proven against a real Spoolman install.

**Assembly and handoff**

- An assembly checklist, build photos, handoff details for the recipient, and a printable summary of the finished build.

**Installable phone app**

- Add it to your home screen on iPhone, Android or desktop. It opens full screen with its own icon, supports light and dark mode and phone safe areas, and shows an offline page and an "update available" message on https addresses. Builds, plates and progress are never stored or edited offline. See [Install on your phone](docs/guides/phone-install.md).
- Pages are designed for a phone at the printer: large tap targets, form fields that do not make iOS zoom, and fresh data when you return to the app.

**Self-hosting and sign-in**

- One Docker container with one data folder; start it with an empty folder and it sets itself up. Images for x86-64 and arm64. Guides for Docker, Docker Compose and Unraid (with a template file), plus backups and upgrades.
- The MakeGood kit (3D model and print geometry, CC0, by MakeGood) installs automatically on first start. Site admins can import their own print geometry or replace the model.
- Sign in with email and password, or single sign-on through any OpenID Connect provider (Authentik is documented step by step). Choose who can sign up: anyone, invited people only, or nobody new.
- A hosted "public" mode with Google and GitHub sign-in only and built-in usage limits. Printers there connect through OctoEverywhere links or are not connected; local printer addresses, printer discovery and Spoolman are not available, and link printers are limited per workspace and per site (`QUOTA_LINK_PRINTERS_PER_WORKSPACE`, `QUOTA_LINK_PRINTERS_TOTAL`, `QUOTA_MANUAL_PRINTERS_PER_WORKSPACE`).
- Reverse-proxy support with a fixed public address (`PUBLIC_URL`), or none for plain LAN use; guides for Nginx Proxy Manager, Caddy and Traefik.
- Account page: export your data, delete your account, and (for site admins) hand over the role. Command-line password reset links for forgotten passwords.

### Security

- OctoEverywhere link connections are pinned: the server dials the exact address it validated, with the certificate checked for the link name. Every printer WebSocket refuses messages over 1 MiB, binary messages and compressed frames, and never follows redirects; a connection that breaks these rules is closed and retried slowly.
- Security headers and a content security policy, request size caps, sign-in rate limits, and permission checks on the server for every change.
- Printer and Spoolman addresses must be on private networks (the one exception is an OctoEverywhere shared link); redirects are never followed. Printer access codes, API keys and shared links are stored encrypted and never sent back to the browser or written to logs.
- Streaming uploads with zip-bomb protection, and per-user write rate limits and storage quotas in public mode.

### Known limits

- Sign-up is open by default on a self-hosted install, and the app sends no email, so email addresses are unverified. Keep it on your LAN or set `SIGNUP=invite` or `SIGNUP=closed` (see [Environment reference](docs/guides/environment.md)).
- Live printer status over a full multi-day print is not yet proven: for a long print, check the printer itself.
- Behind a reverse proxy the sign-in rate limit relies on a client-address header; a client that can reach the container port directly could fake its address. See [Reverse proxy](docs/guides/reverse-proxy.md#client-address-and-rate-limits).

## Before 1.0

There are no earlier public versions, so there is nothing to migrate from.
