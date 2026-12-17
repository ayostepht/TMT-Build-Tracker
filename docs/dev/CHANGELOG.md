# Changelog

Internal deploy history, append-only, newest first. "rN" is the Nth deploy to the
maintainer's test copy. Public release notes live in the root `CHANGELOG.md`, not here.
Nobody needs to read this to work; current behaviour is in `docs/architecture.md`, current
state in `docs/dev/STATUS.md`. Add one entry per deploy (2-4 lines: what changed, why, commit).

## 2026-12

- **r118** (published `edge` a137720, digest `sha256:a45ef720af38…2017fa97468d45`, 2026-12-17 17:54 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261217-175432-a137720.db`, health ok): #328 (a print that ends during
  an outage of 10 minutes or more reads "End not seen"). Not checked by the maintainer yet.
- **r117** (published `edge` a3ddb7f, digest `sha256:54db83a1ca81…038944cd55a8b12e`, 2026-12-17 05:43 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261217-054356-a3ddb7f.db`, health ok): #325 (a print that ends while
  monitoring is stopped reads "End not seen") and #326 (a linked print on a stopped
  printer reads "Monitoring stopped" on the build). The maintainer checked the
  "Monitoring stopped" card (2026-12-17: "a passed"); "End not seen" waits for a print to end.
- **r116** (published `edge` 5f0ccac, digest `sha256:b2afaa99bf3e…95686ff682b9c5f`, 2026-12-16 23:50 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261216-235029-5f0ccac.db`, health ok): #321 (a printer with monitoring
  stopped shows nothing live and is not under Now printing). Checked by the maintainer
  (2026-12-17: "Self hosted passes").
- **r115** (published `edge` f992b03, digest `sha256:4c39fc4ed7c0…06caa58c93fa36c07`, 2026-12-16 22:44 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261216-224407-f992b03.db`, health ok): #320 (no empty card on a stopped
  printer's page), #319 (docs: the coordinator keeps a wake-up for every running
  facilitator). Checked by the maintainer (2026-12-17: "Self hosted passes").
- **r114** (published `edge` 358bcea, digest `sha256:7af9f4570f89…42690e28b48c`, 2026-12-16 00:51 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261216-005155-358bcea.db`, health ok): #317 (the Custom parts card
  stays inside its edge on a phone; the build summary shows a notice instead of the Print
  button in an iOS Home Screen app). Checked by the maintainer on a phone: "Success". On
  2026-12-16 the maintainer also confirmed the checks of r109 to r113.
- **r113** (published `edge` 64f5939, digest `sha256:653f862913a7…1398f5a49bd477`, 2026-12-15 22:16 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261215-221625-64f5939.db`, health ok): #313 (test fixtures use
  `example.com`), #315 (Members spacing, wizard bar at 360 px, Plan weekdays and axis in
  the device's locale, README picture), #316 (unused Integrations files removed). Not
  checked by the maintainer yet.
- **r112** (published `edge` 3553164, digest `sha256:084674546081…74b199b659096`, 2026-12-15 20:06 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261215-200635-3553164.db`, health ok): #312 (one Printers place: the
  Printers and Integrations pages merged, a page per printer, `/integrations` redirects).
  Not checked by the maintainer yet.
- **r111** (published `edge` 34eb9b8, digest `sha256:caa4bb911fbd…dbe329b5d1c`, 2026-12-15 17:47 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261215-174736-34eb9b8.db`, health ok): #311 (patch and minor dependency
  updates, `ws` and `mqtt` with upstream security fixes). Not checked by the maintainer
  yet.
- **r110** (published `edge` 1fff341, digest `sha256:394e989884fa…015da811df`, 2026-12-15 17:05 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261215-170540-1fff341.db`, health ok): #302 (invitations show a masked
  hint of the invited address) and #309 (a Spoolman weight no longer stays stale after a
  reload; reprints are planned first across the whole workspace). Not checked by the
  maintainer yet.
- **r109** (published `edge` a98206d, digest `sha256:3f5ab10e3a86…f44e08dd58`, 2026-12-15 16:07 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261215-160706-a98206d.db`, health ok): #305 (the 3D chair keeps the
  maker's camera after a change), #307 (load-sensitive tests) and #308 (failed saves shown
  where the maker is looking, the offline strip, "Log result" above the camera on phones,
  part names in "Which part?"). Not checked by the maintainer yet.
- **r108** (published `edge` da47bab, digest `sha256:9d18a8aee74e…5a90fd1363`, 2026-12-15 12:40 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261215-124050-da47bab.db`, health ok): one batched deploy of #298
  (edition drift report), #299 (client API split), #300 (option notes, Members page, phase
  labels, busy buttons), #301 (Printers wording, one clock format, one Spoolman prompt,
  Studio drafts for viewers), #303 (e2e screenshots opt-in, changelog union merge) and #304
  (new builds start with no filament on hand; a failed print's reprint is planned first).
  Checked by the maintainer with r107 (2026-12-15: "passed").
- **r107** (published `edge` bc9f85f, digest `sha256:88603be36114…82937fccbeb3`, 2026-12-15 05:43 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261215-054333-bc9f85f.db`, health ok, version 0.12.1): the 0.12.1 release
  commit, deployed on its own before the tag: #294 (an option part set to Not printing
  shows the standard shapes in the 3D chair) and #295 (version, changelog, frozen fixture)
  on top of r106. The maintainer checked r106 ("1 pass", 2026-12-15); r107 is not checked
  yet. 0.12.1 was tagged from this commit the same day.
- **r106** (published `edge` 6e996b4, digest `sha256:b7fd887dc989…a0087c79ba`, 2026-12-15 03:16 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261215-031602-6e996b4.db`, health ok): #292, the "Replaces kit parts"
  list in "Add a custom part" and in the saved-part edit form stays open while parts are
  ticked. Checked by the maintainer (2026-12-15).
- **r105** (published `edge` c82c055, digest `sha256:97e2757456bd…9192c870285c`, 2026-12-14 18:08 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261214-180823-c82c055.db`, health ok): #291, deployed on its own for a
  gap the maintainer reported: a custom piece that replaces kit parts keeps the replaced
  shapes in the 3D chair, in its colour; a tap opens a reduced sheet for the custom part.
  Checked by the maintainer (2026-12-15: "All passed").
