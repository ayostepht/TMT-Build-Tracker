# Orchestrator handoff

_Updated 2026-12-07. Rewrite in place; see "Handoff doc" in `CLAUDE.md`. Durable facts go to
`docs/dev/STATUS.md`._

## Rules in force right now

- **Merging** (maintainer, 2026-11-16): the orchestrator may merge its own pull requests
  into `edge` once the routine was followed and CI is green. Promotions to `main` and tags
  follow STATUS item 0's release routine; cloud sessions can't push tags, so the maintainer
  creates the tag from the release form (Target `main`).
- Pull request and issue text: no internal process notes; footer on GitHub comments.
- Run `npx prettier --write` on edited docs before committing. Docs-only pull requests take
  the CI fast path (~35 s).
- Ask questions in-session with a recommended option first; show screenshots before a UI
  pull request.

## State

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
  native runner. For the maintainer to decide (GitHub settings, asked 2026-12-06, no answer
  yet): `edge` protection does not apply to admins and does not require pull requests, so
  nothing forces a review of workflow changes.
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
  `.claude/settings.json` allows `mcp__claude-code-remote__send_message` (and `npm run lint`)
  for sessions started after it reached `edge`. On 2026-12-06 one session coordinated (merge
  order, releases, CI, these docs) and the fix sessions (tires, lost ticks, the hosted port,
  the Unraid session that deploys and relays the maintainer's tests) reported to it and asked
  before merging; the maintainer set that up in-session. It is now a rule: `CLAUDE.md` "Several sessions:
  one coordinator, facilitators per task" (maintainer, 2026-12-07: the coordinator may start
  facilitator sessions itself; `.claude/settings.json` allows the session tools it needs).
  **A coordinator is active (2026-12-07):** the session titled "Coordinator review and
  facilitator work", named by the maintainer. Maintainer's rules of 2026-12-07, all in
  `CLAUDE.md` "The Unraid session": cloud sessions no longer message the always-on Unraid
  session and never ask for the trust card; the coordinator writes HELLO, DEPLOY and READY
  blocks that the maintainer pastes there, and the Unraid session answers with a REPORT
  block; a pasted DEPLOY for `edge` to the test copy needs no further OK; deploys are
  batched; a deploy made on its own freezes merges until the maintainer has tested it. The
  present coordinator took the trust card before this rule, so its facilitators' messages to
  it are refused and it reads their reports in their transcripts (`list_events`, kind
  `result`); **the next coordinator is a new session that does not take the card**, so its
  facilitators can message it.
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
  a push to `main` was green in 13 minutes), #67 (29b972f: the Now printing panel shows the
  chamber temperature; Klipper chamber sensors under other names are read) and #68 (b1456b1:
  a split part's row shows its plate's own grams; the Files tab counts pieces). The live site
  still runs `sha-fa6c6b8`; a READY note for `main` b1456b1 is with the Unraid session and
  waits for the maintainer's OK. In flight, one session ("Hosted: marking one plate of a
  split part Printed marks both"), two more pull requests: ticks set by a whole-plate log are
  recorded so that deleting the log clears only those (maintainer's choice), then "Keep my
  plates" records which pieces sit on which plate (approved; its pull request stays open for
  screenshots). #67, #68 and those two apply to the self-hosted edition and are not ported;
  the hosted edition still needs #183, #186, #190 and #192 from here.
