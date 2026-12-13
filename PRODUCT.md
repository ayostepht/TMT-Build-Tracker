# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

This file describes the self-hosted app in this repository. The hosted public site is a
separate edition with its own repository and is not covered here.

**Primary: the maker at the printer.** A volunteer hobbyist 3D-printing parts for a MakeGood
3D TMT (toddler mobility trainer) chair. They can run a Docker container but are not a
developer. They use the app on their phone, standing at the printer, often in the middle of
something else: starting a plate, checking how far a print is, marking a plate printed or
failed, ticking off pieces.

**Secondary: the chapter lead.** The person who plans a build and follows it across a team,
mostly on a desktop: choosing the kit options and colors, laying out plates for the team's
printer beds, checking filament stock, seeing what is printed, printing, failed and left.

One person is often both (a solo maker building a chair in their own workspace).

Others who touch the product: the site admin who installs and updates the container (the
first account on an install), and viewers in a chapter who only follow progress.

## Product Purpose

TMT Build Tracker lets a team ("chapter") plan, print, assemble and hand off a build of the
MakeGood 3D TMT chair together: parts and print plates, filament colors, print logs, a 3D
color designer, 3MF export for the slicer, and optional read-only printer status.

It exists so that the planning and tracking work around a chair does not stall the build.
Success means:

- **Chairs reach children.** More finished chairs are handed off to families.
- **A team stays in step.** Anyone in a chapter can see at any moment what is printed, what
  is printing, what failed and what is left.
- **New makers succeed alone.** Someone who can run a Docker container gets from an empty
  install to a planned, printable build without help.
- **Fewer wasted prints.** The right plates, the right filament and the right amounts: fewer
  failed or duplicate prints and less filament bought by mistake.

## Positioning

It is built for one kit, the MakeGood 3D TMT chair, and knows it in detail: every part, its
print orientation, the plates it goes on, the filament roles and how much each needs. The
kit ships installed (a kit pack with the model and print geometry), so a new install has a
plannable chair with nothing to upload. A general print farm manager or project tracker
cannot say that.

It is self-hostable and open source (MIT), runs as a single container with a data folder,
and never controls a printer: it only reads status.

## Operating Context

- **At the printer, on a phone.** Short visits, one hand, sometimes poor light. The maker
  starts the print at the printer itself, then tells the app which plate is printing and
  where. The app can be installed to the home screen.
- **At a desk, planning.** The setup runs in five steps: Template, Options, Colors, Files,
  Export. The lead picks filaments per color slot, sees the chair in those colors in 3D,
  checks stock against what the build needs, arranges parts on plates for a bed size and
  exports a plate as a 3MF.
- **In the slicer.** Exports open in Elegoo Slicer, OrcaSlicer, Bambu Studio and others. A
  sliced file can be uploaded back so the app knows the real plates, times and grams.
- **Alongside the printer.** Optional connections show status, progress, temperatures and a
  camera tile next to each plate: Elegoo, Klipper (Moonraker), Snapmaker U1, OctoPrint and
  Bambu Lab in LAN mode, or a link through OctoEverywhere. Spoolman can supply filament
  stock. A printer that is not connected can still be logged by hand.
- **With the MakeGood maker guide.** The guide PDF is not bundled; the app refers to its
  page numbers and links to it.
- **On a home server.** Installed with Docker (or the Unraid template), usually on a LAN or
  behind a reverse proxy. The app sends no email: invitations and password resets are links
  someone copies.

## Capabilities and Constraints

Capabilities:

- Accounts with email and password or single sign-on (OIDC); personal workspaces and
  chapters with owner, editor and viewer roles; invitations by copyable link.
- Builds that follow each part and plate from "to print" through printing, printed, failed
  and assembled, to the hand-off; a print log with undo; an activity list; live updates for
  everyone looking at the build.
- A print planner, plate arranger and 3MF export; upload of sliced 3MF files.
- A color design studio with a 3D chair viewer, palettes, a filament catalog (SpoolmanDB
  plus a supplement), the maker's own filaments, and a design gallery.
- Custom parts, parts marked "not printing", a part split over several plates, tires printed
  in batches.
- An in-app Help page; a kit admin area for the site admin.

Constraints:

- **Parts are never re-oriented in 3D.** They keep the face-down orientation of their source
  file; the arranger only rotates them flat on the bed. A part that does not fit is reported
  as oversize, with advice.
- **Printers are read-only.** The app never starts, stops, pauses, moves or heats a printer.
- **Template, design and build are separate.** A template is a printable kit with generic
  filament roles (primary, accent, soft, tire). A color design maps roles to filaments. A
  build belongs to a team, takes a snapshot of a design and holds all progress.
- **Permissions are enforced on the server** for every change; hiding a control is not
  access control.
- **A single `docker run` with an empty data folder must work**, with no further setup.
- No email sending.
- New features start in this self-hosted edition.

Terminology to keep: chapter (a team), build, template, color design, plate, part, piece,
color slot or role, kit pack, workspace, hand-off, site admin.

Undecided or unproven:

- Pre-release (0.x), in public testing. Data formats are stable; details may change before
  the first stable release.
- The OctoPrint and Bambu Lab connections have not been run against real printers and are
  marked Experimental in the app.
- Only x86-64 has been run by the project; the arm64 image is published but unconfirmed.
- Phones other than an iPhone have had little testing.

## Brand Commitments

- Name: **TMT Build Tracker**; short name on a home screen: **TMT Builds**.
- Always credit MakeGood for the chair design and files (CC0). The one-piece push handle by
  jeepxj is CC BY-NC and is credited wherever it appears.
- Voice: plain words for makers, not developers. Say what the app does and what it never
  does. No marketing claims.
- Existing assets: app icons and favicon in `static/icons/` and `static/`.

## Evidence on Hand

- Screenshots of the real app in `docs/images/` (color designer, plate arranger,
  Integrations page, "Where is it printing?" dialog, a phone showing a printing plate).
- A local demo with sample data (`npm run preview:demo`).
- Public guides in `README.md` and `docs/guides/`; release notes in `CHANGELOG.md`.
- The MakeGood design on MakerWorld (linked from the README).
- Not on hand, and not to be invented: testimonials, user counts, numbers of chairs built,
  photos of children or families, names of recipients or hospitals.

## Product Principles

1. **The phone at the printer comes first.** Every status change must be quick and certain
   with one hand; desktop planning views must not make the phone worse.
2. **The app reports, the maker acts.** It never touches a printer or re-orients a part; it
   says plainly what it knows, what it guessed and what it could not do.
3. **Everyone sees the same build.** One shared state per build, updated live, with a record
   of who did what and a way to undo it.
4. **Nothing to set up before the first build.** The kit is already there; options have
   working defaults; an install needs no developer.
5. **Honest about what is unproven.** Experimental connections and untested paths are
   labelled as such, in the app and in the docs.

## Accessibility & Inclusion

No named standard has been chosen (best effort). Practices already in place and to keep:
touch targets of at least 44 px on touch screens, form fields at 16 px on touch screens so
the phone does not zoom, visible field borders (3:1), focus rings, live regions for changes
the maker did not cause, and both a light and a dark theme.
