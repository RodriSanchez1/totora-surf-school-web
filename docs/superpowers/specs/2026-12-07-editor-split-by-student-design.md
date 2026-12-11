# Split clips by student: design

Issue: #7 ("Split clips by student for the pendrive"). Status: approved by the owner, 2026-12-07.
Builds on issue #6 (`docs/superpowers/specs/2026-12-07-editor-students-design.md`, branch `feat/editor-6`).

## Intent

Diego (Diego Venegas, head instructor) films the students, copies the footage from the camera to his
computer, and reviews it there in the editor the same day or the next (playback from the camera card
stutters). Each student takes their clips home on a pendrive, the same day or at the end of their stay,
which can be several days.

Today he sorts the clips into per-student folders by hand. The review already says who surfs in each clip.
This design lets the editor do the sorting: one folder per student, holding every day of their stay, ready
to copy to a pendrive. What is not a student's (the review work in `.analysis/`, extras and landscape clips)
goes to Diego's own record folder, where he keeps all his records (owner, 2026-12-07). The day folder is
left with only what nobody tagged.

## How it works today

- In Chrome and Edge, the reviewer opens a whole folder of clips with read and write permission in one
  prompt (`lib/review/folder.ts`: `pickFolder`, `canRead`, `askWrite`). The page remembers the folder
  (IndexedDB, `lib/review/store.ts`).
- `videosIn` walks the folder up to 4 levels deep (cameras nest clips) and skips names that start with `.`.
- The review work lives in `.analysis/` inside that folder (`lib/review/folder-store.ts`): `review.json`
  and `captures/<file>.jpg` (each capture with Diego's drawing).
- Clip tags: students (ids) and kinds `landscape`, `extras`, `delete` (`lib/review/log.ts`).
- After a successful upload to Drive, the clips marked `delete` are removed from the folder
  (`page.ts`, `removeVideos`, `forgetClips`). Without Drive there is no upload, so nothing is deleted.
- Issue #6 adds the student roster with names (`students.json` on Drive plus a device copy) and the student
  picker.

## Goals

- One action, "Repartir y archivar", empties the day's folder into one archive folder that Diego picks
  once:
  - each clip tagged with students → `Alumnos/<Name>/<YYYY-MM-DD>/`;
  - extras and landscape clips → `Registro/<YYYY-MM-DD>/extras/` and `Registro/<YYYY-MM-DD>/paisaje/`;
  - the review work `.analysis/` → `Registro/<YYYY-MM-DD>/analisis/`.
- A student who stays a week has all their days under one folder; Diego copies `Alumnos/<Name>` to the
  pendrive.
- A clip with several students goes to each of them.
- It works with and without Drive configured.
- Opening a past review is easy and loads that session's videos from wherever they went, even after the
  split. Videos whose folder or file no longer exists (a student folder deleted after the pendrive) are
  simply not shown (owner, 2026-12-07).

## Non-goals

- Copying to the pendrive. Diego drags the student's folder; the browser cannot see removable drives in a
  useful way and it is one drag.
- Moving or deleting the student folders later (end of stay cleanup). Diego does it in the file manager.
- Renaming student folders when a student is renamed in the editor (see "Folder names").
- Firefox and Safari: they cannot open a folder; the action is hidden there, as the delete-after-upload is.

## Anti-goals

- A clip is lost: removed from the day folder before every copy of it is safely in place.
- A clip is overwritten in a student folder by another one with the same name.
- The archive folder shows up again as clips in a review.
- The review of the day breaks: its tags and captures must keep making sense after the clips leave.
- An archived review that cannot be opened because one of its videos is gone.

## Constraints

- File System Access: moving a local file with `FileSystemFileHandle.move()` shipped in Chrome behind a
  flag in 2023; whether it is on by default today is unconfirmed. Moving directories is not supported.
- Clips are large (4K). Copying is slow and doubles disk use; moving within one disk is instant.
- The editor folder names no school (`src/editor/`). UI strings are Spanish (`i18n.ts`).

## Approaches considered

1. **A fixed archive folder, picked once and remembered (chosen by the owner).** Clips move to
   `Alumnos/<Name>/<date>/`. Multi-day stays stay together. One more permission prompt, the first time.
   The owner then added Diego's record folder; it lives in the same archive folder as `Registro/` (my
   call: one folder to pick and one permission instead of two).