- **The coordinator session cannot be woken by scheduled check-ins** either: since it took
  the trust card, every check-in aimed at it fails with "access denied" (seven failed on
  2026-12-07; facilitators' own check-ins run). It wakes only on the maintainer's messages,
  the Unraid session's messages and GitHub events on pull requests it subscribed to. Another
  reason for the next coordinator to be a new session without the card.
- **Hosted edition:** its #64 (port of #167 and #172, no migration) merged as fa6c6b8; its
  live site is still on the image before #58, so #58 to #61 (migration `0004`) and #64 wait
  for the maintainer's OK to pull.
- **A part on two plates (2026-12-06).** The maintainer sliced Harness and Straps onto two
  plates. **Merged: #151** (c44c520, into `edge`; no migration): the Print tab by plate lists
  the part under every plate that holds it. On the test copy since r75. Left for #151: the port to the hosted
  edition (the maintainer said yes; a suggested task with the brief was queued for them, the
  diff of #151 is the whole port). **Merged: #155** (6464246, into `edge`; no migration): each uploaded plate shows
  its own sliced time and grams. "Keep my plates" used to learn only a total per part, which
  the view divided evenly over the part's plates (the maintainer saw 94 g and 6.8 h on both);
  it now also writes the file plate's own figures onto the matching uploaded plate
  (`server/builds/plates.ts`), and a part on several figure-less plates counts its grams once
  (`domain/accounting.ts`). Verifier gate, security review (no findings) and CI passed;
  `e2e/plate-time.spec.ts` now expects the slicer's time on such a plate. On the test copy since r75. Left: the maintainer uploads their sliced file once more
  (either option) and checks plates 15 and 24; port #155 to the hosted edition too. On hold
  (maintainer, 2026-12-06): plates recording which pieces of a part they carry (design and
  the maintainer's answers in STATUS "A part on several plates").
- **Centauri Carbon on COSMOS (2026-12-06). Merged: #150** (a9683df, into `edge`; no
  migration). The maintainer flashed their CC1 with COSMOS (Klipper + Moonraker on port 80;
  the old Elegoo entries no longer connect) and asked what the app can gain, hosted edition
  included. #150 went through the verifier and two security reviews (no High or Medium) and
  CI: connection-type switch on an existing printer (a link to link switch reuses the saved
  link; "Not connected" both ways, the maintainer expects to need it for the U1), the option
  "Centauri Carbon (COSMOS)" (Experimental), `:PORT/path` camera addresses, chamber
  temperature. What was read from the real printer is in STATUS "Centauri Carbon on COSMOS".
  On the test copy since r74 (2026-12-06). **Maintainer, 2026-12-06, on r74:** the
  connection-type switch works, and "Centauri Carbon (COSMOS)", "Klipper (Moonraker)" on the
  network and the OctoEverywhere Klipper link all work against their real CC1. On their word
  the three options are marked verified (`verifiedOnHardware: true`, no Experimental tag,
  guide, README and changelog wording) on branch `claude/cosmos-verified-179652758715758`:
  pull request into `edge` open or merged, see GitHub. They did not say in so many words
  that the camera tile and a print linked to its plate were seen on each option; ask if it
  matters. For the self-hosted app the direct COSMOS option is the recommended one; the link
  is for the hosted site. Left, on the maintainer's word: port the switch to the hosted
  edition (its Klipper link option exists already). Next round, not started: firmware
  shutdown as an error, stage text, CANVAS colours, filament sensor, used filament. Open
  check: the current layer still read 1 after 7.5 minutes of a print; look again later in a
  print.
- **Spoolman per printer (2026-12-05). Merged: #144** (ca79efc, into `edge`; no migration).
  The maintainer asked to choose per printer whether the app writes to Spoolman (their U1's
  slicer updates Spoolman itself, their CC1's does not). Each printer gets "Spoolman weights
  for prints on this printer" in the Spoolman card on the Integrations page: same as the
  chapter, this app, or something else. Verifier gate, security review (no High or Medium)
  and CI passed. Mock Spoolman only. On the test copy since r72 (2026-12-05). Left: the maintainer tries it with their real Spoolman
  (chapter on "This app", U1 on "Something else"). Known limits, told to the maintainer:
  runs match a printer by name (a rename or a duplicate name falls back to the chapter's
  choice; a printer id on runs would fix it and needs a migration), a switch to "This app"
  is not retroactive, the one-off pre-link deduction follows the chapter's choice, and a
  frozen run can hide a few pending grams in Spare. The hosted edition has no Spoolman, so
  no port.
  **Maintainer, 2026-12-05, on r72:** set-up worked and looks good. Still open: they are
  waiting for a print on the U1 (set to "Something else") to finish, to confirm nothing is
  written to Spoolman for it; ask how it went. They also checked the U1's progress on a real
  print: the app showed 25% where the printer's own screen showed 19%. The app's figure
  matched elapsed time against the sliced time and the layer count, and the printer's own
  figure cannot be read on stock firmware, so they accept it as good enough: no change
  wanted. The Spoolman result for that U1 print is still not reported: ask.
- **Snapmaker U1 (2026-12-04).** The maintainer got a U1 on stock firmware and asked for
  support in the self-hosted edition first (stock firmware cannot run OctoEverywhere, so
  nothing for the hosted edition yet). **Merged: #139** (dec12f7): the "Snapmaker U1" LAN
  option on the Moonraker adapter (profile marker, port 80 then 7125, T1 to T4 nozzles) and
  slicer time and layer total from file metadata for every Moonraker printer. No migration.
  **Merged: #140** (70db451): stills from the built-in camera after the allow-listed
  `camera.start_monitor` wake (the maintainer allowed the call; Ground rules in
  `CLAUDE.md`), with `e2e/printer-camera-u1.spec.ts` against a fake stock U1. Both pull
  requests went through the verifier and a security review. The `edge` image holds both.
  Branch `claude/focused-lamport-lgobl4` holds merges of `edge` (a force-push to restart it
  was refused in the cloud session); it has nothing unmerged apart from this handoff.
  **Verified on the maintainer's real stock U1 (2026-12-04 and 12-05, `edge` image):** the
  printer connects, the camera tile and "Test camera" work, and a real print linked to its
  build plate and "behaved exactly like the CC1"; progress read 25% against the printer's
  own 19%, accepted (see above). On the maintainer's word the option is marked verified:
  `verifiedOnHardware: true` for `snapmaker-u1-lan`, no Experimental tag, the "not yet
  confirmed" wording gone from the setup steps, guide and changelog. Merged: #148 (a78c188, into `edge`; no migration; on the test copy since r73, 2026-12-06).
  **Coming:** the maintainer will flash the common modified firmware on the U1 ("it won't
  take any function away, it just adds features") and run more tests: expect a better
  camera stream (the adapter already prefers a webcam published through Moonraker and then
  sends no wake call; not seen on hardware), maybe the printer's own progress and current
  layer, filament colours, and OctoEverywhere (which would open the hosted edition). Keep
  stock and modified firmware documented separately if they differ.
  Later ideas (STATUS): loaded filament colours and tool mapping, machine states, mDNS
  discovery, a current layer, the nozzle list for multi-extruder generic Klipper. Lint in a
  checkout that holds an agent worktree under `.claude/worktrees/` fails in prettier
  (ignored by git, not by `.prettierignore`): exclude it or add it there [release-pwa].
- **Issue #113 "custom parts" is done in both editions** (2026-11-24). Here, all merged
  into `edge`: #114 (fd48d08; migration `0005_custom_pieces`; restorable "Not printing";
  "Add a custom part" from a .3mf), #117 (8a62302; migration `0006_custom_library`; saved
  custom parts, new builds, the wizard), #122 (0f432ad; the maintainer's tweaks after
  trying it: the name first and Rename, typed print time and grams, the Custom parts page
  in the Settings menu with add from a file or by hand, "Update saved part", and plate
  grams and time boxes that keep a half-typed value through a refresh) and #124 (8542951;
  names read from an uploaded file are cleaned and capped, thumbnails survive an error
  after a saved add; no migration). The maintainer tested #114, #117 and #122 in the local
  demo ("works exactly as intended", then "demo test looks good"). The test copy has
  f9b7cc1 (r70), with #124. The issue is still open: close it when the
  maintainer says so. **Hosted edition:** ported there as its #45 (5f2d54c, one migration
  `0003_custom_parts`), opened and merged from this session on the maintainer's word (they
  took a database backup first); its image is published, the deploy is theirs. Decided by
  the maintainer (2026-11-24): saved parts stay shared within the workspace or team they
  are saved in, with no copy to another team; the account export keeps listing the saved
  parts of the user's workspaces.
