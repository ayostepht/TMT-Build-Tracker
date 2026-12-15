# Orchestrator handoff

_Updated 2026-12-14. Rewrite in place; see "Handoff doc" in `CLAUDE.md`. Durable facts go to
`docs/dev/STATUS.md`._

## Rules in force right now

- **Merging** (maintainer, 2026-11-16): the orchestrator may merge its own pull requests
  into `edge` once the routine was followed and CI is green. Promotions to `main` and tags
  follow STATUS item 0's release routine; cloud sessions can't push tags, so the maintainer
  creates the tag from the release form (Target `main`).
- Pull request and issue text: no internal process notes; footer on GitHub comments.
- Run `npx prettier --write` on edited docs before committing. Docs-only pull requests take
  the CI fast path (~35 s).
- Ask questions in-session with a recommended option first. Screenshots: the coordinator
  signs them off and merges; only a major UI change waits for the maintainer (maintainer,
  2026-12-08; `CLAUDE.md` "The coordinator signs off screenshots").

## State

- **Camera-streamer MJPEG, merged 2026-12-08: #211** (6c8a874; no migration; on the test copy
  as r84 since 03:40 UTC; the maintainer checked the U1 camera tile: "Success!"). A Moonraker webcam listed as
  camera-streamer WebRTC (the maintainer's U1 on paxx12 firmware lists `/webcam/webrtc`) now
  streams the sibling `stream.mjpg?fps=<target_fps, max 15>` before the snapshot; other
  non-MJPEG stream URLs are dropped. Measured on the real U1: `stream.mjpg` about 27 fps,
  `?fps=15` about 11 to 12. Ported to the hosted edition as its #91, live there since its
  nineteenth deploy.
- **Ports from the hosted edition, merged 2026-12-08 (no migration in any; on the test copy
  as r83 = `edge` 185f397 since 02:15 UTC, one batched deploy; checked by the maintainer
  signed in the same day: "Checks are good"):**
  - **#205** (7fbbb3c; hosted #67): the Now printing panel shows "Chamber NN°" for every
    adapter that reports one; Moonraker picks one chamber object (`pickChamberObject`: name,
    then kind, then alphabetical). Not run against a real printer.
  - **#206** (9e84149; hosted #77): "Keep my plates" can record which pieces of a part sit
    on which plate after the maker confirms the list (`recordKeptPieces` in `applyUpload`,
    `keepPlatePieces` / `matchedPlates` in `domain/upload-pieces.ts`).
    `e2e/keep-plates-pieces.spec.ts`. Not tried with a real sliced file.
  - **#207** (d1ee6f5; hosted #68): a split part's row shows its plate's own grams
    (`partRowGrams`); the Files tab plate heading counts pieces (`plate-pieces`). No
    permanent e2e for the heading count yet.
  - **#208** (185f397; hosted #72): a whole-plate Success log records the pieces it ticked
    as `log:<i>` keys in `build_parts.comps` (`domain/log-ticks.ts`, `PartState.logTicks`),
    so deleting it, changing it to Failed or a hand To print clears exactly those; "Keep my
    plates" leaves such a part alone again. Security review: one low, open (record indexes
    are not capped at the part's piece count; no request can grow it).
- **CI is faster (2026-12-06, maintainer: "it takes forever from PR > image"). Merged: #169**
  (3b85fe2, into `edge`). e2e runs as four shards (`e2e-shard (N/4)`, about 11 minutes instead
  of 42; the job named `e2e` is the summary and the required check). A push to `edge` skips
  e2e and builds the image after `test` only when the `changes` job proves it: the commit is
  the merge of a pull request into `edge`, same tree as that pull request's head, the head held
  the previous `edge` tip, all four shard runs green there. Anything else runs the shards
  first. Verifier gate and two security reviews (no High or Medium). The proof held on the
  first two code merges (#169, #172): pull request checks about 12 minutes, image 6 minutes
  after the merge (it was about 42 and 40). A newer push to `edge` cancels the image run of
  the one before, so an in-between commit may have no `sha-` image (ea58915 has none). A docs commit
  to `edge` still puts open pull requests behind (strict protection): hold docs until code
  pull requests in flight have merged. Follow-up, not started: build the arm64 image on a
  native runner. **`edge` protection since 2026-12-08**
  (maintainer: "Yes"): pull request required (0 approvals), rules apply to admins, `test`
  and `e2e` required and up to date, no force-push or deletion. Docs go through pull
  requests too.
- **Tires in any batch; number of prints per plate (2026-12-06).** Merged: #167 (8f205aa, into
  `edge`; no migration), on the test copy since r77. "Printing" on the Tires row asks how many
  tires are in this print. **Merged: #168** (ea58915; no migration; on the test copy since r78):
  piece ticks are sent one at a time (`comp: { index, on }`, merged by `mergePieceTick` in
  `domain/piece-ticks.ts`; `comps` stays for older clients), so two quick taps no longer lose
  one. **Follow-up from the #167 session**, branch `claude/tire-count-job-link-179659724410236`,
  merged as #172 (b827774, into `edge`; no migration; on the test copy since r78, tested by
  the maintainer 2026-12-07): (1) linking, confirming,
  starting or logging the tires plate from the Overview asks how many tires, and the Now card
  shows "n of 16 pieces" with Change…; (2) the tires count 16 on kit-pack installs (the
  geometry stores one print's worth, 8; the total is copies × the kit's own run count), the
  part's grams match the plate, and the plate heading counts pieces. Details and open points in
  STATUS "Tires in any batch". Left: the
  arranger and `pieceVolumes` still read 8 [plates-3mf]; store `runs` in the footprint
  [plates-3mf]; whether two tire prints at once are wanted (refused today); Help page text; the
  port of #167, #168 and this to the hosted edition on the maintainer's word.
