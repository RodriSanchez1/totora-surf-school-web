# Split clips by student and archive the review: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One action, "Repartir y archivar", moves each tagged clip of a day folder into `Alumnos/<Name>/<date>/` or `Registro/<date>/{extras,paisaje}/` of an archive folder Diego picks once, archives `.analysis/` to `Registro/<date>/analisis*/`, and a second action, "Abrir una revisión", reopens an archived review from wherever its clips went.

**Architecture:** Pure planning (which clip goes where, folder names) in `split-plan.ts`; File System Access primitives (find a path, place a file with move-or-copy, copy a tree, nesting check) in `archive-fs.ts`; the run itself in `split.ts`; reading archived reviews in `archived.ts`. `page.ts` only wires them to two new buttons, the existing `ConfirmDialog` and the message toast. Every file operation is tested against `tests/fake-fs.ts`, extended with `move()`, `resolve()` and failing writes.

**Tech Stack:** Astro 7, TypeScript, Vitest, File System Access API (Chrome/Edge), IndexedDB (`fake-indexeddb` in tests).

**Spec:** `docs/superpowers/specs/2026-12-07-editor-split-by-student-design.md`

All paths below are relative to `sesiones/` unless they start with `docs/`. Run every command from `sesiones/` (`nvm use` first: Node 24).

## Global Constraints

- `src/editor/` imports nothing from outside itself and names no school (`tests/editor-boundary.test.ts`).
- UI strings are Spanish, in `src/editor/i18n.ts`; code, identifiers, comments and commits in English.
- Fixed folder names, not config: `Alumnos`, `Registro`, `extras`, `paisaje`, `analisis`, `capturas`.
- Characters replaced by `-` in a student folder name: `\ / : * ? " < > |` (and control characters); trimmed; no trailing dot.
- Same cleaned name for two students: the second gets ` (<id>)` appended. "Second" is by whole-roster order (`roster.list()`), never by who is tagged that day, so a student's folder name is stable across days.
- Collision in a target folder: `C0231.MP4` → `C0231-2.MP4`, `-3`…; a file already there with the same name, the same size and the same first and last 64 KB is taken as already placed. A 0-byte file there (a cut copy) counts as free and is overwritten.
- `split.to` paths and the archived `review.json` always come from the in-memory state the run built, never from a copy of a file the page may have rewritten.
- A clip's `<date>` is `dayIn(timeZone, entry.filmedAt)` (the time the clip list shows); the review's `<date>` is its log group's talk date.
- The original clip is removed only after every copy is written and its size checked.
- `move()` is tried on the first clip; `TypeError` or `NotSupportedError` switches the rest of the run to copy + `removeEntry`.
- Old `review.json` files (without `split`) stay readable.
- Both new actions are hidden where `showDirectoryPicker` is missing (Firefox, Safari).
- Verify with `npm run check && npm test && npm run build`; visual changes need `npm run shots` and a look.

## Review Focus

1. Two students whose cleaned names match only after cleaning or by case (`Ana/Pérez` and `ana-pérez`): Windows folders are case-insensitive, so they must get different folders. Test in Task 1.
2. A run cut after the copies but before the original was removed: the rerun must not write `-2` duplicates and must remove the original. Test in Task 3.
3. The archive folder picked as the day folder itself, inside it, or containing it: refused before anything moves. Test in Task 2.
4. A second review of the same day archived later: goes to `analisis-2/`; a rerun of the same review after a cut during the `.analysis/` copy reuses its own `analisis*/` instead of making a new one. Test in Task 3.
5. A clip whose name exists in two subfolders (not in `uniqueDirs`) or whose copy fails: it stays, is listed, and `.analysis/` stays in the day folder so the review is still there for a rerun. The repeated-name case gets its own message (rename one copy), since a rerun cannot fix it. Test in Task 3.
6. Diego opens or plays a clip while the split runs: nothing may write `.analysis/` or hold a clip file open meanwhile. The page treats the split like an upload (Task 6).

## Calls made in this plan (beyond the spec)

- Clips marked `delete` that are still in the folder (no Drive, or the delete was denied or failed) keep their marks: after `.analysis/` is archived, the run writes a fresh day-folder `.analysis/review.json` holding only those clips' tags (and, if there were uploads, one upload entry whose `clips` are those tags, so they do not count as pending). The spec says they are untouched; without this their marks would leave with the review.
- An archived review remembers each clip's original `lastModified` (`SplitRecord.modified`), so clips without camera metadata keep their time after a copy, and loads each clip under its original name even when it landed as `-2`.
- If any clip fails, `.analysis/` is not archived: the review stays in the day folder, the message lists the failures, and the action can run again (rerun skips what is done). The spec only says failures stay; moving the review without them would leave them untagged.
- A tagged student id missing from the roster uses the id as the folder name.
- Clips tagged only `extras`/`landscape` get no capture copies (their captures go with `.analysis/` to `Registro`).
- In an archived review, delete-after-upload and the split action are off (no day folder; re-splitting is a later step).
- The split action sits in the top bar next to "Abrir carpeta" (it must work without Drive, where the outbox panel has no foot); "Cambiar carpeta de archivo" sits in the archived-review dialog and next to the split button on wide screens. No proposal page (AGENTS rule 5): the spec left placement to the builder and only existing components and button styles are used; the PR lists it for the owner to look at.
- The confirm uses the existing `ConfirmDialog` with its red button, as the spec says. Its badge is the trash icon; the PR asks the owner whether a move deserves its own badge.

