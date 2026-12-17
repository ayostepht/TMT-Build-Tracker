# Project status

_Last updated: 2026-12-15 (0.12.1 is the published release: tag `v0.12.1` on `main` 49c808d; item 0 below describes it and the release routine; `edge` is the default branch and is at a137720; the test copy is on r118 = `edge` a137720)._

This file holds **current facts only**: what works, what's open, what's next, what's
decided. History goes in `docs/dev/CHANGELOG.md`; how things work goes in
`docs/architecture.md`. Rewrite entries in place rather than appending; delete what is
done. Keep it under ~150 lines.

## Pick up here

0. **0.12.1 released (2026-12-15).** `main` 49c808d (merge commit of #296, promote of `edge`
   bc9f85f, release commit #295); release `v0.12.1` created by the coordinator on the
   maintainer's word ("You have my permission to tag and release if it passes checks").
   `latest`, `0.12.1`, `0.12` and `sha-49c808d` share digest `sha256:be1e91832b64…`. No
   migration (journal 0000 to 0010); frozen fixture `fixtures/v0.12.1/`. Contents since
   0.12.0: #285 (model-conversion queue stops with the server), #287 (a filament change
   that parts on the colour cannot use is refused), #288 (Print tab touch targets, one
   unlogged-print notice per plate), #291 (a custom piece that replaces kit parts keeps
   their shapes in the 3D chair), #292 (the "Replaces kit parts" list stays open), #294 (an
   option part set to Not printing shows the standard shapes; maintainer: "multi part
   shapes"). The release before was 0.12.0 (2026-12-14, `main` 54c317e, digest
   `sha256:d4c2648bb078…`, migration 0010, fixture `fixtures/v0.12.0/`).
   **The handoff doc is a local, untracked file since 2026-12-15** (see `CLAUDE.md`
   "Handoff doc"); STATUS, this repository's deploy history and the architecture doc stay
   in git and are updated in batches. **A `planner` agent** owns the print planner and
   Stats since the same day (`.claude/agents/planner.md`).
   **On `edge` since 0.12.1 (2026-12-15, no migration in any; the test copy holds all of
   it up to #328 as r118; the maintainer checked r107 to r114 (2026-12-16: "Checks look good
   on both hosted and self hosted"), r115 and r116 (2026-12-17: "Self hosted passes") and
   the "Monitoring stopped" card of r117 (2026-12-17: "a passed"); "End not seen" of r117
   and r118 are not checked yet).**
   _#328:_ a print that ends while the printer was not seen for 10 minutes or more (server
   down, printer off the network) closes as `unseen` ("End not seen") instead of
   `cancelled`; shorter gaps still read cancelled. The hint reads "The printer was not
   being watched when this print ended." (maintainer, 2026-12-17: "yes 'End not seen'").
   The camera endpoints keep answering for a stopped printer (maintainer, 2026-12-17:
   "sure"; the Snapmaker camera wake relies on it).
   _#304:_ a new build or draft starts with 0 spools; `recommendedSpools` is only a
   suggestion ("Need about N spools · I have N", `SpoolSuggestion.svelte`). A colour with no
   spools is short by what is left to print; a Not on hand colour is never also short
   (`FilamentStat.notOnHand`). A plate waiting for a reprint is planned first among the
   automatically placed plates on an eligible printer, oldest failure first; hand moves and
   "print after" anchors win; build priority still decides across builds. The chapter card
   and the Print tab both read `Plate.plannedRank` from the live plan.
   _#300:_ option notes are visible text; Members page roles (Owner, Editor, Viewer,
   `domain/role-labels.ts`) with "Role changed"; phase labels in `domain/phase-labels.ts`;
   busy states on Settings buttons; sentences for viewers and non-owners. Owed: the activity
   sentence still prints the lower-case phase; `DESIGN.md` needs the option card refreshed.
   _#301:_ Printers wording, the no-schedule line, `JOB_STATUS_LABEL`, relative job times,
   one `clockTime` helper (Plan, Now card, unlogged notice), one `SpoolmanConnectLine` per
   list, Studio drafts carry `canEdit`. Open: the timeline axis and the weekday in planner
   reasons ignore the viewer's locale.
   _#305:_ the 3D view no longer reloads or refits when the server returns the same model;
   the camera frames itself only until the maker moves it, "Reset view" frames the whole
   chair.
   _#308:_ a failed action shows an error toast above the bottom tabs and marks the build
   offline; the layout has a sticky "Offline, showing the last saved state" strip and a
   sticky, dismissible error banner (hidden while the matching toast shows); the header
   reads "Offline" or "Reconnecting…". In `client/api/core.ts` the server's sentence wins
   on every status and the generic 401/403/413/5xx sentences are fallbacks (the bare
   "Internal error" counts as no sentence). The Now card puts its actions before the
   camera on phones and shows partial runs in view; "Which part?" lists part names; both
   Undo toasts last 15 s and a failed Undo stays; setup asks before removing a custom
   part. Open: whether the Filter button should name the printer or filament; deleting a
   print log has no undo; the "Which part?" dialog can preselect a busy printer.
   _#302:_ invitations show a masked hint of the invited address (`maskEmail` in
   `src/lib/server/invite-email.ts`, masked on the server); the email field is not
   prefilled; the full address goes only to the signed-in matching user (maintainer,
   2026-12-15).
   _#309:_ a Spoolman refresh's `changed` is relative to what the page rendered (`?seen=`
   fingerprints), so a weight no longer stays stale after a reload. Reprints are planned
   first on each printer across all builds of the workspace, oldest failure first, then
   build priority (maintainer, 2026-12-15); hand moves, anchors and pins still win;
   filament on hand is still handed out in build-priority order.
   _#312:_ the Printers and Integrations pages are one Printers tab: a list
   (`/teams/[slug]/printers`) with "For all printers" (automatic logging, Spoolman), a page
   per printer (`/printers/[id]`: camera, prints, settings) and an Add page
   (`/printers/new`); `/integrations` answers a 308 to `/printers` and the Integrations
   menu entry is gone. The chapter switcher and the nav follow the chapter being viewed
   (`shownTeamId` in `(app)/+layout.svelte`), because `setActiveOrganization` runs after
   the app layout load. Open: one keyboard step in `printers-one-place.spec.ts`
   retries; the hosted port (its Spoolman line and Moonraker link option need a check).
   _#315:_ the Members tab has the same top space as Builds and Printers; the setup
   wizard's grid column is `minmax(0, 1fr)` so the Back / Continue bar fits at 360 px;
   `weekdayShort` (`domain/format.ts`) gives the Plan's reasons and timeline axis the
   device's locale; the README shows `screenshot-printers.png`
   (`scripts/preview/readme-shots.mjs --only <name>`). Open: `calendarDayLabel` in
   `plan-view.ts` is still English only; the phone "Print tab" step of `readme-shots.mjs`
   times out.
   _#316:_ the unused `TeamIntegrations.svelte`, `IntegrationPrinters.svelte` and
   `integrations/+page.svelte` are deleted (the 308 redirect stays), `hostedLabel` is gone
   from `printers/integrations-view.ts`.
   _#317:_ two phone bugs the maintainer reported. The "Custom parts" card on the Files tab
   no longer grows past its edge (its grid columns followed a `<select>`'s text;
   `minmax(0, 1fr)` and `min-width: 0` in `PlatesPanel.svelte`). In an iOS Home Screen app
   `window.print()` does nothing (it works in Safari, confirmed by the maintainer), so the
   build summary shows a notice with the page link and "Copy link" there instead of the
   Print button (`printUnavailable` in `src/lib/client/print.ts`: iOS and standalone
   together). Specs: `summary-print.spec.ts`, the narrow-phone test in
   `custom-parts-manage.spec.ts`. Ported to hosted with #312, #313, #315 and #316 (hosted #129, #130).
   _#320:_ a printer's page shows "Monitoring is stopped. Resume it under Settings…" for a
   stopped printer, and a page card with nothing in it is not drawn (`PrinterCard` with
   `page`).
   _#321:_ a printer with monitoring stopped serves nothing live (the maintainer's report:
   it stayed under Now printing with frozen readings). `toPublic` returns no `status` and
   no `lastSeenAt` for a disabled printer (the row keeps `lastStatus`, which
   `liveJobStart` reads); `Supervisor.refresh` emits a `config` event; `buildJobs` leaves
   out unlinked running jobs of disabled printers; the client store, card and Now printing
   ignore them; the unfinished print reads "Monitoring stopped at N%". Build data is not
   touched. Both are ported (hosted #132).
   _#325:_ a print that ends while monitoring is stopped is closed as `unseen`, shown as
   "End not seen", not as cancelled. No migration: the job status is free text, and the
   stop is a `finishedAt` stamp that `updatePrinter` puts on the printer's open jobs when
   `enabled` goes from true to false (`monitoringWasStopped` reads it, `toJobView` hides it
   on live jobs, the same file still printing on resume clears it). An `unseen` job is
   never logged automatically, always gets the log prompt, and has no hours prefilled or
   derived. Open: the same wrong "cancelled" after a long outage of the server or the
   printer, with no stop.
   _#326:_ a print linked to a plate on a stopped printer reads "Monitoring stopped at N%"
   in the Now printing card (`PrinterLive`), without bar, readings or camera; the plate
   stays in Now printing. Wording from `monitoringStoppedLabel`, shared with
   `PrinterJobRow`. Noted, not changed: the camera endpoints still answer for a stopped
   printer (the Snapmaker U1 camera wake works without monitoring; the client hides the
   tile), and the card's plate estimate line still shows. The hosted port of #325 and #326
   is in progress.
   _Edition drift to record in `edition-drift.intended.json`:_ `SpoolmanSheet.svelte`
   exists here only; `PrintersForAll.svelte` and `PrinterSettings.svelte` differ on purpose
   (hosted has no Spoolman or LAN parts and says "team").
   _#311:_ patch and minor dependency updates; `ws` 8.23.2 and `mqtt` 5.18.0 carry upstream
   security fixes and the production audit is 0. Deferred: `prettier-plugin-svelte` 4.2.0
   (reformats about 107 files, its own pull request), TypeScript 7, `@types/node` 26; four
   moderate dev-only audit findings (drizzle-kit's old `esbuild`) wait for upstream.
   _#313:_ the invite-hint tests and the changelog example use `example.com` addresses; a
   test pins that malformed percent-escapes in the invite redirect give no hint and no
   error. Pre-PR greps also look for addresses on real mail providers.
   _#307:_ the load-sensitive tests no longer race the clock (`limits.test.ts` uses an
   injected clock and byte counts, `tires-kit-total.test.ts` is split per install). Open:
   nine other unit tests assert on absolute milliseconds (tightest: `planner.test.ts`
   100 ms).
   _#299:_ `src/lib/client/api.ts` is a barrel over `src/lib/client/api/*.ts`; new calls go
   in the module for their area; every client fetch goes through `core.ts` except `sendRaw`
   (XHR, upload progress; it does not clear caches on a 401).
   _#303:_ e2e screenshots are opt-in (`shot()` in `e2e/helpers.ts`, `SHOTS_DIR`); the root
   `CHANGELOG.md` merges by union (check it after a release cut).
   _#298:_ `npm run drift -- --other <hosted checkout>` reports per-file drift between the
   editions (`scripts/edition-drift.intended.json`, six entries to confirm). First
   measurement: 846 `src` files in both, 390 identical, 40 mechanical only; most drift is
   feature drift. Suggested first area to converge: `src/lib/domain` with `src/lib/client`.
   _In progress:_ one Printers place (the Printers and Integrations pages merge; the
   maintainer approved the prototype on 2026-12-15) on `feat/printers-one-place`;
   dependency updates (patch and minor) on `chore/deps-2026-12`. E2E runs from parallel
   worktrees need their own `E2E_PORT` (5173-5199).
   **Design documents (edge only, listed in `.github/main-exclude.txt`):** `PRODUCT.md` (#257,
   Impeccable `init`: users, purpose, principles) and `DESIGN.md` with
   `.impeccable/design.json` (#259, Impeccable `document`: the visual system as built). Refresh
   `DESIGN.md` when `src/app.css` or a shared pattern changes. The design refresh runs in its
   own thread, prototypes first (HANDOFF).
   **Design refresh part 1 (#261, r94, not in a release):** shared primitives (quiet
   `.ds-seg`, `.ds-state`, `.ds-rules`, `.ds-facts`, `InfoTip`, `Icon`) and the rebuilt
   Print → Parts view (`PlateHead` + `PlateControl` head mode, `PartDetailsSheet` built
   lazily, all filters in the Filter sheet; part status and weight are edited in the sheet).
   E2E drives it through `plateMenu` / `openSheetOf` / `setGroupBy` in `e2e/helpers.ts` and
   `e2e/status-helpers.ts`. The full Playwright suite takes about 39 min on the Mac.
   **Part 2 (#263, r95):** `BuildHeader` is a facts line with an `InfoTip` and a meter (no
   stat cards); `FilamentTiles` renders ruled rows, one open at a time; `NowCard` is flat, its
   run sentence comes from `now-run-line.ts`; `PrinterStats` is shared by `PrinterLive` and
   `PrinterCard`; the Printers page is ruled. E2E helpers `openFilament` / `openTip` /
   `openRunFields`; the `InfoTip`'s 44 px target is a pseudo-element. `npm run lint` passes
   locally again.
   **Part 3 (#265, r96):** the Plan list is a `.ds-rules` list with `PlanRowMenu` on phones;
   helper text is behind `InfoTip` (beside, never inside, a heading) on the design, build
   settings, Finish, Files, integrations and printer form screens; phone header facts on the
   Overview only; reported colours go through `safeCssColor` / `colorOrToken`; the `--f-head`
   and weight 800 defects are fixed. E2E reads tip text with `openTip` / `closeTip`; plan
   menu items are scoped to their row. What was left out is in HANDOFF.
   **Part 4a (#268, r97):** the Design tab's sticky strip (`.dw-tabs`) is opaque with a
   hairline; every explanatory sentence on the Design tab is behind an `InfoTip`, the option
   cards of `VariantChooser` included (so the wizard's options step too); "Prints: …" and the
   credits stay visible. `e2e/design-tabs-sticky.spec.ts` guards it (desktop scrolls `.panel`,
   phones the window).
   **Part 4c (#270, r98):** the kit admin pages are on the ruled-surface pattern; `KitStatus`
   is a `.ds-rules` surface with an optional `head` snippet and `KitCredit` as its foot (its
   compact mode, used only in Print settings, has flush rows); the placement editor is a
   view / side / edit grid (side list 340 px, the scroller from 900 px). The e2e database
   has no 3D model, so `kit-admin.spec.ts` covers layout and the "not installed yet" path
   and `kit-import.spec.ts` the editor.
   **Part 4b (#272, r99):** `Icon.svelte` is the only icon method (no text glyphs); `.ds-hit`
   gives an icon-only button a 44 px touch area; the print-log confirmation and job blocks are
   flat; unused global styles are gone. `DESIGN.md` is current as of #272.
   **Stand-in parts (#274, r100):** a chosen option part without a 3D model (the foaming
   bucket seat) is drawn as the parts it replaces, in its own colour; display only, nothing
   persisted, nothing server-side reads the map. The kit admin placement editor has "Use the
   position of …" for a replacing part with its own model. The maintainer's answers
   (2026-12-13): a model-less replacing part keeps its stand-ins when marked "not
   printing" (#278, r101); the borrowed shape stays unmarked.
   **Cleanup round (#277, #278, r101, not in a release):** job-link selects on the current
   field look, `reset` / `edit` / `trash` icons, `.kicker` removed (`.brand-lockup` on the
   auth and legal cards), root `scroll-padding-bottom` on phones while the bottom tab bar
   is present, the stats scale test without millisecond limits. CI: an `e2e-webkit` job
   runs the `webkit` project (7 tests of `plan-drag.spec.ts`); `e2e` summarises the four
   Chromium shards and WebKit.
   **Cleanup round 2 (#280, #281, r102, not in a release):** sign-up and sign-in navigate
   once; the `image` job also waits for `e2e-webkit`; the palette Apply / Cancel bar counts
   in the phone scroll padding (`--palette-bar-h`); the Settings tab gear is an icon; the
   post-sign-in redirect path accepts only a same-origin relative path, the same rule as
   the hosted edition (unit tests in `src/lib/server/teams.test.ts`).
   ****0.10.1 released (2026-12-08).** `main` ee0087b (merge commit of #219, promote of `edge`
   0dba506; release pull request #218); tag `v0.10.1`, created by the maintainer from the
   release form. `latest`, `0.10.1` and `0.10` share digest `sha256:6a65e6d1f793…` (amd64 and
   arm64). No migration (journal still 0000–0007); frozen fixture `fixtures/v0.10.1/` (a copy
   of `v0.10.0`'s chain). Contents since 0.10.0: #167, #168, #172, #180 to #183, #186, #190,
   #192, #205 to #208, #211 (tires, split parts, finished builds, Now printing, chamber
   temperature, camera-streamer MJPEG, proxy keep-alive). The native arm64 runner is dropped
   (maintainer, 2026-12-08).
   **0.10.0 released (2026-12-06).** `main` 085b841 (merge commit of #163, promote of `edge`
   06a0317); tag `v0.10.0` on 085b841, created by the maintainer from the release form with
   Target `main`. Image run 47676543213: `latest`, `0.10.0` and `0.10` share one digest
   (`sha256:2295f5…`, checked anonymously 2026-12-06). `sha-085b841` has another digest
   (`sha256:ff692b…`): the push to `main` built the same commit in its own run, finished two
   minutes after the tag's run and moved that tag; same source, harmless, and it happens
   whenever the tag is created while the `main` run is still going. 0.10.0 adds migrations
   0005, 0006 and 0007 (all additive: `build_parts.skipped` and `build_custom_pieces`,
   `workspace_custom_pieces`, `build_plates.part_pieces`) and the frozen fixture
   `fixtures/v0.10.0/` (8 journal entries; frozen from the tag on). Contents since 0.9.4:
   custom parts (#126 and neighbours), "Not printing", Snapmaker U1 (#143, #148), Centauri
   Carbon on COSMOS and connection-type change (#150, #154), Spoolman per printer (#144),
   upload fixes (#129 to #136), a part on several plates (#151, #155, #160, #162),
   dependency updates (#137, #156). The test copy runs r78 = `edge` b827774 (the 0.10.0 app code plus #167, #168 and #172,
   2026-12-07; migration 0007 rehearsed on a copy of the real database for r76). Earlier: 0.9.4 (2026-11-22, `main` c6350d9, migration 0004), 0.9.3 (2026-11-19,
   `main` a64fa26, migration 0003), 0.9.2 (2026-11-16, `main` 48c9649, migrations 0001/0002).
   **Release routine (learned 2026-11-13):** release PR into `edge` (version, CHANGELOG,
   `fixtures/v<next>/`) → Actions "Promote edge to main" from `edge` → it pushes
   `promote/<sha>` but cannot open the PR while "Allow GitHub Actions to create and approve
   pull requests" is off (kept off on purpose): open the PR into `main` by hand, CI runs on
   it normally → the maintainer merges with a merge commit → tag `vX.Y.Z` on `main` (release
   form: set Target to `main`), then the release notes = the CHANGELOG section. Cloud
   sessions could not push tags until the maintainer fixed GitHub access on 2026-11-13.
   **Branch model (maintainer, 2026-11-13):** `edge` is the default branch and is protected;
   pull requests (Dependabot too) target `edge`, which publishes the `edge` image; `main` is
   updated only by the promote workflow and stays clean (`.github/main-exclude.txt`).
   Decided: Success on a live plate still prints the parts; keep-Printing needs a live
   printer job; the X1 / P1 / A1 implied bed uses the X1 keep-out and 4 AMS slots (revisit if
   A1 owners report problems; the maintainer has no X1). Open: the unlogged notice also shows
   for auto-linked jobs (unanswered); two linked jobs on one plate showed it twice (fixed in #288)
   [printers]; possible SSE gap after API edits (seen in log-plate, unconfirmed)
   [build-state]; vite's optional esbuild peer is invalid in `npm ls` (cosmetic); optional
   hardening: a protected `promote` Environment limited to `edge` (then add `environment:` to
   promote.yml). Maintainer: dismiss the esbuild (drizzle-kit) and deepmerge Dependabot alerts.
   Cloud sessions: use the "TMT-Build-Tracker" environment (setup script installs deps and the
   Playwright browser; Docker checks per dev-environments).
1. **Public since 2026-11-12: 0.9.0.** The maintainer made the repository public; `go-public`
   was merged, `v0.9.0` tagged, CI in full mode (`CI_FULL=true`). `main` is protected and
   work lands through pull requests (see CLAUDE.md "The repository is public"). Image
   channels: `latest`/`0.9.0`/`0.9` from the tag, `edge` from the `edge` branch (was `main` until 2026-11-13). Done since the flip:
   the `ghcr.io` package is public and pulls anonymously (amd64 + arm64); Unraid ran a cold
   start of the published image against an empty data directory three times, all clean;
   release `v0.9.0` is published and marked Latest (kit pack 1.0.1 release kept, 1.0.0
   release and tag deleted); secret scanning 0 alerts, private vulnerability reporting on,
   fork pull requests need approval, workflow token read-only; pull requests #15
   (pull request template, code of conduct) and #17 (README quick start matches the app)
   merged; issue #16 "Beta testers: start here" is pinned; four issue forms (bug, feature
   request, install feedback, printer report). No open pull requests. The maintainer is
   finalising the MakeGood TMT forum post (their own wording, discloses that Claude was
   used) and will post it themselves. Still theirs: upload the social preview image
   (repository settings), glance at the "New issue" page, paste the Unraid cleanup prompt
   (`data/r50-check/`, `/workspace/tmt-coldstart`). Expect first outside issues and
   Dependabot pull requests: triage and review freely, merge others' only on the
   maintainer's go-ahead. Watch: on r50 the live link status was at most 12 s old in samples (5 s on r49), steady but
   unexplained [printers]; the live camera on r50 was not checked by Unraid (maintainer to
   look). Next deploys of the test copy use published images (`sha-<short>` / `edge`), see
   dev-environments. Worktrees for parallel agents: trial on the next multi-agent task.

2. **r50** (superseded by r51/r52; e4584d5, 2026-11-12, main 9ed6906; rollback: tag `r49` as `test`, no restore; rehearsal clean, all 5 checks passed, live link connected in 3 s, 0 reconnects in 20 min) (no migration; adds the runtime dependency `ws`, so
   the image build must run `npm ci` cleanly). Contents: every printer WebSocket goes
   through `ws-client.ts` (1 MiB `maxPayload`, no compression, no redirects, handshake
   timeout); OctoEverywhere link sockets are pinned to the validated address. This closes
   the hosted-mode memory finding and the "not pinned" caveat (security-reviewer,
   2026-11-12: nothing in the code blocks a hosted launch; hosted paths are still unproven
   on real hardware). Also: taking the next run of a multi-run part off the printer keeps
   the plate at Partly printed; grams fields reject non-numeric text and accept a decimal
   comma; GitHub issue forms and a README "Feedback and beta testing" section; README
   screenshots retaken from the preview (`scripts/preview/readme-shots.mjs`); the in-app
   Experimental note opens the printer report form. Gate: check, lint, 1557 unit tests,
   build and production start, full e2e (207 passed, 3 spec-only failures fixed and
   re-run). Docker build is left for Unraid. The maintainer skipped a preview review for
   r50 (changes are under the hood).
   **Then going public (0.9 pre-release).** History decision (maintainer, 2026-11-12):
   publish the history as is. The maintainer's two LAN addresses appear in old commits
   (removed from the tree since) and the build name "Columbus #4691" is in seeds and tests;
   both accepted as public, no rewrite. On the day: the maintainer makes the repo and the
   `ghcr.io` package public; then set `CI_FULL=true`, run the workflow so the image is
   published, branch protection (`test` + `e2e`), approval for outside collaborators'
   workflow runs, private vulnerability reporting, create the `printer-report` and
   `documentation` labels, update the README "Image access" and "While the repository is
   private" sentences, link the changelog from `/about`, check the issue forms render and
   the guide anchors resolve on GitHub. The maintainer will then invite beta testers on the
   MakeGood TMT forum (Docker/self-hosting, ideally Klipper, OctoPrint or Bambu).
3. **r49 is live** (ca4d9c1, 2026-11-12, main bec473e; no migration; rollback: tag `r48` as `test`, no restore; rehearsal clean, all 10 checks passed, live link 0 reconnects in 15 min). The maintainer reviewed it in the local
   preview on 2026-11-12 ("everything else looks good!"); the chooser was then compacted to
   single rows with one Experimental note, as they asked, and re-gated. Decision
   (maintainer): their own printer goes on a hosted instance through its OctoEverywhere
   link; no admin exception for local addresses in public mode.
   Contents: Integrations page as the one place to add, edit and remove printers (grouped
   chooser, setup steps per option from `setup-steps.ts`, auto-log, Spoolman card); Printers
   tab is status only; OctoEverywhere links for Klipper and OctoPrint as well as Elegoo
   (Bambu LAN cannot); printer kind `manual` (not connected) usable in "Where is it
   printing?" and on the log sheet, printer name stored on runs and in the start activity;
   hosted mode admits link and manual printers only (caps `QUOTA_LINK_PRINTERS_PER_WORKSPACE`
   3, `QUOTA_LINK_PRINTERS_TOTAL` 200, `QUOTA_MANUAL_PRINTERS_PER_WORKSPACE` 10; handshake,
   silence and receive limits on sockets; rate-limited test routes); one-step link when the
   chosen printer is already printing; log sheet takes decimal grams and shows refusals
   (fixes the r48 check failure); between-runs parts no longer show the plate as Printing;
   container-query top bar; Help "Connect a printer"; guides updated. Gate: check, lint,
   1536 unit tests, build, full e2e 208 passed; two security reviews, no high findings.
   Other open items from r49: duplicate-link check needs a `link_hash` column (schema
   change, ask the maintainer); Klipper and
   OctoPrint through a link, and every hosted-mode path, are unproven on real hardware; on
   deploy, watch the maintainer's live Elegoo link for reconnect flapping (link sockets now
   close after 120 s of silence); retake the README screenshots that show the old Finish
   and log button and printers page (use `npm run preview:demo`); the incident on
   2026-11-12 where a new unit test sent one SDCP discovery broadcast on the Mac's LAN is
   fixed (test sets public mode first) and no other printers unit test can reach the
   network (security-reviewer, sampled).
4. **r48 is live** (c64d852, deployed 2026-11-12 from main 1e18c6c; UI and two small server
   changes, no migration; rollback: tag `r47` as `test`, no restore needed). Rehearsal clean;
   checks on a copy of the live data: 8 of 10 pass, 1 failed, 1 open question (see "r48
   checks" under open items). The
   maintainer reviewed it in the local preview on 2026-11-12 ("Demo looks great!").
   Contents: one
   actionable status badge for plates and parts (`StatusBadge`, `WherePrinting`; choosing
   Printing with a connected printer asks where; Printed opens the log sheet; finishing is
   now 3 taps); phone color picker (one filter row with a Brand select, card grows with
   content, shorter pinned viewer while picking; single brand on the phone); Help is a
   top-level nav item, top bar fits at 761-1100 px; Printers page shows linked and running
   prints, other unlinked ones behind a closed disclosure; build-details save records only
   changed fields (`Outcome.skip`); landing spacing; public docs wording pass. Gate: check,
   lint, 1468 unit tests, build, full e2e 195 passed; security review clean. Open
   question for the maintainer: single-part plates show the status on plate and part.
   Workflow from now on (maintainer, 2026-11-12): before every Unraid deploy, start the
   local preview and let the maintainer review there first.
   Later ideas, not started: OctoEverywhere for more printer types as they prove out,
   PrusaLink / Prusa Connect, finish notifications (ntfy, Discord, Home Assistant); avoid
   Bambu cloud.
5. **r47 is live** (0245ca8, deployed 2026-11-12 from main c47ecca; rollback: tag `r46` as
   `test`, no restore needed). Rehearsal clean (no upgrade line, journal still the
   baseline row, row counts equal). All 8 r47 checks passed on a copy of the live data with
   the simulated printer (shots in `data/r47-check/shots/` on Unraid). Seen during the
   checks: three small items, all checked again on `edge` 19010a9 (2026-12-08) and not
   reproducible (the empty-field "cleared" activity is pinned by `update-build.test.ts`).
   What r47 is,
   from the maintainer's r45 phone review:
   landing lists Builds first as compact rows (pill row removed; build name in the Now
   printing / Next up cards is a small link); with a printer connected the main start is
   "Printing on <printer>" with a helper line and the plain start reads "Not on a
   connected printer"; Options is the designer's first tab (opens first on a fresh build;
   not shown in the setup wizard); picker filters wrap on the phone and clear the pinned
   viewer; Overview filaments are compact rows in one card (`FilamentTiles.svelte`: spools
   field behind the row on the phone, inline from 900 px); About in the account menu and a
   footer (Help, About, Privacy, Terms); Print tab buttons 44 px on touch; Help text and
   README captions updated. Gated on the Mac: check, lint, 1463 unit tests, build, full
   e2e once (2 failures, both fixed) and the affected specs again (56 passed). Docker
   build is left for Unraid. The maintainer has not seen it yet: wait for their review.
6. **r46 is live** (cfe1c61, 2026-11-12): the migration squash; the test copy was upgraded
   to the single baseline with every check clean (see CHANGELOG). The maintainer checked
   their build afterwards. Rollback: `tmt-build-tracker:r45` + `tmt-backup-pre-r46.db`.
   A real OIDC (Authentik) sign-in is a 1.0 checklist item: the r45 token handling is only
   unit-tested and the maintainer will test it before `v1.0.0`.
7. **Towards 1.0**: Unraid Community Apps template, `v1.0.0`, a real Authentik sign-in
   (maintainer), Klipper / OctoPrint / Bambu on real hardware through beta testers, the
   hosted (`TMT_MODE=public`) paths on a real deploy, a duplicate-link check (needs a
   `link_hash` column: schema change, ask first). README screenshots (`docs/images/`, five)
   come from `scripts/preview/readme-shots.mjs` against the local preview.
8. Wait for (or ask about) the maintainer's phone checks below, then act on them.

## Where we are

Milestones 1–7 are built and running on the maintainer's test copy. Milestone 8 (release)
has not started.

| Area                                                                           | State                                                                          |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Builds, chapters, roles, live updates, activity                                | Done                                                                           |
| Print logs (log sheet, edit, delete, undo)                                     | Done                                                                           |
| Variants (seat, rear caster, footrest, rim), accessories                       | Done                                                                           |
| 3D designer, palettes, swatch picker, shareable designs                        | Done (redesigned r31-r37)                                                      |
| Setup wizard; build tabs Overview · Design · Print · Files · Finish · Settings | Done                                                                           |
| Studio drafts                                                                  | Done                                                                           |
| Printer catalog (70), bed presets, team printers, keep-out zones               | Done                                                                           |
| Plate arranging (flat rotations only)                                          | Done                                                                           |
| 3MF export (Orca/Elegoo, Bambu, plain)                                         | Done; opened in Elegoo Slicer once, needs a re-test                            |
| Sliced 3MF upload, print template, manual plate times, pace                    | Done                                                                           |
| Bundled MakeGood kit pack 1.0.1                                                | Done                                                                           |
| Assembly checklist, photos, handoff, printable summary                         | Done                                                                           |
| Read-only printer status + camera, job → plate linking                         | Done; SDCP and camera verified live, supervisor not tested during a full print |
| Elegoo via OctoEverywhere shared link                                          | Done; status + camera confirmed live through the link (r44)                    |
| Spoolman (optional)                                                            | Done; filament link (#59) mock-tested only, PR 2/3 not started                 |
| Filament catalog + vendor supplement                                           | Done                                                                           |
| Release (Unraid template, domain, public repo)                                 | Public repo and 0.9.0 image done; Unraid template and domain not started       |
| PWA (manifest, icons, service worker, offline page, update prompt)             | Done; real-phone checks pending                                                |

Reference result: Elegoo Centauri Carbon (256 × 256, cutter keep-out, pack 1.0.1) → 21
plates, no warnings, export guard clean; 457.5 h from the maintainer's sliced file.

## Waiting on the maintainer

- (2026-11-24, issue #113) **Custom parts are merged and tested by the maintainer in the
  local demo** (#114, #117, #122, #124; migrations `0005_custom_pieces` and
  `0006_custom_library`, both additive). Left for the maintainer: say when #113 can be
  closed. Decided (2026-11-23 and 24): a skip is restorable, never a delete; custom parts
  stay as sliced (not arranged, not exported, not in the 3D chair or a color design); a
  piece with print logs is marked Not printing, not removed; saved parts are shared within
  the workspace they are saved in and are not copied between teams; the account export
  lists the saved parts of the user's workspaces. Known limits: a plate that keeps some
  parts still shows the whole plate's time and typed grams; a custom part cannot be
  re-colored after adding; the sliced-file upload does not hand over to the custom flow;
  the export note after a skip on a started arranged build says "The colors changed"; a
  saved part has no thumbnail; the plate cap branch of the new-build defaults loop has no
  unit test; real-kit tests did not run in the cloud sessions. A project file saved from a
  slicer (not an exported sliced file) carries no time or grams: the app says so and takes
  typed values.
- (2026-11-13, issues #29 / #30) **Review PR #32** (#30 picker Type filter: default reads
  "95A" / "PETG", subtypes with counts; plus hovered selected badges stay readable) on the
  `edge` image after merge. **#29 one-piece push handle** (branch
  `feat/one-piece-push-handle`): publish release `kitpack-makegood-tmt-revb-1.0.2` with
  `makegood-tmt-revb-1.0.2.kitpack` (sha256 3aaa44d6…10b1, 32,070,463 B; the file was sent
  to the maintainer from the cloud session; rebuilding changes the sha256) before merging,
  the index already points at it. Decided (maintainer, 2026-11-13): the grip stays in the
  one-piece option on its own TPU plate (different material); keep the extra H2D plate 22.
  Cosmetic, open: the 3D view shows the grip at its multi-part position, above the shorter
  handle. Confirm the THIRD_PARTY wording of the NonCommercial term. Image check done in the cloud session (2026-11-13): the image builds, an empty data dir
  installs 1.0.2 (41 geometry rows), a restart is a no-op, and a 1.0.1 install upgrades to
  1.0.2. The release asset `kitpack-makegood-tmt-revb-1.0.2` is published and its download
  matches the index. An orphaned agent preview server may still listen on port
  4291 in that cloud container (its kill was refused; gone when the container is reclaimed).
- (2026-11-12) Look at the camera tile on the live build (not checked on r50).
- Unraid scratch: the maintainer approved deleting the r45 to r50 check folders as they
  came up; the last prompt (`data/r50-check/`, `/workspace/tmt-coldstart`) may not have
  been pasted yet. Older leftovers and old `tmt-backup-pre-r*.db` backups: have Unraid
  list what is still there before asking again. Stale remote branches (`ci/*`, `feat/*`,
  `fix/*`, `hotfix/*`): list with `git branch -r` and ask before deleting.

- (2026-11-11) After the next deploy behind https, on a real iPhone and Android phone:
  install from the browser, icon and name ("TMT Builds"), splash, status bar and safe areas
  in light and dark, resume after backgrounding shows fresh data, offline page and Retry,
  "A new version is available" after a later deploy; favicon in a dark-mode desktop
  browser; MakeGood credit vs "Reset view" on the 3D stage at 360 px.

- (2026-11-22, #98) On a real iPhone, once `edge` 41513e7 or later is deployed: does every
  tap on a swatch recolor the chair and save? The touch change could not be reproduced or
  confirmed in Chromium touch emulation.
- (asked 2026-11-10) On a real iPhone: does focusing the picker search still zoom or pan
  sideways; do orbit and tap-to-select feel right; after backgrounding the home-screen app,
  does the 3D view come back lit (or offer "Reload 3D view") and do colors load (or offer
  "Try again")?
- Re-test the latest 3MF export in Elegoo Slicer (plates fit, wings, painted supports,
  cutter zone).
- Schoolhouse Spools hexes are estimated from photos: maintainer flags wrong ones.
- SpoolmanDB upstream PR: parked by the maintainer (needs measured 95A spool weights).

## Open items by area

Route each to the agent named in brackets.

- **Hosted ports #205 to #208** (2026-12-08, on the test copy since r83; no migration).
  `log:<i>` ticks are capped at the part's piece count on load (`capLogTicks`, #227). The unused `CHAMBER_OBJECT` export stays (tests use it) [printers]; none
  of the four was tried on a real printer or with a real sliced file.
- **Shutdown** (#224, r85) [release-pwa]: `src/lib/server/shutdown.ts`. On SIGTERM/SIGINT
  a shutdown signal ends live-update and camera streams, the printer supervisor stops, the
  database closes after adapter-node reports the server closed (exit 0); hard exit at 8 s
  (exit 1); the image sets `SHUTDOWN_TIMEOUT=5`. `getDb()` throws after `closeDb()`. Since #285 the
  model-conversion queue stops too: `stopModelQueue(db)` runs from `stopBackground`, takes
  no further jobs, ends the converter child through an abort signal and marks the running
  job failed with "Interrupted by a server restart" before `closeDb()`; queued jobs stay
  queued. #239 (r89): streams register
  `onShutdown(fn)` and dispose it when they end (never `AbortSignal.any` with
  `shutdownSignal()`); `trackRequest()` in `handle` lets shutdown wait for in-flight requests
  before `closeDb()`, within the 8 s hard exit; the camera's first-frame wait answers 503 on
  shutdown.
- **"Not printing" list** (#223, r85) [build-state]: `SkippedPart.plates` lists every
  stored plate row that holds the part ("Plates 17 and 18", `domain/plate-words.ts`);
  `plateNumber`/`plateName` stay the first plate (the whole-plate skip toast uses them).
- **Kit pack fetch** (#225, r85) [release-pwa]: a source build without the `gh_token`
  secret downloads the pack from the release URL again (the default URL was cut at the
  first `}`); CI uses the API path and never hit it. `e2e/files-plate-pieces.spec.ts` (#221)
  covers the Files tab piece counts.
- **Print planner** (#232, merged 2026-12-08 as f341897; migrations `0008_print_plan`,
  `0009_filament_on_hand`; on the test copy as r88) [build-state, plates-3mf, printers,
  app-shell]: see `docs/architecture.md` "Print planner". The maintainer approved it in the
  local preview ("Planner looks good!"). Kept defaults (confirmed as they are, maintainer 2026-12-13): content
  matching for per-printer files (#231), the TPU direct-drive list, the 5 min faster-printer
  threshold, the Next up strip height on phones, faint attended bands on the phone timeline.
  The maintainer checked r88 signed in: "Test copy looks great!". The `setScheduleOverride`
  tests pin `Date` (#240): reads prune overrides against the real clock. #244 (r90): the
  plan-units cache (`TtlMemo`, 200 entries, oldest out) keys `exclude` only on builds of that
  workspace; schedule, override and build-order saves read, merge and write in one locked
  transaction (`inTx` in `org-settings.ts`); `getPrinterSchedules` ignores deleted printers.
  The cache also holds at most 30 entries per workspace (#250). **#256 (r93, migration
  `0010_plan_manual_pins`; checked by the maintainer on r93, 2026-12-12):** plates can be
  moved by hand (drag on the timeline and in the day cards, "Print this next", "Move to…",
  "Swap with…" same main colour and a duration within 35%); a moved plate is pinned and the
  rest re-flows. Soft printer preferences (`PREFER_SLACK_MS` 4 h, confirmed by the
  maintainer). "Prints TPU" has three states (Not set / Yes / No). The Accept step is gone:
  the planned printer follows the live plan (`plan-live.ts`) unless pinned; earlier accepted
  printers were dropped, pins kept; "Plan for printer…" pins. The timeline shows from 1024 px,
  or from 720 px with a mouse; blocks are at least 12 px wide. Open, low: every build change
  clears the workspace plan cache (a cooldown could follow); Spoolman stock changes and
  supervisor job rows wait for the 5 s cache; a workspace with more than 10 active builds
  shows no planned printer past the cap; the day cards flash briefly on desktop load; WebKit
  drag e2e runs in CI since #277 (`e2e-webkit`); `plan-multi` and
  `plan-partial-plate` specs select the List view by class. Design notes stay in
  `docs/dev/plans/print-planner.md`. Hosted edition: the planner (#232) is live there since
  its twenty-first deploy; #248 to #256 are not ported (on the maintainer's word).
- **Finished builds** (#190, 2026-12-07, on the test copy since r81) [app-shell]: a build is
  finished when its phase is `done` and nothing is left to print (`isFinishedBuild`,
  `BuildRow.finished`); it leaves the nav Builds menu, sits in a collapsed "Finished (n)" group
  on the workspace page (`finished-builds`, `finished-builds-toggle`) and comes after the
  active builds on `/builds`. E2E: `finished-builds.spec.ts`. Open: the phase does not move
  back on a reprint or undo, so a reopened build is active again but still badged "done" (fix
  decided, in work) [build-state]; `stats.ts` has a separate `finished` flag; the hosted
  edition needs the port.
- **Spoolman per printer** (#144, merged into `edge` 2026-12-05 as ca79efc; no migration; on the test copy since r72) [printers]: the choice is in
  `organization_settings.settings.spoolmanKeptByPrinter` by printer id (no key = the
  chapter's `spoolmanKeptBy`), owner-only through `PUT /api/spoolman`. A run finds its printer
  by name (`keptByForRun`); `syncLocked` and Spare use the run's effective choice. Mock-tested
  only (`e2e/spoolman-per-printer.spec.ts`). Follow-ups if asked for: a printer id on
  `print_runs` so a rename or a duplicate name cannot change which runs are covered
  (migration, [kit-and-startup] then [printers]); Spare's `deductedG` is per slot, so a frozen
  run on a printer now set to "Something else" can hide a few pending grams of another run; a
  switch to "This app" is not retroactive; the one-off pre-link deduction follows the chapter.
- **Tires in any batch; number of prints per plate** [build-state] (2026-12-06, maintainer: "when I set
  the tires to printing I have the ability to specify for any given run how many of the pieces are
  being printed (there needs to be 16 total tire pieces)"; branch `claude/admiring-carson-hzs4r3`, no
  migration). A part with no components, `qty` null and exactly one footprint piece with
  `copies >= 2` (only Tires in the seed) gets generated pieces "Copy n of N" at view time
  (`copyPieces` in `builds/view.ts`, `PartDef.copies`; the count is read from
  `template_print_geometry` with SQLite JSON functions, capped by `MAX_PIECES`), so the piece
  machinery of #93/#95/#162 applies. `PartPickSheet` has a `count` mode ("How many tires in this
  print?"); the client sends explicit indexes, the server validates them in `mutateBuild`. A plate
  holding only such a part is read as one run with its stored totals (per-run figure × stored
  runs; the row is untouched, `Plate.legacyRuns` keeps the stored count); new whole-plate logs there
  store explicit `comps`, and an old comps-less whole-plate log on a plate stored with N > 1 runs is
  read as copies/N pieces (`readLegacyRuns` in `domain/plate-pieces.ts`, also in `recomputeParts`;
  no backfill). **Number of prints:** `PATCH /api/builds/[id]/plates/[number] {runs}` (1..`MAX_RUNS`,
  `setPlateRuns`, activity `plate.runs`, allowed on drafts) re-splits the stored per-run figures so
  totals stay, replays statuses (`plateRunsPatches`, a hand-set Printed is never demoted), minimum =
  whole-plate successes logged, 400 when a rescaled figure would pass `MAX_PART_GRAMS` /
  `MAX_PRINT_SECONDS`; 409 (`plateRunsBlocker`) on twin, arranged, perPartRuns, copies-only and
  split plates, with a part on the printer or a live job, and with partial or piece logs. The Print
  tab heading shows "Print N times · x of N done" (the maintainer's "0/1 printed" on a "(PRINT X2)"
  plate counted parts; the run hint was never lost). E2E: `tire-counts.spec.ts`. Security review: no
  High or Medium. **Open:** one piece print per part at a time; if a kit pack stops describing the
  tires as one footprint piece with copies the tires fall back to no pieces; an arranged or
  perPartRuns copies plate keeps its stored count; toggling the count drifts per-print figures by
  rounding (about 0.01 g or 1 s per change); the Files tab "Change" button and the twin/arranged
  refusals have no e2e; every plate mounts its own closed `plate-runs-sheet` dialog (mount on open
  would be cleaner); Help page text [app-shell]; the hosted edition needs the port.
- **Tires: count from the Overview, and 16 on every install** [printers / build-state] (2026-12-06,
  follow-up to #167 after the maintainer tried r77: "from the main page if i like a plate it
  automatically links the whole plate, i need to be able to specify quantities from there as
  well", and their build showed "0/8 pieces"; branch `claude/tire-count-job-link-179659724410236`,
  no migration). **Total:** an imported geometry row (kit pack, admin import) stores the copies of
  ONE print (8 tires; `extract.ts` reads "(PRINT X2)" into `runsHint` but `store.ts` does not save
  it), a seed row stores the kit total (16). `copiesTotal` (`domain/copies-total.ts`, fed by
  `copiesOf` / `kitRunsOf` in `builds/view.ts`): seed row = `copies`; imported row = `copies` × the
  footprint's own `runs` when stored, else × the largest `runs` of a template plate holding only
  that part; a build plate's own `runs` never enters; a product over `MAX_PIECES` is ignored. Piece
  indexes keep their meaning when the total grows or shrinks (out-of-range indexes are ignored).
  `partGrams` multiplies learned grams by `qty ?? profile.copies`, so the part matches its plate.
  A copies-only plate's heading counts pieces (`copiesMeta` in `domain/grouping.ts`).
  **Count everywhere:** `copiesOnlyPart` (`domain/plate-pieces.ts`) is the one test for "this plate
  is only copies". The job link and confirm actions take `count`, resolved on the server
  (`resolveCount` in `printers/jobs.ts`: the first N pieces still to print; with `comps` 400; after
  the log 409); `JobLinkControl`, `ExpectedConfirm`, `PlateControl` (plate-level Printing, Printed,
  Log a print) and `ConfirmPrintLog` ask through `CopiesCountSheet`; the Now card shows "n of 16
  pieces" with Change… (relink with a count, or the printing action `setPieces`, activity
  `printing.pieces`). A job linked by file name keeps "all that are left" and asks at finish;
  auto-logging takes all that are left. Counted runs log the pieces' share of the plate's grams
  (`pieceRunGrams` in `domain/printer-match.ts`; typed grams win). **One tires print at a time:**
  a second job on the tires while another is running or unlogged is refused (409, `copiesBusy`),
  because `build_parts.printing_comps` is one list. E2E: `tire-counts.spec.ts`,
  `tire-counts-printer.spec.ts`. Security review: no High or Medium. On the test copy since r78; the maintainer tested it (2026-12-07): "look great".) **Since #180 and #186 (2026-12-07):**
  `storeExtractedParts` stores `runs` in the footprint (`PrintFootprint.runs?`), the print template
  learns the tires as one set of 16, `kitRunsOf` is one function in `builds/kit-runs.ts`, and
  planner version 4 plans a one-piece part without a quantity for its kit total (`kitTotalsOf` in
  `arrange-plan.ts`, `ArrangePart.kitTotal`; versions below 4 never get it). The stale check
  compares a stored version 2 or 3 plan with the planner that wrote it and a version-less one with
  the legacy planner; nothing is rewritten on read, so an existing kit-pack build keeps one plate
  of 8 until "Re-arrange plates" is used. **Open:** `pieceVolumes` (`part-profiles.ts`) reads the
  raw `copies` [plates-3mf]; no hint tells an old build to re-arrange; two tire
  prints at once need per-job printing lists (schema); the Now card's header grams for a
  whole-plate print with fewer left show the full plate; a part stored Printed by a "log all 8"
  under the old total stays Printed until its next recompute; closed `copies-pick-*` dialogs are
  always mounted (specs use `dialog[open]`); a `group-meta` test id on the Print page heading.
- **A part on several plates** [build-state / plates-3mf / printers] (2026-12-06, maintainer's
  report: Harness and Straps sliced onto two plates; "mark one of the plates complete … and
  the other's status not updated", "n of y pieces with y = the pieces on that plate"). Earlier
  the same day: #151 lists the part under each plate (`groupParts` one-to-many; only the first
  row carries `#part-<slug>`) and #155 gives each uploaded plate its own file time and grams.
  **Now printing** (#160): the card of such a part is the plate a live linked job names
  (`BuildView.liveJobPlates`), else the first plate (a manual start included), and `NowCard`
  shows a running linked job whose plate has no card on the first card holding its parts;
  unit tests in `now-split-plate.test.ts`.
  **Pieces per plate** (migration `0007_plate_part_pieces`, additive; the 0.10.0 fixture was
  regenerated with it because 0.10.0 was not tagged yet): `build_plates.part_pieces` maps a
  part slug to the component indexes on that plate; an absent slug means the whole part.
  A plate start or log of such a plate is a piece print of that plate's pieces, expanded to
  explicit `comps` when the run is inserted (old logs replay unchanged; a plate log of a split
  part plus other parts is stored as several rows, counted once in stats). Rows under a plate
  show the plate's own status, "n of y pieces" and its share of the grams; "Print some
  pieces…" under a plate offers that plate's pieces; "Not printing this plate" is hidden on a
  split plate. Three ways to fill it: the upload review's picker under "Use these plates"
  (prefilled from object names, a "×N" piece goes to the plate holding most copies, apply is
  blocked and the server answers 400 until every piece is on exactly one plate; enforced only
  when the request carries `partPieces`), the arranger (pairs footprint pieces with checklist
  components by name, only one to one; writes nothing otherwise), and the "Pieces on this
  plate…" sheet on the Print tab (`POST /api/builds/[id]/plates/pieces`, refused while the
  part is Printing, on drafts and for multi-run or per-part-run plates). Printer jobs on such
  a plate default to its unticked pieces; a second plate of the same part on another printer
  is refused (409) in this version. Maintainer's decisions: no backfill and no rewriting of
  old logs (undo and log again); every piece on exactly one plate. E2E:
  `upload-pieces.spec.ts`, `print-split-plate-pieces.spec.ts`. **Still open:** a live linked job whose plate holds no Printing part has no card, and
  no e2e spec covers a job on the second plate of a split part; `stats.ts`
  (plate lookup for progress) and the "Not printing" undo toast use a split part's first
  plate; a job on a plate with a split part plus other parts shows no piece list
  (`printer_jobs.comps` holds one part's pieces); multi-run and twin plates do not record
  pieces; the arranger's name pairing was run against the seed footprints only, not a real
  kit pack; the Help page does not describe the picker yet [app-shell]; `twin-repair.ts` does
  not prune `partPieces` (its plates never carry any); the hosted edition needs #151, #155
  and this ported.
- **Print some pieces of a part** (#93, merged into `edge` 2026-11-20 as 3c6ea33, and #95, 2026-11-21 as 005f5ad; migration
  `0004_piece_prints`, additive; on the test copy since r64, #95 and #96 since r65): a part made of several pieces (Harness and Straps, 9
  pieces) has "Print some pieces…" in its row's status menu in every grouping (2026-11-23, superseding #95's "one button"): pick pieces (all ticked by default), mark them printing
  or log them. A Success ticks exactly those pieces; the part is Printed when the last one
  is ticked, else back to To print; Failed ticks nothing and flags Reprint; no Partial.
  Now printing shows "3 of 9 pieces" with grams and time by piece count (approximate).
  With a printer the job is linked to those pieces (`printer_jobs.comps`). Pieces a Success
  piece run covers are ticked and locked (the view overlays them; a hand untick is refused;
  deleting or undoing the run frees them; only piece logs lock, maintainer 2026-11-21). The report behind it (2026-11-21): the pieces of a logged "3 of 9 pieces" Success
  had been unticked by hand afterwards, so the badge read "0/9 pieces"; the lock now
  prevents that, and no server path loses ticks. A confirmed plate replacement keeps a piece log's pieces and every converted
  log's id (#96, 9f32307: `convertPlateRuns` updates the original row for the first
  target part and inserts rows only for further parts). "Print some pieces…" and "Print some parts…" are entries in the status
  menu, not separate buttons. On the Print tab grouped by plate, a plate with exactly one part (single run; `isSoloPlate`) has no status badge in its heading (maintainer, 2026-11-23): the row's badge stands for the plate (Printing = plate-level start, Printed = Finish & log sheet, take-off) and the heading keeps "Log a print…" and History; plates with several parts keep the heading badge with "Print some parts…". Known: `print-some-pieces-printer.spec.ts` "A stopped job that is not logged…" fails in a cloud session container, on `edge` c587129 too (Overview `expected-confirm` never appears), but passes in CI; cause not found [printers / build-state]. Not offered on
  plates with `runs > 1` or `perPartRuns`, or while the part is Printing. Open: one piece print per part at a time; "×5"
  pieces count as one piece for the share; no e2e for drafts or multi-run plates (the test
  layout has no multi-piece part there) [e2e-playwright]; every future additive column
  must be added to `POST_BASELINE_COLUMNS` in `baseline-upgrade.test.ts` [kit-and-startup].
- **Print some parts of a plate** (#90, merged into `edge` 2026-11-20 as 230614a, on the test
  copy since r63): a plate's control has "Print some parts…"
  (`PartPickSheet`, all parts ticked by default) to mark or log only some of a plate's
  parts as one print; the rest stays To print. Now printing shows the subset with its
  share of grams and time; with an enabled printer "Where is it printing?" names the parts
  and the job is linked to them only. Offered on single-run plates that are not
  `perPartRuns`, with two or more parts left. No schema or server change. Open: two
  prints of one plate running at the same time share one card and one log (needs a
  print-batch id on part state; the maintainer said no for now, 2026-11-20); starting "the
  rest" from the status badge sends no part list, which is only wrong in that same
  simultaneous case [printers]; the plate control can't log only some of the parts that are
  Printing [build-state]; the e2e "hidden on a multi-run plate" case is skipped because the
  test layout has no such plate [e2e-playwright].
- **Grams and accounting** (#45 and #46 done 2026-11-15): one grams source order
  everywhere, "Add weight" for parts without one, plate headers show grams. #46: used grams
  and hours split into kept vs lost (older Partial rows count as lost); Partial logs (manual
  sheet and printer-job confirm) tick the parts that printed OK and save a Success run plus
  a Failed run, undone together; Failed grams prefill from printer progress or a "%" field;
  spools added over time with a dated history (`build_filaments.spool_adds`), stock =
  starting + added; Spare sits after To print. Migrations `0001_grams_everywhere` and
  `0002_spool_adds` (both additive) are live on the test copy since r56 (rehearsal clean).
  `BuildHeader` says "· N unweighed" on desktop (#242; on phones only in the title and
  accessible name). Twin plates store each twin's grams per run from the file (`slicerByPart`),
  counted under the twin's own role; a twin part in several colours would count everything
  under its main role (none exists today) [plates-3mf]. The shell phone
  Overview test flaked once before a pre-hydration-tap hardening, watch it [e2e-playwright].
- **Stats and charts** (#47, merged into `edge` 2026-11-15 as #51, on the test copy since r57): a Stats tab per build and a
  workspace Stats page (`?months=3|6|12|24`), hand-built SVG charts (no dependency, only in
  Stats chunks). The workspace Stats page caches each build's summary per workspace and user
  for 5 s, cleared by any build event (#238: 50 builds × 500 runs, 259 ms first load, 10 ms
  repeated); writers that emit no event (build create or delete, Spoolman stock, a renamed
  user) show within 5 s. A new code path that changes a build should emit a build event
  [build-state]. Workspace filament
  and builds-table numbers are all-time totals for builds active in the window (no dated
  grams). The top bar collapses "Chapter settings" ~60 px sooner to fit the Stats link.
  The r57 findings (failures chart dropping part-level Failed runs, uneven hour rounding,
  tables cut off and x-axis labels overlapping at 390) are fixed on `feat/stats-header`.
- **Build header cards** (`feat/stats-header`, pull request open, ships as r59): four
  compact cards (Parts, Time, Filament, Finish) from `domain/kpis.ts` link to Stats on
  every build tab; Time and Filament show a short "of ~estimate" line so nothing truncates
  at 390. On desktop the Parts and Finish cards use short
  detail lines; the full sentences are in the hover title.
- **Overview on phones** (#53, merged 2026-11-15): filament rows show a chevron that flips
  when the row is open, so the spools + and history are easier to find.

- **Started builds** (#56, merged 2026-11-15 as #58, on the test copy since r58): once a build has started (any
  run, a part not To print, anything Printing, or a live printer job), colour, palette,
  part-slot, variant and printer changes no longer re-arrange its plates (they go stale and
  the banner says they were kept). Applying a design asks "Colors only" (keeps plates,
  files, progress, logs, spools, locks) or "Colors and print files" (full replace, keeps
  locks, refused while printing); palette reset asks; Undo after apply. Re-arrange, layout
  switch and "Use these plates" are refused while a printer job is live and ask first on a
  started build. A part
  Printing by hand with no arranged plate doesn't block full replace (by design for now).
- **Design studio** [design-studio-ui]: #34 (2026-11-13): re-applying a palette resets
  unlocked parts to their kit slot; "Lock part color" keeps one part's exact colour (locked
  parts on a recoloured slot move to a slot with their old filament, reused or auto-added;
  since #39 a lock covers only the tapped part, "Both sides" never applies to locks); a used
  non-kit colour is removed through a replacement dialog (spools and Spoolman link dropped,
  role-keyed grams remapped). Locks live in `builds.design.lockedParts` (builds and drafts
  only, not saved designs); "Use this design" clears them. An added slot whose label matches
  a kit slot or another added slot shows " · added" / " · added N" (`roleLabel(key, f, all)`).
  Since #287 a palette or single-filament change is refused with a sentence when a part
  on a colour whose material changes cannot take it, and the palette Undo activity records
  the lock slots it removes. Follow-ups: a full apply of a saved design (`replaceColors`)
  does not run that check; the
  designs gallery pages (`/designs`, `/designs/[slug]`) call `roleLabel` without the
  filament list, so a saved design with a clashing added slot still shows two equal labels.
- **Share a picture** (#101, 76a65c0, closes #99) [design-studio-ui]: Design tab button;
  in-browser PNG/JPEG for the family (1600×2000) or social media (square 1080×1080,
  portrait 1080×1350 with 1 text section, tall 1080×1920 with up to 3; text kept out of
  the top 250 px and bottom 340 px on tall). Only the typed text, the chair, swatches and
  the MakeGood credit are drawn; nothing is uploaded. `e2e/share-picture.spec.ts` seeds a
  synthetic model row and restores it in `afterAll`. Open: the system share sheet is
  unchecked on a real iPhone and Android phone; no e2e assertion for the compose retry
  (`share-picture-retry`); the tall size leaves plain bands top and bottom (maintainer saw
  it, no change asked); the preview-fit fix #104 (fbd401d; frame sized from the picture's ratio, 60dvh cap
  on phones; reported clipped on iPhone Safari for portrait and tall) was confirmed by the
  maintainer on a phone (2026-11-22). Follow-up #102 (b21d269): section text keeps typed line breaks (`cleanBody`), a
  failed draw or encode offers "Try again" and disables Share and Download meanwhile.
- **Color picker, refused pick** (#98, 41513e7) [design-studio-ui]: the sentence of a
  refused pick is pinned under the stage on phones (in flow above the card from 900 px);
  if the refused swatch sat directly under the stage when tapped, the pinned line can
  cover it until the list is scrolled. A refused pick from "My filaments" (`pickMine`)
  does not put the detail row back.
- a11y pass done (44 px on coarse pointers, `--field-line` 3:1 field
  borders, `design-announce` live region, swatch focus ring, picker fields styled); left
  over: class-only field styles in components were not audited for `--line` borders;
  adjacent `.pill-link` hit bands can overlap on touch;
  `share/ApplyDesign` uses raw fetch (add `listDesigns` to `client/api.ts`);
  `editableTargets` lacks `kind` (can't tell builds from drafts); no "start a draft from
  this design"; draft cards have no 3D snapshot. Not yet raised with the maintainer: a
  selected part's chip covers the lower third of the phone stage; phone toasts cover the
  stage top for ~8 s. Dialog focus return is fixed everywhere (shared
  `rememberOpener` in `client/focus.ts`; `Dialog.svelte`, `BedPicker` and `PlatesPanel`
  still carry inline copies: unify later). Three converting asks ("Switch layout and
  convert", "Convert print logs", "Re-arrange and convert") and "Replace colors" are not
  flagged `danger`: flag them if the maintainer wants Cancel-first there too.
- **Leftovers**: SDCP `PrintInfo.Status` 20 mid-print is unlabelled, needs the real
  printer [printers]; a one-off `ECONNRESET` on a PATCH in `printers.spec.ts` (suspected
  keep-alive reuse; retry in the spec if it recurs) [e2e-playwright]; the update prompt's
  worker hand-over is unit-tested only [release-pwa]; each landing build polls its view
  every 20 s and its printer jobs every 30 s (a shared chapter-level jobs fetch would cut
  the bursts) [printers, app-shell]; `KitFilesImport` and `GuideMapper` were restyled
  without screenshots (need installed kit files) [app-shell]; the New-printer dialog has
  no title bar or close button of its own (the form's heading is its header) [plates-3mf];
  `PartRow` could carry a `data-testid` on its status group (`viewer.spec.ts` selects it
  by role) [build-state]; a local `npm run dev`/built server without release credentials
  logs a 404 fetching kit pack 1.0.1 (expected while the repo is private) [kit-and-startup].
- **Filament catalog** [filaments-catalog]: the picker's "Foaming" type never shows,
  because the catalog has no foaming TPU (the only `/foam/i` matches are PLA "Seafoam"
  colors); seen on r53. Upstream SpoolmanDB (2026-11-12) has none either. Decided
  (maintainer, 2026-11-13): makers add foaming TPU as their own filament for now. A future
  refresh from a cloud session needs the vendor hosts allowed in its environment (every
  vendor store, incl. Overture and Schoolhouse Spools, is refused there); the Mac works.
- **Drafts** [app-shell]: printer/layout pickers only in Files, not in draft Settings.
- **Files tab** [plates-3mf]: on r45 at 390 the layout select showed "Loading…" while the
  heading already named the layout. Probably the race fixed on 2026-11-13 (the picker's
  preload effect re-ran on every view refresh; layout answers were not latest-wins). r53
  checks: "Replace plates?" appeared every time; "Loading…" not seen at 1440 or 390. That race also made `print-template.spec.ts:66` time out on CI.
- **CI** [release-pwa] (2026-12-06, #169): e2e runs as four shards (`e2e-shard (N/4)`, each
  with its own server and database, 25 min limit; 9 to 11 min each on the first runs, 42 min
  before). The job named `e2e` is the summary and the required check. The shard job name is
  part of the proof that lets a push to `edge` skip e2e: renaming it makes every `edge` push
  run the shards (safe, slower). The specs passed split in four without changes (392 passed,
  0 failed, 0 retried). Measured on #169 and #172: pull request checks about 12 min, image 6
  min after the merge, the proof held both times. Native arm64 runner for the image build: dropped (maintainer, 2026-12-08).
- **r48 checks** (2026-11-12, copy of live data, simulated printer; shots in
  `data/r48-check/shots/` on Unraid). Failed [build-state]: Printed → the log sheet
  prefills "Filament used (g)" with the slicer's fractional grams (e.g. 162.52) but the
  input has `step="1"` (`LogRunSheet.svelte`), so the browser blocks Save ("nearest valid
  values are 162 and 163") until the grams are retyped; predates r48 (file unchanged since
  r45) but is now on the main Printed path. Question for the maintainer: Printing → "Where
  is it printing?" → the printer, while the printer already runs an unlinked job, sets the
  plate Printing but links the job only after the second "Confirm Plate N is printing on
  <printer>?" (the r38 rule, `StartOnPrinter`/`ExpectedConfirm`); keep the two steps or
  link on the first? Seen: after one logged run of a 2-run plate the plate stays Printing
  with nothing on the printer.
- **r45 live checks** (2026-11-12, copy of live data; shots in `data/r45-check/shots/` on
  Unraid): privacy/terms/login/signup, landing quick row, Next up build button, whole-card
  links, long names, About 0.9.0, guide link, Cancel-first dialog with focus return,
  picker styling and Options placement all pass. Since #288 every Print tab
  control offers 44 × 44 px on a phone (`e2e/print-touch-targets.spec.ts` guards size and
  overlap). Open: desktop landing Next up "Start on <printer>" is 29
  px beside 38 px buttons [app-shell]; the picker's "All colors" select looks clipped at
  the right edge at 390 dark (not measured) [design-studio-ui]. Unchecked: Now printing
  card button (nothing printing) and remove-member dialog (no chapter with other members).
- **r44 live checks, small things**: the plate view toggle and the "rotated N°" badge only
  render with an arranged layout (`/arrangement` returns no plates for an uploaded 3MF), so
  they are still unseen live (see Pick up here 4); the tracking card text actions are
  aligned on `main` (component-level; moving the rule to `.btn.ghost` in `app.css` is an
  optional follow-up [design-studio-ui]); nothing shows a toast without changing data, so toast-over-dialog was checked with a
  synthetic toast (fine on phone and desktop).
- **Snapmaker U1** [printers] (2026-12-04): stock firmware is supported in the self-hosted
  edition through the Moonraker adapter (option `snapmaker-u1-lan`, verified on the maintainer's real stock U1 2026-12-05, #148 a78c188: connect, camera, a print linked to its plate; progress is the app's own from time, 25% against the printer's 19%, accepted): status,
  T1 to T4 nozzle temperatures, port 80 then 7125. Checked by the maintainer on a real stock
  U1 with read-only requests (Moonraker answers on both ports without a key, four extruders,
  `toolhead.extruder` names the active one, layer numbers are null, the webcam list is
  empty); the app itself has not run against it yet, so `verifiedOnHardware` stays false
  until the maintainer tries the `edge` image. Every Moonraker printer now takes time left
  and the layer total from the file's slicer metadata. The stock camera is built too (stills after
  `camera.start_monitor` over a WebSocket of its own, every 5 s while someone watches; the
  maintainer allowed the call, see Ground rules) and the maintainer saw it work on their real U1 (2026-12-04: the tile showed the picture
  and "Test camera" worked); a full print on a TMT plate (linking, time left, layer total)
  is still to be tried, and the public wording still says unconfirmed until then. Not
  measured: the call's params, the picture path, how long the camera stays awake, whether the
  socket must stay open. If the tile reads "Camera unavailable" on the real U1, start there. On paxx12 firmware (2026-12-08, #211) the U1 lists a camera-streamer WebRTC webcam; the app streams its `stream.mjpg` instead (r84; verified on the real U1 by the maintainer, 2026-12-08: paxx12 camera works). Later ideas: loaded filament colours and
  tool mapping from `print_task_config`, `machine_state_manager` states, mDNS discovery
  (`_snapmaker._tcp`), the nozzle list for multi-extruder generic Klipper, a current layer.
- **Centauri Carbon on COSMOS** [printers] (2026-12-06): the maintainer flashed their CC1 with
  OpenCentauri's COSMOS firmware (Kalico + Moonraker, replaces the stock stack, so SDCP is
  gone). Added on the session branch: the option `centauri-cosmos-lan` (Moonraker profile
  `centauri-carbon-cosmos`, port 80 then 7125, no key, Experimental), a connection-type switch
  on an existing printer (keeps the row, job history, plate links and Spoolman choice; drops
  secrets, port, camera address and last status; a link to link switch reuses the saved link;
  "Not connected" both ways), camera addresses in the form `:PORT/path`, and the chamber
  temperature for any Moonraker printer that lists `temperature_sensor chamber`. Read from the
  real printer with query-only requests through OctoEverywhere: Moonraker is on port 80 (the
  OctoEverywhere companion needs `MOONRAKER_PORT=80`), `print_stats.info` layers and
  `display_status.progress` (time-based, from M73) are filled by the COSMOS OrcaSlicer
  profile, the webcam list gives absolute addresses on port 8080 on the LAN and relay paths
  on the link host through a shared connection (snapshot and stream both answered), job
  history is on, file metadata carries per-filament grams, colours and thumbnails, and a
  CANVAS shows as AFC lane objects. Verified by the maintainer on their real CC1 on 2026-12-06 (test copy r74): `centauri-cosmos-lan`, `klipper-lan`, `octoeverywhere-klipper` and the connection-type switch; OctoPrint (network and link) and Bambu LAN stay Experimental. Later ideas: stage text from `display_status.message` (empty in two
  samples), firmware shutdown (`webhooks.state`) shown as an error instead of idle, CANVAS
  lane colours, the filament sensor (`filament_switch_sensor extruder_tool_start` with a
  CANVAS), used filament and job history, thumbnails, excluded objects. Files sliced with
  Elegoo's stock machine profile stop the printer on COSMOS: slice with its OrcaSlicer profile.
- **Printers** [printers]: #42 fixed (2026-11-14): the build layout keeps one context across
  in-app build-to-build navigation, and the printer store was cached per context with a
  fixed build, so the next build's Now printing card lost its live panel and camera until
  reopened; the store now follows `ctx.view.build` on `acquire()` (spec
  `printer-live-resume`). r55 (2026-11-14, copy of live data, real printer printing): draft →
  builds menu → the printing build without a reload shows the live panel (state, progress,
  layer, time left) and requests the camera at once at 390 and 1440 (camera request blocked
  in the check, so no Cmd 386 was sent). Not proven to be the exact path on the maintainer's phone: if it
  recurs on a build reached straight from the landing, look further. Follow-ups: optionally
  `{#key}` the build layout on the build id for a clean slate [app-shell]; in NowCard's
  manual block, prefer the printer's remaining time when a live job exists and check why
  `estSource` was not `printer` [build-state]; `camera-enable.test.ts` "a stalled open
  stream…" timed out once under load (5 s), passed 4/4 alone.
- OctoEverywhere shared link for Elegoo works live (status, camera,
  with the reconnect backoff fix; re-checked on r44: 6 fresh loads, first `camera/snapshot`
  200 every time, so the r43 502s were not reproduced). `share-link.ts` `HOST_RE` only accepts
  `shared-[a-z0-9]{8,64}`; revisit if a real link is rejected. Small follow-ups:
  the Address box stretches tall next to the link field's helper text (desktop);
  `printers.spec.ts:244` (plate layout picker) timed out once under host load, passed
  alone (possible flake); open question whether a linked printer should keep a direct
  LAN fallback (orchestrator suggests no). CC firmware reports `PrintInfo.Status` 20
  mid-print: consider a proper label instead of treating it as a prep state.
  Live supervisor test with the Centauri Carbon during a real
  print (auto-link needs plate numbers in file names; Elegoo Slicer's names lack them);
  OctoEverywhere notification webhooks (needs a public URL, shared-secret check);
  `BuildPrinter` has no `teamPrinterId` link back to the team printer.
- **Plates** [plates-3mf]: print-template "printer" and "manual" profile sources not
  wired; 3D chair from 3MF only (no STEP) for user-uploaded templates. Upload still
  stores raw slot → role grams (`builds/plates.ts`, `part-profile.ts` learning): check
  whether learned part profiles inherit stray slots (accounting filters them since
  fix/filament-role-mismatch).
- **Kit** [kit-and-startup]: template copies: switching back to the built-in kit leaves
  the unused copy; designs from the base kit don't apply to a copy. One-piece push handle
  (#29): `bomGrams` is null (unsliced source); a build already on the H2D or X/P/A layout
  that switches to one-piece shows the part under "Other" until the layout is re-applied
  or plates are arranged; `KitCredit` shows the jeepxj line everywhere (no build context;
  could be limited to one-piece builds via a prop) [app-shell].
- **E2E** [plates-3mf, e2e-playwright]: `printer-arrange.spec.ts:7` once counted 23
  plate diagrams for 24 plate cards in a full local run under load (2026-11-13); passed
  alone and on CI. Watch for a recurrence.
- **Security** (Stage 1 done; `docs/dev/audit-2026-11.md` has the findings and their status).
  Open Lows, none blocking: storage totals are re-measured from disk on every upload
  (`quota.ts` `workspaceUploadBytes`; a cache needs an invalidation call from photo, plate
  and kit writes); the converted GLB after a STEP conversion is only counted at the next
  upload; `templates.owner_org_id` has its ON DELETE CASCADE since r46, so the
  `deleteOwnedTemplates` workaround in `account.ts` can be simplified [app-shell]; chapter delete runs our cleanup just before Better Auth's own delete,
  not in one transaction; activity is pruned to the newest 5000 rows per build; write-rate and slot state is per process (single process
  only).
  Accepted on self-hosted installs: unverified emails, so an `ADMIN_EMAILS` address is
  admin for whoever registers it first.
- **Screenshots never taken**: multi-run log-plate flow; palette locks
  (`data/shots-palette-locks/` spec, on the cloud machine).

## Decisions (do not revisit without the maintainer)

- **Never re-orient parts in 3D.** Flat rotations about Z only; show "rotated N°" on the
  part, never as a warning.
- Arranger: max edge/keep-out clearance; 1 mm default edge margin; 8 mm between parts;
  rigid source layouts only when per-piece packing would split a part.
- MakeGood files are CC0: kit pack (release asset + Docker image), never in git, always
  credited; the maker guide is linked, not bundled. Exception (2026-11-13): the one-piece
  push handle by jeepxj (CC BY-NC, MakerWorld 3409242, shared in MakeGood's official
  files) is bundled from pack 1.0.2 with credit (`kitpacks/licenses.json`, pack
  `CREDITS.md`, README, THIRD_PARTY, About/Help/Terms, `KitCredit`). The one-piece option
  keeps the TPU grip for now; `include` (multi-part) stays the default.
- One place per task: kit files live in the wizard's template step and Files → print
  settings; the hardware model is not user-uploadable.
- Chapters are optional (personal "My builds" workspace); printers work in personal
  workspaces.
- Palettes/generator exclude matte, silk, transparent, glow, marble, wood, glitter, rock,
  multi-color, CF/GF and non-95A TPU. Manual picks are unrestricted. No ready-made palette
  has near-black tires. The picker's Type select defaults to that set, labelled "95A" (TPU)
  / "PETG", and filters to one subtype on request (2026-11-13, #30).
- Spoolman stays optional.
- Design tab: Colors | Palettes | Parts. Slots always show the role ("Primary PETG", …)
  with the filament as subtitle; picker title is the role. "Save as design" is for sharing
  (edits autosave); undo stays palette-only; the generator is collapsed by default.
- Existing builds keep their own role names (no migration for the TPU rename).
- Filament catalog: PETG/PCTG/TPU only from vendor supplements, no PLA. Schoolhouse Spools
  stays (approx. hexes, marked "Approx. color") and is a popular brand. Space Coast 3D
  (PETG 7, TPU 95A 4; hexes estimated from photos) and Dancyn 3D Prints (PETG 24, store
  hexes; no TPU sold) were added 2026-11-22 as official MakeGood suppliers and follow
  Schoolhouse Spools in `POPULAR_BRANDS`. Left out: Space Coast's TPU Aero Foam (60–90A)
  and the Ziro PLA Dancyn resells. The catalog was merged without a SpoolmanDB refresh
  (snapshot 2026-11-16; a refresh would rename many unrelated colors, a separate decision).
  Space Coast's TPU 95A Crystal Clear (`#968b7a`), PETG Gloss Hot Pink and TPU Bubblegum
  Pink each have one dim photo; correct them in `scripts/vendor-hex-overrides.json` if a
  maker reports the swatch is off.
- Color picker (maintainer, 2026-11-22, #100): the picker follows the hosted edition's
  compact layout in this edition's colors. Fixed-height detail row (`3.6rem` phone, `3rem`
  desktop) with the notes on one clipped line and the full text in `title`; "Other brands"
  is an overlay in an always-reserved row; brand chips are one sideways-scrolling row with
  edge fades; sticky header with the sheet as the only scroll container on desktop.
  Invariant, asserted by `swatch-picker.spec.ts` at 1440 and 390 px: hovering or focusing
  a swatch never changes the height of anything above the grid. #98's behaviour is kept;
  on phones `.sheet` keeps `overflow-anchor: auto`, because with `none` the refusal banner
  shifts the grid under a finger. The hosted picker lacks #98's refusal handling.
- Action links are buttons or clickable badges; plain text links only inside sentences.
- Printers are read-only. Sole exception: Elegoo SDCP Cmd 386 `{"Enable":1}` to turn the
  camera on when someone views it. Never move, heat, pause, stop or start a print.
- "Ready to print" section and bulk logging stay removed (too much space).
- The maintainer installs on Unraid themselves. **README is Docker-first** (intro,
  screenshots, 5-minute quick start) with Unraid, reverse proxies (NPM, Caddy, Traefik),
  SSO, backups and printers as separate guides (2026-11-10; replaces "README must be a
  complete Unraid + NPM + Authentik guide"). Domain details stay with the maintainer.
  MakerWorld page for credit:
  https://makerworld.com/en/models/2066081-3d-toddler-mobility-trainer
- **Two modes**, `TMT_MODE=selfhost|public` (default `selfhost`). The public instance runs
  with no auth layer in front and is **SSO-only with Google and GitHub** (no passwords).
  Self-hosted offers SSO (OIDC) **or** email/password, plus a sign-up switch
  (`SIGNUP=open|invite|closed`). **No email verification and no SMTP anywhere**
  (2026-11-10). Consequence accepted for self-hosted: emails are unverified, so there
  invitations and `ADMIN_EMAILS` trust whoever registers that address; the sign-up switch
  is the control.
- **Printers on the public instance: off for now, bridge later** (a companion container
  makers run at home that pushes read-only status). Self-hosted installs keep server-side
  connections, limited to private address ranges (2026-11-10).
- The prototype import and the 3D re-orientation code are **removed** (decided 2026-11-10,
  done 2026-11-11). The activity sentence for old import rows is kept on purpose.
- Don't re-run the full ~6 min e2e suite before every deploy when agents ran their specs.
- **Site admins** (2026-11-11): `ADMIN_EMAILS` (authoritative), plus admins granted in the
  app (`site_admin` table), plus on self-hosted installs the first account while neither
  exists. The last site admin cannot delete their account or be revoked; they hand over
  first on `/account`. The only account on a server cannot be deleted.
- **Public-instance limits** (2026-11-11): defaults in `config.ts` `quotas()` (README env
  table); self-hosted installs are unlimited unless set. Print-geometry import is
  site-admin only on a public instance. `MAX_3MF_MB` defaults to 256 there.
- Account deletion removes the personal workspace and the user's drafts in chapters;
  chapter builds they created pass to another owner (2026-11-11).
- **Shared styles** (2026-11-11): one segmented control (`ds-seg`), badge (`ds-badge`),
  modal/sheet (`ds-modal`, always a native `<dialog>` opened with `showModal()`) and card
  (`.card` = `ds-card`) for the whole app. The maintainer approved the wave 3 look
  (`ds-seg` accent underline, one accent colour for the selected status/Result option,
  small camera dialog title). While a dialog is open a toast shows above it but
  cannot be clicked (Undo waits until the dialog closes): accepted as is.
- **Docs layout** (2026-11-11, maintainer left the call to the orchestrator): process notes
  live in `docs/dev/` (STATUS, CHANGELOG = deploy history, dev-environments, the audit,
  archive); `docs/architecture.md` and `docs/guides/` are the public contributor and
  operator docs; `CLAUDE.md` and `.claude/agents/` stay where Claude Code reads them.
- Public addresses confirmed (2026-11-11): `github.com/ayostepht/TMT-Build-Tracker` and the
  `ghcr.io/ayostepht/...` image. `SECURITY.md` read and acknowledged by the maintainer.
- **Dialogs** (2026-11-11): a destructive confirmation opens with focus on Cancel
  (`ask(msg, { danger: true })`, or `danger` plus `data-cancel` on `Dialog`); new ones must
  be flagged. Root `CHANGELOG.md` is the public release log: a user-visible change adds a
  line under Unreleased; `docs/dev/CHANGELOG.md` stays the internal deploy history.
- `--field-line` is the border token for form fields (3:1); `--line` is for cards and
  dividers only (2026-11-11).
- **Auth data** (2026-11-11): provider access and refresh tokens are not stored (account
  hooks null them; generic OIDC keeps its ID token for sign-out at the provider); sessions
  store no IP address (`disableIpTracking` is not used: it would switch off the rate
  limiter). `/privacy` states both: any change to what is stored must update it.
- Decided 2026-11-11: no theme toggle (device setting); TypeScript 7 deferred until after
  1.0 (Dependabot ignores the major); a printer on an OctoEverywhere link keeps no LAN
  fallback; the four converting/replacing confirmations stay confirm-first; kit pack 1.0.0
  asset stays until 1.0 is tagged; the maintainer's real build is not re-arranged for a
  visual check; buttons are 44 px on every touch device; field borders use `--field-line`
  app-wide.
- Git history is kept as is when the repo goes public (private-range LAN addresses in old
  commits are accepted; no rewrite). Branch protection (no force push, no deletion,
  required `test` + `e2e`) is set the moment the repo is public: GitHub refuses it on a
  free private repo (2026-11-11).

## Next steps (in order)

Stages from `docs/dev/audit-2026-11.md` Part 2 (items, owners and exit checks are there).
Stage 0 and **Stage 1 (safe to expose) are done**: modes, SSO-only public sign-in, sign-up
switch, outbound guard, trusted-proxy rate limits, boot validation, security headers and
CSP, body caps, quotas and write limits, streaming-only uploads with zip caps, account
deletion/export, site admin hand-over, CLI password reset (`docs/password-reset.md`).
**Stage 3 (PWA) is done** apart from real-phone checks (see Waiting on the maintainer).
**Stage 2 (daily loop and phone shell) is done**, exit checks measured: start a plate in
1 tap and finish-and-log in 2 from landing; 93% of a 390 × 844 Print screen is content.
Mac: keep Node 22 first on PATH (Homebrew's Node 25 breaks
the build), call `/opt/homebrew/bin/flock` by absolute path, give each parallel e2e run
its own `E2E_PORT`; the local `docker build` needs kit-pack download credentials. CI's e2e
job failed twice on 2026-11-11 installing the browser (runner could not reach Ubuntu's
package server): re-run before reading it as a code failure.

**Stage 4 (cleanup and design system) is done** and deployed (r44): removals, every screen
on `ds-seg`/`ds-badge`/`ds-modal`/`ds-card` with native dialogs, the old globals deleted,
`three`/`pdfjs-dist` as devDependencies (image 531 → 408 MB). Kept on purpose: the two
`slugify` copies (`teams.ts`: 40 chars, fallback `chapter`; `templates/fork.ts`: 30, `kit`).
Waiting on the maintainer: squash migrations (needs a journal reset on the test copy; would
also fix `templates.owner_org_id` lacking ON DELETE CASCADE); theme toggle; TypeScript 7
(Dependabot PR #11 fails check: a deliberate upgrade).

1. **Stage 5, docs and 1.0** (started). Done: Docker-first README (95 lines) with ten
   guides in `docs/guides/`, `CONTRIBUTING.md`, `SECURITY.md`, `.nvmrc`; in-app `/help` and
   `/about` (version from `package.json`, Help link in the account menu), fact-checked
   against the tracking code; `/privacy` and `/terms` (signed-out pages, text follows the
   mode, each privacy statement checked against the code; a change to what the app stores
   or sends must be mirrored there); the build guide link (`MAKEGOOD_GUIDE_URL`, MakeGood's
   PDF on Google Drive; `MAKEGOOD_MODEL_URL` is the MakerWorld page); process docs moved to
   `docs/dev/`; landing navigation (quick row, build buttons on board cards, whole-card
   Builds list). Specs: `help-about`, `legal`, `landing`. Not verified: the Caddy and
   Traefik sections against real proxies; the quick start run by a stranger (the image is
   still private); arm64. Package is `tmt-build-tracker` 0.9.0 with
   `engines` (Node >=22.12; 22 is the tested version, 25 fails the build); `src/lib/version.ts` feeds About and `/api/health`
   (`{ ok, version }`); the 1.0.0 bump comes with the tag. Left: README screenshots (phone
   Now card, plate arranger, 3D designer, printer card), `v1.0.0` (rename `[Unreleased]` in the root `CHANGELOG.md` to
   `[1.0.0] - date`, drop its pre-release wording, check it matches `package.json`), e2e gating the image, an e2e run with a
   kit pack installed, Unraid template (+ Community Apps), repo public.
2. **Stage 6, printer breadth**: https/wss for Moonraker and OctoPrint, hardware checks,
   plate numbers in export names, the bridge, inbound webhooks (incl. OctoEverywhere),
   Prusa Link and Duet adapters; printer supervisor live test.
3. **Stage 7, public launch**: `TMT_MODE=public`, backups of database and uploads, uptime
   check, soft launch.