- **Custom parts, round 2** (maintainer's requests from the public site, 2026-11-24):
  merged as #126 (9cac9dd), the `edge` image is published. "Add a custom part" in the
  setup wizard; custom parts and "Not printing" in Design studio drafts (kept when the
  draft becomes a build); a file's filament can be "Not used in this build" (PLA
  supports); a custom part's color can be changed on the Files tab and in a "Custom parts"
  group on the Design tab; adding a saved part asks which kit parts to mark "Not
  printing"; one Edit form per saved part, and the switch now reads "Add to every new
  build automatically". Also fixed: a "Not tracked" filament of a sliced upload still
  counted in the plate's grams. No migration. **Hosted edition:** ported and merged there
  as its #46 (a84c7bf, no migration), which also makes moving a build and promoting a
  draft decide on the build as re-read under its lock (not needed here: SQLite's single
  writer serialises those paths). Decided for the maintainer while they were away (they
  may overrule): a new draft starts as the plain kit (automatic parts only apply to builds
  started with the wizard); an unused filament leaves weight but not print time; a recolor
  is allowed on a part with print logs; automatic adds use the saved settings and the
  wizard shows what they replaced with "Bring back". Next: the maintainer tries the round
  on the `edge` image and on the public site; #113 stays open until they say to close it.