---

### Task 1: Split plan and state (pure)  ·  Sonnet

**Files:**
- Create: `src/editor/lib/review/split-plan.ts`
- Modify: `src/editor/lib/review/state.ts` (add `SplitRecord`, `split?` field, `markSplit`, accept `split` in `parseState`)
- Test: `src/editor/tests/split-plan.test.ts`, `src/editor/tests/review-state.test.ts` (add cases)

**Interfaces:**
- Produces (state.ts):
  - `export interface SplitRecord { at: string; to: string[]; modified: number }` — `to` = paths relative to the archive folder, joined with `/`; `modified` = the clip's `lastModified` before it left.
  - `reviewId(state: FolderState): string | null` — `state.uploads[0]?.group ?? state.draft?.log.group ?? null`: the same review across reruns.
  - `FolderState.split?: Record<string, SplitRecord>` (by clip file name; optional so old files parse).
  - `markSplit(state: FolderState, clip: string, record: SplitRecord): FolderState`
  - `allCaptures(state: FolderState): CaptureEvent[]` — draft captures then uploaded ones (move the page's local helper logic here).
- Produces (split-plan.ts):
  - `export const ALUMNOS = 'Alumnos', REGISTRO = 'Registro', EXTRAS = 'extras', PAISAJE = 'paisaje', ANALISIS = 'analisis', CAPTURAS = 'capturas';`
  - `safeName(name: string): string`
  - `studentFolders(students: { id: string; name: string }[], extra: string[]): Map<string, string>` — folder name for every roster student (suffixes decided in roster order), then for each id in `extra` not in the roster (folder = `safeName(id)`).
  - `leftover(state: FolderState): FolderState | null` — the state that stays in the day folder after the archive: only the clips marked `delete` (see "Calls made"), or `null` when there are none.
  - `numbered(name: string, n: number): string`
  - `export interface SplitItem { clip: string; day: string; targets: string[][]; captures: string[] }` — `targets` are folder paths (no file name) relative to the archive; `captures` are capture file names to copy into each student target's `capturas/`.
  - `planSplit(clips: { name: string; day: string }[], state: FolderState, folders: Map<string, string>): SplitItem[]`
  - `export interface SplitSummary { clips: number; students: number; record: number }` and `summarize(items: SplitItem[]): SplitSummary` (`clips` = items going to students, `students` = distinct student folders, `record` = items going to `Registro`).
  - `reviewDay(state: FolderState, fallback: string): string` — last upload's `talkDate`, else the draft's, else `fallback`.

- [x] **Step 1: Write the failing tests** in `split-plan.test.ts`:

```ts
it('cleans names for Windows', () => {
  expect(safeName('Ana/Pérez')).toBe('Ana-Pérez');
  expect(safeName(' Leo: "el" <rápido>? ')).toBe('Leo- -el- -rápido--');
  expect(safeName('Juan.')).toBe('Juan');
  expect(safeName('a\\b|c*d')).toBe('a-b-c-d');
});
it('gives the second of two equal folder names its id, ignoring case, by roster order', () => {
  const roster = [{ id: 'ana', name: 'Ana/Pérez' }, { id: 'ana-2', name: 'ana-pérez' }, { id: 'leo', name: 'Leo' }];
  const m = studentFolders(roster, ['ghost', 'leo']);
  expect([...m]).toEqual([['ana', 'Ana-Pérez'], ['ana-2', 'ana-pérez (ana-2)'], ['leo', 'Leo'], ['ghost', 'ghost']]);
  // Stable whoever is tagged: ana-2 alone still gets its suffix.
  expect(studentFolders(roster, []).get('ana-2')).toBe('ana-pérez (ana-2)');
});
it('numbers colliding names before the extension', () => {
  expect(numbered('C0231.MP4', 1)).toBe('C0231.MP4');
  expect(numbered('C0231.MP4', 2)).toBe('C0231-2.MP4');
  expect(numbered('clip', 3)).toBe('clip-3');
});
```

`planSplit` cases, with a state built from `emptyState()`: clips `a.MP4` (surfers `['ana','leo']`), `b.MP4` (`kinds: ['extras','landscape']`), `c.MP4` (`kinds: ['landscape']`), `d.MP4` (surfers `['ana']`, kinds `['delete']`), `e.MP4` (untagged), `f.MP4` (surfers `['leo']`, kinds `['extras']`), `g.MP4` (surfers `['ana']`, already in `state.split`); a draft capture `{ clip: 'a.MP4', file: 'x_cap-1.jpg' }` and an uploaded one `{ clip: 'a.MP4', file: 'x_cap-2.jpg' }`; days `2026-12-07` except `c.MP4` on `2026-12-08`:

```ts
expect(planSplit(clips, state, folders)).toEqual([
  { clip: 'a.MP4', day: '2026-12-07', targets: [['Alumnos', 'Ana', '2026-12-07'], ['Alumnos', 'Leo', '2026-12-07']], captures: ['x_cap-1.jpg', 'x_cap-2.jpg'] },
  { clip: 'b.MP4', day: '2026-12-07', targets: [['Registro', '2026-12-07', 'extras']], captures: [] },
  { clip: 'c.MP4', day: '2026-12-08', targets: [['Registro', '2026-12-08', 'paisaje']], captures: [] },
  { clip: 'f.MP4', day: '2026-12-07', targets: [['Alumnos', 'Leo', '2026-12-07']], captures: [] },
]);
expect(summarize(items)).toEqual({ clips: 2, students: 2, record: 2 });
```

`reviewDay`: with two uploads → the last one's `talkDate`; with only a draft → its `talkDate`; empty → the fallback.

`leftover`: a state with `d.MP4` marked `delete` (plus surfers), `a.MP4` tagged, a draft and one upload → `{ version: 1, clips: { 'd.MP4': … }, draft: null, uploads: [{ ...lastUpload, captures: [], clips: { 'd.MP4': … } }] }` and `pendingCount` of it is 0; no marked clips → `null`; marked clips and no uploads → `uploads: []`.

In `review-state.test.ts`: `markSplit` adds the record without touching `clips`; `parseState` of a version-1 file without `split` returns no `split`; with `split` it is kept; `reviewId` prefers the first upload's group, then the draft's, else `null`.

- [x] **Step 2: Run to see them fail.** `npx vitest run src/editor/tests/split-plan.test.ts src/editor/tests/review-state.test.ts` → FAIL (module not found / not exported).

- [x] **Step 3: Implement** in `state.ts` then `split-plan.ts`. `safeName`: replace `/[\\/:*?"<>|\u0000-\u001f]/g` with `-`, trim, strip trailing dots and spaces, `''` → `'-'`. `studentFolders` compares cleaned names with `toLocaleLowerCase()`. `planSplit` keeps the order of `clips` and skips: `delete` kind, entries already in `state.split`, untagged clips. Captures are `allCaptures(state)` of that clip, only when it goes to students. Point the page's own `allCaptures()` at the new export.

- [x] **Step 4: Run.** Same command → PASS. Then `npm test` → all pass.

- [x] **Step 5: Commit.** `git add -A src/editor && git commit -m "Plan where each tagged clip goes in the archive"`

### Task 2: Archive file operations  ·  Sonnet

**Files:**
- Modify: `src/editor/tests/fake-fs.ts`
- Create: `src/editor/lib/review/archive-fs.ts`
- Test: `src/editor/tests/archive-fs.test.ts`

**Interfaces:**
- Consumes: `numbered` (Task 1).
- Produces (fake-fs.ts):
  - `new FakeDir(name, options?: { move?: boolean })` — children created through it inherit `move`. With `move: true` (default `false`) its file handles have `move(dest: FakeDir, newName: string): Promise<void>`.
  - `FakeDir.failWrites: Set<string>` (static) — a write to a file of that name throws on `close()` and leaves the target unchanged.
  - `resolve(other): Promise<string[] | null>` (`[]` for itself, the path for a descendant, `null` otherwise) and `isSameEntry(other): Promise<boolean>` (identity).
  - `removeEntry(name, options?: { recursive?: boolean })` — a non-empty folder without `recursive: true` throws `InvalidModificationError`, like Chrome.
  - Like Chrome, `getFileHandle(name, { create: true })` leaves a 0-byte file even when the write that follows fails.
  - Files keep a `lastModified` (constructor option of the stored entry or `Date.now()`); `getFile()` returns it.
- Produces (archive-fs.ts):
  - `pickArchive(): Promise<FileSystemDirectoryHandle>` — `showDirectoryPicker({ id: 'video-editor-archive', mode: 'readwrite' })`.
  - `dirAt(root: FileSystemDirectoryHandle, path: string[], create: boolean): Promise<FileSystemDirectoryHandle | null>` — `null` when a step is missing (`NotFoundError` / `TypeMismatchError`) and `create` is false.
  - `fileAt(root: FileSystemDirectoryHandle, path: string[]): Promise<File | null>` — last element is the file name.
  - `apart(a: FileSystemDirectoryHandle, b: FileSystemDirectoryHandle): Promise<boolean>` — true when neither is the other nor inside it (`resolve` both ways; without `resolve`, `isSameEntry`).
  - `export interface Mover { canMove: boolean | null }` — `null` = not tried yet; shared across a run.
  - `placeFile(from: FileSystemDirectoryHandle, name: string, to: FileSystemDirectoryHandle, mode: 'copy' | 'move', mover: Mover): Promise<string>` — returns the name it has in `to`.
  - `copyTree(from: FileSystemDirectoryHandle, to: FileSystemDirectoryHandle, skip?: string[]): Promise<void>` — every file, recursively, sizes checked, overwriting what is there; names in `skip` (top level only) are left out.
  - `writeText(dir: FileSystemDirectoryHandle, name: string, text: string): Promise<void>` — writes and checks the size.

- [x] **Step 1: Write the failing tests** in `archive-fs.test.ts` (fake fs only):
  - `placeFile` copy: source stays, target has the same bytes, returns `'C1.MP4'`.
  - `placeFile` move with `move: true`: source gone, target present, `mover.canMove === true`.
  - `placeFile` move where the handle has no `move` (default fake) → copy + remove, `mover.canMove === false`; a later call does not try `move` (spy).
  - `move()` that throws `new DOMException('x', 'NotSupportedError')` → falls back, same result.
  - `move()` that throws any other error (e.g. `InvalidModificationError`) while the source is still there and the target absent → falls back too.
  - Collision: target holds `C1.MP4` with other bytes of another size → returns `'C1-2.MP4'`; same size but different first bytes → `'C1-2.MP4'`; same bytes → returns `'C1.MP4'`, writes nothing, and in `move` mode removes the source.
  - A 0-byte `C1.MP4` in the target (a cut copy) → overwritten, returns `'C1.MP4'`.
  - Failing write: `FakeDir.failWrites.add('C1.MP4')` → `placeFile(..., 'move', ...)` rejects, the source is still there, and no `C1.MP4` is left in the target (clear the set in `afterEach`).
  - The fake's `removeEntry` on a non-empty folder without `recursive` throws.
  - `apart`: same dir → false; archive inside day → false; day inside archive → false; siblings → true.
  - `copyTree`: `review.json` and `captures/a.jpg` end up under the target with the same sizes; the source is untouched.
  - `dirAt` with `create: false` on a missing step → `null`; `fileAt` on a missing file → `null`.

- [x] **Step 2: Run to see them fail.** `npx vitest run src/editor/tests/archive-fs.test.ts` → FAIL.

- [x] **Step 3: Extend `fake-fs.ts`, then implement `archive-fs.ts`.** `placeFile`: for `n = 1, 2, …` take `numbered(name, n)`; missing or 0 bytes → use it; same size and same first and last 64 KB as the source (`file.slice(...).arrayBuffer()`) → already placed (in `move` mode remove the source, return); otherwise → next `n`. Move: when `mover.canMove !== false` and the handle has `move`, try it; `TypeError`/`NotSupportedError` → `mover.canMove = false` and fall back; any other error → fall back for this file if the source is still there and the target absent, else rethrow; success → `mover.canMove = true`. Copy: `createWritable()`, `write(file)`, `close()`; if any of these throws, remove the target (ignore `NotFoundError`) and rethrow. After either, read the target's size; a mismatch removes the bad target and throws. The fallback move removes the source only after that check. The existing `review-folder-store.test.ts` must still pass with the changed fake.

- [x] **Step 4: Run.** Same command → PASS; `npm test` → all pass.

- [x] **Step 5: Commit.** `git add -A src/editor && git commit -m "Add archive file operations with move fallback"`

### Task 3: The split run  ·  Sonnet

**Files:**
- Create: `src/editor/lib/review/split.ts`
- Test: `src/editor/tests/split.test.ts`

**Interfaces:**
- Consumes: `SplitItem`, `ANALISIS`, `CAPTURAS`, `REGISTRO`, `leftover` (Task 1); `markSplit`, `reviewId`, `parseState`, `FolderState` (Task 1); `placeFile`, `dirAt`, `copyTree`, `writeText`, `Mover` (Task 2); `ANALYSIS_DIR` from `folder-store.ts`.
- Produces:

```ts
export interface SplitRun {
  /** The day folder: holds .analysis/. */
  day: FileSystemDirectoryHandle;
  /** Clip file name → the subfolder that holds it (uniqueDirs). A clip missing here fails. */
  dirs: Map<string, FileSystemDirectoryHandle>;
  archive: FileSystemDirectoryHandle;
  items: SplitItem[];
  state: FolderState;
  /** 'YYYY-MM-DD' for Registro/<date>/analisis*. */
  reviewDay: string;
  /** Writes the state to the day folder's .analysis/review.json. Must reject when the write fails. */
  save(state: FolderState): Promise<void>;
  onProgress(done: number, total: number): void;
  now?: () => string;
}
export interface SplitResult {
  state: FolderState;
  done: string[];
  failed: string[];
  /** Of failed: names in two subfolders of the day folder (not in dirs); a rerun cannot fix them. */
  repeated: string[];
  /** Where .analysis/ went, e.g. 'Registro/2026-12-07/analisis-2'; null when it stayed in the day folder. */
  analysis: string | null;
  /** The archive step itself threw (clips were all placed); the review is still in the day folder. */
  analysisError: unknown | null;
}
export function runSplit(run: SplitRun): Promise<SplitResult>;
```

- [x] **Step 1: Write the failing tests** in `split.test.ts`, building a day folder `day/` with `.analysis/review.json`, `.analysis/captures/x_cap-1.jpg`, clips in `day/` and in `day/sub/`, and an archive `arch/` (separate fake roots):
  - One student, one clip: clip under `Alumnos/Ana/2026-12-07/`, gone from the day folder; `x_cap-1.jpg` under `Alumnos/Ana/2026-12-07/capturas/`; `.analysis` gone from the day folder and its files under `Registro/2026-12-07/analisis/` (with `captures/x_cap-1.jpg`); `result.state.split['a.MP4']` is `{ at, to: ['Alumnos/Ana/2026-12-07/a.MP4'], modified: <the source's lastModified> }`; the archived `review.json` parses to `result.state` (it is written from memory, even when `save` wrote something else).
  - `save` rejects → that clip is in `failed` (its file already placed stays placed; rerun takes it as already placed) and `.analysis/` stays.
  - A clip marked `delete` (with surfers) in the folder: untouched, and after the run the day folder has a fresh `.analysis/review.json` equal to `leftover(state)`; without marked clips there is no `.analysis/` left.
  - Two students: a copy in each folder, the original gone, `to` lists both in item order.
  - Extras clip → `Registro/2026-12-07/extras/`; landscape → `paisaje/`.
  - With and without `move` support (run the two cases above under both `new FakeDir('day', { move: true })` and the default).
  - Interrupted run resumed: before the run, put a same-size copy of `a.MP4` in `Alumnos/Ana/2026-12-07/` and leave the original → after the run there is no `a-2.MP4`, the original is gone.
  - Interrupted after the clips: state already has `split` for every item, `items` empty, archive already holds a half copy in `Registro/2026-12-07/analisis/` whose `review.json` is the same review (same `reviewId`) with different text (a clip was played since) → reuses `analisis`, overwrites its `review.json`, no `analisis-2`.
  - The archive step throws (make `.analysis/captures/x_cap-1.jpg` fail with `failWrites`) → `analysis === null`, `analysisError` set, `.analysis/` still in the day folder, no rejection.
  - Full collision: `Alumnos/Ana/2026-12-07/a.MP4` exists with other bytes → the clip lands as `a-2.MP4` and `to` says so.
  - Another review of the same day already archived (different `review.json` text in `analisis/`) → this one goes to `analisis-2`, `result.analysis === 'Registro/2026-12-07/analisis-2'`.
  - A failing copy (`FakeDir.failWrites.add('b.MP4')`) and a clip not in `dirs`: both in `failed`, only the second in `repeated`, both originals still in the day folder, the others moved, `.analysis/` still in the day folder, `result.analysis === null`.
  - `save` is called after each moved clip (count the calls) and `onProgress` ends at `(items.length + 1, items.length + 1)`.

- [x] **Step 2: Run to see them fail.** `npx vitest run src/editor/tests/split.test.ts` → FAIL.

- [x] **Step 3: Implement `runSplit`.** One `Mover` for the run. Per item, inside a try (an error adds the clip to `failed` and goes on): no dir in `dirs` → fail; for each student target, `dirAt(archive, target, true)` and copy each capture from `day/.analysis/captures/` into its `capturas/` (`placeFile` copy); then `placeFile` the clip in `copy` mode into all targets but the last and `move` into the last; `to` = each `[...target, placedName].join('/')`; `modified` = the source file's `lastModified` read before placing; `state = markSplit(...)`, `await save(state)`. After the items, when `failed` is empty, inside its own try (a throw → `analysisError`, `analysis: null`): for `n = 1, 2, …` the folder `numbered(ANALISIS, n)` under `Registro/<reviewDay>/`: no `review.json`, or one whose `reviewId` equals this state's (a damaged one counts as another review) → use it, else next `n`; `writeText(it, 'review.json', JSON.stringify(state, null, 2))` first, then `copyTree(day/.analysis, it, ['review.json'])`; then `day.removeEntry('.analysis', { recursive: true })`; then, when `leftover(state)` is not null, `save(leftover(state))` (recreates `.analysis/review.json`).

- [x] **Step 4: Run.** Same command → PASS; `npm test` → all pass.

- [x] **Step 5: Commit.** `git add -A src/editor && git commit -m "Split a day folder into the archive"`

### Task 4: Archived reviews and remembered archive folder  ·  Sonnet

**Files:**
- Create: `src/editor/lib/review/archived.ts`
- Modify: `src/editor/lib/review/folder-store.ts` (base path), `src/editor/lib/review/store.ts` (archive handle)
- Test: `src/editor/tests/archived.test.ts`, `src/editor/tests/review-folder-store.test.ts`, `src/editor/tests/review-store.test.ts`

**Interfaces:**
- Consumes: `fileAt`, `dirAt` (Task 2); `parseState`, `FolderState` (Task 1); `REGISTRO`, `ANALISIS` (Task 1).
- Produces:
  - `new FolderStore(root, base: string[] = [ANALYSIS_DIR])` — state at `[...base, 'review.json']`, captures at `[...base, 'captures']`. Archived reviews use `new FolderStore(analisisDir, [])`.
  - `ReviewStore.archive(): Promise<FileSystemDirectoryHandle | undefined>` and `saveArchive(handle): Promise<void>` (KV key `'archive'`).
  - `export interface ArchivedReview { day: string; folder: string; dir: FileSystemDirectoryHandle; state: FolderState; clips: number; students: string[] }` — `folder` is `'analisis'`, `'analisis-2'`…; `clips` = entries in `state.split`; `students` = distinct surfer ids of those clips' tags, first appearance order.
  - `listArchived(archive: FileSystemDirectoryHandle): Promise<ArchivedReview[]>` — newest day first, then the higher `analisis-n` first.
  - `findClips(archive: FileSystemDirectoryHandle, state: FolderState): Promise<{ found: File[]; missing: number }>` — each found file is rebuilt as `new File([f], clip, { type: f.type, lastModified: record.modified })`: the original name (state keys) and the original time, even when it landed as `a-2.MP4` or was copied.

- [x] **Step 1: Write the failing tests.**
  - `archived.test.ts` / `listArchived`: archive with `Registro/2026-12-06/analisis/review.json`, `Registro/2026-12-07/analisis/review.json`, `Registro/2026-12-07/analisis-2/review.json`, `Registro/2026-12-07/extras/` (ignored), `Registro/notes.txt` (ignored), and a damaged `Registro/2026-12-05/analisis/review.json` (skipped) → days and folders in the order `2026-12-07 analisis-2`, `2026-12-07 analisis`, `2026-12-06 analisis`, with `clips` and `students` filled. No `Registro` → `[]`.
  - `findClips`: all present → every file, `missing: 0`; a student folder deleted → that clip not found, `missing: 1`; a clip with two `to` paths whose first is gone → found at the second; a clip stored as `a-2.MP4` comes back named `a.MP4` with `lastModified === record.modified`.
  - `review-folder-store.test.ts`: `new FolderStore(dir, [])` writes `review.json` and `captures/a.jpg` at the root of `dir`.
  - `review-store.test.ts`: `saveArchive` then `archive()` returns it; it survives `clear()` like `folder()`.

- [x] **Step 2: Run to see them fail.** `npx vitest run src/editor/tests/archived.test.ts src/editor/tests/review-folder-store.test.ts src/editor/tests/review-store.test.ts` → FAIL.

- [x] **Step 3: Implement.** `listArchived` walks `Registro/*` directories named `YYYY-MM-DD`, then subdirectories matching `/^analisis(-\d+)?$/`, and parses `review.json` with `parseState` (a throw or a missing file skips it). `findClips` tries each `to` path with `fileAt`, first hit wins; clips not in `state.split` are not looked for.

- [x] **Step 4: Run.** Same command → PASS; `npm test` → all pass.

- [x] **Step 5: Commit.** `git add -A src/editor && git commit -m "Read archived reviews and remember the archive folder"`

### Task 5: Strings, buttons and the archived-review dialog (markup only)  ·  Sonnet

**Files:**
- Modify: `src/editor/i18n.ts`, `src/editor/components/VideoReview.astro`, `src/editor/lib/review/page.ts` (only the `Texts` interface), `src/views/DesignCatalog.astro`
- Create: `src/editor/components/ArchivedReviews.astro`

**Interfaces:**
- Produces (DOM hooks the page uses in Task 6):
  - Top bar, after `data-action="pick-folder"`: `<button class="btn bar-archive" data-action="open-archived" data-lock hidden>` (🗂 + `<span class="label">` `review.openArchived`), `<button class="btn bar-archive" data-action="split" data-lock hidden>` (📦 + label `review.split`), and `<button class="btn bar-archive" data-action="change-archive" data-lock hidden>` (⚙ + label `review.changeArchive`; every one has `title` and `aria-label`, so it is not empty when the label is hidden). Use a new class, not `bar-pick`: `[data-has-clips='true'] .bar > .bar-pick` hides those once clips are loaded, which is exactly when the split is needed. Bar labels show from 600 px (the existing `.btn .label` rule); check the bar does not overflow at 390 px with clips loaded.
  - `<span class="visually-hidden" id="split-why" data-split-why></span>` for the disabled split's reason.
  - In the tag panel (`[data-tag-pop]`), after the kinds: `<p class="help" data-split-note hidden>{t(lang, 'review.splitNote')}</p>`.
  - `ArchivedReviews.astro` (props `lang`, `demo?: { day: string; clips: number; names: string }[]`): a `<dialog data-archived>` (a `div` in demo) with a title, a `<ul data-archived-list>` of `<li><button data-archived-item data-index>` rows showing the day (`dayMonth` style text filled by the page), the clip count and the names, an empty note `[data-archived-empty]`, a `[data-action="change-archive"]` button and a close button `[data-archived-close]`. Styles from tokens only, like `ConfirmDialog.astro`. It is placed inside `VideoReview.astro` as a direct child of the root (non-demo only).
  - New `Texts` keys, all filled in `VideoReview.astro` from `t(lang, …)`: one per string below, named without the `review.` prefix (`split`, `splitWaitUpload`, `splitTitle`, `splitBody`, `splitClips`, `splitClipsOne`, `splitStudents`, `splitStudentsOne`, `splitRecord`, `splitYes`, `splitProgress`, `splitDone`, `splitFailed`, `splitRepeated`, `splitArchiveFailed`, `splitNested`, `splitDenied`, `splitNote`, `openArchived`, `archivedClips`, `archivedClipsOne`, `archivedMissing`, `archivedMissingOne`, `archivedOpened`, `archivedNone`, `changeArchive`).
  - The page builds the confirm body as `format(splitBody, { clips, students, record, archive })` where `clips` = `splitClipsOne` or `format(splitClips, { n })`, `students` likewise, and `record` = `''` when 0, else `format(splitRecord, { n })`.
- Spanish strings (rioplatense voseo, like the rest; `{…}` are `format` placeholders):

```ts
'review.split': 'Repartir y archivar',
'review.splitWaitUpload': 'Primero subí el análisis: después se reparte.',
'review.splitTitle': '¿Repartir y archivar?',
'review.splitBody': '{clips} a las carpetas de {students}{record}, en «{archive}». Salen de esta carpeta junto con el análisis.',
'review.splitClips': '{n} clips',
'review.splitClipsOne': '1 clip',
'review.splitStudents': '{n} alumnos',
'review.splitStudentsOne': '1 alumno',
'review.splitRecord': ' y {n} a tu registro',
'review.splitYes': 'Repartir',
'review.splitProgress': 'Repartiendo {i} de {n}',
'review.splitDone': 'Listo: los clips y el análisis están en «{archive}» ({path}).',
'review.splitFailed': 'No se pudieron mover: {names}. Quedan en esta carpeta con el análisis; podés volver a repartir.',
'review.splitRepeated': 'Hay clips con el mismo nombre en dos carpetas: {names}. Cambiale el nombre a uno y volvé a repartir.',
'review.splitArchiveFailed': 'Los clips ya están repartidos, pero el análisis no se pudo archivar. Volvé a repartir para terminar.',
'review.splitNested': 'La carpeta de archivo no puede estar dentro de la carpeta de clips, ni contenerla. Elegí otra.',
'review.splitDenied': 'Sin permiso para escribir en la carpeta de archivo.',
'review.splitNote': 'Este clip ya está repartido: cambiar quién surfea no lo mueve de carpeta.',
'review.openArchived': 'Abrir una revisión',
'review.archivedClips': '{n} clips',
'review.archivedClipsOne': '1 clip',
'review.archivedMissing': '{n} videos ya no están.',
'review.archivedMissingOne': 'Un video ya no está.',
'review.archivedOpened': 'Revisión del {date} abierta desde «{archive}».',
'review.archivedNone': 'Todavía no hay revisiones archivadas en esta carpeta.',
'review.changeArchive': 'Cambiar carpeta de archivo',
```

- [x] **Step 1: Add the strings and the `Texts` keys.** `npm run check` → 0 errors (the `texts` object in `VideoReview.astro` must list every key).
- [x] **Step 2: Add the markup and `ArchivedReviews.astro`.** In the `demo` (filled) VideoReview the split button is visible, so the catalog shows it.
- [x] **Step 3: Catalog.** In `DesignCatalog.astro`: a second `ConfirmDialog` demo with the split texts (2 clips, 2 alumnos, 1 registro, «Videos»), and an `ArchivedReviews` section with three demo rows and one empty demo. Check it in both themes: `npm run dev`, open `/sesiones/design/` and `/sesiones/design/themes/desplayado/`.
- [x] **Step 4: Verify.** `npm run check && npm test && npm run build` → all pass (boundary test included).
- [x] **Step 5: Commit.** `git add -A src && git commit -m "Add the split and archived-review buttons, strings and dialog"`

### Task 6: Wire the split and the archived reviews in the page  ·  Opus

**Files:**
- Modify: `src/editor/lib/review/page.ts`

**Interfaces:**
- Consumes: everything above. Page state added: `let archiveHandle: FileSystemDirectoryHandle | null` (loaded from `browser.archive()` at startup, next to `restore()`), `let archived: { label: string } | null` (non-null while an archived review is open), `let splitting = false`, and `function busy() { return uploading || splitting; }`.

- [x] **Step 1: One busy guard.** Replace every existing `uploading` guard that protects the state, the folder or the open clip (`record`, `tagClip`, `toggleDelete`, `saveCapture`, `deleteCapture`, `chooseFolder`, `reopen`, `finish`, `discard`, the file input and drop handlers, clip-list clicks, `open`) with `busy()`; keep `uploading` where it means the upload itself (progress text, `paintStatus`'s finish button). `lock(on)` also sets `list.inert = on` so no clip opens during a split. Grep `uploading` afterwards and justify each one left.

- [x] **Step 2: Show and hide.** A `paintSplit()` called from `paintStatus()`: `open-archived` visible when `canPickFolder()`; bar `change-archive` when `canPickFolder() && archiveHandle`; `split` visible when `canPickFolder() && place === 'folder' && folderHandle && !archived` and `planSplit(...)` has at least one item; with Drive and `pendingCount(state) > 0` it is disabled, with `title` and `[data-split-why]` (via `aria-describedby="split-why"`) saying `splitWaitUpload`. It never re-enables anything while `busy()`. `[data-split-note]` visible when the open clip is in `state.split`.

- [x] **Step 3: The split action** (`split: () => void split()`), in this order so the prompts keep the tap; `busy()` → return at once:
  1. No `archiveHandle` → `pickArchive()` first (AbortError = stop), keep it in a local. Else `canRead(archiveHandle, true)`; false → `say(splitDenied, 'warn')`, stop.
  2. `apart(folderHandle, handle)` false → `say(splitNested, 'warn', true)`, stop (a refused folder is neither kept nor saved). Only now `archiveHandle = handle` and `browser?.saveArchive(handle)`.
  3. Items = `planSplit(clips.map((c) => ({ name: c.file.name, day: dayIn(timeZone, c.filmedAt) })), state, studentFolders(roster.list(), filterStudents(state)))`. Same computation in `paintSplit()`.
  4. `ask(confirmDialog, { title: splitTitle, body, confirm: splitYes })` with the body built as Task 5 says from `summarize(items)` and `archiveHandle.name`. No → stop.
  5. `splitting = true`, `lock(true)`, then let go of every clip file (Windows cannot move a file that is open): pause, remove the video's `src` and `load()`, `reverse.load(null)`, `++loadGen` (stops the thumbnail pass), revoke every clip's object URL. `await writes`. Then `runSplit({ day: folderHandle, dirs, archive: archiveHandle, items, state, reviewDay: reviewDay(state, dateInput.value), save: async (s) => { state = s; await writes; await store!.saveState(s); }, onProgress: (i, n) => say(format(splitProgress, { i, n }), 'ok', true) })` — `save` awaits `saveState` directly so a failed write rejects (the queued `persist()` swallows errors).
  6. Whatever the result, `await loadFolder(folderHandle)` (moved clips leave the list; with `.analysis/` archived it is a fresh review of what is left, holding only the delete marks if any). Then the message: `result.analysis` → `format(splitDone, { archive, path })`; `result.repeated.length` → `format(splitRepeated, { names })` (warn, sticky); other `failed` → `format(splitFailed, { names })`; `result.analysisError` → `splitArchiveFailed` (error, sticky).
  7. Wrap 5–6 in `try/catch` (an unexpected throw → `console.error`, `say(splitArchiveFailed, 'error', true)`, still reload the folder) and `finally`: `splitting = false`, `lock(false)`, `paintStatus()`.

- [x] **Step 4: `change-archive`** (`busy()` → return) → `pickArchive()`, `apart` check against `folderHandle` when one is open (refused → `splitNested`, nothing saved), then keep and save; inside the dialog it also refreshes the list.
  An interrupted split keeps the archive where it began. Changing the default applies to new
  splits. If the original folder needs to be selected again, verify it before continuing.

- [ ] **Step 5: Open an archived review** (`open-archived`, `busy()` → return): no `archiveHandle` → `pickArchive()` and save; else `canRead(archiveHandle, true)` (false → `splitDenied`). `listArchived(archiveHandle)` → fill `[data-archived-list]` (date with `dayMonth`, `archivedClipsOne` or `format(archivedClips, { n })`, names from `roster.get(id)?.name ?? id`) or show `[data-archived-empty]`; `showModal()`. Picking a row: close the dialog, `findClips`; `await writes`; a `new FolderStore(review.dir, [])` whose `writable()` is false → `say(folderReadOnly, 'warn')` and use the browser store for the work, as `useFolder` does; then `folderHandle = null`, `dirs = new Map()`, `archived = { label }`, `place = 'folder'`, `store = …`, `await show(review.state, true)`, `dateInput.value = review.day`, `await loadFiles(found)`, and `say(format(archivedOpened, …) + (missing ? ' ' + (missing === 1 ? archivedMissingOne : format(archivedMissing, { n: missing })) : ''), 'ok', true)`. `loadFolder`, the file input and the drop handler set `archived = null`.

- [ ] **Step 6: Verify by hand in the dev server.** `npm run dev`; in Chrome with a scratch folder of 3 small `.mp4` files (copy any short clip; never a real student video) and a separate scratch archive folder: tag two clips to two roster students and one as extras, split, check the folders on disk and that the page shows an empty review of what is left; then "Abrir una revisión" lists it and plays the clips; delete one student folder on disk and reopen → "Un video ya no está.". If the session has no browser it can drive, skip this step and say so in the report; the unit tests cover the file logic and the owner tests it on Windows.

- [ ] **Step 7: Verify.** `npm run check && npm test && npm run build` → all pass.

- [ ] **Step 8: Commit.** `git add -A src && git commit -m "Wire the split and archived reviews into the review page"`

### Task 7: Final check, screenshots and docs  ·  Opus

**Files:**
- Modify: `sesiones/AGENTS.md` (repo map: `split-plan`, `archive-fs`, `split`, `archived`, `ArchivedReviews`; one paragraph under the review recipes on the archive layout and that `move()` falls back to copy)

- [ ] **Step 1: Docs.** Add the files to the repo map and the archive layout (the tree from the spec's "The archive folder") in a short section.
- [ ] **Step 2: Full checks.** In `sesiones/`: `npm run check && npm test && npm run build`; at the repo root: `npm run build:all` → all pass.
- [ ] **Step 3: Screenshots.** `npm run dev` in the background, then `npm run shots -- http://localhost:4321 /tmp/editor-7-shots /sesiones/design/ /sesiones/design/themes/desplayado/ /sesiones/editor/`; look at the split button in the demo VideoReview, the split confirm demo and the ArchivedReviews demo at 390 px and 1280 px, in both themes. The end message is the existing toast with new text; no separate shot. Fix what looks broken (overflowing bar on 390 px first). Stop the server.
- [ ] **Step 4: Commit.** `git add -A && git commit -m "Document the archive and the split"`