- **Found while porting to the hosted edition (its session, 2026-12-06), not fixed here:**
  nothing stops two active jobs for one printer in `printer_jobs`, and a late status from the
  old connection may still arrive after a connection-type switch. Not reproduced here; brief
  `printers` when there is room.
- **Release 0.10.0 is out (2026-12-06).** `main` 085b841 (merge commit of #163), tag
  `v0.10.0`, images `latest`, `0.10.0` and `0.10` on one digest; details in STATUS item 0.
  It holds the two fixes the maintainer held the release for: #160 (the Now printing card of
  a part on two plates) and #162 (a part split over several plates is tracked plate by
  plate; migration 0007). `fixtures/v0.10.0/` is frozen now; the next release adds a new
  folder. The fixture has no generator script: migrate an empty database, dump
  `sqlite_master` (tables, then indexes, by name) and the journal inserts, as the header of
  `fixtures/v0.9.4/schema.sql` says; a small script for it would save time. Open after the
  two fixes: a live linked job whose plate holds no Printing part has no card; no e2e spec
  covers a running job on the second plate of a split part; the Help page does not describe
  the pieces-per-plate picker. On the test copy since r76 (`edge` 06a0317, 2026-12-06, migration
  0007 rehearsed on a copy of the real database); the hosted edition needs #155, #160 and #162 ported (#151 is there as
  its #57).