- **0.9.3 released** 2026-11-19: tag `v0.9.3` on `main` a64fa26; `latest`, `0.9.3`, `0.9` and
  `sha-a64fa26` share one digest (checked 2026-11-20). Recorded in STATUS item 0. Contents:
  Spoolman filaments (#71, #77, #81 fixes #79), #74, #76, #80, resource limits (#82, #84).
- **Test copy:** r78 = `edge` b827774 (#168 piece ticks one at a time, #172 tires count 16 and a tire count from the Overview; no migration) deployed 2026-12-07 and tested by the maintainer (r77 = 8f205aa with #167 on 2026-12-06; r76 = 06a0317, the 0.10.0 app code with migration 0007 rehearsed on a copy of the real database, earlier the same day; r75 = 6464246 with #151, #137, #154 and #155 earlier the same day; r74 = a9683df with #150 the same day; r73 = a78c188 with #148 earlier the same day; r72 = ca79efc with #144 on 2026-12-05; r71 = 70db451 with #139 and #140 on 2026-12-04; r70 = f9b7cc1 with #124 to #136 on 2026-12-03; r69 = 0f432ad with #122 on 2026-11-23; r68 = 48c1f8f earlier the same day, with migrations 0005 and 0006 rehearsed on a copy of the real database; r67 = fbd401d and r66 = 76a65c0 on 2026-11-22; r64 = 7efeb4d with migration 0004, rehearsed on a copy of the real database, 2026-11-20); see
  `docs/dev/CHANGELOG.md`. The maintainer confirmed the #79 Spare figures on real data.
- **Spoolman (#59)** is complete and closed.
- **Merged into `edge` 2026-11-20, on the test copy since r64:**
  #92 "Plates follow the kit's layout first" (6ba6bf7, with its follow-up #94 7efeb4d; kit-first arranger, planner version
  3, plan cache; no schema change) and #93 "Print some pieces of a part" (3c6ea33;
  **migration `0004_piece_prints`**, additive). #90 "Print some parts of a plate" is on the
  test copy since r63.
- **Merged into `edge` 2026-11-21:** #95 "Logged pieces are ticked and locked; Print some…
  moves into the status menu" (005f5ad; no schema change). On the test copy since r65.
  Decided by the maintainer: only piece logs lock pieces (a whole-part Success ticks all
  pieces but leaves them free).
- **Also merged into `edge` 2026-11-21:** #96 "Converted plate logs keep their pieces and
  their row" (9f32307; opened from the hosted edition's session, its counterpart there is
  #37; no schema change): a confirmed plate replacement keeps a piece log's pieces and the
  log's id.
- **Merged into `edge` 2026-11-22:** #98 "Color picker: a pick no longer hides the saved
  color; taps on touch are not treated as hover" (41513e7; no schema change; port of the
  hosted edition's #38). On the test copy since r66. Beyond the hosted
  pull request, to bring back there: the `finally` around the save, clearing the touch flag
  on any key press, and the follow-up commit (refusal line pinned in view on a phone and
  limited to pick errors, detail row back to the saved color, the in-viewport e2e check).
- **Also merged into `edge` 2026-11-22:** #101 "Share a picture of a build's colors"
  (76a65c0; closes #99; browser only, no schema, server or dependency change). The
  maintainer approved the renderings in the session (family card; social square, portrait
  and tall with text sections; default texts say "Toddler Mobility Trainer", not "TMT").
  On the test copy since r66. Unchecked: the system share sheet on a real iPhone and
  Android phone (headless Chromium has no file sharing).
- **Hosted edition port of #101, #102 and #104:** its #41 is merged there (a999ad6,
  2026-11-22, on the maintainer's go-ahead). The button stays in its demo.
- **Follow-up to #101 merged 2026-11-22:** #102 (b21d269): section text keeps typed line
  breaks, "Try again" when drawing fails, "Download started." note. On the test copy since r67.
- **Preview fix merged 2026-11-22:** #104 (fbd401d): the whole picture fits the preview
  (the maintainer saw portrait and tall clipped on an iPhone). Verified in Chromium and by
  an e2e check only; the maintainer checked it on a phone on the `edge` image
  (2026-11-22: "looks great"). Decided: the button stays in the hosted edition's demo.
- **Release 0.9.4 is published.** #109 (ac45695) and the promotion #111 are merged (`main`
  c6350d9); tag `v0.9.4` and the GitHub release are from 2026-11-23. The tag's `docker` run
  45091334147 passed on its second attempt, and `latest`, `0.9.4`, `0.9` and `sha-c6350d9`
  share one digest (`sha256:83bd35…`, checked anonymously 2026-11-30). STATUS item 0 still
  needs its 0.9.4 paragraph.
- **Also merged into `edge` 2026-11-22:** #100 "Add Space Coast 3D and Dancyn 3D Prints to
  the filament catalog; compact color picker" (5541c2c; no schema change). Both brands are
  official MakeGood suppliers and follow Schoolhouse Spools in the picker. The picker has
  the hosted edition's compact layout in this edition's colors (maintainer's choice after
  comparing screenshots), which also fixes swatches with a note that could not be clicked
  with a mouse; #98's behaviour is kept. On the test copy since r67. The catalog change
  is open in the hosted edition as its #40 (branch `feat/filaments-space-coast-dancyn`,
  CI green); that project's session merges it (merging is deploying). To offer there:
  #98's refused-save handling, which the hosted picker lacks. To regenerate the two
  vendors a cloud environment needs `spacecoast3d.org`, `www.dancyn3dprints.com` and
  `cdn.shopify.com` on its allowed hosts; without them use
  `fetch-vendor-filaments.mjs --from-dir` with saved pages.