2. Student folders inside each day's folder (`<day>/Alumnos/<Name>/`). No new permission, but a multi-day
   student must be gathered by hand.
3. Copy instead of move. The day folder stays whole, but double disk and slow with 4K. Used only for clips
   with several students.

## Design

### The archive folder

```
<archive folder>/            picked once by Diego, e.g. "Totora videos"
  Alumnos/
    Ana Pérez/
      2026-12-07/  C0231.MP4  C0232.MP4  capturas/C0232_1.jpg
      2026-12-08/  …
  Registro/                  Diego's records
    2026-12-07/
      analisis/              the day's .analysis/ (review.json, captures/)
      extras/   C0240.MP4
      paisaje/  C0201.MP4
```

- `Alumnos` and `Registro` are created on first use. The names are fixed Spanish words, not config.
- A new action in the review asks for the folder the first time (`showDirectoryPicker`, `readwrite`, its own
  picker `id` so Chrome opens it in the right place), and remembers its handle in IndexedDB next to the
  review folder's. Later uses only re-check permission (`canRead`-style, inside the tap).
- It must not be inside the day folder, nor contain it. Check with `resolve()` both ways (or `isSameEntry`);
  if it fails, say so and ask again. (Otherwise `videosIn` would find the moved clips.)
- A "change folder" link next to the action lets Diego pick another one.

### Folder names

- `Alumnos/<Name>/<YYYY-MM-DD>/<clip file name>`.
- `<Name>` is the student's name from the roster at the moment of the split, with characters that Windows
  does not allow in names (`\ / : * ? " < > |`) replaced by `-`, trimmed, no trailing dot. If two
  students have the same cleaned name, the second gets ` (<id>)` appended (my call).
- A renamed student gets a new folder on the next split; the old one stays (non-goal above). My call: rare,
  and a directory cannot be moved through the API.
- `<YYYY-MM-DD>` is the clip's own day, from the file's modified time in the configured `timeZone` (the
  same time the clip list shows). A folder holding two days splits correctly.
- Name collision inside a date folder (two cameras, same `C0231.MP4`): the newcomer gets `-2`, `-3`…
  before the extension. A file already there with the same name and the same size is taken as already
  moved (a rerun after an interruption) and not duplicated.

### What moves

- Clips with at least one student: move. With one student, a move to that student. With several, copy to
  all but the last, then move to the last; the original is gone only when every copy is written and its
  size checked.