- **r104** (published `edge` e2f9efe, digest `sha256:9df01d5499bb…e12f8ac2f5`, 2026-12-14 16:55 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261214-165522-e2f9efe.db`, health ok): #285, #287 and #288, one batched
  deploy after the maintainer said r103 passes. The model-conversion queue stops with the
  server; every Print tab control is a full touch target on a phone and the unlogged-print
  notice shows once per plate; a filament change that parts on the colour cannot use is
  refused with one sentence. Checked by the maintainer the same day ("104 passes"), who
  also confirmed r101 to r103. 0.12.0 was released the same day from r103's commit.
- **r103** (published `edge` 692280f, digest `sha256:aec500cc4dd0…5a56dbc64c`, 2026-12-14 07:05 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261214-070515-692280f.db`, health ok): the 0.12.0 release commit, deployed
  on its own: #283 (the redirect path is normalised before use, invite links encode the id)
  and #284 (version 0.12.0, changelog, frozen fixture). Not yet checked by the maintainer.
- **r102** (published `edge` 90d6bcc, digest `sha256:89e67f242507…2b38fe1b53`, 2026-12-14 05:35 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261214-053459-90d6bcc.db`, health ok): #280 and #281, one batched
  deploy. Sign-up and sign-in navigate once; the Settings tab gear is a line icon; a
  palette scrolled into view on a phone stops above the Apply / Cancel bar; stricter
  validation of the post-sign-in redirect path; CI: `image` also waits for the WebKit job.
  Not yet checked by the maintainer.
- **r101** (published `edge` d8cb488, digest `sha256:0f720e1b08e1…dbd743fda1`, 2026-12-14 02:44 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261214-024438-d8cb488.db`, health ok): #277 and #278, one batched
  deploy. A replacing part without a 3D model keeps showing the replaced shape when it is
  marked "not printing"; job-link selects on the current field look; reset, edit and trash
  icons; captions above headings removed; scrolled-to content stops above the phone tab
  bar. #277 changes CI and tests only (WebKit job for the drag specs). Not yet checked by
  the maintainer.
- **r100** (published `edge` 716fbf3, digest `sha256:bd08e7e4cb4e…b6af14c2f`, 2026-12-13 21:21 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261213-212112-716fbf3.db`, health ok): #274. In the 3D chair an option
  part without a 3D model (the foaming bucket seat) is drawn as the parts it replaces, in its
  own colour, with a line in its part sheet; the kit admin placement editor has a "Use the
  position of …" button for a replacing part. Checked by the maintainer with r94 to r99
  (2026-12-13: "Test copy looks good").
- **r99** (published `edge` 42e8a07, digest `sha256:f17ab971a8c4…6a43fab0a`, 2026-12-13 20:11 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261213-201117-42e8a07.db`, health ok): #272, design refresh part 4b. One
  set of line icons for close, remove, chevrons and ticks across the app and the top
  navigation; the print-log confirmation and sent-to-printer blocks are flat; "Save a copy"
  explains itself behind an info button; unused styles removed. Not yet checked by the
  maintainer.
- **r98** (published `edge` 4b81a2f, digest `sha256:093f7373d419…79cf9232d`, 2026-12-13 18:50 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261213-185031-4b81a2f.db`, health ok): #270, design refresh part 4c. The
  kit admin pages: kits as single lines, "MakeGood files" as three ruled lines with the
  detail behind an info button, and part placement as one flat editor (3D view, parts list,
  fields). Not yet checked by the maintainer.
- **r97** (published `edge` 6ddb36e, digest `sha256:1f7b60411ba2…afbe7f7c1`, 2026-12-13 18:20 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261213-182057-6ddb36e.db`, health ok): #268, design refresh part 4a. The
  Design tab's Options / Colors / Palettes / Parts bar keeps a solid background while the
  page scrolls, and the descriptions on the Design tab (option cards, hints, notes) sit
  behind an info button; the setup wizard's options step gets the same cards. Not yet
  checked by the maintainer.
- **r96** (published `edge` 7516255, digest `sha256:b3c443ece707…18b7090b`, 2026-12-13 13:21 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261213-132107-7516255.db`, health ok): #265, design refresh part 3. The
  Plan list is one ruled line per plate with a row menu on phones; helper text sits behind an
  info button on the design, build settings, Finish, Files, integrations and printer form
  screens; phone header facts show on the Overview only; a reported filament colour is
  checked before use (a 3-digit Spoolman colour now reads as no colour). Not yet checked by
  the maintainer.
- **r95** (published `edge` 2750fa3, digest `sha256:0f090f8838bf…f616fe9d`, 2026-12-13 11:19 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261213-111948-2750fa3.db`, health ok): #263, design refresh part 2. The
  build header is one line of facts with a meter; the Overview "Now printing" card is flat
  with the run as a sentence and an Edit link; printer status is a line of icons; filament is
  one row per colour; the Printers page uses ruled lists. Not yet checked by the maintainer.
- **r94** (published `edge` 801f6eb, digest `sha256:435584fae6a2…fae41a45`, 2026-12-13 08:31 UTC,
  `deploy-test` hook, no migration, journal 11, backup
  `tmt-backup-pre-20261213-083155-801f6eb.db`, health ok): #261, design refresh part 1. The
  Print → Parts view is one ruled block per plate with its state and one action; guide pages,
  files and print settings open in a "Guide and files" sheet; all filters are in the Filter
  sheet; segmented switches lose the boxed track. Not yet checked by the maintainer.
- **r93** (published `edge` 08cf939, digest `sha256:7cdb6926c344…b5793b8e`, 2026-12-13 02:30 UTC,
  `deploy-test` hook after `rehearse-test`): #256 (planner: move plates by hand, swap, printer
  preferences, three-state Prints TPU, no Accept step, drag in both timeline layouts, flat List
  view) and #246 (Dependabot npm group). Migrations 10 → 11 (`0010_plan_manual_pins`,
  additive), rehearsed on a copy first: health ok. Rollback: restore
  `tmt-backup-pre-20261213-023046-08cf939.db` and pin the r92 digest `sha256:28dc1caa335d…`.
  The maintainer checked it: "r93 passes".
- **r92** (published `edge` ea5926c, digest `sha256:28dc1caa335d…7dd45df2d`, 2026-12-10 07:12 UTC,
  `deploy-test` hook, one batched deploy): #248 (Stats refresh at once after build create,
  Spoolman stock writes, user rename and account deletion), #250 (live and camera streams
  release their subscription once; plan-units cache capped per workspace; STEP worker found
  from the running build), #251 (Help: "Plan your prints", "Pieces per plate"), #253 (e2e for
  the header's unweighed hint). No migration (journal stays at 10). Hook: health ok. Rollback:
  restore `tmt-backup-pre-20261210-071241-ea5926c.db` and pin the r91 digest
  `sha256:57e50c3c9d08…`.