- **Merged into `edge` 2026-11-23:** #115 "Print tab: one status badge on single-part
  plates; Print some pieces… in every part menu" (6457a69; no schema change). The
  maintainer approved the screenshots in the session. On the test copy since r68. Not
  ported to the hosted edition, where the maintainer saw the same two badges: offer it to
  that project's session. It changed `PartRow.svelte`, `PlateControl.svelte`, the Print
  page and several e2e specs, so open branches that touch them (#114, another session's
  work: leave it to that session) need `edge` merged in.
- The report behind #95 is explained: the
  logged pieces had been unticked by hand, which the lock now prevents.
- **Hosted edition:** the port of #95 (its #36) is merged there.
- **Merged into `edge` 2026-11-30: #132 (f9d8a4c)**, the port of the hosted edition's #50:
  sliced 3MF files over `MAX_3MF_MB` are read in the browser, and `sendRaw` ends stalled
  uploads with a message. The verifier's full local e2e run failed only
  `print-some-pieces-printer.spec.ts:188`, which also fails locally on `edge` and passes in
  CI; CI's full suite was green. Open, low: the 6 minute answer timeout of `sendRaw` now also
  covers the print-geometry import, which works inside the request (both editions): give that
  upload a longer answer time. On the test copy since r70.
- **Merged into `edge` 2026-12-01: #136 (1a3d89f) "Upload review: a plate of the file can go on
  a custom part; check names and numbers read from a 3MF"** (no schema change). The
  maintainer asked for it ("I don't think I have the option to map a plate to one of the
  custom parts"), chose the placement (the custom plate sits at its position in the file,
  not after the kit plates) and then left the decisions to the session overnight. Decided
  here, theirs to overrule: a plate carries one custom part and nothing else; a custom part
  has one plate (the first file plate keeps it); "Use these plates" with only custom parts
  mapped is refused while kit plates exist; skipped custom parts are not offered; a custom
  part is suggested only on an exact name match; the custom plate takes the file's plate
  name and its runs hint, capped at 20. Later layout changes and re-arranging still put
  custom plates after the kit plates. Two security reviews found nothing blocking and asked
  for hardening, done in the same pull request: every text read from a 3MF is cleaned
  (`domain/file-text.ts`), seconds and grams are clamped, bad plate numbers are refused,
  `applyUpload` does its file work after the commit, apply and discard are conditional on
  `parsed`. Also in it: `design-started-shots.spec.ts` retries until the page is hydrated
  (it timed out on a busy machine), and `camera-enable.test.ts` no longer races its own
  ready timer (it failed once in CI). The hosted edition has the same change as its #55.
  Follow-ups, none started: kit plate thumbnails are still written inside the transaction;
  nozzle and layer-height values from a file are unclamped; no sweeper for leftover
  `uploads/3mf/<id>` folders; the kit plates' runs hint is uncapped (99); the upload's file
  name is cleaned only in the hosted edition (Postgres needs it, SQLite tolerates it); a
  hydration marker (`data-hydrated` set in the root layout) plus an e2e helper, and an
  `actionTimeout` in `playwright.config.ts`, would end the class of "click before hydration"
  test races found three times this week; in `camera.ts`, a stream that opens during the
  "not ready" retry window and then stalls reconnects without sending camera-on again until
  `enableWaitMs` runs out (judged harmless, not changed). On the test copy since r70.