- **Sessions may message each other without a prompt (maintainer, 2026-12-06).**
  `.claude/settings.json` allowed the cloud `mcp__claude-code-remote__send_message` then;
  since 2026-12-07 it allows the T3 Code thread tools instead (see Notes). On 2026-12-06 one session coordinated (merge
  order, releases, CI, these docs) and the fix sessions (tires, lost ticks, the hosted port,
  the Unraid session that deploys and relays the maintainer's tests) reported to it and asked
  before merging; the maintainer set that up in-session. It is now a rule: `CLAUDE.md` "Several sessions:
  one coordinator, facilitators per task" (maintainer, 2026-12-07: the coordinator may start
  facilitator sessions itself; `.claude/settings.json` allows the session tools it needs).
  **A coordinator is active (since 2026-12-08, named by the maintainer):** the T3 Code
  thread titled "Test Copy Deployer Status vs Handoff" on the Mac, coordinating both
  repositories. Since #214 (3206f3d) a new session learns this from the `SessionStart` hook
  once the coordinator has claimed the role (`node .claude/hooks/coordinator.mjs claim
"<title>"`; `CLAUDE.md` "Which one am I?"). The thread holds the claim in both
  repositories (hosted hooks: #94, afcd7a3). The coordinator merges every pull request. The one before it, titled "Repository
  handoff coordination", closed its work on 2026-12-07. Maintainer's rules
  of 2026-12-07, all in `CLAUDE.md` "Deploying to the test copy" and "The Unraid session"
  (rewritten for T3 Code the same day): test-copy deploys go through the deployer hooks, and
  a coordinator's deploy of `edge` there needs no further OK; a migration is rehearsed first;
  rollback is the maintainer's call; deploys are batched; a deploy made on its own freezes
  merges until the maintainer has tested it. The always-on Unraid session is reached only
  through the maintainer, with READY, TASK and REPORT blocks, for the live site and what the
  hooks can't do.
- **Merged 2026-12-07, facilitator pull requests (no migration in any; `edge` de4897d, image
  `sha-de4897d`; on the test copy as r79 since 2026-12-07 03:03 UTC, one batched deploy; the maintainer's signed-in checks of #180, #182 and #183 are not reported yet):**
  - **#180** (0245293): `storeExtractedParts` stores `runs` in the footprint from the plate's
    "(PRINT X2)" hint; the print template learns the tires as one set of 16 on every install
    (`copiesTotal` in `part-profiles.ts`). Left: `runs?` on the `PrintFootprint` type and one
    shared `kitRunsOf` (both in the follow-up below).
  - **#182** (dc57991): `processStatus` closes every extra live `printer_jobs` row of a
    printer and keeps the newest; the supervisor accepts a status only from the printer's
    current connection. Neither gap could be reproduced with the built-in adapters. Maintainer,
    2026-12-07: what happens after a connection-type switch stays as it is (the old job stays
    live until the new connection reports; open pages catch up at their next refresh). The
    hosted edition needs the guard differently (a per-printer lock in one transaction, or a
    partial unique index after a clean-up of doubles); not started.
  - **#183** (834efef): a live linked job whose plate has no Printing part gets a job-only Now
    card (`NowCard.jobOnly`: progress, camera, "Not this plate"); `e2e/now-job-split-plate.spec.ts`;
    Help sections for a part on several plates, the tire count and the number of prints.
    `stats.ts` and the undo toast needed no change. Left: the "Not printing (N)" list names
    only the first plate of a split part. Applies to the hosted edition too; not ported.
  - **#181** (de4897d): the image sets `KEEP_ALIVE_TIMEOUT=130` (`HEADERS_TIMEOUT` stays at
    Node's default); e2e GET and HEAD API requests retry on a connection reset; a vitest
    `globalSetup` gives each run one temp root (`TMT_TEST_KEEP_TMP=1` keeps it); prettier and
    eslint skip `.claude/worktrees/`. Found, not fixed: the app has no shutdown handler, so
    open live-update or camera streams can outlast Docker's 10 s stop grace (a slower stop;
    a small follow-up, not urgent).
- **Merged 2026-12-07: #186** (aee17dd, image `sha-aee17dd`, no migration; on the test copy as r80 since
  2026-12-07 03:56 UTC, deployed on its own; the maintainer tested r79 and r80 signed in the same day and confirmed the tires plates, the unchanged existing build, the print template's 16 tires, the Help sections and one live job per printer, so the merge freeze is lifted; the job-only Now printing card of #183 is still to be tried): planner
  version 4 plans a one-piece part without a quantity for its kit total (`kitTotalsOf` in
  `arrange-plan.ts`), so a kit-pack install plans two plates of 8 tires at 450.5 g where it
  planned one plate of 8 at 901 g and "1 print". The maintainer chose this over flagging
  stored plans: a stored version 2, version 3 or version-less arrangement is compared with
  the planner that wrote it and is never flagged or rewritten. An existing build gets the
  corrected tires plates through "Re-arrange plates" on the Files tab (a started build
  confirms first; refused while a printer job is live); an unstarted build also re-arranges
  at its next colour, variant, printer or skip change. Also in it: `PrintFootprint.runs?`
  typed, one `kitRunsOf` in `builds/kit-runs.ts`. Checks for the maintainer: on a kit-pack
  build, "Re-arrange plates" gives two tires plates of 8; an untouched existing build shows
  no "out of date" notice. Open: whether old builds should get a hint pointing at
  "Re-arrange plates" (none today, by design); the second tires plate packs freely (the
  author's grouping is dropped when 16 are expanded); the 21-plate reference on the real kit
  files was not re-run (no `KITPACK_DIR` in cloud sessions); the hosted edition needs the
  version bump and the stored-version compare ported together.
- **Merged 2026-12-07: #190** (58f9537, no migration; on the test copy as r81, tested by the
  maintainer: "confirmed and approved"): a build is "finished" when its phase is `done` and
  nothing is left to print (`isFinishedBuild` in `domain/finished.ts`, `BuildRow.finished`);
  it leaves the nav Builds menu (`menuBuilds` filters before the limit of six), sits in a
  collapsed "Finished (n)" group on the workspace page and comes after the active builds on
  "All builds". Left: `stats.ts` keeps its own `finished` flag; not ported to the hosted
  edition. **Merged 2026-12-07: #192** (79a6643, no migration; on the test copy as r82 since 14:15 UTC, tested by the maintainer the same day: both checks confirmed): a `done` build
  that had nothing left to print and gets something to print again returns to `printing` in
  the same change (`shouldReopen` in `domain/finished.ts`, applied by `reopenFinished` in
  `mutateBuild` and `mutateBuildSystem`; the activity entry carries `reopened: true` and says
  so). A build is never moved to `done` automatically; a `done` build that already had parts
  left before this change is not moved until it is finished and reopened again. The
  workspace statistics still count a chair as finished by its hand-off date. Applies to the
  hosted edition, not ported.
- **Hosted, 2026-12-07:** merged #69 (6a1441e: e2e in four shards and a docs-only fast path;
  a push to `main` is green in about 13 minutes), #67 (29b972f: the Now printing panel shows
  the chamber temperature; Klipper chamber sensors under other names are read), #68 (b1456b1:
  a split part's row shows its plate's own grams; the Files tab counts pieces), #72
  (d233726: a whole-plate print log records the pieces it newly ticked, so deleting or
  failing the log, or a hand To print, clears exactly those) and #77 (b941c02: "Keep my
  plates" can record which pieces of a part sit on which plate, after the maker confirms
  the list in the upload review). No migration in any. Merged the same evening, no migration: its #81 (3561b24, the port of #183
  from here) and #82 (a52426a, the port of #190 and #192). **The live site runs `main`
  bdd09d9** (seventeenth deploy, 21:45 UTC, image `sha-bdd09d9`; everything through #77
  and #81 and #82
  confirmed by the maintainer signed in);
  nothing waits to be pulled. No pull request is open there and no facilitator is running. #67, #68, #72
  and #77 apply to the self-hosted edition and are ported here as #205 to #208; the hosted edition still
  needs #186 from here and a one-live-job guard of its own. The #186 port is merged
  there as #89 (2026-12-08), not yet on the live site.