- **r91** (published `edge` 5a2516b, digest `sha256:57e50c3c9d08…9d002b7b`, 2026-12-10 06:01 UTC,
  `deploy-test` hook): release 0.11.0 (#247) and #249 (the planner plans the rest of a plate
  that is partly on a printer, e.g. 6 of 8 tires left). No migration (journal stays at 10).
  Hook: health ok. Rollback: restore `tmt-backup-pre-20261210-060141-5a2516b.db` and pin the
  r90 digest `sha256:12d8e7515379…`.
- **r90** (published `edge` 5825b85, digest `sha256:12d8e7515379…71d4520`, 2026-12-09 09:29 UTC,
  `deploy-test` hook): #244 (planner hardening from the hosted port's security review:
  bounded plan-units cache, locked schedule and build-order saves, deleted printers'
  schedules ignored; projected-finish spacing). No migration (journal stays at 10). Hook:
  health ok. Rollback: restore `tmt-backup-pre-20261209-092937-5825b85.db` and pin the r89
  digest `sha256:61d36b7ea6c0…`.
- **r89** (published `edge` d6c7e01, digest `sha256:61d36b7ea6c0…e1e121`, 2026-12-09 08:35 UTC,
  `deploy-test` hook, one batched deploy): #238 (workspace Stats cache), #239 (shutdown
  follow-ups), #240 (planner test date fix), #241 (e2e server runs from its own build copy),
  #242 (Not on hand badge, unweighed hint, wizard long names). No migration (journal stays at
  10). Hook: health ok. Rollback: restore `tmt-backup-pre-20261209-083534-d6c7e01.db` and pin
  the r88 digest `sha256:5ae5e3e0da11…`.
- **r88** (published `edge` f341897, digest `sha256:5ae5e3e0da11…b70eb`, 2026-12-08 22:25 UTC,
  `deploy-test` hook after `rehearse-test`): #232, the print planner (schedules and calendar,
  one plan per workspace, Next up, filament on hand, Plan settings, timeline), with #222, #228
  and #231 folded in. Migrations 8 → 10 (`0008_print_plan`, `0009_filament_on_hand`), rehearsed
  on a copy first: health ok. Rollback: restore `tmt-backup-pre-20261208-222541-f341897.db` and
  pin the r87 digest `sha256:7b0e1387…`. The maintainer checked it: "Test copy looks great!".
- **r87** (published `edge` a6465cf, digest `sha256:7b0e1387…`, 2026-12-08 18:29 UTC,
  `deploy-test` hook): #234 (Printed by any path ticks every piece; a plate printed N times
  ticks each print's share) and #235 (U1 on paxx12 camera hint). No migration (journal 8).
  The maintainer checked it: "good there too". Rollback: restore
  `tmt-backup-pre-20261208-182926-a6465cf.db` and pin the r86 digest `sha256:e23c76ba1f78…`.
- **r86** (published `edge` 2698929, digest `sha256:e23c76ba1f78…37f033be`, 2026-12-08 09:30 UTC,
  `deploy-test` hook): #227 (print-log piece ticks capped at the part's piece count) and #229
  (chapter tabs fit on a 360 px phone). No migration (journal stays at 8). Hook: health ok.
  Rollback: restore `tmt-backup-pre-20261208-092952-2698929.db` and pin the r85 digest
  `sha256:05d790b6aad5…`.
- **r85** (published `edge` ddd36cb, digest `sha256:05d790b6aad5…19245a7`, 2026-12-08 08:21 UTC,
  one batched deploy through the `deploy-test` hook): #221 (e2e only), #223 ("Not printing"
  names every plate of a split part), #224 (graceful shutdown: `docker stop` 0.3 s instead of
  10.5 s and a kill), #225 (source builds download the kit pack again). No migration (journal
  stays at 8). Hook: health ok. Rollback: restore `tmt-backup-pre-20261208-082108-ddd36cb.db`
  and pin the r84 digest `sha256:2e7b9815e460…`.
- **r84** (published `edge` 6c8a874, digest `sha256:2e7b9815e460…3be7d0`, 2026-12-08 03:40 UTC,
  through the `deploy-test` hook): #211, a Moonraker webcam served by camera-streamer as
  WebRTC (Snapmaker U1 on paxx12 firmware) streams the sibling `stream.mjpg?fps=<=15` instead
  of a once-a-second snapshot; also carries docs #212. No migration (journal stays at 8).
  Hook: health ok. The maintainer checked the U1 camera tile the same day: "Success!". Rollback: restore
  `tmt-backup-pre-20261208-034018-6c8a874.db` and pin the r83 digest `sha256:f2be945fb092…`.
- **r83** (published `sha-185f397` = `edge` 185f397, digest `sha256:f2be945fb092…a26a25`,
  2026-12-08 02:15 UTC, one batched deploy through the `deploy-test` hook): ports of the
  hosted edition's #67, #77, #68 and #72 as #205 (chamber temperature), #206 ("Keep my plates"
  pieces), #207 (split part row grams, Files tab pieces count) and #208 (a deleted print log
  clears exactly its ticks). No migration (journal stays at 8). Hook: health ok. The
  maintainer checked it signed in on 2026-12-08: "Checks are good". Rollback: restore
  `tmt-backup-pre-20261208-021455-185f397.db` and pin the r82 digest `sha256:50682d3db744…`.
- **r82** (published `sha-79a6643` = `edge` 79a6643 = #192 "A finished build returns to the
  printing phase when something is left to print", digest `sha256:50682d3db744…d387e54fbe`,
  2026-12-07): a `done` build with nothing left to print moves back to `printing` by itself
  when a part is set back, a print log is undone or deleted or a part is un-skipped; the
  hand-off details are kept. No migration (journal stays at 8). Live: health ok, integrity and
  FK ok, sign-in page and `get-session` answer on both addresses. The maintainer tested it the same day: the reopened build shows "printing" and returns to the active lists, both checks confirmed. Rollback: re-tag `r81` as `test` (backup
  `tmt-backup-pre-r82.db`).
- **r81** (published `sha-58f9537` = `edge` 58f9537 = #190 "Finished builds take less room:
  collapsed group, not in the Builds menu", digest `sha256:15d6dcab1e8a…fabfe00ca96`,
  2026-12-07, deployed on its own): a finished build leaves the Builds menu, sits in a
  collapsed "Finished (n)" group on the workspace page and comes after the active builds on
  "All builds". No migration (journal stays at 8). Live: health ok, integrity and FK ok,
  sign-in page and `get-session` answer on both addresses. The maintainer tested it the same
  day: "confirmed and approved". Rollback: re-tag `r80` as `test` (backup
  `tmt-backup-pre-r81.db`).
