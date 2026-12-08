# Print planner and per-printer files

_Design proposal, 2026-12-08. Status: proposal. A Phase 1 prototype is being built on its own branch with the recommended answers of section 6; nothing merges into `edge` until the maintainer has reviewed this proposal and tried the prototype._

The maintainer's request, verbatim:

> "Potential feature: some kind of build planner/scheduler to maximize plate printing based on a set schedule or something, and planning which printer a piece will go on. Similarly and related, potentially the ability to upload different files for different printers (since they may have different slice times and stuff)"

Ground rules that bind this design (from `CLAUDE.md`):

- **Printers are read-only.** A planned printer is a note for people. The app never starts, queues or sends a file to a printer. "Start Plate 7 on Printer A" means the maker starts it at the printer. The app only tells the server which job to expect, through the existing `StartOnPrinter` / expectation flow.
- **Never re-orient parts.** The planner never re-arranges anything. Per-printer files are read for their numbers only, like today's "Keep my plates, only learn times and grams".
- **Template vs design vs build.** Plans, assignments, per-printer times and schedules belong to a build or a workspace. None of them goes into a template.

---

## 1. Problem and user stories

A chapter prints one chair kit: about 21 to 25 plates and roughly 450 h of printing. The reference figure in STATUS is 457.5 h from one sliced file. The chapter has 1 to 4 home printers, often of different makes: a Bambu P1S, an Elegoo Centauri Carbon, a Klipper machine. Each printer sits in someone's home. A print can only be **started or cleared when its maker is at the printer**, typically before work (7–8 am) and in the evening (6–10 pm). Long plates should therefore run overnight or during the working day, and short plates should fill the evening window, where a maker can clear the bed and start the next one.

Today the app knows each plate's time for **one** bed: the build's `printer`, a `BuildPrinter` bed profile. It does not know which printer a plate should go on, or when anyone will be there.

User stories (phone-first; makers update from the printer):

1. **Planned printer.** As the chapter lead, I mark plates 1–8 for "Steph's P1S" and 9–16 for "Garage Centauri". Each maker sees "their" plates first and knows what to print next.
2. **What do I start now?** As a maker standing at my printer at 7:40 am, I open the build and see "Next on Garage Centauri: Plate 12 (9.4 h), done about 5:10 pm, you're back at 6 pm." One tap starts it through the existing Start-on-printer flow.
3. **Per-printer times.** As a maker with a different printer, I upload the file I sliced for my printer. The app matches its plates to the build's plates, and Plate 12 now reads "9.4 h on Garage Centauri · 7.8 h on P1S".
4. **My schedule.** As a maker, I tell the app when I can be at my printer ("weekdays 7–8 am and 6–10 pm, weekends 9 am–10 pm"). I do this once, per printer, on my phone.
5. **A plan.** As the lead, I see a proposed timeline per printer. Long plates land on nights, short ones on evenings. It comes with a projected finish date ("all plates done Sat 19 Dec if you follow this").
6. **Reality diverges.** A print fails, someone starts the wrong plate, or a printer is busy with another build. The plan re-flows from what is actually on the printers and what was logged, without anyone pressing "re-plan".
7. **Accept, not obey.** As the lead, I can accept the proposal, which writes the planned printers in one step, or pin single plates. Nothing ever forces a maker to follow it.

---

## 2. What exists today, and the gaps

### 2.1 Plates, times, grams

- **`build_plates`** (`src/lib/server/db/app.schema.ts`, `buildPlates`): one row per plate, PK `(build_id, number)`. It holds `est_seconds` (from the file or layout), `manual_est_seconds` + `manual_est_source` (`'user' | 'printer'`), `runs`, `per_part_runs`, `parts`, `part_pieces`, `slicer_grams`, `filament_grams`, `arrangement` (with `bed {x, y, margin, keepOut}` for arranged plates) and `source` (`template | layout:<key> | upload:<id> | arranged | custom:<id>`). **There is no printer dimension.** A plate has one time and one weight.
- **Plate time precedence** is computed in `loadBuildView` (`src/lib/server/builds/view.ts`, around lines 600–720): manual > slicer > learned (print template) > MakeGood profile > estimate (`src/lib/domain/time-estimate.ts`). `Plate.estSeconds` / `estSource` in `src/lib/domain/types.ts`.
- **Print template** (`build_part_profiles`, PK `(build_id, part_slug)`; `src/lib/server/builds/part-profiles.ts`): per-part seconds and grams learned from **one** sliced file. `writeProfiles` deletes and rewrites all of a build's rows. `context.printer` records the file's printer name but is only used to flag stale data. A second printer's file would overwrite it.
- **Pace** (`src/lib/domain/pace.ts`, `paceOf`): one build-wide ratio of actual to estimated time, needing 12 h of samples. It is not per printer, although `print_runs.printer` holds a printer **name**.
- **Runs left / pieces left:** `src/lib/domain/accounting.ts` (`leftShare`, `unitLeft`), `src/lib/domain/plate-pieces.ts` (`platePartProgress`, `copiesOnlyPart`), `src/lib/domain/run-choice.ts`.