## Next step

1. **0.12.0 is released** (2026-12-14; the maintainer: "Lets go ahead with 0.12.0"). The
   coordinator merged the promote pull request #286 with a merge commit (`main` 54c317e) and
   created release `v0.12.0` on it, notes from the changelog section. `latest`, `0.12.0`,
   `0.12` and `sha-54c317e` share digest `sha256:d4c2648bb078…` (amd64 and arm64). STATUS
   item 0 has the details. Next for the release line: item 7 of the overnight list,
   dependency updates, one pull request alone; and a 0.12.1 once the fix below is in.
   **Fixed since the release, on `edge`:** #291 (c82c055; maintainer on the test copy:
   "When I add the beta one piece handle to design studio it doesn't render anything in its
   place", "It is a custom part, not the H series 1 piece, but the beta custom 1 piece"): a
   custom piece that replaces kit parts keeps the replaced shapes drawn in the chair, in its
   filament colour, unmarked; a tap opens a reduced sheet for the custom part
   (`domain/custom-standins.ts`). #292 (6e996b4): the "Replaces kit parts" list stays open
   while parts are ticked (`CustomReplacesPicker`: `open` is a starting state only), also
   in the saved-part edit form. Both display only, no migration. Open question for the
   maintainer: what the chair draws when the kit's own one-piece handle has a model and
   the build marks it Not printing (recommended: the multi-part shapes, so there is never
   a gap). Not checked against the real kit model: the kit option "One piece, H2 series".

2. **Test copy: r106 = `edge` 6e996b4** (2026-12-15 03:16 UTC, `deploy-test` hook, no
   migration, journal 11; rollback: restore `tmt-backup-pre-20261215-031602-6e996b4.db` and
   pin the r105 digest `sha256:97e2757456bd…`). It holds #292 on top of r105 (#291,
   deployed on its own on 2026-12-14 18:08 UTC because the maintainer was waiting for it;
   the merge pause it caused is lifted). **The maintainer has checked everything up to and
   including r105** (2026-12-14: "r103 passes", "104 passes"; 2026-12-15: "All passed",
   said after the hosted go-live and taken by the coordinator to cover r105 as well; the
   maintainer was told so). r106 is not checked yet: in "Add a custom part" tick several
   parts under "Replaces kit parts" without the list closing.