- **r80** (published `sha-aee17dd` = `edge` aee17dd = #186 "New plates plan all 16 tires on
  every install (planner version 4)", digest `sha256:e574663e3bd6…7609ced5c7`, 2026-12-07,
  deployed on its own at the coordinator session's request): new plans on a kit-pack install
  give two plates of 8 tires; existing builds keep their plan. No migration (journal stays at
  8). Live: health ok, integrity and FK ok, sign-in page and `get-session` answer on both
  addresses. The maintainer tested it the same day: existing build unchanged, "Re-arrange plates" and a new build give two tires plates, all confirmed. Rollback:
  re-tag `r79` as `test` (backup `tmt-backup-pre-r80.db`).
- **r79** (published `sha-de4897d` = `edge` de4897d, digest `sha256:2140ce27ce0e…04361539f7`,
  2026-12-07, one batched deploy asked for by the coordinator session): #180 (print-geometry
  imports store a plate's number of prints; the print template learns the tires as 16), #182
  (one live job per printer; statuses of a replaced connection ignored), #183 (a running,
  linked print always has a Now printing card; Help sections for split parts, tires and number
  of prints) and #181 (`KEEP_ALIVE_TIMEOUT=130`, e2e read retry, test temp root). No migration
  (journal stays at 8). Live: health ok, integrity and FK ok, sign-in page and `get-session`
  answer on both addresses, responses carry `Keep-Alive: timeout=130`. Signed-in checks are
  the maintainer's, not yet reported. Rollback: re-tag `r78` as `test` (backup
  `tmt-backup-pre-r79.db`).
- **r78** (published `sha-b827774` = `edge` b827774 = #172 "Tires count 16 on every install;
  choose how many tires when linking or logging from the Overview", digest
  `sha256:b7ca9aa4590d…b0da6a00f0`, 2026-12-07): brings #168 (piece ticks saved one at a time),
  #169 (CI in four e2e shards) and #172. No migration (journal stays at 8). Live: health ok,
  integrity and FK ok, sign-in page and `get-session` answer on both addresses. The maintainer
  tested it: "look great". Rollback: stop, re-tag `r77` as `test` (backup
  `tmt-backup-pre-r78.db`).
- **r77** (published `sha-8f205aa` = `edge` 8f205aa = #167 "Print any number of tires per print;
  show and change a plate's number of prints", digest `sha256:4ac4ee464ba4…76158dff91`,
  2026-12-06): tires in any batch ("How many tires in this print?"), "Print N times · x of N
  done" and "Number of prints…" per plate. No migration (journal stays at 8). Live: health ok,
  integrity and FK ok, sign-in page and `get-session` answer on both addresses. The maintainer
  tested it: works, except logging a plate from the main page still logs the whole plate with
  no count to choose (follow-up sent to the #167 session). Rollback: stop, re-tag `r76` as
  `test` (backup `tmt-backup-pre-r77.db`).
- **r76** (published `sha-06a0317` = `edge` 06a0317 = #162 "A part split over several plates is
  tracked plate by plate", digest `sha256:598b935630fa…37181f9defbd`, 2026-12-06; the 0.10.0
  app code, `edge` adds docs only after it): brings #156 (deps), #158 (0.10.0 release prep),
  #160 (Now printing on the second plate of a split part) and #162. Migration
  `0007_plate_part_pieces` (`build_plates.part_pieces`, default `{}`; journal 7 → 8).
  Rehearsal on a copy of the real database: 40 tables, all other row counts equal, integrity
  and FK ok, all 48 plates `{}`; live the same after the swap. Health ok, sign-in page and
  `get-session` answer on both addresses. Not checked signed in. Rollback: stop, restore
  `tmt-backup-pre-r76.db` (move aside -wal/-shm), re-tag `r75` as `test`.
- **r75** (published `sha-6464246` = `edge` 6464246 = #155 "Uploaded plates show their own
  sliced time and grams; a part on two plates counts once", digest
  `sha256:ece9f31d29eb…2c6d3cc6`, 2026-12-06): brings #151 (a part listed under every plate
  that holds it), #137 (better-auth 1.7.29), #154 (Klipper options verified on COSMOS) and
  #155. No migration. Live: health ok, integrity ok, sign-in page and `get-session` answer on
  both addresses, a cross-origin sign-in POST is refused (403). Rollback: stop, re-tag `r74`
  as `test` (backup `tmt-backup-pre-r75.db`).
- **r74** (published `sha-a9683df` = `edge` a9683df = #150 "Printers: change connection type,
  Centauri Carbon (COSMOS), chamber temperature", digest `sha256:1e8849520864…60423b30683`,
  2026-12-06; `edge` 1f33de5 adds docs only): change connection type on an existing printer,
  the "Centauri Carbon (COSMOS)" option (Experimental), `:PORT/path` camera addresses,
  chamber temperature for Klipper printers. No migration (journal stays at 7), no rehearsal.
  Live: health ok, no startup errors, integrity ok, sign-in page and `get-session` answer on
  both addresses. Not checked signed in. Rollback: stop, re-tag `r73` as `test` (backup
  `tmt-backup-pre-r74.db`).
- **r73** (published `sha-a78c188` = `edge` a78c188 = #148 "Snapmaker U1: run on a real
  printer, no longer experimental", digest `sha256:942ea6d78fa6…a92e14878`, 2026-12-06):
  wording only, deployed ahead of #150 while its CI ran. No migration. Live: health ok,
  integrity ok, sign-in page and `get-session` answer on both addresses. Rollback: stop,
  re-tag `r72` as `test` (backup `tmt-backup-pre-r73.db`).
- **r72** (published `sha-ca79efc` = `edge` ca79efc = #144 "Spoolman: choose per printer who
  updates the weights", digest `sha256:71ba8d5dcc01…5df30d4ab`, same as `edge`, 2026-12-05;
  `edge` 812c6ae adds docs only): each printer gets "Spoolman weights for prints on this
  printer" (same as the chapter, this app, or something else), stored in the chapter's
  settings. No migration (journal stays at 7), no rehearsal. Live: health ok, no startup
  errors, integrity ok, sign-in page and `get-session` answer on both addresses. Not checked
  signed in. Rollback: stop, re-tag `r71` as `test` (backup `tmt-backup-pre-r72.db`).
- **r71** (published `sha-70db451` = `edge` 70db451 = #140 "Snapmaker U1: the built-in camera
  on stock firmware", digest `sha256:134d99e24723…61d8dce92`, same as `edge`, 2026-12-04;
  `edge` 375bc26 adds docs only): brings #139 (Snapmaker U1 LAN option, T1 to T4 nozzles,
  slicer time and layer total for every Moonraker printer) and #140 (U1 camera stills after the
  allow-listed `camera.start_monitor` wake). No migration (journal stays at 7), no rehearsal.
  Live: health ok, no startup errors, integrity ok, sign-in page and `get-session` answer on
  both addresses. Not checked signed in; the U1 not added yet. Rollback: stop, re-tag `r70` as
  `test` (backup `tmt-backup-pre-r71.db`).