### 2.2 Bed and arrangement

- **One bed per build.** `builds.printer` is a `BuildPrinter` (catalog id, bed X/Y/Z, `mmSlots`, keep-outs; `src/lib/printers/printer.ts`). It is chosen in `BedPicker.svelte`, which is embedded in `PlateLayoutPicker.svelte`. It is **not** a reference to a `printers` row. `view.layoutPrinter` is the implied bed of a MakeGood layout (`src/lib/printers/layout-bed.ts`).
- **One arrangement per build.** `arrangeForPrinter` (`src/lib/server/builds/plates.ts`) runs `planForBuild` → `writePlan`, which replaces every kit plate for `view.printer`. Plate numbers are the identity that runs, jobs, pieces and anchors hang on.
- **A bed-fit rule already exists** in `kitLayoutFor` (`src/lib/server/threemf-export/index.ts`): a layout for bed B fits printer P when `B.x <= P.x + 0.5 && B.y <= P.y + 0.5`.

### 2.3 Uploads

- `build_uploads` stores the parsed summary only. `ThreeMfSummary.printer` is a free-text printer name from the file (`src/lib/domain/threemf.ts`).
- `applyUpload` (`src/lib/server/builds/plates.ts`) has two modes:
  - `plates`: "Use these plates". It replaces the plates.
  - `template`: "Keep my plates, only learn times and grams". It rewrites `build_part_profiles` and, through `matchesOwnPlate` (`src/lib/domain/upload-pieces.ts`: same number, same part set, same runs, same `perPartRuns`, `upload:` source), copies a matching file plate's time and grams onto the build's own plate.
- **There is no "this file is for printer X" mode.** Either mode overwrites the build's single figures.

### 2.4 Printers and jobs