- Clips without students tagged `extras` or `landscape`: move to `Registro/<date>/extras/` or
  `Registro/<date>/paisaje/` (`<date>` is the clip's own day). A clip with both kinds goes to `extras/`
  (my call). A clip with students and a kind goes only to the students.
- Untagged clips: stay in the day folder (my call: they were not reviewed; leaving them is how Diego
  notices).
- `.analysis/`: last, after every clip, its files are copied one by one into `Registro/<date>/analisis/`
  (same layout, `review.json` and `captures/`), sizes checked, then the original is removed. Directories
  cannot be moved through the API, and these files are small. `<date>` here is the review's day (its log
  group's date). If `Registro/<date>/analisis/` already holds a `review.json` from another review of the
  same day, the new one goes to `analisis-2/` (my call).
- Clips marked `delete`: untouched by the split (the existing delete-after-upload handles them). A clip
  marked `delete` that also has students is not split (my call: the mark wins, it was meant to go).
- The student's captures of that clip (`.analysis/captures/<capture>.jpg` whose clip is being split) are
  copied to `Alumnos/<Name>/<date>/capturas/` (my call: they are Diego's drawn analysis, small, and the
  point of the pendrive). The originals go to `Registro` with the rest of `.analysis/`.

### Move, with a fallback

`move()` when the handle has it and it works; otherwise copy (stream the `File` into
`createWritable()`) and then `removeEntry` the original. Detect once per run: try `move()` on the first
clip; on `TypeError` or `NotSupportedError` use the fallback for the rest. The user sees the same thing,
only slower.

### When it is offered

- With Drive configured: after the review has been uploaded (the uploaded log describes the clips while
  they were still there). With unuploaded changes, the button says the review must be uploaded first.
- Without Drive: any time there are tagged clips.
- A confirm dialog (existing `ConfirmDialog`) says how many clips go to how many students, how many to
  the record, and that they and the review leave this folder.
- Progress shows "n / total", like the upload. A failed file does not stop the rest; the end message lists
  the failures, which stay in the day folder.

### The review after the split

Before `.analysis/` leaves, the state records, per clip, where it went: `split: { at, to: string[] }`,
each `to` a path relative to the archive folder (`Alumnos/Ana Pérez/2026-12-07/C0231.MP4`,
`Registro/2026-12-07/extras/C0240.MP4`). A rerun after an interruption skips what is done. Once
`.analysis/` is archived, the day folder holds only untagged clips; the page closes that review and says
where it went. If the run is interrupted before `.analysis/` moves, the review is still in the day folder
and the action can run again. Once a clip has moved, the review finishes in the same archive folder,
even if the editor is closed and the default archive is changed. New splits use the new default.

### Opening an archived review

- The review gets a second way in, next to "open folder": **"Abrir una revisión"**. It uses the remembered
  archive folder (asking permission inside the tap if needed) and lists the reviews in
  `Registro/*/analisis*/`, newest first: day, number of clips, students in it (names from the roster).
- Picking one loads its `review.json` and captures, and finds each clip at the first path in its `split.to`
  that exists (`getDirectoryHandle` / `getFileHandle` step by step; `NotFoundError` = gone). Clips that
  were never split (untagged ones left in a day folder) are not found from the archive and are not shown
  (my call: the archive does not know where the day folder is).
- Clips not found are not shown, with no error; a short line says "n videos ya no están" (my call, so Diego
  knows the list is not complete).
- The review works as usual: watch, tag, draw captures, upload. Its work is saved in that `analisis*/`
  folder (the `FolderStore` rooted there instead of at `<day>/.analysis/`).
- Changing the students of an already split clip changes the record only; the file does not move again (my
  call: re-splitting from the archive is a later step if Diego needs it). The tag panel says so for split
  clips.
- The archive folder itself is never scanned by `videosIn`; clips are reached only through `split.to`.

### When it is offered

- With Drive configured: after the review has been uploaded (the uploaded log describes the clips while
  they were still there). With unuploaded changes, the button says the review must be uploaded first.
- Without Drive: any time there are tagged clips.
- A confirm dialog (existing `ConfirmDialog`) says how many clips go to how many students, how many to
  the record, and that they and the review leave this folder.
- Progress shows "n / total", like the upload. A failed file does not stop the rest; the end message lists
  the failures, which stay in the day folder.

### The review after the split

Before `.analysis/` leaves, the state records, per clip, where it went (`split: { at, to: string[] }`), so
the archived `review.json` says where every clip ended up and a rerun after an interruption skips what is
done. Once `.analysis/` is archived, the day folder holds only untagged clips; the page closes that review
and says where it went. Reopening the day folder starts an empty review of what is left (as for any folder
without `.analysis/`). If the run is interrupted before `.analysis/` moves, the review is still there and
the action can run again.

### Tests

- Pure functions (folder name cleaning, collision names, grouping by student and date, what moves) with
  Vitest.
- The split runner against the existing fake file system (`tests/fake-fs.ts`), with and without `move()`,
  an interrupted run resumed, a full collision, a failing copy that keeps the original.
- Opening an archived review against the fake file system: all clips present, some student folders
  deleted, a clip with several copies where the first is gone.
- Screenshots (`npm run shots`) of the button, the confirm, the end message and the archived-review list
  at 390 px and 1280 px.

## Left to the builder

- Where the action sits in the review UI (near the upload status is the natural place) and its exact
  wording, in Spanish.
- The IndexedDB key for the archive folder handle and the `split` field's exact shape in `state.ts`, keeping old
  `review.json` files readable.
- Whether `move()` works on Windows Chrome today: the PR lists it under "Needs the owner to test" with a
  real folder, since a fake file system cannot prove it.

## Branch

This work needs the roster names from issue #6. The branch `feat/editor-7` starts from `feat/editor-6`.
Before planning, merge `origin/feat/editor-6` into `feat/editor-7`. If issue #6's code is not complete
there yet (its plan is not fully ticked), stop: the task is blocked until it is. The PR targets `main` if
#6's PR is merged by then, otherwise `feat/editor-6`.