- **r70** (published `sha-f9b7cc1` = `edge` f9b7cc1, digest `sha256:befd02779cdb…0761ccc`,
  same as `edge`, 2026-12-03; f9b7cc1 has #136's code with a docs-only difference): brings
  #124 (custom part names from a file cleaned and capped), #126 (custom parts in the setup
  wizard and Studio drafts, unused filaments, change a custom part's color), #129 ("Use these
  plates" is the default, warning on a started build), #130 (plates from an unsliced project
  take their time from a print template), #131 and #133 (npm updates: better-auth 1.7.28, kit
  3.4.1, svelte 5.59.2, adapter-node 6.0.6), #132 (sliced 3MF files over the upload limit read
  in the browser, no silent upload stalls), #134, #135 (setup wizard steps one at a time,
  longer answer time for the print-geometry import) and #136 (an upload plate can go on a
  custom part). No migration (journal stays at 7), no rehearsal. Live: health ok, no startup
  errors, integrity ok; sign-in page and `get-session` answer on both addresses, a
  cross-origin sign-in POST is refused (403), a same-origin bad password gets 401. Not checked
  signed in. Rollback: stop, re-tag `r69` as `test` (backup `tmt-backup-pre-r70.db`).

## 2026-11

- **r69** (published `sha-0f432ad` = `edge` 0f432ad = #122 "Custom parts: your own name, typed
  time and grams, and a Custom parts page", digest `sha256:039fcc054fe0…03bc92`, same as `edge`,
  2026-11-23): follow-ups to #113. A custom part can be renamed, each plate takes a typed print
  time and grams, the Custom parts page (Settings menu) adds, edits and removes saved parts,
  "Update saved part" copies a build's corrections back, and plate grams and time boxes keep
  what is being typed through a refresh. No migration (journal stays at 7), no rehearsal. Live:
  health ok, no startup errors, integrity ok. Not checked signed in. Rollback: stop, re-tag
  `r68` as `test` (backup `tmt-backup-pre-r69.db`).
- **r68** (published `sha-48c1f8f` = `edge` 48c1f8f = #119 "Image build: bundle the app once on
  the build platform", digest `sha256:6e5a95724d52…5c40fc`, same as `edge`, 2026-11-23; `edge`
  1ed2cf0 adds docs only): brings #114 ("Not printing" for parts and plates, custom parts from a
  .3mf), #117 (saved custom parts for new builds) and #115 (one status badge on single-part
  plates, "Print some pieces…" in every part menu). Migrations `0005_custom_pieces` and
  `0006_custom_library` (additive: `build_custom_pieces`, `workspace_custom_pieces`,
  `build_parts.skipped`; journal 5 → 7), rehearsed on a copy of the real database: 38 → 40
  tables, all old row counts equal, integrity and foreign keys ok. Live: health ok, no startup
  errors, integrity ok. Not checked signed in. Rollback: stop, restore
  `tmt-backup-pre-r68.db`, re-tag `r67` as `test`.
- **r67** (published `sha-fbd401d` = `edge` fbd401d = #104 "Share a picture: the whole picture
  fits the preview", digest `sha256:dcf3b188eb5b…22535b`, same as `edge`, 2026-11-22; `edge`
  def4728 adds docs only): also brings #102 (section text keeps line breaks, "Try again" when
  drawing fails) and #100 (Space Coast 3D and Dancyn 3D Prints in the catalog, compact color
  picker). The first image job for fbd401d hung in build-push for 23 min and was cancelled;
  "Re-run failed jobs" built it in about 3 min. No migration (journal stays at 5), no
  rehearsal. Live: health ok, no startup errors. Rollback: stop, restore
  `tmt-backup-pre-r67.db`, re-tag `r66` as `test`.
- **r66** (published `sha-76a65c0` = `edge` 76a65c0 = #101 "Share a picture of a build's
  colors", digest `sha256:9ccc2f820513…e0a50`, 2026-11-22): also brings #98 (a pick no longer
  hides the saved color; touch is not treated as hover). Deployed while #102's image was
  still building. No migration (journal stays at 5), no rehearsal. Live: health ok, no
  startup errors. Rollback: stop, restore `tmt-backup-pre-r66.db`, re-tag `r65` as `test`.
- **r65** (published `sha-9f32307` = `edge` 9f32307 = #96 "Converted plate logs keep their pieces
  and their row", digest `sha256:d4bbd2d4e12d…aa5bf`, same as `edge`, 2026-11-21; `edge` ba3dd7d
  adds docs only): also brings #95 (logged pieces ticked and locked; "Print some…" entries move
  into the status menu). The first image job for 9f32307 hung in build-push for 25+ min and was
  cancelled; the re-run built it in 4 min. No migration (journal stays at 5), no rehearsal. Live:
  health ok, login page loads, unknown sign-in gets 401, integrity ok, no restarts. Not checked
  signed in. Rollback: stop, restore `tmt-backup-pre-r65.db`, re-tag `r64` as `test`.