- **Merged into `edge` 2026-12-01, three small follow-ups and a dependency update.** #133:
  Dependabot's npm patch group (better-auth 1.7.28, kit 3.4.1, svelte 5.59.2, adapter-node
  6.0.6, ws 8.23.1, vitest 5.1.2, lint tooling, vite 8.4.0). #134: `confirmOnPrinter` in
  `e2e/status-helpers.ts` waits for the expectation's response and the next printer-jobs
  fetch instead of `networkidle`; `print-some-pieces-printer.spec.ts:188` failed about one
  run in four on a fast machine because the mock job could start before the print page had
  refetched its jobs (the page then links it automatically, as intended). #135: the setup
  wizard's step changes are single-flight (`busy` in `setup/+page.svelte`: Continue, Back,
  Finish setup and the step buttons are disabled while one runs), and `uploadPrintGeometry`
  waits `GEOMETRY_IMPORT_ANSWER_MS` (30 minutes) with its own timeout message through
  `sendRaw`'s `answerMessage`. The hosted edition has the same changes (its #53 and #54).
  Rule for e2e: `waitForLoadState('networkidle')` does not wait for client-side navigation
  or fetches; wait for a URL or a response. No pull requests are open in either repository.
  On the test copy since r70.
- **Merged into `edge` 2026-11-30: #131 (67c1748)**, the npm minor and patch group
  (better-auth 1.7.27, adapter-node 6.0.5, kit 3.4.0, svelte 5.59.1, typescript-eslint
  8.73.0, vitest 5.1.1), replacing Dependabot's #128 (closed): `prettier-plugin-svelte` is
  held at 4.1.1 with a Dependabot ignore, because 4.2.0 reformats 107 files, as in the hosted
  edition. CI's first e2e run failed `printers.spec.ts:245` twice: the test clicked the setup
  wizard's Next three times behind `waitForLoadState('networkidle')`, which does not wait
  for client-side step changes, so on a slow runner the clicks repeated a step. It now uses
  `toSetupStep`; reproduced with CDP CPU throttling (x6, 150 ms latency). No pull requests are open in either repository. On the test copy since r70; sign-in and the origin check answered as before there.
- **Merged into `edge` 2026-11-30: #130 (e5ba9e7) "Plates from an unsliced project take their
  print time from a print template"** (no schema change). The maintainer's build showed about
  75 h instead of the 321.8 h of their sliced file: plates from an unsliced project took the
  learned grams but not the learned time when the sliced file was used as a print template
  (`learnedRows` in `builds/view.ts` left out every uploaded plate). Fixed and pinned by
  `builds/plate-times*.test.ts`; the upload review also says how many hours skipped plates
  cost. On the test copy since r70. The reproduction gives 0 h, not 75 h, before the fix, so
  ask the maintainer whether their total is right afterwards. The hosted edition has the same
  fix as its #52.
