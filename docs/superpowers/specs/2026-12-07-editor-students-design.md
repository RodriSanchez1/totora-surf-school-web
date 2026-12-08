# Students in the editor: design

Issue: #6 ("Sessions and students in the editor"). Status: approved by the owner, 2026-12-07.

## Intent

Today Diego (Diego Venegas, the school's founder and head instructor) films each student, then analyzes
the footage with them. That analysis is lost: nothing records it. The sessions site exists so that every
student keeps a record of their sessions and of what Diego saw.

For that, each clip must be tagged with the right student the first time Diego watches and classifies it,
the same day as the session or the next. Diego does not touch the repo. So a new student is added **from
the editor, by Diego, at the moment he needs to tag them**. Students change every week (people on holiday
take a few classes), so the list grows to dozens, then hundreds.

## How it works today

- `students` in `sesiones/src/data/editor.yaml` is read at build time (`src/editor/config.ts`). Adding a
  student means editing the YAML, `npm run avatars`, push to `main`, deploy.
- The list feeds two places, both rendered at build time as checkbox chips: "En el agua" in each footage
  card (`components/FootageCard.astro`) and the tagging panel of the review (`components/VideoReview.astro`,
  read back by `lib/review/page.ts` through the chips, e.g. `surfersOf`, `chips()`).
- Logs and meta files store only the student `id` (`lib/review/log.ts`, `lib/footage.ts`).
- Avatars are files `public/avatars/<id>.svg` made at build by `scripts/avatars.mjs` (DiceBear
  `adventurer`, seeded by name). `components/Avatar.astro` points at that file.
- A session is already modeled: a footage card is date + morning/afternoon + spot + students in the water;
  two sessions on one day are two cards; `mergeFootage` joins equal ones. Issue #6's second question is
  answered by that; this design does not change it.
- Drive is not set up yet (`drive` block absent; owner task env-8). The Drive scope is `drive.file`.

## Goals

- Diego adds a new student from the editor in a few seconds: type the name, confirm. The student can be
  tagged right away.
- The student list lives in one file in the shared Drive folder, so the analysis and the site (issues #9,
  #10) read the same list later.
- Picking a student stays fast with hundreds of them: a search box, not a wall of chips.
- The editor keeps working with no network and with no Drive configured (today's state): the list is kept
  on the device and reaches Drive once Drive works.

## Non-goals

- Deleting students. Ids are in logs and meta files; a deleted id would leave orphans. (A rename is in
  scope.)
- Student data beyond the name: no contact data, no age, no level.
- Reading the list from the site build or the analysis pipeline (issues #9 and #10). This design only fixes
  the file's format so they can.
- A separate "create session" screen. The footage card already is one.
- A database. The owner may move the list to SQLite later; the design keeps the storage behind one small
  interface so that move touches one module, and goes no further.

## Anti-goals

- Diego has to ask someone, or wait for a deploy, before he can tag a new student.
- The same person ends up as two students because the second time Diego did not find them and added them
  again.
- Two devices overwrite each other's additions.
- A student added on the device is lost because Drive was off or the browser was offline.

## Constraints

- Drive scope `drive.file`: the app sees only files it created or that were opened with it. The roster
  file is created by the editor. One Google account (Diego's) is the expected writer. If a second account
  must read it, it is a risk the builder must check (see "Left to the builder").
- `drive` is optional in the config. Without it there is no login and nothing is uploaded; the roster must
  still work, on the device only.
- Editor UI is Spanish only (`i18n.ts`, `es`). New strings go there.
- The editor folder names no school (decoupled editor, issue #3): no "Totora" in `src/editor/`.
- Repo docs and code comments in English.

## Approaches considered

1. **A roster file in the Drive folder, cached on the device (chosen by the owner).** The editor reads it
   when it opens and writes it when Diego adds or renames someone. A copy on the device covers offline use
   and the no-Drive case. The analysis and site read the same file. Works for real only after env-8.
2. Roster only on the device; each upload carries the new students and the analysis rebuilds the list.
   No Drive file, but two devices drift apart and a rename is hard to carry.
3. Keep the YAML and have someone add students. Rejected: Diego tags before anyone could add them.

## Design

### The roster file

`students.json` at the root of the configured Drive folder (`drive.folderId`):

```json
{
  "version": 1,
  "students": [
    { "id": "ana-perez", "name": "Ana Pérez", "color": "sky", "added": "2026-12-07T10:42:00-05:00", "updated": "2026-12-07T10:42:00-05:00" }
  ]
}
```

- `id`: `[a-z0-9-]+`, made from the name when the student is added (lowercase, accents stripped, spaces to
  `-`), with `-2`, `-3`… if taken. It never changes, a rename keeps it.
- `color`: one of `ACCENTS`. Auto-assigned on add, the least used one (ties: `ACCENTS` order). Diego does
  not choose it (my call: one less step).
- `added`: ISO time on the device. Order and "recent" use it.
- `updated`: ISO time of the last rename (equal to `added` until then). The merge uses it.
- Unknown fields are kept on rewrite (a later version or the pipeline may add some).

### Sources and merge

The editor's roster is the union, by `id`, of:

1. `students` from `editor.yaml` (still valid; a seed, and how a developer adds someone in bulk);
2. the device copy;
3. `students.json` from Drive, when Drive is configured and the user is logged in.

For an id in several sources, the one with the latest change wins for `name`; YAML entries never override a
name changed in the editor (my call). Each record carries `updated` (ISO) next to `added` for that.

### Writing

- Add or rename: write the device copy at once, mark it pending, and, when logged in, read
  `students.json`, merge, write it back. Read-merge-write keeps two devices from overwriting each other.
- If the Drive write fails (offline, expired login), it stays pending and is retried on the next login,
  next page load, and before each upload of a review or an audio (the upload needs the students it names).
- If `students.json` does not exist, the first write creates it.

### Storage behind one interface

A `RosterStore` with `load()` and `save(students)`, two implementations: device (IndexedDB, the same way
`lib/review/store.ts` keeps its state) and Drive (on top of `lib/audio/google.ts`). Pure functions (make
id, pick color, merge) live apart and are unit-tested. Moving to SQLite later means a third
`RosterStore`.

### Picking and adding: one student picker

The build-time chip lists in the footage card ("En el agua") and in the tagging panel become one client
component, the student picker:

```
En el agua
[ buscar o agregar…              ]
 (●Ana Pérez ✓) (●Luis ✓) (●Marta)       ← selected first, then recent
 + Agregar «Mar» como alumno nuevo       ← shown when the text matches no one exactly
```

- Typing filters by name, accent- and case-insensitive.
- With an empty box it shows the selected ones, then the most recent (added or tagged) up to a short
  limit; the search reaches everyone.
- The last line adds the typed name as a new student and selects them. If the name is close to an existing
  one (same name without accents, or one starts with the other), it shows that student first so Diego
  picks instead of duplicating (my call on the rule; the builder may refine it).
- In the tagging panel, the students ticked "en el agua" on any footage card of this talk come first.
- Renaming: a small edit action on a student in the picker (name only).
- Keyboard: Enter picks the first match or adds; the existing review keys keep working (`ReviewKeys.astro`).

### Avatars

New students have no file in `public/avatars/`. The editor draws their avatar in the browser with the same
DiceBear `adventurer` style and seed (name) and colors as `scripts/avatars.mjs`, so it matches what the
build would make. YAML students keep their files. (Today `@dicebear/*` are dev dependencies; they move to
dependencies, or the builder picks a lighter way with the same result.)

### Demo and design pages

`VideoReview` in demo mode and `/design/` keep showing sample students without Drive or IndexedDB writes.

## Left to the builder

- Check how `drive.file` behaves for `students.json` read by a second Google account of the same app. If it
  cannot see it, write it down in `sesiones/AGENTS.md` (one writer account) rather than widen the scope.
- How the client finds `students.json` in the folder (search by name and parent, keep the file id on the
  device).
- The picker's exact limit of recent students and its look within the current theme (Marejada).
- How the pending-write state shows, if at all (a small mark next to the upload button is enough).
- Tests: pure functions with Vitest; IndexedDB and Drive through the existing fakes pattern
  (`tests/fake-fs.ts`, `tests/store.test.ts`, `tests/upload.test.ts`).
- Screenshots (`npm run shots`) of the editor at 390 px and 1280 px with an empty roster, a few students and
  a hundred.