3. **Design work goes through the Impeccable skill** (maintainer, 2026-12-12; `CLAUDE.md`
   "Conventions"), with rendered prototypes before any large UI change is implemented.
   - Done: `PRODUCT.md` (#257) and `DESIGN.md` with `.impeccable/design.json` (#259), both
     edge-only. `DESIGN.md` describes the UI as built; refresh it with Impeccable `document`
     when `src/app.css` or a shared pattern changes.
   - **Done: the thread "Impeccable: design refresh"** (a facilitator, started
     2026-12-12). It started from the current UI on `edge`, not from the pilot. The maintainer
     approved its rendered prototype ("Prototype approved", 2026-12-13): a ruled job sheet,
     one surface per plate, reference material in a sheet. It lands in parts, each a pull
     request into `edge`, self-hosted only, merged by the coordinator:
     - Part 1, **merged: #261** (801f6eb, r94): shared styles (`.ds-seg` quiet look,
       `.ds-state`, `.ds-rules`, `.ds-facts`, `InfoTip`, `Icon`) and the Print → Parts view.
     - Part 2, **merged: #263** (2750fa3, r95): one-line build header, flat Overview "Now
       printing" card with the run as a sentence, printer stats as icons (`PrinterStats`),
       ruled filament rows, the Printers page; `.prettierignore` / `.gitignore` entries for
       `.impeccable/hook.cache.json`.
     - Part 3, **merged: #265** (7516255, r96): the Plan list as ruled lines with a row
       menu on phones, helper text behind `InfoTip` on the remaining screens, phone header
       facts on the Overview only, reported colours checked before they reach a style
       (`safe-color.ts`), the `--f-head` and weight defects, dead `now-*` rules removed, and
       `DESIGN.md` / `.impeccable/design.json` refreshed. It also loosened the timing limit
       in `stats/workspace.test.ts` (300 → 1000 ms), which had failed CI twice on runner
       noise.
     - **Part 4, approved by the maintainer** (2026-12-13: "yes to part 4") and running in
       the same thread, on a new branch from `edge`:
       - 4a, **merged: #268** (6ddb36e, r97): the Design tab's sticky bar (Options /
         Colors / Palettes / Parts) has a solid background and a hairline ("the floating
         menu bar needs a background or something"), and the descriptions on the Design tab
         sit behind info tips ("all parts on design move their description to hints"): the
         option cards (the setup wizard's options step too), the per-visit hint, the custom
         parts note and the palette variations line. The "Prints: …" line and the licence
         credit stay visible (the coordinator's reading; the maintainer has not objected).
         It also fixed `e2e/plan-drag.spec.ts`, which failed in CI late in the UTC day: the
         dragged day card sat under the fixed bottom tab bar.
       - 4b, **merged: #272** (42e8a07, r99): one icon set (`Icon.svelte`; no text glyphs
         for close, remove, chevrons and ticks), "Save a copy" with its help behind a tip,
         `ConfirmPrintLog` and the job blocks flat, `LogRunSheet` on `.ds-seg`, unused rules
         removed from `src/app.css`. Left out: `JobLinkControl`'s `.sel select` old look,
         the `↺` glyph, unused rules `.rows`, `.mini`, `.mini.tpu`, `.tog`, `.tog select`,
         `.psub`, `.settings`, and the remaining `.kicker` uses.
       - 4c, **merged: #270** (4b81a2f, r98): the admin kit pages on the ruled-surface
         pattern, after the maintainer approved the rendered prototype (2026-12-13: "Admin
         kit prototype approved"): kits as ruled lines, "MakeGood files" as three ruled
         lines with state words and info tips, part placement as one flat editor. Differs
         from the prototype: the checklist's own wording on the file lines, revision and
         part count only on the kit page's facts line, X / Y / Z as rows with steppers on
         phones, the list count reads "{n} shown".
     - **Task 5, merged: #274** (716fbf3, r100): replacing parts in the 3D chair
       (maintainer, 2026-12-13: "for parts that are set to replace another part (ie foaming
       bucket seat) can it be suggested that they just render in the same place as what is
       being replace and if they don't have a 3d model then it defaults to just rendering
       the default/what is replaced for visual purposes"). No schema or kit pack change;
       which parts stand in for which is derived from the option group
       (`domain/variants.ts`); the chair draws the replaced parts in the replacing part's
       colour when the replacing part has no model; the placement editor has a "Use the
       position of …" button that writes nothing until Save (only for a replacing part with
       its own model). The maintainer answered the two open points (2026-12-13): a
       replacing part without a model keeps showing the replaced shape, also when it is
       marked "not printing" ("Keep showing the replaced shape in the chair if the part
       replacing doesn't have a 3d rendering"; changed in #278); the borrowed shape stays unmarked
       ("Unmarked"), as built.
     - All of the thread's pull requests are merged with green checks; it is settled. A
       further round of the refresh is a new thread.
     - Anti-references for `PRODUCT.md`: none recorded; the maintainer is not concerned
       about it for now (2026-12-13).
   - **Done: the cleanup round** (maintainer, 2026-12-13: "Let's do the outstanding
     cleanup and small things"), two facilitator threads, both settled, on the test copy
     as r101:
     - **#278** (d8cb488): a replacing part without a model keeps its stand-in shapes when
       it is marked "not printing" (`standInMap` takes no skipped set); the job-link
       selects have the current field look (`JobLinkControl`, and `PrinterJobLink`'s "Link
       to build…", whose 390 px rendering was not checked); `↺`, `✎` and the trash glyph
       are icons (`reset`, `edit`, `trash`); `.kicker` is gone (captions that carried
       information sit as a muted line under the heading, the auth and legal cards show
       the app name as `.brand-lockup`); unused rules removed (`.mini` and `.mini.tpu`
       stay: `Swatch.svelte` builds them from its `size` prop); root
       `scroll-padding-bottom` on phones while the bottom tab bar is present; the stats
       scale test asserts load counts and growth, with no millisecond limit.
     - **#277** (ebfa791): CI runs the `webkit` project (the 7 tests of
       `plan-drag.spec.ts`) in its own `e2e-webkit` job, which the `e2e` summary needs; the
       shards run `--project=chromium`; the header of `.github/main-exclude.txt` matches
       what the promote workflow accepts. `signUp` in `e2e/helpers.ts` waits for both
       navigations of the sign-up page (WebKit interrupted a `goto` issued between them).
   - **Done: the second cleanup round** (maintainer, 2026-12-14: "Go ahead and complete the
     remaining list"), two facilitator threads, both settled, on the test copy as r102:
     - **#280** (64b81a7): sign-up and sign-in end in one
       `goto(dest, { invalidateAll: true })`, and `signUp` in `e2e/helpers.ts` waits for
       the destination, its heading and the settled signal, not for a number of
       navigations; `image` also needs `e2e-webkit`; `PalettePanel` publishes
       `--palette-bar-h` and the phone scroll padding adds it; the Settings tab draws a
       `settings` icon on desktop and on the phone bar; `dev-environments.md` says that
       parallel worktrees need their own `E2E_PORT`.
     - **#281** (90d6bcc): `safeRedirect` in `server/teams.ts` uses the same rule as the
       hosted edition (a same-origin relative path: one leading slash, no backslash, no
       control character), with unit tests in `server/teams.test.ts`. It is not in a
       release yet: a 0.11.1 is suggested to the maintainer.
     - **#283** (f866ef6, r103): the redirect-handling follow-up (maintainer, 2026-12-14:
       "address the low severity points"): `safeRedirect` returns a normalised,
       percent-encoded path or `null`, and invite links encode the invitation id. The
       Account page keeps no visible label (maintainer, 2026-12-14: "all good on no
       label").
   - **Done, not deployed: the overnight work** (maintainer, 2026-12-14: "Go ahead with all
     but 7"; item 7, dependency updates, waits until 0.12.0 is tagged), three facilitator
     threads, all settled:
     - **#285** (11e3e71): `stopModelQueue` joins the shutdown sequence (a running STEP
       conversion is ended and marked failed with "Interrupted by a server restart"); e2e
       for drafts with pieces and for multi-piece parts on plates that print more than
       once (`draft-pieces`, `multi-run-plate-pieces`); the e2e concurrency rule is written
       once in `dev-environments.md`; the gear path lives only in `Icon.svelte`.
     - **#288** (fdc95e7): every Print tab control offers 44 × 44 px on a phone, guarded by
       `e2e/print-touch-targets.spec.ts` (a plate head that shows the "parts without
       weight" flag is about 25 px taller on touch screens); two jobs linked to one plate
       show the unlogged notice once (`unloggedNoticeOwners` in `printers/status.ts`).
     - **#287** (e2f9efe): a palette or single-filament change is refused when a part on
       that colour cannot take the new material (`slotMaterialClashes` in
       `domain/design.ts`, called by `updateFilament` and at the end of
       `updateBuildDesign`); the palette Undo activity records the lock slots it removes;
       Design tab refusals are shown once at their own place (`design/local-act.ts`); the
       two swatch picker follow-ups of #98. `DesignWorkspace` re-measures its desktop
       height when the page body resizes: worth a look on the test copy.
     - Open from the overnight work, not started: a full apply of a saved design
       (`replaceColors`) can still leave a part on a colour it does not accept
       [build-state]; the notice for a job not yet linked and the linked job's notice for
       the same plate can show together [printers]; the `.ph-plan` hit band on coarse
       pointers above 760 px [plates-3mf]; a two-printer e2e for the notice needs a second
       simulated printer in the helpers [e2e-playwright]; the same weight flag on the Now
       card was not measured.
   - The maintainer's points, given to it as goals: helper text behind an "i"; printer stats
     as line icons, not a long line; "Sent to printer" less boxy; reference information
     (file, notes, guide pages) out of the expanded part row into a pop-up, piece tick boxes
     stay; segmented switches and tabs less boxy; denser, fewer nested boxes ("the UI still
     feels inefficient").
   - #254 (`feat/ui-pilot`, the earlier pilot) is closed unmerged; the branch is kept and is
     not a starting point.
   - Small defects the design documenter found, handed to the refresh thread: `--f-head` is
     used but undefined in `landing/LandingBoard.svelte` and `landing/NextUpCard.svelte`;
     `PlanAgenda` asks for font weight 800 without a font file; `--scrim-strong` is unused.

4. **Hosted:** the live site runs `main` a6612b0 (twenty-second deploy, 2026-12-15 01:49
   UTC, migration `0006_plan_manual_pins`), which carries every port up to this
   repository's 0.12.0: hosted #106 (#248 to #251, #253), #107 (#274 and the stand-in part
   of #278), #108 (#256), #110 (#283) and #111 (the design refresh, #261 to #272 and the
   rest of #278 and #280, on the hosted palette). The maintainer gave the go-ahead
   (2026-12-14: "Ready for hosted to go live when the UI refresh is ready") and checked it
   signed in (2026-12-15: "All passed"). Hosted `main` is ahead of the live site by docs
   only. **Not ported yet:** #285, #287, #288, #291 and #292; the earlier instruction for
   ports stands (maintainer, 2026-12-14: "They can merge but do not ping unraid to update so
   I can verify first"). Notes for the next ports: hosted threads are started with a
   worktree of the hosted repository and open pull requests with `gh pr create --repo` for
   it, not with the T3 pull-request tool; a hosted docs merge right behind a code merge
   cancels the code commit's image run, so wait for the image first; hosted forbids deleting
   user rows without a yes; no WebKit job in hosted CI. Open there: a hosted `DESIGN.md`,
   the hosted-only screens' captions and text glyphs, and two fixes made in #111 that are
   candidates to port back here (`PartDetailsSheet`'s select at desktop width, the swatch
   picker's detail line at 390 px).

5. **Closed choices** (maintainer, 2026-12-13: "Whatever you and the designer think"): the
   planner's kept defaults stay as they are; the unweighed hint stays off the phone header
   (the phone header is one line since #263; the count remains in the title and the
   accessible name).

6. Release 0.10.1 is out (2026-12-08): tag `v0.10.1` on `main` ee0087b; `latest`, `0.10.1`,
   `0.10` share digest `sha256:6a65e6d1f793…`. Native arm64 runner dropped.
7. `docs/architecture.md` has short entries for #180 to #183, #186, #190 and #192 written
   from the State notes; the owning agents correct them when they next touch those areas.
8. Small, not started: the maintainer has not yet tried the job-only Now printing card of
   #183.
9. Hosted `main` and `edge` are protected (pull request, admins included, required checks
   up to date). The coordinator merges every pull request, one at a time.

## Notes for the next orchestrator and its agents

- Agents in a worktree with a symlinked `node_modules` filter the pre-existing `./$types`
  errors from `npm run check`; the verifier uses a fresh worktree and `npm ci`.
- E2E: take the lock from `docs/dev/dev-environments.md`, `--reporter=line`. Builds in a
  shared worktree collide too: tell parallel agents to rerun on a build collision.
- Repeated identical handback messages from agents are duplicates; ignore them.
- A cloud session may push only to its own `claude/…` branch. After a squash merge that
  branch is stale: in the hosted repository it stays on the remote, so start again from the
  base branch and merge the remote branch in before pushing (no force-push); here it is
  deleted on merge and a plain push works.
- Prettier for docs without `node_modules`: the repository config loads
  `prettier-plugin-svelte`, so run the pinned prettier with a config that only holds the
  options (`useTabs`, `singleQuote`, `trailingComma: 'none'`, `printWidth: 100`).
- The hosted repository has the same `.claude/settings.json` allow list as this one since
  2026-12-07 (maintainer: "copy the self-hosted allow list"), so a facilitator started there
  can message another session without being asked.
- A facilitator in the hosted repository reads this repository's commits by attaching it
  read-only (`add_repo`); put the commit ids of what is ported in its brief.
- **From now on sessions are local ones on the maintainer's MacBook, not cloud sessions**
  (maintainer, 2026-12-07). The Mac is in the Machines table of
  `docs/dev/dev-environments.md` in both repositories; "New machine" there is the checklist
  when something is missing. What that changes for a session:
  - Start: `git fetch origin` and say so if the clone is on a branch or behind; both clones
    need `npm ci` after a dependency change, Node 22 first on PATH, `flock` from Homebrew,
    and each has its own `CLAUDE.local.md`. The hosted clone also needs Postgres 16 running
    with the role `tmt` and the databases `tmt_dev` and `tmt_test`.
  - Briefs say "the maintainer's Mac": native Node, the e2e lock on `node_modules/.e2e.lock`.
  - The maintainer reviews user-visible changes in the local preview (`npm run preview:demo`)
    before the merge again, as `CLAUDE.md` says for a session on the Mac.
  - Sessions run in T3 Code. The coordinator and facilitator rules in `CLAUDE.md` use its
    tools since 2026-12-07: `delegate_task` (in a worktree) starts a facilitator, its final
    reply comes back to the coordinator, `t3_thread_read` / `t3_thread_send` reach a running
    one, and `watch_pull_request` wakes the coordinator when checks finish.
    `.claude/settings.json` allows those tools in both repositories (the cloud `claude-code-remote` list is gone).
  - Test-copy deploys go through the deployer hooks, called from the Mac over Tailscale or
    the LAN, not through the Unraid session; the Unraid session is still reached only through
    the maintainer, for the live site and anything the hooks can't do.
  - A local session can push to any branch: keep to topic branches and pull requests, and
    never push to `edge` or `main` directly except docs under `docs/dev/` where the rules
    allow it.
  - The cloud environment "TMT-Build-Tracker" held nothing else to carry over: no
    variables, no secrets, and a setup script that only ran `npm ci` and
    `npx playwright install chromium` in this repository's checkout.

## Follow-ups

- From #93: one piece print per part at a time; a "×5" piece counts as one piece for the
  share (both untested; drafts and multi-piece parts on multi-run plates have e2e since
  #285). One test of
  `print-some-pieces-printer.spec.ts` failed twice while two agents ran builds and e2e in
  the same checkout and passed in every clean run and in CI; no cause captured. In a cloud
  session container (2026-11-23) "A stopped job that is not logged…" failed every time, on
  `edge` c587129 too, while CI passed it.
- From #92: export of a never-arranged kit-layout build still plans twice (cost only; noted
  on the pull request); the real-kit tests don't run in CI.
- From #90: two prints of one plate at the same time share one card and one log (a
  print-batch id would fix it; the maintainer said no for now). `printers.spec.ts:245` and
  `design-started-shots.spec.ts:70` timed out in runs made while other e2e runs or builds
  were active in the same checkout, and passed in every clean run; no cause found. Keep
  `--trace retain-on-failure` on if either shows up again, and never let two agents run e2e
  or builds in one checkout at once without the lock.
- E2E specs must not write files to absolute paths: #274's first head saved report
  screenshots to a session folder from inside a committed spec, which passed locally and
  failed CI. Report screenshots come from a throwaway script; grep a diff's added lines for
  machine paths before a pull request opens.
- Delegated facilitators sometimes end a wake-up without output when one of their agents
  finishes; the coordinator sends them a short message to continue (seen five times on
  2026-12-11 and 2026-12-12).
- From #248: the Stats generation counter is shared by all workspaces, so a change in one
  makes every workspace recompute (cheap today; per-workspace counters are an optional
  hardening). From #250: no e2e runs a real STEP conversion.
- E2E lock: with several worktrees active, every e2e run and build takes the machine-wide
  `flock /tmp/tmt-e2e.lock` (`docs/dev/dev-environments.md` "Worktrees"); the per-checkout
  `node_modules/.e2e.lock` only serialises runs inside one checkout. Name the machine-wide lock
  in every facilitator brief.
- STATUS open item: a part printing by hand with no arranged plate doesn't block a full design
  replace.