- `printers` is per workspace (organization). It has `catalog_id` (nullable; bed from `src/lib/printers/catalog.ts`), `kind` (including `manual`, never dialled) and `last_status` (with `remainingSec`, `elapsedSec`). It has **no** bed of its own, no filament-slot count and no schedule.
- `printer_jobs` links a job to `(build_id, plate_number, part_slugs, comps)`.
- Linking (`src/lib/server/printers/jobs.ts`) works by file name (`findPlateForFile` → `matchPlate` in `src/lib/domain/printer-match.ts`) or by one expectation per printer (`getExpected` / `setExpected` in `src/lib/server/org-settings.ts`, `organization_settings.settings.expected[printerId]`, set by "Start on <printer>"). It is never guessed. Tie-breaks between candidate builds: the file mentions the build name, then `samePrinterBuild` (the build's `BuildPrinter` has the same catalog id or name as the printer), then a plate that is already Printing.
- **Concurrency limits that a planner must respect:**
  - `copiesBusy`: one tires print at a time.
  - `splitPlateBusy`: two plates of one split part never print at the same time.
  - Two prints of one plate share one card and one Printing state (STATUS, "Print some parts of a plate").
  - `processStatus` keeps one live job per printer.

### 2.5 "Now printing" and "Next up"

- `nowPrinting(view)` (`src/lib/domain/now.ts`) builds one card per printing plate plus job-only cards from `view.liveJobPlates`. Its ETA comes from the job, else `startedAt + estSeconds × pace`.
- `nextUpPlate(view)` (`src/lib/components/landing/next-up.ts`) returns the **lowest-numbered** plate that still has a part To print. It knows nothing about printers.
- `buildKpis` (`src/lib/domain/kpis.ts`) and `projectFinish` (`src/lib/domain/stats.ts`, 28-day rate) project a finish date from history, not from a plan.

### 2.6 Gaps

| Need                                  | Today                                                              |
| ------------------------------------- | ------------------------------------------------------------------ |
| Which printer a plate is meant for    | Nothing. Only one build-wide `BuildPrinter` bed                    |
| Time and grams per printer            | One figure per plate; a second file overwrites the first           |
| When a maker can be at a printer      | Nothing                                                            |
| Order and assignment proposal         | Nothing; "Next up" = lowest plate number                           |
| Printer eligibility (bed, slots, TPU) | Only for the build's own bed; `printers` rows have no slots or TPU |
| Per-printer pace                      | Build-wide only; runs carry a printer name, not an id              |
| Plan-aware job linking                | `samePrinterBuild` by model or name only                           |

---

## 3. Proposal, in phases

Each phase ships on its own and is useful on its own. The planner (Phase 3) does **not** strictly depend on per-printer files (Phase 2): without them it uses the build's plate time with a per-printer speed factor. Phases 2 and 3 can swap order if the maintainer prefers (see Q1).

### Phase 1: planned printer per plate (small)

A plate can carry a **planned printer**: a `printers` row of the build's workspace, `manual` printers included. It is a label, not a command.

- **Print tab:** the plate heading's status menu gets "Plan for printer…" (a `StatusBadge` `extras` entry, like "Print some parts…"). It opens a sheet listing the workspace's printers. With several plates selected (Files tab plate list, or a multi-select in the sheet), one write assigns them all.
- The plate heading shows a small chip, "→ Garage Centauri".
- **Print toolbar:** a "Printer" filter (all / one printer / unplanned), stored with the existing `tmt-ui:<id>` toolbar state. A maker filters to their own printer and sees only their plates.
- **Next up:** `nextUpPlate(view, printerId?)` prefers plates planned for that printer. The landing's "Next up" card shows one line per printer that has planned plates ("Next on P1S: Plate 3").
- **StartOnPrinter** preselects the plate's planned printer. It is still a choice; nothing is sent.
- **Job linking:** in `findPlateForFile`, after `samePrinterBuild`, a new tie-break `plannedOn(candidate, printer)` keeps candidates whose plate is planned for this printer. It only narrows candidates that already matched by file name, so the "never guessed" rule holds.

### Phase 2: per-printer times and grams ("files for different printers") (medium)

A plate can carry a **figure per printer**: seconds per run, grams per run, grams by role, the source and the file name.

**2a. Upload "for printer X".** The upload review (`PlateUpload.svelte`) gets a third outcome next to "Use these plates" and "Keep my plates":

> **"Times for another printer"**: pick the printer (workspace printers; default: the planned printer of the most matched plates, else the one whose catalog model matches `summary.printer`).

Apply (`applyUpload` with `mode: 'printer', printerId`):

- Never touches `build_plates`, `build_part_profiles` or the arrangement. No plate-replace guard is needed, so it is allowed on started builds and while jobs are live.
- Matches file plates to the build's plates **by content, not number**. The new pure function `matchPlateBySet` in `src/lib/domain/upload-pieces.ts`, next to `matchesOwnPlate`, uses the same part set, the same `partPieces` when recorded, the same runs and the same `perPartRuns`. The plate number is used only as a tie-break (for example, two identical tire plates). This works across sources (`arranged`, `layout:`, `upload:`), unlike `matchesOwnPlate`, which requires an `upload:` source and the same number.
- Matched file plates with slicer seconds or grams become per-printer figures. The review lists "File plate 4 → your Plate 6 (9.4 h)" and "File plate 9: not one of your plates (ignored)". Unmatched plates are reported, never applied.
- Optional checkbox: "Also use for <other printer of the same model>" (same `catalog_id`).

**2b. Typed time per printer.** The plate time editor (`SlicerTimeInput`, Files tab) gets a "Per printer" disclosure: one time field per printer. This covers makers who read the time off their slicer without uploading.

**2c (optional, later). Per-printer print template.** Per-part seconds learned per printer, so plates that do not line up 1:1 still get a per-printer estimate through `estimateArranged`. This is a second table keyed `(build, printer, part)`. It is deferred: 2a covers the common case of the same plates sliced on another printer.

**How the figure is used.**

- Resolution: `plateSecondsOn(view, plate, printerId)` = the per-printer figure, else `plate.estSeconds × speedFactor(printer)` (a typed factor, later the per-printer pace), else `plate.estSeconds`. Each result carries `{seconds, source, approx}`.
- When a plate has a planned printer with a figure, the Print tab, the Now card and the log prefill show that figure ("9.4 h on Garage Centauri · 7.8 h on P1S").
- `print_runs.est_seconds` stores the figure of the printer it ran on, so pace compares like with like.
- Totals (`buildKpis`) use the assigned printer's figure when there is one (Q6).

### Phase 3: availability windows and the planner (large)

**3a. Printer schedule.** On the workspace Printers page (`/teams/[slug]/printers`), each printer gets "When can someone be here?": weekly windows (day set + start/end, for example Mon–Fri 07:00–08:00 and 18:00–22:00), the time zone (taken from the phone, editable) and planner properties: filament slots (default 1, or the catalog's built-in system), "prints TPU" (default on for direct-drive catalog models, else off; assumption, see 3c), and changeover minutes (default 10). "Away" date ranges are deferred.

**3b. The planner.** It is a pure domain function, computed **live on the client** from data the page already has: `ctx.view` (plates, state, runs, figures, assignments), the printer store (printers, schedules, live jobs with `remainingSec`) and `now`, ticked every minute. Nothing is stored except the assignments and pins the user accepts. It re-plans whenever the view or the printer store changes, which SSE already triggers. That covers story 6 at no extra cost.

**3c. UI.** A "Plan" view on the Print tab (section 4.4): one lane per printer with the next prints, window bands and wasted-time gaps. Then a projected finish, "Accept plan" (writes the planned printers through Phase 1's mutation) and per-plate pins.

**3d. Planner design (`src/lib/domain/planner.ts`, `src/lib/domain/plan-input.ts`, `src/lib/domain/schedule-windows.ts`).**

Inputs are pre-digested so the planner itself knows nothing about BuildView:

```ts
// plan-input.ts: BuildView + printers → units
interface PlanUnit {
	key: string; // `${plate}:${run}` (or `${plate}:${slug}:${run}` on perPartRuns plates)
	plate: number;
	label: string;
	secondsOn: Record<string, { seconds: number; source: string; approx: boolean }>; // eligible printers only
	ineligible: Record<string, string>; // printerId → reason ("bed 256 × 256 is smaller than the plate's 350 × 320")
	mutex: string[]; // 'plate:7', 'copies:tires', 'split:harness-straps'
	pinned?: string; // printerId
	order: number; // plate number, then run
}
interface PlanPrinter {
	id: string;
	name: string;
	busyUntil: number | null; // live job: now + remainingSec; manual Printing: startedAt + est
	attend: [number, number][]; // absolute ms intervals from schedule-windows.ts; [] = no schedule
	changeoverSec: number;
}
function planPrints(
	units: PlanUnit[],
	printers: PlanPrinter[],
	opts: { now: number; horizonMs: number }
): PlanResult;
```

Heuristic: an event-driven greedy "minimum idle, then longest first".

1. Each printer has `freeAt` = max(now, busyUntil). Its **next start** is the first attended instant at or after `freeAt`. That is `freeAt` itself when it falls inside a window, or always when the printer has no schedule (Q3).
2. Repeatedly take the printer with the earliest next start (ties: printer order). Its candidates are the units that are eligible on it, unscheduled, not pinned elsewhere, and whose mutex groups are free at that instant (no scheduled unit of the same group overlaps).
3. For each candidate: `end = start + seconds + changeover`, `next = first attended instant >= end`, `idle = next - end` (printer time wasted waiting for a person), `slower = seconds - min(seconds over every eligible printer)`. Pick the minimum of `idle + slower`. Ties go to the longer job (LPT, so long plates are not left for last), then a pin to this printer, then the lower plate number.
4. If no candidate is free because of a mutex, advance this printer's `freeAt` to the earliest release time, rounded to the next attended instant, and continue.
5. Stop when every unit is placed or the horizon (14 days) is reached. Leftovers are "beyond two weeks". Units with no eligible printer are "can't plan: <reason>".

The effect matches the request. At the last start of an evening window, the unit whose end lands closest before the morning window wins, so long plates fill the night. Inside a window, a short plate that ends while the maker is still there has `idle = 0` and wins, and the printer immediately gets another start. The `slower` term sends each plate to the printer that prints it fastest, and keeps the plan from parking a plate on a slow printer just because that printer is free.

Every placed unit carries a one-line reason for the UI: "fills the night: ends 06:40, you're back at 07:00"; "fits this evening: done 20:15"; "P1S is 1.6 h faster".

Inputs derived from the view (`plan-input.ts`):

- **Runs left:**
  - Plates: `runs` minus the plate's successful runs.
  - Copies-only plates (tires): pieces left / pieces per print, time scaled by `leftShare`.
  - perPartRuns plates (rims, twins): one unit per part-run left (`run-choice.ts` rules).
  - A plate with every part Printed contributes nothing.
- **Busy:** a plate with a Printing part or a live linked job is not a unit. Its printer is `busyUntil` (job `remainingSec`, else `startedAt + seconds`). A manual start with no printer occupies no lane; it is shown as "printing somewhere".
- **Mutex groups:** `plate:<n>` (runs of one plate never overlap: one Printing state per part), `copies:<slug>` (`copiesBusy`), `split:<slug>` for every plate holding pieces of a split part (`splitPlateBusy`).
- **Eligibility** (section 5.1): bed fit, filament slots (number of roles on the plate ≤ the printer's slots), TPU (plate has a TPU role → the printer must allow TPU; role material from `FilamentRole.material`), pins.
- **Other builds:** live jobs of the workspace's other builds count as `busyUntil` on that printer. Their plates are not planned (Q2).

`schedule-windows.ts` expands weekly windows into absolute intervals for `[now, now + horizon]` using `Intl.DateTimeFormat` with the stored IANA zone. That is plain ECMAScript, so it is allowed in `src/lib/domain/`. Unit tests must cover a DST switch (for example `America/Chicago` on the first Sunday of November) and a window that crosses midnight.

**What v1 ignores (state it in the UI's "How this plan works" note):**

- Failure risk (no padding from `failureRates`).
- Filament stock and spool swaps; which filament is loaded on which printer.
- People's calendars beyond per-printer windows; two printers tended by the same person.
- Assembly order (plates needed first for assembly are not prioritised).
- Bed cool-down beyond the changeover minutes.
- Quiet hours (no-print periods).
- Optimality: it is a greedy heuristic, not a solver.
- Plates of other builds.
- Printing two runs of one plate at the same time.

### Phase 4: plan-aware polish (medium)

- **Per-printer pace:** `paceOf(view, printerName?)` over runs with that `print_runs.printer`. The follow-up already noted in STATUS (a `print_runs.printer_id` column so renames don't break it) is the clean version. It becomes the automatic `speedFactor`.
- **"Behind plan" hints:** a printer idle inside its window while the plan says "start now" gets a quiet line on the Now card ("Garage Centauri is free: Plate 12 is next").
- **Planner-driven projected finish** next to `projectFinish` on Stats ("plan: Sat 19 Dec · at your rate: Tue 22 Dec").
- **Workspace-wide plan** across active builds (Q2).

---

## 4. Data model, API, UI, activity

### 4.1 Schema (additive only; migration `0008_print_plan`, owned by `kit-and-startup`)

Plate numbers change when plates are rewritten (re-arrange, "Use these plates", custom plate renumbering). Rather than editing every plate-replacing path (`setPlateLayout`, `writePlan`, `applyUpload`, `autoRearrange`, custom add and remove), both new tables store a **plate signature** and are read by signature. The signature is computed by a new pure `plateSig(plate)` in `src/lib/domain/plate-sig.ts`: sorted parts, `partPieces`, `runs` and `perPartRuns`, hashed to a short string. A row whose signature matches no current plate is ignored when the build loads and pruned on the next plan write. This mirrors the "same parts, same runs" rule of `matchesOwnPlate`, and it means a re-arrange that produces the same plate keeps its plan and figures.

```text
build_plate_plans                       -- Phase 1
  build_id      text  FK builds.id ON DELETE CASCADE
  plate_sig     text  NOT NULL
  plate_number  integer NOT NULL        -- hint / tie-break for identical signatures
  printer_id    text  FK printers.id ON DELETE CASCADE
  pinned        integer(bool) NOT NULL DEFAULT 0  -- Phase 3: planner may not move it
  updated_by    text  FK user.id ON DELETE SET NULL
  updated_at    integer(ms)
  PK (build_id, plate_sig, plate_number)

build_plate_printer_figures             -- Phase 2
  build_id       text  FK builds.id ON DELETE CASCADE
  printer_id     text  FK printers.id ON DELETE CASCADE
  plate_sig      text  NOT NULL
  plate_number   integer NOT NULL
  est_seconds    integer               -- per run; 1 s..30 days (fileSeconds rule)
  grams          real                  -- per run (fileGrams rule)
  filament_grams text json NOT NULL DEFAULT '{}'  -- by role key, per run
  source         text NOT NULL         -- 'upload:<build_uploads.id>' | 'user'
  file_name      text
  updated_at     integer(ms)
  PK (build_id, printer_id, plate_sig, plate_number)
```

**Schedules (Phase 3) need no migration.** They go in `organization_settings.settings.planner.printers[printerId] = { tz, windows: {days: number[], start: 'HH:MM', end: 'HH:MM'}[] (≤ 14), slots, tpu, changeoverMin }`. This follows the precedent of `spoolmanKeptByPrinter`. They are pruned in `DELETE /api/printers/[id]` like that key is, and validated server-side: a valid IANA zone via `Intl.supportedValuesOf` or a try/catch, `HH:MM` times, `end != start`, ends past midnight allowed.

Other model notes:

- `moveBuild` (personal → chapter) deletes the build's plan and figure rows, because they point at the old workspace's printers.
- Drafts get none of this.
- `role-keys.ts` `remapRoleKey` must also re-key `filament_grams` in the figures table when a slot is removed.
- `upgrade-from-release.test.ts` must stay green. New tables are not columns, so `POST_BASELINE_COLUMNS` is unaffected (check with `kit-and-startup`).

### 4.2 Shared contract (`src/lib/domain/types.ts`; build-state lands it first, alone)

```ts
interface Plate {
	// …existing
	plannedPrinterId?: string | null;
	plannedPinned?: boolean;
	/** Per-printer figures for this plate, by printer id. */
	printerFigures?: Record<
		string,
		{
			estSeconds: number | null;
			grams: number | null;
			filamentGrams: Record<string, number>;
			source: 'file' | 'user';
			fileName: string | null;
		}
	>;
}
interface BuildView {
	// …existing
	/** Workspace printers (id, name, catalogId, kind) for labels and the plan sheet; absent in fixtures. */
	planPrinters?: { id: string; name: string; catalogId: string | null; manual: boolean }[];
}
```

`loadBuildView` filters both tables to printers of the build's own organization.

### 4.3 API (every build write goes through `mutateBuild`; editor+; drafts refused)

| Route                                                  | Body                                                                                   | Activity kind                                           |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `PUT /api/builds/[id]/plan/assign`                     | `{ plates: number[] (≤ 100), printerId: string \| null, pinned?: boolean }`            | `plan.assign` `{plates, printer, cleared, pinned}`      |
| `POST /api/builds/[id]/plan/apply`                     | `{ assignments: {plate, printerId}[] }` (accept the proposal; pinned plates untouched) | `plan.apply` `{count, printers}` (one row for the lot)  |
| `PUT /api/builds/[id]/plates/[number]/printer-time`    | `{ printerId, seconds: number \| null, grams?: number \| null }`                       | `plan.time`                                             |
| `POST /api/builds/[id]/plates/upload/[uploadId]/apply` | existing route, `mode: 'printer', printerId, alsoSameModel?`                           | `plan.figures` `{fileName, printer, plates, unmatched}` |
| `GET` / `PUT /api/printers/[id]/schedule`              | schedule object (members read, editors write)                                          | none (workspace setting); emits a printer event         |

Notes:

- Kind names deliberately do **not** start with `plates.`: `draftAllows` accepts every `plates.*` kind, and these are build-only. They are not in `REARRANGE_KINDS` either: assigning must never re-arrange.
- Each new kind needs a sentence in `describeActivity` / `describeActivitySegments` (`src/lib/domain/activity.ts`), for example "planned plates 3, 4 and 7 for Garage Centauri" and "added times for P1S from <file> (14 plates)". The printer name is control-character stripped like other payload text.
- `printerId` is validated against the build's organization: a foreign printer id gets 404, never a leak of its name.
- The plan computation itself writes nothing, so there are no activity rows and no write-rate cost while makers browse.

### 4.4 UI placement (phone first, 390 px)

- **Print tab → "Plan" view.** The tab bar already has seven entries plus Settings, so there is no new tab. The Print tab gets a two-way `ds-seg` above the toolbar, "Parts | Plan", remembered in `tmt-ui:<id>`.
  - Phone: one stacked card per printer: name, state ("Free now", "Printing Plate 6 · done 03:10", "Not connected"), then the next three units as rows: plate, duration on this printer, start, done, the one-line reason and a `.btn.go` "Start…" that opens the existing `StartOnPrinter` when the printer is free and someone is presumably there. "Show full plan" expands the rest.
  - Under the cards: "Can't plan" (with reasons) and "Projected: all plates done Sat 19 Dec".
  - Actions: "Accept plan" (`.btn.primary`, writes `plan.apply`), per row "Pin to this printer" / "Move to…".
  - Desktop (1440+): the same data as horizontal lanes over a 7-day axis, with window bands shaded from tokens (`design-studio-ui` adds tokens to `app.css`). Plain CSS grid, no chart library.
- **Plate heading chip and menu entry** (Phase 1) on Print and Files.
- **Files tab:** the per-printer times disclosure in the plate time editor. Upload review: the third outcome.
- **Overview / landing:** "Next on <printer>" lines in the Next-up card. The Now card gets "next on this printer: Plate 12" when a plan exists.
- **Workspace Printers page** (`/teams/[slug]/printers`): "Schedule" per printer card, a bottom-sheet editor with day chips and time fields (16 px inputs on coarse pointers).
- **Viewers** see the plan read-only. Every write control is hidden and also refused server-side.

### 4.5 SSE and live behaviour

- Build writes (`plan.*`) emit the normal build event, so other phones re-fetch the view and the plan re-computes.
- Schedule writes emit a printer event on the org stream (`emitPrinterEvent` in `src/lib/server/printers/bus.ts`). The printer store re-loads, and every open Plan view re-plans.
- Job create, link and finish events already arrive. The plan re-flows on them.
- A one-minute `now` tick re-plans locally. To avoid jumpy UI, the timeline animates nothing and keeps the order of units already shown when the score difference is under 5 minutes (a hysteresis kept in the component, not the domain function).

---

## 5. Interaction with existing features

**5.1 Plates arranged for one bed.** v1 keeps **one plate set per build**. Plate numbers are the identity for runs, jobs, pieces and anchors, so a second arrangement per printer would fork all of them. A plate is eligible on printer P when one of these holds:

- **(a)** P has a per-printer figure for it. Someone sliced that exact plate for P, which proves it fits.
- **(b)** The plate's bed fits P's catalog bed under the `kitLayoutFor` rule. The plate's bed is `arrangement.bed` for arranged plates, `layoutBed(key)` for MakeGood layouts, and `view.printer` for uploaded or template plates. On top of that, no arranged item overlaps a P keep-out from the catalog (a cheap rectangle test, `plateFitsBed` in plates-3mf's domain area).
- **(c)** P has no `catalog_id` (manual or custom). It is eligible, with "bed size unknown, check it fits".

A plate that only fits a bigger printer is planned only there. "Arrange a second plate set for printer X" is **out of scope** (Q7).

**5.2 Number of prints per plate.** One unit per run left. Runs of one plate share the `plate:<n>` mutex, so they run in sequence, possibly on different printers. That is a real gain for 4-run plates.

**5.3 Split parts.** The `split:<slug>` mutex mirrors `splitPlateBusy`, so the plan never proposes something the server would refuse with 409.

**5.4 Tires.** A copies-only plate is planned by pieces left. Its time scales by `leftShare`, and the `copies:<slug>` mutex mirrors `copiesBusy`. A "print some pieces" start marks the plate busy like any job.

**5.5 Subset and piece prints.** A plate with a subset Printing is busy until that print ends. Afterwards its remaining share is a smaller unit.

**5.6 Skipped parts, variants, custom plates.** These are handled already, because `view.plates` holds active parts only. Custom plates plan like any plate: their slicer time from the custom file, eligible by (a) or (c).

**5.7 Live job linking.**

- The planned printer adds one tie-break in `findPlateForFile`, after `samePrinterBuild`. It never links without a file-name match, so the rule "never guessed" stands.
- `StartOnPrinter` preselects the planned printer.
- Phase 4 option, not in v1: when a job starts on a printer whose plan has exactly one "start now" unit, `ExpectedConfirm` could suggest it ("Is this Plate 12?"). It still needs a tap.
- No expectation is ever set without a tap.

**5.8 Plate time precedence.** Unchanged for `Plate.estSeconds`. The per-printer figure is a separate layer resolved by `plateSecondsOn`. A typed manual time (`manual_est_source 'user'`) still wins for the build's default figure. The per-printer typed time wins for that printer. Printer-sourced times (`syncPlateTime`, source `'printer'`) from a linked job should also refresh that printer's figure when it was a file or empty, and never over a typed one. That is a printers and build-state follow-up in Phase 4.

**5.9 Started-build guard.** Assignments, figures and schedules never replace plates, so none of them goes through `guardPlateReplace`. All are allowed while printing.

**5.10 Drafts.** No Plan view, no per-printer upload, no plan writes; refused by `draftAllows`. Studio estimates stay single-bed.

**5.11 Spoolman per printer.** No interaction. Both key by printer id in org settings.

**5.12 Export.** Export stays for `view.printer`. "Export for <other printer>" is out of scope; per-printer files come from the maker's own slicer.

**5.13 Hosted edition** (separate repository: Postgres, printers only through share links or `manual`, sign-in by providers):

- The pure domain modules (`planner.ts`, `plan-input.ts`, `schedule-windows.ts`, `plate-sig.ts`) port unchanged.
- The two tables need a Postgres migration there.
- Schedules live in the same org-settings JSON.
- `manual` printers make the planner useful even where printers are mostly not connected; this is worth saying in that edition's Help.
- Port after the self-hosted edition has run Phases 1–3 on the test copy. Add it to the "hosted edition needs the port" list in STATUS.

---

## 6. Open questions for the maintainer (each with a recommendation)

1. **Order: per-printer files before the planner, or the reverse?**
   _Recommend:_ Phase 1 → 2 → 3 as written. With mixed printers, a plan built on one printer's times is misleading. If every chapter printer is the same model, swap 2 and 3.
2. **Plan one build, or every active build in the workspace?**
   _Recommend:_ one build in v1. Other builds' live jobs count as busy time. A workspace planner in Phase 4 once chapters really run two chairs at once.
3. **A printer with no schedule:** always attended, or never planned?
   _Recommend:_ "always attended" (prints back to back), with a visible "no schedule set" note on its lane, so the plan works before anyone fills in windows.
4. **Store the plan, or compute it live?**
   _Recommend:_ compute live. Store only accepted assignments and pins. A stored plan goes stale the moment a print fails.
5. **Per-printer figures keyed by printer or by model?**
   _Recommend:_ by printer, with "also use for other <model> printers" on upload. Two "identical" printers often differ (nozzle, firmware, profile).
6. **When a plate has a planned printer with its own time, should build totals and pace use that time?**
   _Recommend:_ yes. Totals use the assigned printer's figure; logged runs store the figure of the printer they ran on.
7. **Different arrangements per printer (a 180 mm bed next to a 256 mm one)?**
   _Recommend:_ out of scope. The plan only offers a plate to printers it fits, and says why for the others.
8. **Who can edit a printer's schedule?**
   _Recommend:_ editors and owners (the maker who tends it is usually an editor). Viewers read it.
9. **May runs of one plate print at the same time on two printers?**
   _Recommend:_ not in v1. Part state has one Printing slot, and STATUS records the maintainer's earlier "no for now" on a print-batch id. The planner sequences them.
10. **Changeover default?**
    _Recommend:_ 10 minutes per print, editable per printer.
11. **Notifications ("Plate 12 done at 03:10, start Plate 4 at 07:00")?**
    _Recommend:_ out of scope. There is no email or push yet. The PWA could do local reminders later.

---

## 7. Effort and owners

Effort is in agent working days including tests. Each phase is one pull request, except where a contract must land first.

| Phase                                                                                         | Effort       | Owners (in order)                                                                                                            |
| --------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| 1. Planned printer                                                                            | S, ~2–3 days | `kit-and-startup`, `build-state`, `printers`, `app-shell`, `e2e-playwright`                                                  |
| 2a/2b. Per-printer times                                                                      | M, ~4–5 days | `kit-and-startup`, `plates-3mf`, `build-state`, `e2e-playwright`                                                             |
| 3. Schedules and planner                                                                      | L, ~6–8 days | `printers` (schedule), `build-state` (domain core), `plates-3mf` (time and fit inputs), `design-studio-ui`, `e2e-playwright` |
| 4. Plan-aware polish (per-printer pace, hints, plan finish, optional `print_runs.printer_id`) | M, ~3–4 days | `build-state`, `printers`, `kit-and-startup` for the optional column                                                         |
| Hosted port                                                                                   | M            | That repository's own agents, after Phase 3 is verified                                                                      |

What each agent does in Phase 1:

- `kit-and-startup`: migration `0008` creating `build_plate_plans` (and the figures table, so there is one migration; Phase 2 starts using it).
- `build-state`, landed alone first: `types.ts` fields, `plate-sig.ts`, `loadBuildView` read, `plan.assign` in `mutateBuild`, activity sentences, `moveBuild` clean-up, `nextUpPlate(view, printerId)`, Print tab chip, menu entry and toolbar filter.
- `printers`: `findPlateForFile` tie-break, `StartOnPrinter` preselect.
- `app-shell`: landing Next-up lines.
- `e2e-playwright`: `plan-assign.spec.ts`.

What each agent does in Phase 2:

- `kit-and-startup`: the figures table, if not shipped in Phase 1.
- `plates-3mf`: `matchPlateBySet`, `applyUpload` `mode: 'printer'`, the upload review's third outcome, the typed per-printer time UI, `plateSecondsOn`, `remapRoleKey` for figures.
- `build-state`: view fields, `plan.figures` / `plan.time` kinds and sentences, `est_seconds` per printer at log time.
- `e2e-playwright`: `plan-printer-file.spec.ts`, using the generated 3MF fixtures from `threemf/fixtures.ts`; no real slicer files.

What each agent does in Phase 3:

- `printers`: schedule route, org-settings storage and pruning, printer store exposing the schedule and `busyUntil`, Printers page schedule sheet.
- `build-state`: `plan-input.ts`, `planner.ts`, `schedule-windows.ts`, unit tests (determinism with fixed `now`, DST, midnight windows, all three mutex kinds, pins), the Plan view and `plan.apply`.
- `plates-3mf`: `plateFitsBed`, `plateSecondsOn`.
- `design-studio-ui`: lane and window-band tokens in `app.css`, desktop lane layout review.
- `e2e-playwright`: `plan-timeline.spec.ts` with `mock-moonraker` / `mock-sdcp` printers.

Gates per phase:

- `verifier`.
- `security-reviewer` for Phases 1–3: new API routes, upload mode, printer ids across organizations, and time-zone and window input validation.
- Screenshots at 390 px and at 1440 / 1920 / 2560 px, light and dark.
- The Plan view is a new screen: per `CLAUDE.md` it waits for the maintainer's look in `npm run preview:demo`.

**Assumptions flagged:**

- Printers rows have no slot count or TPU capability today. Phase 3 asks the maker, with catalog defaults; "direct-drive means TPU" is a guess the maker can override.
- `last_status.remainingSec` exists for every adapter that reports progress. Where it does not, `busyUntil` falls back to `startedAt + plate seconds`.
- Plate signatures assume `parts`, `partPieces` and `runs` identify a plate's content. Two identical plates are told apart by number.
- Chapters run one active build at a time in practice (Q2).
- Nothing here was tried against a real multi-printer chapter.

### Critical Files for Implementation

- src/lib/server/db/app.schema.ts
- src/lib/server/builds/view.ts
- src/lib/server/builds/plates.ts
- src/lib/server/printers/jobs.ts
- src/lib/domain/types.ts