- **r64** (published `sha-7efeb4d` = `edge` 7efeb4d = #94, digest `sha256:bd09e43bb8ff…e2d2d1`, same
  as `edge`, 2026-11-20): kit-first plate arranger (#92, #94) and "Print some pieces of a part"
  (#93). **Migration `0004_piece_prints`** (nullable `build_parts.printing_comps`,
  `print_runs.comps`, `printer_jobs.comps`). Backups `tmt-backup-pre-r64.db` and a tarball of
  `/data` without `migrate-rehearsal/`. Rehearsal on a copy of the backup clean: journal 4 → 5,
  38 tables, every old row count equal, integrity and foreign keys ok, no startup errors; the
  live database matched after the swap. Live: health ok, login page loads, an unknown sign-in
  gets 401. Not checked signed in. Rollback: stop, restore `tmt-backup-pre-r64.db` (move aside
  `-wal`/`-shm`), re-tag `r63` as `test`.
- **r63** (published `sha-230614a` = `edge` 230614a = #90 "Print some parts of a plate", digest
  `sha256:777bf040ee77…9a3389`, same as `edge`, 2026-11-20; `edge` 0019dd9 adds docs only): a
  plate's control gets "Print some parts…" to mark or log only some of a plate's parts as one
  print, with the printer job linked to just those parts. No migration (journal stays at 4), no
  schema, server or startup change, so no rehearsal. Live after the swap: health ok, login page
  loads, a sign-in with unknown credentials gets 401, integrity ok, no restarts. Not checked
  signed in. Rollback: stop, restore `tmt-backup-pre-r63.db`, re-tag `r62` as `test`.
- **r62** (published `sha-5290765` = `edge` 5290765 = #85 "Release 0.9.3", digest
  `sha256:bfae9a580a7d…2967bc`, same as `edge`, 2026-11-19; `edge` 74e0155 adds docs only):
  same app code as `v0.9.3` (`main` a64fa26), version 0.9.3. Adds the resource limits (#82, #84),
  the Spoolman Spare fix (#81, fixes #79) and the header detail lines (#80). No migration
  (journal stays at 4), no new environment variables, so no rehearsal. Live after the swap: health
  ok, login page loads, a sign-in with unknown credentials gets 401, integrity ok, no restarts.
  Not checked signed in. Rollback: stop, restore `tmt-backup-pre-r62.db`, re-tag `r61` as `test`.
- **r61** (published `sha-5c17a88` = `edge` 5c17a88, digest `sha256:0b130c914552…88cb1c`, same
  as `edge`, 2026-11-19; `edge` 2f89904 adds docs only): Spoolman create filaments and vendors,
  add and archive spools (#77), dependency updates (#74), empty `ORIGIN` ignored (#76; the test
  copy sets neither `ORIGIN` nor `PUBLIC_URL`). No migration, no rehearsal. Live: health ok,
  login page loads, unknown sign-in gets 401 (no origin rejection), no restarts. Not checked
  signed in. Rollback: stop, restore `tmt-backup-pre-r61.db`, re-tag `r60` as `test`.
- **r60** (published `sha-a501e5e` = `edge` a501e5e, digest `sha256:1c8cde54692b…2a7fd0`, same
  as `edge`, 2026-11-18; `edge` 2797e2d adds docs only): Spoolman filament links (#71) on top
  of 0.9.2 (#69). Migration `0003_spoolman_filaments` (new `spoolman_cache`, two
  `build_filaments` columns, `print_runs.created_at` back-filled). Rehearsal clean on a copy of
  the backup: health ok, no startup errors, 37 → 38 tables, all old row counts equal, 33/33 print
  runs back-filled (30 from `run.add` activity, 3 from the run date), integrity and foreign keys
  ok; the live database matched the rehearsal after the swap. Not checked signed in. Rollback:
  stop, restore `tmt-backup-pre-r60.db` (move aside `-wal`/`-shm`), re-tag `r59` as `test`.
- **r59** (published `sha-ce8afce` = `edge` ce8afce, digest `sha256:cfcccc683768…8fc6ac`, same
  as `edge`, 2026-11-15; `edge` 7e32917 adds docs only): build header with Stats cards on every
  build tab (#67), pinned build dates in the Stats tests (#66). No migration, no rehearsal.
  Live: health ok, login page loads, no restarts. Not checked signed in. Rollback: stop,
  restore `tmt-backup-pre-r59.db`, re-tag `r58` as `test`.
- **r58** (published `sha-a71f3ac` = `edge` a71f3ac, digest `sha256:aef697626a13…018ca5`, same
  as `edge`; CI push run green, 2026-11-15; `edge` 39b20ba adds docs only): asks before
  changing the design of a started build, with a "Colors only" option; plates no longer
  re-arrange on a started build (#58 = #56). No migration. Rehearsal clean on a copy of the
  backup (health ok, no startup errors, all 37 tables' row counts equal to the backup). Live
  after the swap: health ok, login page loads, no restarts. Not checked signed in (no UI
  check on a copy this time). The header pull request ships separately as r59. Rollback:
  stop, restore `tmt-backup-pre-r58.db` (move aside `-wal`/`-shm`), re-tag `r57` as `test`.
- **r57** (published `sha-e1e04f8` = `edge` e1e04f8, digest `sha256:db5363093c3e…5945e1`, same
  as `edge`; CI push run changes/test/e2e/image green, 2026-11-15; `edge` 11a41f6 adds docs only):
  Stats tab per build and workspace Stats page (#51); chevron on phone filament rows (#53);
  CI docs-only fast path (#54); docs (#52, #55). No migration (journal stays at 3; schema and
  row counts equal to the backup). Rehearsal clean on a copy of the backup (health ok, no
  startup errors). Checks on that copy (390, 1440, read-only, camera and non-GET API calls
  blocked): chevron on all 4 phone rows, rotates 180° when open; 8 tabs at 390, no
  horizontal page scroll. Build Stats against the Overview: 338 h logged (Overview 338.2 h),
  267 h good / 71.6 h lost (Overview 266.6 / 71.6), 9.6 kg used with 7.7 kg in parts and
  1.9 kg lost (= 500 g + 1,435 g), 22 of 33 parts (= header); failures chart lists P9 ×2,
  P16, P13 ×2; "Show data" opens a table on every chart. Workspace Stats (3/6/12/24 months):
  builds table lists the one build (no draft), printers chart the Elegoo 193.2 h and "Unknown"
  145 h (manual logs). Noted, not blocking: the failures chart leaves out a part-level
  Failed run (no plate), so its rows add up to 5 of the 6 failed prints; the tiles round
  good hours to 267 h but failed to 71.6 h; at 390 the builds table and plate-time table are
  cut off at the card edge, and the last x-axis labels overlap ("Nov 19Nov 24"). Live
  after the swap: health ok, no restarts, the running plate 16 job still linked and
  printing. Rollback: stop, restore `tmt-backup-pre-r57.db` (move aside `-wal`/`-shm`),
  re-tag `r56` as `test`.
- **r56** (published `sha-7bb5843` = `edge` 7bb5843, same digest, CI push run test/e2e/image
  green, 2026-11-15): Activity tab (#48); grams for every plate and part (#49); kept vs lost
  filament and time, Partial logs with per-part results, dated spool adds, Spare after To
  print (#50). Migrations `0001_grams_everywhere` and `0002_spool_adds` applied (journal
  1 → 3; drizzle prints no log line, checked in `__drizzle_migrations` and
  `pragma table_info`). Rehearsal clean on a copy of the backup: health ok, integrity and FK checks
  clean, row counts equal in 37 tables, `spool_adds` = `[]` on every row. Checks on that copy
  (390, 1440, read-only, camera and non-GET API calls blocked): Overview rows show Used / To
  print / Spare and the Spools total with +; history reads "Starting spools 4.9 kg", Settings
  shows the four starting counts; the 6 old Failed runs show as 500 g + 1,435 g lost
  (= 1,935 g failed), and every total matches r55 on the same backup (9.6 kg used, per-role
  used, to print, spare, ~181 h left). Only change: logged hours 338.1 h → 338.2 h
  (266.55 + 71.6, rounding). Print, Activity, Settings load without errors. Live after the
  swap: health ok, same schema and row counts, no restarts. Rollback: stop, restore
  `tmt-backup-pre-r56.db` (move aside `-wal`/`-shm`), re-tag `r55` as `test`.
- **r55** (published `sha-08e1558` = `edge` 08e1558, same digest, 2026-11-14): "Lock part color"
  locks only the tapped part, clashing added slots read "· added" (#41); Now printing keeps
  its live panel after in-app build-to-build navigation (#43); docs (#40). No migration.
  Rehearsal clean (kit marker copied in, so no reinstall line; row counts equal in 37
  tables). Checks on a copy of the live data (390, 1440): with Both sides on, one rim locked
  alone; Fire Truck added one slot "Accent PETG · added"; activity "locked the part color
  of Wheel Rims 1 and 4"; Undo restored all. Real printer printing: draft → builds menu →
  the printing build showed the live panel without a reload and requested the camera
  (blocked in the check, no printer command sent). Live build unchanged. Rollback: re-tag
  `r54` as `test`, no restore.
- **r54** (published `sha-cfac2e0` = `edge` cfac2e0, same digest, 2026-11-14): palette re-apply
  resets part colors, "Lock color", removing a used color with a replacement (#36); picker
  Type counts match the grid, phone stage credit in a band under the 3D view (#38); docs
  (#37). No migration. Rehearsal clean: health 0.9.1, row counts equal in 37 tables, the
  live build's rows identical; the kit pack reinstalled there only because a rehearsal copies
  `tmt.db` without the `uploads/kitpack` marker (live logged nothing: current on 1.0.2).
  Checks on a copy of the live data (360, 390, 1440): reset note "Resets 2 part changes ·
  2 locked kept", locked parts kept their filament on an added slot, Undo restored all;
  remove dialog (2 parts, Cancel focused, TPU slots disabled with "needs PETG", activity
  "removed …; its 2 parts now use …", no Remove on kit slots); Type counts equal the grid;
  credit band readable at 360. Found by the maintainer on the phone: #39 (lock spreads to a
  mirrored part on another color). Rollback: re-tag `r53` as `test`, no restore.
- **r53** (published `sha-296cd50` = `edge` 296cd50, same digest, 2026-11-13): 0.9.1 (#18, #19,
  #21, #22, #26, #27), picker Type filter (#32), one-piece push handle with kit pack 1.0.2
  (#33), layout-picker race fix and CI e2e limit (#35). No migration. Rehearsal clean: health
  0.9.1, "updated templates", "added 2 part rows to existing builds" (the one-piece handle,
  To print), kit pack 1.0.2 installed the model (1.0.1 before, not admin-imported) and 1 new
  geometry row (`push-handle-one-piece`), 40 admin rows kept with no `source_note` change;
  only those row counts changed. Live build unchanged apart from the new To print row.
  UI checks on a copy of the live data: all passed except "Foaming", which the catalog
  cannot show (no foaming TPU). The maintainer checked it on their phone, all good.
  Rollback: re-tag `r52` as `test`, no restore.
- **r52** (published `edge` image, 3ec52a7, 2026-11-13; tagged `edge-3ec52a7`): the first
  test-copy deploy from the `edge` channel. Plate retry keeps a live plate Printing, Printing
  takes the printer's start time, unlogged-print notice (#18); "Where is it printing?" sheet
  fits a phone with a long file name (#19); minimatch override (#21). No migration, so no
  rehearsal. The maintainer checked all four on Unraid, all passed. Rollback: re-tag `v0.9.0`
  as `test`, no restore.
- **r51** (published `latest` image = v0.9.0 = 74d9a42, 2026-11-12): the first deploy of a
  published image instead of a local build; no app-code changes from r50. No migration.
  Rollback: re-tag `r50` as `test`, no restore.
- **r50** (e4584d5, from main 9ed6906): every printer WebSocket through `ws` (1 MiB limit, no
  compression or redirects, handshake timeout; link sockets pinned to the validated
  address); Partly printed kept when a next run is taken off; grams reject text and accept a
  decimal comma; printer report issue form. No migration; `npm ci` clean, ws 8.22.1 in the
  pruned image; rehearsal clean. Live Elegoo link: connected 3 s after start, one socket,
  0 reconnects in 20 min while printing. 5 checks passed.
- **r49** (ca4d9c1, from main bec473e): Integrations is the one place to add, edit and remove
  printers (compact chooser, setup steps, auto-log, Spoolman); OctoEverywhere links for
  Klipper and OctoPrint; "Not connected" printers; one-step link when the chosen printer is
  printing; log sheet takes decimal grams and shows refusals; socket handshake, receive and
  silence limits. No migration; rehearsal clean (row counts equal). Live Elegoo link: one
  socket, 0 reconnects and no status flap in 15 min while printing. 10 checks passed.
- **r48** (c64d852, from main 1e18c6c): one status badge for plates and parts (Printing with
  a connected printer asks "Where is it printing?"), phone color picker layout, Help in the
  nav, Printers page hides unlinked prints behind a disclosure, build-details save logs only
  changed fields, public docs wording. No migration; rehearsal clean (row counts equal).
  Checks on a copy of the live data: 8 of 10 pass; failed: the log sheet's grams `step="1"`
  blocks Save with fractional slicer grams (pre-existing); open: the second link confirm.
- **r47** (0245ca8, from main c47ecca): UI only, from the maintainer's r45 phone review:
  builds-first landing, "Printing on <printer>" as the main start with a printer
  connected, Options as the designer's first tab, picker filters wrap on the phone,
  account-menu About and a footer, compact Overview filaments, 44 px Print tab buttons.
  Rehearsal clean (no upgrade line, row counts equal); 8 UI checks passed on a copy of
  the live data with the simulated printer.
- **r46** (cfe1c61, from main 2185ff4): migration squash. The 14 migrations become one
  baseline; a database at the full old chain is upgraded at startup in one transaction
  (7 tables rebuilt, journal 14 → 1), anything else refuses to start. Adds ON DELETE
  CASCADE on `templates.owner_org_id`. Rehearsal and live: one upgrade line, none on
  restart, `sqlite_master` identical to an empty install, FK and integrity checks clean,
  row counts identical in 36 tables; all build tabs checked on the rehearsal copy.
- **r45** (b9ea636, from main 7fba2db): Stage 5 pages (`/privacy`, `/terms`, build guide
  link, landing navigation), Files heading fix, version 0.9.0, Cancel-first destructive
  dialogs and focus return, design studio a11y pass, 44 px touch buttons, no stored SSO
  tokens or session IPs (startup `auth-cleanup.ts`). Rehearsal and live: one cleanup line
  (7 sessions, 0 accounts), none on restart, row counts identical in 37 tables. README
  screenshots added afterwards from a throwaway instance.
- **r44** (6ce39e3): Stage 4 finished: wave 3 (every screen on `ds-seg`/`ds-badge`/
  `ds-modal`/`ds-card`, native dialogs), old global styles deleted from `app.css`,
  `focus-trap.ts`, the legacy tab redirects and `src/lib/index.ts` deleted, one shared
  `isObj`; `three`/`pdfjs-dist` to devDependencies (image 531 → 408 MB); first Stage 5 slice
  (README and guides, `/help`, `/about`). No migration; rehearsal clean (row counts
  identical in 37 tables). Old tab URLs now 404.
- **r43** (eba0e72, CI green): Stage 4 wave 2: component styles on the design tokens,
  focus trapping with an inert background, one printer stream per chapter; agent
  definitions drop removed code. No migration or startup change; landing, Print/Files tabs
  and live printer status checked on a copy of the live data.
- **r42** (1907861): the audit so far: Stage 1 security hardening, Stage 2 phone shell and
  landing (Now printing / Next up), Stage 3 installable PWA, Stage 4 removals (prototype
  import, 3D re-orientation code), kit pack 1.0.0 out of the image, better-auth 1.7.18,
  vite 8.3.6, vitest 5, OctoEverywhere reconnect backoff (no 2 s redial loop). Migration
  0013 (`site_admin`); empty-`/data` run and rehearsal clean (14 migrations, row counts
  unchanged, kit current). Arrange for the Centauri Carbon still 21 plates, guard clean.
- **r41** (7e05586, PR #2): Elegoo printers can connect through an OctoEverywhere shared
  link (encrypted secret) instead of the LAN address, so TMT doesn't use one of the
  Centauri Carbon's limited direct connections; status and camera go via OctoEverywhere,
  no Cmd 386 on that path. No schema change, no rehearsal.
- **r40** (a9bedcb, PR #1): a plate's filament grams go only to its parts' roles (the
  sliced file put plate 15, accent PETG, on the TPU black slot: 423 g "used" with no TPU
  printed); Spoolman deduction uses the same rule. No schema change, no rehearsal.
- **r39** (9839be7, ee69a3a): security fix (a Moonraker status frame with `__proto__`
  could pollute `Object.prototype`); cancelled/failed prints that never started log no run
  or filament, part-way stops default to Failed with grams scaled by progress; collapsed
  per-plate History on the Print tab. No schema change, no rehearsal.
- **r38** (6be1868, hotfix): printer jobs auto-link only when the file name names the
  plate (the "one plate still Printing" fallback kept re-attaching prints to multi-run
  plates); "Start on <printer>" asks to confirm the plate; "Take off printer" unlinks the
  live job. No schema change, no rehearsal.
- **r37** (d1a815c): Palettes tab gets two collapsed disclosures; `/designs/[slug]` "Use
  this design" scrolls/focuses the Use card; design preview hides inactive variants (wheel
  z-fighting fixed).
- **r36** (ac72cda): printer store refetches after SSE reconnect / iOS backgrounding and
  shows load errors. Confirmed on the maintainer's phone 2026-11-10.
- **r35** (5e0535f): mobile performance (3D view-change work skipped when unchanged, WebGL
  context restore, palettes 1.6 s → 0.1 s long task, 16 px fields, gzip).
- **r34** (d6add5e): filament catalog `no-cache` + ETag (phones kept the pre-r30 catalog
  for a day under `max-age=86400`).
- **r33** (780cd6f): Palettes becomes its own tab; Schoolhouse brand chip; link sweep
  (action links → `.btn.go`/`.btn.back`/`.btn.ghost`/`.pill-link`, `.linkbtn` removed).
- **r31-r32** (24ce2b2, ef930bb): design studio redesign from the UX audit
  (`docs/dev/archive/ux-audit-design-studio-2026-11.md`): two-pane desktop, pinned phone stage,
  picker in pane, part chip, DesignActions.
- **r30** (a1a31e1): filament supplement (Schoolhouse Spools, missing Overture TPU 95A).
  SpoolmanDB upstream PR parked (needs measured spool weights).
- **r29** (9e4734f): manual plate times override file times (a sliced project had plate
  15 on the TPU slot at 32.7 h while the real PETG print took 13 h 39 m); pace compares
  each run with its own time.
- **r28** (37d63eb): Now printing card overflow on phones (`minmax(0,1fr)` tracks).
- **r26-r27** (fa831df, c1ff46d): TPU slots named by role, colored tires, preferred-brand
  list, camera collapse; look-alike swatches merged across brands.
- **r25** (ad2f8ad): choose the run on per-part plates; Activity entries link to plates
  and parts.
- **r23-r24** (294cf2b, 4751769): live printer camera on the Now printing card; Elegoo
  SDCP Cmd 386 camera enabler (the one allowed printer write).
- **r22** (ea20300): Print tab drops "Ready to print" and bulk logging; groups by Plate.
- dadd250: palette generator with locked colors; plate runs shown in a part's print log.
- **r20** (8c19157, d837760): Studio drafts (`builds.kind = 'draft'`).
- **r19** (a3465d6): log a whole plate, pace-adjusted plate times, twin-part handling and
  startup twin repair.
- **r18** (188e89f, 33b02ac): sliced files as a print template (learned per-part data).
- **r17** (87b6fc3): Files tab UX (visible sliced-file upload, compact printer summary,
  safe layout switching, "Your printers" across workspaces).
- **r16** (fb92a45): large sliced 3MF uploads (1 GB, central-directory reads).
- ae8497f: print time estimates for arranged plates; Start printing on the Print tab.
- **r14** (3a32759): build tabs reordered (Overview, Design, Print, Files, Finish, Settings).
- 5eec61a: custom filaments per workspace. c7ea111: Unraid guide and template.
- f4e7715: rigid multi-piece groups, kit pack 1.0.1. c45b1cd: edge margins, keep-outs.
  7d40f61: setup wizard, kit pack. b345442: true-outline flat fitting. 5da23aa: never
  re-orient in 3D.
- 80a2f2e: assembly, photos, handoff, printers, Spoolman (milestones 6-7). 1bb95d4: 3MF
  export. f26ceb1: 3D designer, shareable designs, 3MF plates (milestones 4-5). 27c8784:
  variants. 297a909: prototype import (milestone 3). 72ac628: multi-build, teams, live
  updates (milestone 2). ff3c770: scaffold (milestone 1).