- **Merged into `edge` 2026-11-30: #129 (1bd9d35) "Upload review: 'Use these plates' is the
  default; warn when printing has started"** (UI only, no schema change). The maintainer
  uploaded a sliced `.gcode.3mf` and got times and grams but unchanged plates: the review
  preselected "Use as print template". "Use these plates" is now always preselected (badge
  "Usual choice"), the other option reads "Keep my plates, only learn times and grams", and
  a started build shows a warning before its plates are replaced. On the test copy since r70.
  The hosted edition has the same change (its #51) and, not ported here, the browser-side
  reading of sliced 3MF files over the upload limit with a stall watchdog on uploads (its
  #50): here the limit is 1024 MB, so only the size pre-check and the no-stall handling
  would matter. Offer it to the maintainer.
- **Next step (2026-12-07): nothing is in flight.** Every code pull request of 2026-12-06 is
  merged and no pull request is open. `edge` is b827774 (#167, #168, #169, #172 after release
  0.10.0); its image is `edge` / `sha-b827774`, on the test copy as r78 since 2026-12-07; the
  maintainer tested it there and it looks right. Next, on the maintainer's word only: a 0.10.1 release for people on `latest`
  (offered 2026-12-07, no answer yet; release routine in STATUS item 0, new fixture folder
  only if a migration was added, none so far), the hosted ports of #167, #168 and #172, the
  `edge` protection settings and the native arm64 runner (both under "CI is faster"). Open
  work with no owner yet is listed under "Tires in any batch", "Found while porting" and
  "Release 0.10.0" above. Still to try from r76 on the test copy (`edge` 06a0317, deployed 2026-12-06): upload their sliced file once more and check plates 15 and 24 (#155), assign
  pieces per plate for Harness and Straps with "Pieces on this plate…" (#162); also switch the old CC1 entry to "Centauri Carbon (COSMOS)", Test connection, the
  camera tile and a linked print (see "Centauri Carbon on COSMOS" above); per-printer Spoolman
  with their real Spoolman (see "Spoolman per printer" above). Also still open from r70 (`edge` f9b7cc1): mapping an upload plate to a custom part (#136), the upload review default and
  started warning (#129), whether the build total time is right after a print template (#130),
  custom parts in the setup wizard and Studio drafts (#126), and a big sliced 3MF upload
  (#132). Still for the maintainer on the test copy: swatch taps on an iPhone (the touch change is
  unconfirmed on iOS Safari) and Share a picture's share sheet on iPhone and Android. Then
  pick from the follow-ups below or STATUS "Next steps".
- CI (#119, 48c1f8f, 2026-11-23): the `image` hangs came from the arm64 half running the
  Vite build under QEMU (last output `rendering chunks...` in the arm64 builder stage). The
  Dockerfile now builds the app once on the runner's platform (stage `build`) and installs
  production dependencies per target (stage `deps`). `image` has a 20 minute timeout, `e2e`
  50 (the suite takes 31–35 min; it hit the old 35 minute limit on 8a62302). Pull requests
  that change image inputs run `image-check` (both platforms, no push). First `edge` run
  with it (48c1f8f) passed on the first attempt. If `image` still fails or times out, use
  "Re-run failed jobs". Not checked: an arm64 container on real hardware. Since #169 the
  e2e figures here are out of date: four shards, 25 minutes each at most (see "CI is faster").
- Dependabot: `@dependabot` commands posted through the GitHub tool arrive scrambled; use
  "Update branch" on its pull requests instead. Cloud sessions can't push tags.

## Notes for the next orchestrator and its agents

- Agents in a worktree with a symlinked `node_modules` filter the pre-existing `./$types`
  errors from `npm run check`; the verifier uses a fresh worktree and `npm ci`.
- E2E: take the lock from `docs/dev/dev-environments.md`, `--reporter=line`. Builds in a
  shared worktree collide too: tell parallel agents to rerun on a build collision.
- Repeated identical handback messages from agents are duplicates; ignore them.

## Follow-ups

- From #98: the pinned refusal line can cover the swatch just tapped when it sat directly
  under the stage; a refused "My filaments" pick does not reset the detail row (STATUS,
  design studio).
- From #93: one piece print per part at a time; a "×5" piece counts as one piece for the
  share; no e2e for drafts or multi-piece parts on multi-run plates. One test of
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
- STATUS open items: BuildHeader missing-weight hint; twin plates file grams; wizard "Skip
  setup" clipped at 390 px; the workspace Stats page loads every build view (cache later);
  a part printing by hand with no arranged plate doesn't block a full design replace.
