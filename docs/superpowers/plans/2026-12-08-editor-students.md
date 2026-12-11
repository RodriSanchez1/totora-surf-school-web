# Students in the editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Diego adds and renames students from the editor; the list lives on the device and in `students.json` in the Drive folder, and one searchable student picker replaces the chip lists in the footage card and the tagging panel.

**Architecture:** Pure roster functions (id, color, merge, search, file format) in `src/editor/lib/roster/roster.ts`. Two `RosterStore`s: the device (IndexedDB, with an in-memory fallback) and Drive (on top of `lib/audio/upload.ts`). A `Roster` object joins YAML seed + device + Drive, writes the device at once and Drive by read-merge-write, and is shared by every picker on the page. `StudentPicker.astro` renders a static first view (enough for `/design/`, which runs no editor script); `lib/roster/picker.ts` makes it live.

**Tech Stack:** Astro 7, TypeScript, Vitest, fake-indexeddb, DiceBear (`@dicebear/core` + `@dicebear/adventurer` 9.4), Google Drive API v3 over `fetch`.

**Spec:** `docs/superpowers/specs/2026-12-07-editor-students-design.md`

## Global Constraints

- Every command runs in `sesiones/` with Node 24 (`nvm use`). Before Task 1, run `npm ci` once (the worktree has no `node_modules`).
- `src/editor/` imports nothing outside itself and names no school (`tests/editor-boundary.test.ts`). npm packages are fine.
- Editor UI strings are Spanish, in `src/editor/i18n.ts` (`es`). Code, comments, identifiers, commits in English.
- Drive scope stays `drive.file` (`lib/audio/google.ts` `SCOPE`). Do not widen it.
- `drive` is optional: without it there is no login and nothing goes to Drive; the roster works on the device only.
- Student `id`: `[a-z0-9-]+`, never changes. `color`: one of `ACCENTS` (`red | sky | yellow | green | pink`). `added` and `updated`: ISO times.
- `students.json` format: `{ "version": 1, "students": [ { id, name, color, added, updated } ] }`; unknown fields (top level and per student) are kept on rewrite.
- No deleting students. No student data beyond the name.
- Components read only tokens (`sesiones/AGENTS.md` rule 4). Delete/error uses `--c-danger`, never a student accent.
- Astro scopes component styles: elements a script creates get none of them. Style those with `:global(...)` under a scoped parent, as `VideoReview.astro` already does for script-built rows.
- Student lists passed between components are typed `SeedStudent[]` (Task 1), not `{ color: string }`, or `astro check` fails.
- Two tabs of the editor can be open at once on one device; each has its own `Roster`. No write may drop what the other tab wrote.
- Done means `npm run check && npm test && npm run build` pass in `sesiones/`.

## Review Focus

1. **Drive off or offline while adding** — the student is on the device at once, `pending` stays true, and the next successful `sync()` writes it to Drive. Test: Task 4 `keeps a student added offline pending until a sync succeeds`.
2. **Two devices or two tabs adding at the same time** — a sync reads `students.json` first, so another device's addition made since the last read survives; a write that loses a race with another device is detected by reading back and retried once; the device copy is merged, not overwritten, so two tabs keep each other's students. Tests: Task 4 `keeps another device's student written since the last read`, `retries once when another device wrote between read and write`, Task 2 `merges instead of overwriting`.
3. **A broken or newer `students.json`** — invalid JSON is never overwritten (the sync fails, stays pending); unknown fields survive a rewrite. Tests: Task 1 `parseRosterFile` cases, Task 3 `keeps unknown top-level fields on save`, Task 4 `does not overwrite a students.json it cannot read`.
4. **Adding while a sync is in flight** — the new student is not marked as synced by the older sync. Test: Task 4 `stays pending when a student is added during a sync`.
5. **The same person twice** — "ana" when "Ana" exists offers no add line; "Aná" or "Ana Pérez" when "Ana" exists lists Ana first; a second real "Ana" typed as "Ana R." gets id `ana-r`, and a second exact slug gets `-2`. Tests: Task 1 `suggest` and `makeId` cases.

---

### Task 1: Pure roster functions  ·  Sonnet

**Files:**
- Create: `src/editor/lib/accents.ts` (moves `ACCENTS` out of `config.ts` so client code does not pull zod)
- Modify: `src/editor/config.ts` (import and re-export `ACCENTS` from `./lib/accents`)
- Create: `src/editor/lib/roster/roster.ts`
- Test: `src/editor/tests/roster.test.ts`

**Interfaces:**
- Produces (all in `roster.ts`):
  - `type Accent = (typeof ACCENTS)[number]`
  - `interface SeedStudent { id: string; name: string; color: Accent }` (the YAML shape)
  - `interface Student extends SeedStudent { added: string; updated: string; [field: string]: unknown }`
  - `interface RosterStore { load(): Promise<Student[]>; save(students: Student[]): Promise<void> }`
  - `interface RosterFile { version: number; students: Student[]; [field: string]: unknown }`
  - `const SEED_TIME = '1970-01-01T00:00:00.000Z'`, `RECENT_LIMIT = 8`, `MATCH_LIMIT = 30`, `NAME_MAX = 60`
  - `fold(text: string): string` — NFD, strip combining marks, lower case, trim, collapse spaces.
  - `cleanName(name: string): string | null` — trim, collapse spaces, cut to `NAME_MAX`; empty → `null`.
  - `makeId(name: string, taken: Iterable<string>): string` — `fold`, every run of non `[a-z0-9]` → `-`, trim `-`; empty → `student`; taken → `-2`, `-3`…
  - `pickColor(students: Student[]): Accent` — least used; ties in `ACCENTS` order.
  - `fromSeed(seed: SeedStudent[]): Student[]` — `added = updated = SEED_TIME`.
  - `addStudent(students: Student[], name: string, now: string): { students: Student[]; student: Student }` — throws `Error` when `cleanName` is null.
  - `renameStudent(students: Student[], id: string, name: string, now: string): Student[]` — sets `name` and `updated`; unknown id or empty name → returns `students` unchanged.
  - `merge(...lists: Student[][]): Student[]` — union by id. For one id, the copy with the later `Date.parse(updated)` wins; a tie goes to the later list. Result is `{ ...loser, ...winner, added: earliest added }`, so unknown fields of both survive. Output order: `added` ascending, then `id`.
  - `sameStudents(a: Student[], b: Student[]): boolean` — equal after sorting by id, comparing each student with its keys sorted (key order must not matter).
  - `class RosterFormatError extends Error`
  - `parseRosterFile(text: string): RosterFile` — blank text → `{ version: 1, students: [] }`; invalid JSON, a top level that is not an object (`null`, an array, a number), or `students` not an array → `RosterFormatError`; entries without a valid `id` or a non-empty `name` are dropped; a missing `added`/`updated` becomes `SEED_TIME`; a color not in `ACCENTS` becomes `pickColor` of the entries read so far.
  - `toRosterFile(students: Student[], top: Record<string, unknown> = {}): string` — `JSON.stringify({ ...top, version: top.version ?? 1, students }, null, 2) + '\n'`.
  - `suggest(students: Student[], o: { query: string; selected: string[]; priority?: string[]; used?: Record<string, string> }): { shown: Student[]; canAdd: boolean }`:
    - Empty query (`fold(query) === ''`, so blanks count as empty): every selected student (in `selected` order), then `priority` ones not selected, then the rest by most recent of `added` and `used[id]`, descending, ties by `name` (`localeCompare(…, 'es')`; all YAML students share `SEED_TIME`), until `shown.length >= RECENT_LIMIT`. `canAdd: false`.
    - With a query (`q = fold(query)`): first the *close* ones (`fold(name) === q`, or one of `fold(name)`/`q` starts with the other), then the rest whose `fold(name)` includes `q`; within each group selected first, then `name` by `localeCompare(…, 'es')`; at most `MATCH_LIMIT`. `canAdd` is true unless some name equals the trimmed query ignoring case only (`toLocaleLowerCase('es')`), so "Aná" can still be added next to "Ana" but "ana" cannot.

- [x] **Step 1: Write the failing tests** in `src/editor/tests/roster.test.ts`:

```ts
const at = (s: string) => `2026-12-0${s}T10:00:00.000Z`;
const st = (id: string, name: string, extra: Partial<Student> = {}): Student =>
  ({ id, name, color: 'sky', added: at('1'), updated: at('1'), ...extra });

it('makes ids from names', () => {
  expect(makeId('Ana Pérez', [])).toBe('ana-perez');
  expect(makeId('  José  María ', [])).toBe('jose-maria');
  expect(makeId('Ana', ['ana', 'ana-2'])).toBe('ana-3');
  expect(makeId('Ana R.', ['ana'])).toBe('ana-r');
  expect(makeId('!!!', [])).toBe('student');
});
it('picks the least used color, ties in ACCENTS order', () => {
  expect(pickColor([])).toBe('red');
  expect(pickColor([st('a', 'A', { color: 'red' })])).toBe('sky');
  expect(pickColor(['red', 'sky', 'yellow', 'green', 'pink', 'red'].map((c, i) => st(`s${i}`, 'x', { color: c as Accent })))).toBe('sky');
});
it('adds a student with a fresh id, a color and both times', () => {
  const { students, student } = addStudent([st('ana', 'Ana')], ' Ana ', at('2'));
  expect(student).toEqual({ id: 'ana-2', name: 'Ana', color: 'red', added: at('2'), updated: at('2') });
  expect(students).toHaveLength(2);
  expect(() => addStudent([], '   ', at('2'))).toThrow();
});
it('renames keeping the id and stamping updated', () => {
  expect(renameStudent([st('ana', 'Ana')], 'ana', 'Ana María', at('3'))[0]).toMatchObject({ id: 'ana', name: 'Ana María', updated: at('3') });
});
it('merges by id: latest update wins, unknown fields survive, earliest added kept', () => {
  const seed = fromSeed([{ id: 'ana', name: 'Ana', color: 'sky' }]);
  const device = [st('ana', 'Ana María', { updated: at('3'), level: 'x' })];
  const drive = [st('ana', 'Anita', { updated: at('2'), note: 'y' }), st('leo', 'Leo')];
  const out = merge(seed, drive, device);
  expect(out.find((s) => s.id === 'ana')).toMatchObject({ name: 'Ana María', level: 'x', note: 'y', added: SEED_TIME });
  expect(out.map((s) => s.id)).toEqual(['ana', 'leo']);
});
it('a YAML name never overrides a name changed in the editor', () => {
  expect(merge([st('ana', 'Anita', { updated: at('2') })], fromSeed([{ id: 'ana', name: 'Ana', color: 'sky' }]))[0].name).toBe('Anita');
});
it('parseRosterFile: blank, broken, partial and newer files', () => {
  expect(parseRosterFile('')).toEqual({ version: 1, students: [] });
  expect(() => parseRosterFile('{nope')).toThrow(RosterFormatError);
  expect(() => parseRosterFile('{"students":3}')).toThrow(RosterFormatError);
  expect(() => parseRosterFile('null')).toThrow(RosterFormatError);
  const f = parseRosterFile(JSON.stringify({ version: 2, extra: 1, students: [{ id: 'ana', name: 'Ana', color: 'teal' }, { id: 'Bad Id', name: 'X' }, { id: 'x', name: '' }] }));
  expect(f.version).toBe(2);
  expect(f.extra).toBe(1);
  expect(f.students).toEqual([{ id: 'ana', name: 'Ana', color: 'red', added: SEED_TIME, updated: SEED_TIME }]);
});
it('toRosterFile keeps top-level fields and round-trips', () => {
  const text = toRosterFile([st('ana', 'Ana')], { version: 2, extra: 1 });
  expect(JSON.parse(text)).toMatchObject({ version: 2, extra: 1 });
  expect(parseRosterFile(text).students).toEqual([st('ana', 'Ana')]);
});
it('suggest with an empty query: selected, then priority, then recent, up to RECENT_LIMIT', () => {
  const many = Array.from({ length: 20 }, (_, i) => st(`s${i}`, `S${i}`, { added: new Date(Date.UTC(2026, 0, i + 1)).toISOString() }));
  const { shown, canAdd } = suggest(many, { query: '', selected: ['s0'], priority: ['s1'], used: { s2: at('9') } });
  expect(shown.map((s) => s.id)).toEqual(['s0', 's1', 's2', 's19', 's18', 's17', 's16', 's15']);
  expect(canAdd).toBe(false);
  expect(suggest(many, { query: '   ', selected: [] }).canAdd).toBe(false);
  const seeded = fromSeed([{ id: 'b', name: 'Bea', color: 'sky' }, { id: 'a', name: 'Ale', color: 'red' }]);
  expect(suggest(seeded, { query: '', selected: [] }).shown.map((s) => s.id)).toEqual(['a', 'b']);
});
it('sameStudents ignores key order', () => {
  expect(sameStudents([{ ...st('a', 'A'), x: 1 }], [{ x: 1, ...st('a', 'A') }])).toBe(true);
  expect(sameStudents([st('a', 'A')], [st('a', 'B')])).toBe(false);
});
it('suggest with a query: accent- and case-insensitive, close first, add unless an exact name exists', () => {
  const list = [st('marta', 'Marta'), st('ana', 'Ana'), st('mariana', 'Mariana')];
  expect(suggest(list, { query: 'ANA', selected: [] }).shown.map((s) => s.id)).toEqual(['ana', 'mariana']);
  expect(suggest(list, { query: 'ana', selected: [] }).canAdd).toBe(false);
  expect(suggest(list, { query: 'Aná', selected: [] })).toMatchObject({ canAdd: true, shown: [{ id: 'ana' }, { id: 'mariana' }] });
  expect(suggest(list, { query: 'Ana Pérez', selected: [] }).shown.map((s) => s.id)).toEqual(['ana']);
  expect(suggest(list, { query: 'zz', selected: [] })).toEqual({ shown: [], canAdd: true });
});
```

- [x] **Step 2: Run** `npx vitest run src/editor/tests/roster.test.ts` — expected: FAIL (module not found).
- [x] **Step 3: Implement** `src/editor/lib/accents.ts` (no imports; `export const ACCENTS = ['red', 'sky', 'yellow', 'green', 'pink'] as const;` with its doc comment moved from `config.ts`), change `config.ts` to `import { ACCENTS } from './lib/accents'; export { ACCENTS };`, then `roster.ts` with the signatures above. `roster.ts` imports only `../accents`.
- [x] **Step 4: Run** `npx vitest run src/editor/tests/roster.test.ts && npm run check` — expected: PASS, 0 errors.
- [x] **Step 5: Commit** `git add src/editor/lib/accents.ts src/editor/config.ts src/editor/lib/roster/roster.ts src/editor/tests/roster.test.ts && git commit -m "Add the pure roster functions"`

### Task 2: Device store  ·  Sonnet

**Files:**
- Create: `src/editor/lib/roster/device.ts`
- Test: `src/editor/tests/roster-device.test.ts`

**Interfaces:**
- Consumes: `Student`, `RosterStore` (Task 1).
- Produces:
  - `interface DeviceStore extends RosterStore { pending(): Promise<boolean>; setPending(pending: boolean): Promise<void>; used(): Promise<Record<string, string>>; saveUsed(used: Record<string, string>): Promise<void> }`
  - `class MemoryDevice implements DeviceStore` — keeps everything in fields (for the catalog demo and when IndexedDB fails).
  - `openDeviceRoster(idb: IDBFactory = indexedDB): Promise<DeviceStore>` — database `video-editor-roster`, version 1, one object store `kv` with keys `students`, `pending`, `used`. Same open pattern as `lib/review/store.ts` (`onblocked` rejects, `onversionchange` closes). `load()` of an empty database → `[]`; `pending()` → `false`; `used()` → `{}`.
  - `save(students)` stores `merge(stored, students)` (read and put in one `readwrite` transaction), never the bare list, so another tab's students survive. `saveUsed(used)` likewise stores `{ ...stored, ...used }`. `MemoryDevice` does the same.

- [x] **Step 1: Write the failing tests** (fresh `FakeIDBFactory` per test, as in `tests/store.test.ts`), run for both `openDeviceRoster(fresh())` and `new MemoryDevice()` with `describe.each`:
  - `starts empty`: `load()` → `[]`, `pending()` → `false`, `used()` → `{}`.
  - `keeps students, the pending mark and the used times`: save `[st('ana','Ana')]`, `setPending(true)`, `saveUsed({ ana: at('2') })`; read back equal.
  - `keeps unknown fields`: a student with `level: 'x'` round-trips.
  - `merges instead of overwriting`: `save([ana])` then `save([leo])` → `load()` has both; `saveUsed({ ana })` then `saveUsed({ leo })` → both kept.
  - For IndexedDB only: `survives reopening the same database` — save with one `openDeviceRoster(idb)`, read with a second on the same `idb`.
- [x] **Step 2: Run** `npx vitest run src/editor/tests/roster-device.test.ts` — expected: FAIL.
- [x] **Step 3: Implement** `device.ts`.
- [x] **Step 4: Run** the same command — expected: PASS.
- [x] **Step 5: Commit** `git commit -m "Keep the roster on the device"` (the two files).

### Task 3: Drive store  ·  Sonnet

**Files:**
- Modify: `src/editor/lib/audio/upload.ts` (export `authorized`, `quote`; add `MEDIA_URL`)
- Create: `src/editor/lib/roster/drive.ts`
- Test: `src/editor/tests/roster-drive.test.ts`

**Interfaces:**
- Consumes: `Dependencies`, `authorized(deps, url, init)` (403/404 → `PermissionError`, other non-ok → `UploadError`, 401 → one retry with a new token), `quote`, `FILES_URL` from `upload.ts`; `parseRosterFile`, `toRosterFile`, `RosterStore`, `Student` (Task 1).
- Produces:
  - `export const MEDIA_URL = 'https://www.googleapis.com/upload/drive/v3/files'` in `upload.ts`.
  - `export const ROSTER_FILE = 'students.json'` and `class DriveRoster implements RosterStore { constructor(deps: Dependencies, folder: string) }` in `drive.ts`.
  - `load()`: find — `GET ${FILES_URL}?q=…&fields=files(id)&orderBy=createdTime` with `q = name = 'students.json' and '<folder>' in parents and trashed = false`; no file → `[]`; else `GET ${FILES_URL}/<id>?alt=media` → `parseRosterFile(text)` (a `RosterFormatError` propagates). Remembers the file id and the top-level fields other than `students`.
  - `save(students)`: if no `load()` ran yet, find first. No file → `POST ${FILES_URL}?fields=id` with `{ name: 'students.json', parents: [folder], mimeType: 'application/json' }`. Then `PATCH ${MEDIA_URL}/<id>?uploadType=media` with `Content-Type: application/json; charset=UTF-8` and body `toRosterFile(students, top)`.
  - The file id is not cached on the device: one search per load is cheaper than handling a stale id (a call for the PR).

- [x] **Step 1: Write the failing tests** with the `fakeFetch`/`deps` helpers copied from `tests/upload.test.ts` (respond with `new Response(JSON.stringify(body), { status })`):
  - `reads nothing when the folder has no students.json`: find → `{ files: [] }`; `load()` → `[]`; `new URL(calls[0].url).searchParams.get('q')` contains `name = 'students.json'` and `'folder1' in parents`.
  - `reads the file it finds`: find → `{ files: [{ id: 'f1' }] }`, media → a two-student file; `load()` returns them; second call URL is `${FILES_URL}/f1?alt=media`.
  - `creates the file on the first save`: find → none, create → `{ id: 'new' }`, PATCH → 200; the create body has `parents: ['folder1']`; the PATCH URL is `${MEDIA_URL}/new?uploadType=media` and its body parses to the saved students.
  - `keeps unknown top-level fields on save`: load a file `{ version: 2, extra: 1, students: [] }`, save one student; the PATCH body has `version: 2, extra: 1`.
  - `throws PermissionError on 403`: find → 403.
  - `does not swallow a broken file`: media → `'{nope'`; `load()` rejects with `RosterFormatError`.
- [x] **Step 2: Run** `npx vitest run src/editor/tests/roster-drive.test.ts` — expected: FAIL.
- [x] **Step 3: Implement**: in `upload.ts` add `export` to `authorized` and `quote` and add `MEDIA_URL`; write `drive.ts`.
- [x] **Step 4: Run** `npx vitest run src/editor/tests/roster-drive.test.ts src/editor/tests/upload.test.ts` — expected: PASS.
- [x] **Step 5: Commit** `git commit -m "Read and write students.json in the Drive folder"`.

### Task 4: The shared roster  ·  Sonnet

**Files:**
- Modify: `src/editor/lib/audio/google.ts` (add `hasToken()` to `Account`)
- Create: `src/editor/lib/roster/sync.ts`
- Test: `src/editor/tests/roster-sync.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3; `googleAccount(clientId)`; `Dependencies`.
- Produces:
  - `Account.hasToken(): boolean` — true when the current token has more than 5 minutes left (the same test `token()` uses). Never opens a popup.
  - `interface RosterDeps { seed: SeedStudent[]; device: DeviceStore | Promise<DeviceStore>; drive: RosterStore | null; signedIn: () => boolean; now?: () => string }` (`now` defaults to `() => new Date().toISOString()`).
  - `class Roster`:
    - `constructor(deps: RosterDeps)` — `list()` is `fromSeed(seed)` at once.
    - `readonly ready: Promise<void>` — awaits the device (a rejected device promise falls back to `new MemoryDevice()`, logged), sets the list to `merge(fromSeed(seed), deviceCopy, this.list())` (never drops what is already in memory), reads `pending` and `used` (`used` merged with any `touch` made before), emits a change. Never rejects. `add`, `rename`, `touch` and `sync` all await it first.
    - `list(): Student[]`, `get(id: string): Student | undefined`, `used(): Record<string, string>`, `isPending(): boolean`.
    - `add(name: string): Promise<Student>` — awaits `ready`; `addStudent`; bumps an internal change counter; `pending = true`; writes `device.save` + `device.setPending(true)` (a failed write is logged, the memory copy stays); emits; when `drive && signedIn()`, starts `sync()` without awaiting it. Throws on an empty name.
    - `rename(id: string, name: string): Promise<void>` — same path with `renameStudent`; a no-op rename (same name or unknown id) writes nothing.
    - `touch(ids: string[]): void` — sets `used[id] = now()` and saves `used` (fire and forget). No change event.
    - `sync(): Promise<boolean>` — awaits `ready`; runs one at a time (chain on a private promise). No drive → `false`. Otherwise:
      1. remember the change counter; `local = merge(await device.load(), this.list())` (picks up another tab's students);
      2. `remote = await drive.load()`; `merged = merge(remote, local)`; when `pending` or `!sameStudents(remote, merged)`, `await drive.save(merged)`;
      3. after a save, read back once: `check = await drive.load()`; if `!sameStudents(merge(check, merged), check)` (another device wrote in between and dropped something of ours), `merged = merge(check, merged)` and `drive.save(merged)` again — once only; a second loss is left for the next sync and `pending` stays;
      4. `this.students = merge(merged, this.list())` (keeps what was added meanwhile), `device.save` it; clear `pending` (memory and device) only if the counter did not move and step 3 did not give up. Emit when the list changed.
      Any error: `console.warn`, return `false`, `pending` unchanged.
    - `onChange(listener: () => void): () => void` — returns the unsubscribe. Fires when the list changes and when `isPending()` changes.
  - `interface RosterConfig { seed: SeedStudent[]; avatarFiles: string[]; base: string; folderId?: string; clientId?: string }`
  - `rosterFor(doc: Document = document): { roster: Roster; config: RosterConfig } | null` — reads `JSON.parse(doc.querySelector('[data-roster]')?.dataset.roster)` once per page and memoizes; `null` without the attribute. Builds `device: openDeviceRoster()`, and with `folderId` + `clientId` a `DriveRoster` over `googleAccount(clientId)` (deps like `lib/review/page.ts` lines 155–160) and `signedIn: () => account.hasToken()`. Also calls `sync()` on the window `online` event when `signedIn()`.

- [x] **Step 1: Write the failing tests**. Helpers in the test file: `class FakeDrive implements RosterStore { file: Student[] = []; loads = 0; saves = 0; fail = false; error?: Error; gate?: Promise<void>; afterSave?: () => void }` (`load` awaits `gate` when set, throws `error` when set, throws `new TypeError('Failed to fetch')` when `fail`; `save` calls `afterSave` once, then clears it); `let signed = true`; a clock `now` returning `at('5')`, `at('6')`… in order.
  - `starts with the YAML students and adds the device copy when ready`.
  - `adds on the device at once, marks pending, writes Drive when signed in`: `await roster.add('Ana')`; `device.load()` has Ana; `await roster.sync()` → `true`; `drive.file` has Ana; `isPending()` false; `device.pending()` false.
  - `keeps a student added offline pending until a sync succeeds`: `drive.fail = true`; add; `await roster.sync()` → `false`; `isPending()` true; `drive.fail = false`; `sync()` → `true`; Drive has the student.
  - `does not write Drive when not signed in`: `signed = false`; add; flush microtasks; `drive.saves === 0`.
  - `keeps another device's student written since the last read`: Drive starts with Leo; add Ana here; sync; Drive has Ana and Leo; `roster.list()` has both.
  - `stays pending when a student is added during a sync`: `signed = false` (so `add` starts no sync of its own); set `drive.gate`; start `sync()`; `await roster.add('Mar')` while gated; release; the sync resolves `true` but `isPending()` is still true; a second `sync()` writes Mar (`drive.file` has it).
  - `retries once when another device wrote between read and write`: Drive starts empty; `afterSave = () => (drive.file = [st('leo', 'Leo')])` (the other device's write replaces ours); add Ana; `sync()` → `true`; `drive.file` has Ana and Leo.
  - `keeps another tab's students`: two `Roster`s on one `MemoryDevice`; tab A adds Ana with `signed = false`; tab B adds Leo; `device.load()` has both; B's `sync()` writes both to Drive.
  - `does not overwrite a students.json it cannot read`: `drive.error = new RosterFormatError('x')`; `sync()` → `false`; `drive.saves === 0`.
  - `renames everywhere`: add, sync, rename; sync; Drive has the new name with the same id.
  - `falls back to memory when IndexedDB cannot open`: `device: Promise.reject(new Error('blocked'))`; `await ready`; `add('Ana')` works.
- [x] **Step 2: Run** `npx vitest run src/editor/tests/roster-sync.test.ts` — expected: FAIL.
- [x] **Step 3: Implement** `hasToken` in `google.ts` and `sync.ts`.
- [x] **Step 4: Run** `npx vitest run src/editor/tests/roster-sync.test.ts && npm run check` — expected: PASS, 0 errors.
- [x] **Step 5: Commit** `git commit -m "Share one roster across the page and sync it with Drive"`.

### Task 5: Avatars drawn in the browser  ·  Sonnet

**Files:**
- Create: `src/editor/lib/roster/avatar.ts`
- Modify: `scripts/avatars.mjs`, `package.json`, `package-lock.json`
- Test: `src/editor/tests/roster-avatar.test.ts`

**Interfaces:**
- Produces (`avatar.ts`, which imports only `@dicebear/core` and `@dicebear/adventurer`, so Node 24 can import it from a script):
  - `export const AVATAR_BACKGROUNDS = ['fecb46', '4aa0d8', 'e3f0f9']` (moved from `scripts/avatars.mjs`, with its comment).
  - `avatarSvg(name: string): string` — `createAvatar(adventurer, { seed: name, backgroundColor: AVATAR_BACKGROUNDS }).toString()`.
  - `avatarUrl(name: string): string` — `data:image/svg+xml;charset=utf-8,` + `encodeURIComponent(avatarSvg(name))`, memoized by name.
- Pickers load it with `await import('./avatar')` so DiceBear stays out of the first page load.

- [x] **Step 1: Write the failing test**: `avatarSvg('Ana')` starts with `<svg`, equals a second call, differs from `avatarSvg('Leo')`; `avatarUrl('Ana')` starts with `data:image/svg+xml`.
- [x] **Step 2: Run** `npx vitest run src/editor/tests/roster-avatar.test.ts` — expected: FAIL.
- [x] **Step 3: Implement** `avatar.ts`. Dependencies: `npm install @dicebear/core@9.4.3 @dicebear/adventurer@9.4.2` (into `dependencies`), `npm uninstall @dicebear/collection`. In `scripts/avatars.mjs` replace the DiceBear imports and the inline call with `import { avatarSvg } from '../src/editor/lib/roster/avatar.ts';` and `writeFileSync(out, avatarSvg(name))`.
- [x] **Step 4: Verify** `npx vitest run src/editor/tests/roster-avatar.test.ts` PASS; and that Node can import it from a script: `node -e "import('./src/editor/lib/roster/avatar.ts').then(m=>process.stdout.write(m.avatarSvg('Ana')))" > /tmp/a.svg` runs without error (Node 24 strips the types). `npm run avatars` prints nothing new with an empty `students` list and exits 0.
- [x] **Step 5: Commit** `git commit -m "Draw student avatars in the browser with the build's style"`.

### Task 6: The student picker  ·  Sonnet

**Files:**
- Create: `src/editor/components/StudentPicker.astro`
- Create: `src/editor/lib/roster/picker.ts`
- Modify: `src/editor/i18n.ts`
- Modify: `src/views/DesignCatalog.astro` (a "StudentPicker" section)

**Interfaces:**
- Consumes: `Roster`, `RosterConfig`, `suggest`, `cleanName` (Tasks 1, 4), `avatarUrl` (Task 5, dynamic import).
- Produces:
  - `StudentPicker.astro` props: `{ lang: Lang; students: SeedStudent[]; selected?: string[]; avatarFiles?: string[]; live?: 'demo' }`. Markup:
    - root `<div class="student-picker" data-student-picker data-texts={JSON of the picker texts}>`;
    - `<input type="search" data-picker-query placeholder={picker.placeholder} aria-label={picker.label} autocomplete="off">`;
    - `<ul class="picker-list" data-picker-list>`: the static first view = `suggest(fromSeed(students), { query: '', selected })`. Each item is `<li><button type="button" class="pick" data-student={id} aria-pressed style="--accent: var(--c-<color>)">` + avatar `<img class="avatar">` (file `<base>avatars/<id>.svg` when the id is in `avatarFiles`, else an empty circle the client fills) + `<span class="pick-name">` + `</button>`, and, for a selected one, a `<button type="button" class="rename" data-rename={id} aria-label={picker.rename with name}>✎</button>`;
    - `<button type="button" class="pick-add" data-picker-add hidden>` with `picker.add`;
    - `<p class="help" data-picker-empty hidden={students.length > 0}>` with `picker.empty`.
    - No `data-lock` anywhere in the picker: the review's `lock()` would also lock the footage cards' pickers (the review root contains the recorder). The review calls `setDisabled` instead (Task 8).
    - With `live="demo"`, the root gets `data-picker-demo={JSON.stringify({ seed: students, avatarFiles, base })}`. The component has one top-level, unconditional `<script>` (Astro bundles only top-level scripts; one inside `{live && …}` would be left inline and its `import` would break) that inits every `[data-picker-demo]` with `new Roster({ seed, device: new MemoryDevice(), drive: null, signedIn: () => false })` (no IndexedDB, no Drive). It does nothing on pages without one.
    - `base` is `import.meta.env.BASE_URL` normalised as `Avatar.astro` does (`.replace(/\/$/, '')`, then `/avatars/<id>.svg`).
    - Styles: tokens only; selected = accent border and `--c-white` fill, as the current `.pick`/`.chip` look; the list wraps (chips), ≤ 40 px tall each; the add line uses the primary text colour, not an accent. Everything inside `[data-picker-list]` and the add line is rebuilt by the script, so its rules are written as `.student-picker :global(…)`.
  - `picker.ts`:
    - `interface Picker { value(): string[]; set(ids: string[]): void; setDisabled(disabled: boolean): void; focus(): void }`
    - `initPicker(el: HTMLElement, o: { roster: Roster; config: Pick<RosterConfig, 'avatarFiles' | 'base'>; priority?: () => string[]; onChange?: (ids: string[]) => void }): Picker` — renders from `suggest(roster.list(), { query, selected, priority: o.priority?.(), used: roster.used() })` on input, on `roster.onChange`, and on `set`. The selection is its own `Set<string>`: an id the roster does not know yet (tagged on another device, not synced here) stays selected and shows as a chip labelled with the id, so a later toggle never drops it. `value()` returns the selected ids in `roster.list()` order, unknown ids last (`log.ts` keeps surfers in roster order and `sameTags` compares order). Clicking a pick toggles it, calls `roster.touch([id])` when it becomes selected, clears the query, and calls `onChange`. The add line shows when `canAdd` and the query is not blank; it calls `roster.add(query)`, selects the new student, clears the query, `onChange`. Enter in the query: the first shown student toggles on, or, when none is shown and `canAdd`, it adds. ✎ swaps the name for an `<input>` with the name: Enter or blur saves through `roster.rename`, Esc cancels. The picker calls `stopPropagation()` on every Enter and Esc it handles, so the review's document key handler does not also close the tag panel. Avatars not in `avatarFiles` get `avatarUrl(name)` once the dynamic import resolves. `set` does not call `onChange`.
    - `pickerOf(el: Element): Picker | undefined` — a `WeakMap` filled by `initPicker`.
  - i18n keys (`es`): `'picker.label': 'Buscar alumno'`, `'picker.placeholder': 'Buscar o agregar…'`, `'picker.add': 'Agregar «{name}» como alumno nuevo'`, `'picker.empty': 'Todavía no hay alumnos. Escribí un nombre para agregar el primero.'`, `'picker.rename': 'Cambiar el nombre de {name}'`. Update `'footage.help'` to `'Qué sesiones de surf se miran en la charla y quién estuvo en el agua en cada una.'` (the cards no longer start with everyone ticked, Task 7).
  - Catalog: a "StudentPicker" section with three live demos side by side: empty roster, the three `demoStudents` (one selected), and 100 made-up students built in the page (`Array.from({ length: 100 }, (_, i) => ({ id: \`demo-${i}\`, name: \`${FIRST[i % 10]} ${LAST[Math.floor(i / 10)]}\`, color: ACCENTS[i % 5] }))` with ten first and ten last names, no real people), each with `live="demo"`.

- [x] **Step 1: Add the i18n keys** and run `npm run check` — expected: 0 errors.
- [x] **Step 2: Write `StudentPicker.astro` and `picker.ts`**, then the catalog section.
- [x] **Step 3: Verify** `npm run check && npm test && npm run build` — all pass.
- [x] **Step 4: Look at it**: `npm run dev` in the background, then `npm run shots -- http://localhost:4321 /tmp/shots-picker /sesiones/design/ /sesiones/design/themes/desplayado/`; open the PNGs. Check: the three demos render at 390 px and 1280 px, the 100-student one shows 8 picks, not 100. Stop the dev server.
- [x] **Step 5: Commit** `git commit -m "Add the student picker"`.

### Task 7: Picker in the footage card  ·  Sonnet

**Files:**
- Modify: `src/editor/components/FootageCard.astro` (the `.chips` block → `<StudentPicker lang students={surfers} avatarFiles={surfers.map(s => s.id)} />`; drop the unused `.chips` style)
- Modify: `src/editor/components/VideoReview.astro` (root gets `data-roster={JSON.stringify(rosterConfig)}` when not demo, with `rosterConfig: RosterConfig = { seed: surfers, avatarFiles: surfers.map((s) => s.id), base: import.meta.env.BASE_URL, folderId: audio?.driveFolder, clientId: audio?.googleClientId }`)
- Modify: `src/editor/lib/audio/page.ts`

**Interfaces:**
- Consumes: `rosterFor`, `initPicker`, `pickerOf` (Tasks 4, 6).
- Produces: footage card pickers carry the selection; the review's tagging picker (Task 8) reads them as its `priority`.

- [x] **Step 0: Types**: in `FootageCard.astro`, `AudioUploader.astro` and `VideoReview.astro` type the `surfers` prop as `SeedStudent[]` (import the type from `../lib/roster/roster`); in `src/views/DesignCatalog.astro` write `demoStudents` with `satisfies SeedStudent[]`. Run `npm run check` — 0 errors.
- [x] **Step 1: Change `lib/audio/page.ts`**:
  - `const { roster, config } = rosterFor()!;` at the top of `init` (non-null: `AudioUploader` runs only inside the non-demo review). A helper `watch(card)` calls `initPicker(card.querySelector<HTMLElement>('[data-student-picker]')!, { roster, config, onChange: footageChanged })`; call it for the first card at startup.
  - `readFootage`: `surfers: pickerOf(card.querySelector('[data-student-picker]')!)?.value() ?? []`.
  - `addCard`: after appending, `watch(card)` and `set` it to the previous card's value (a new card starts with the students of the card above; the first card starts empty).
  - After `show('ready')` in `login()`: `void roster.sync()`.
  - At the start of `uploadGroup` and `uploadFile`: `await roster.sync();` (its failure does not stop the upload: the ids are in the meta, and the student reaches Drive on a later sync).
  - Remove the `[data-footage-surfer]` handling; the picker's own `onChange` replaces the `change` listener for it.
- [x] **Step 2: Verify** `npm run check && npm test && npm run build` — all pass; `grep -rn 'data-footage-surfer' src` prints nothing.
- [x] **Step 3: Commit** `git commit -m "Pick who was in the water with the student picker"`.

### Task 8: Picker in the tagging panel  ·  Sonnet

**Files:**
- Modify: `src/editor/components/VideoReview.astro` (the `.surfers` group → `StudentPicker` with `selected={demo && surfers[0] ? [surfers[0].id] : []}`; the student filter buttons → an empty `<span data-student-filters>` with `display: contents` when not demo, the current buttons when demo; the `.filter` rules become `.filters :global(.filter)` (and the same for their children) because the script builds those buttons; in `.outbox-foot`, a `<p class="help" data-roster-pending hidden>` with the new key `'review.rosterPending': 'Hay alumnos nuevos que todavía no están en Drive.'` in `i18n.ts`)
- Modify: `src/editor/lib/review/page.ts`
- Modify: `src/editor/lib/review/outbox.ts`
- Test: `src/editor/tests/review-outbox.test.ts`

**Interfaces:**
- Consumes: `rosterFor`, `initPicker`, `pickerOf`, `Picker`, `avatarUrl`.
- Produces: `filterStudents(state: FolderState): string[]` in `outbox.ts` — every surfer id in any clip's tags (`state.clips`), first appearance order, no duplicates.

- [x] **Step 1: Write the failing test** in `review-outbox.test.ts`: a state whose clips tag `['leo']`, `['ana', 'leo']`, `[]` → `filterStudents` returns `['leo', 'ana']`.
- [x] **Step 2: Run** `npx vitest run src/editor/tests/review-outbox.test.ts` — expected: FAIL; implement `filterStudents`; run again — PASS.
- [x] **Step 3: Change `lib/review/page.ts`**:
  - `const { roster, config } = rosterFor()!;` in `init` (non-null: the script runs only on the non-demo review); `const tagPicker = initPicker($('[data-tag-pop] [data-student-picker]'), { roster, config, priority: () => [...document.querySelectorAll('[data-footage-card] [data-student-picker]')].flatMap((el) => pickerOf(el)?.value() ?? []), onChange: tagClip })`.
  - `chips()` goes. In `paintPill` and `tagClip`, the surfer ids are `tagPicker.value()`; in `syncTags`, `tagPicker.set(tags.surfers)`.
  - `surfersOf(ids)` → `ids.map((id) => { const s = roster.get(id); return { name: s?.name ?? id, accent: s ? \`var(--c-${s.color})\` : '' }; })`.
  - `roster.onChange(() => { paintPill(); paintShots(); for each clip entry repaint its tags (the code at ~line 395–403 that fills `[data-clip-tags]` and `[data-clip-who]`, pulled into a helper if it is not one); toggle `[data-roster-pending]` hidden = !roster.isPending() })` so a rename or a Drive load shows everywhere.
  - `paintFilters()`, called from `paintShots()`: one button per `filterStudents(state)` id into `[data-student-filters]`, same markup as the demo buttons (`data-action="filter"`, `data-filter`, `aria-pressed`, `title`/`aria-label` = name, `--accent`, an `<img class="avatar">` with the file, or `avatarUrl` loaded with `await import('../roster/avatar')`). Rebuild the buttons only when the id list or a name changed (keeps keyboard focus); otherwise only `aria-pressed` updates as today. When the current `filter` is a student id no longer listed, it goes back to `'all'`.
  - The T shortcut that closes the tag panel (`page.ts` ~line 1739, `e.key.toLowerCase() === 't' && … target.closest('[data-tag-pop]')`) must not fire while typing: add `&& !target.matches('input[type="search"], input[type="text"]')`. Otherwise typing "Tomás" in the picker closes the panel.
  - `toggle-tags` focuses the picker's search box, except on a touch screen (`matchMedia('(pointer: coarse)')`), where it focuses the first pick instead, so the on-screen keyboard does not cover the video.
  - `lock(flag)` also calls `tagPicker.setDisabled(flag)`.
  - In `signIn()`, after `verifyAccess`: `void roster.sync()`. In `finish()`, right after `await writes;`: `await roster.sync();` (as in Task 7, a failure does not stop the upload).
  - Remove the `change` listeners on `chips()` (line ~1625); keep the ones on `kindChips()`.
- [x] **Step 4: Verify** `npm run check && npm test && npm run build` — all pass; `grep -n 'data-surfer\b\|chips()' src/editor/lib/review/page.ts` prints nothing.
- [x] **Step 5: Look at it**: `npm run dev` in the background; `npm run shots -- http://localhost:4321 /tmp/shots-review /sesiones/design/ /sesiones/editor/`; open the PNGs: the demo review's tagging panel shows the picker with Ana selected, the outbox demo still has its filter avatars, and the editor page renders. Stop the dev server.
- [x] **Step 6: Commit** `git commit -m "Tag clips with the student picker"`.

### Task 9: Docs  ·  Haiku

**Files:**
- Modify: `sesiones/AGENTS.md`, `sesiones/src/data/editor.yaml` (comments only)

- [x] **Step 1: Edit `sesiones/AGENTS.md`**:
  - Repo map, under `lib/audio/`: add `lib/roster/  students: pure functions (roster.ts), device and Drive stores, the shared Roster (sync.ts), the picker, avatars`.
  - Recipe "Add a student": first line "Diego adds students from the editor (the picker's «Agregar» line); they live on the device and in `students.json` in the Drive folder." Keep the YAML steps as "To seed students in bulk (developer)", and replace `npm run avatars` wording with: the script draws the same avatar the editor draws in the browser (`src/editor/lib/roster/avatar.ts`).
  - Recipe "Turn on the Drive upload": add a step 7: "The editor writes `students.json` at the root of the folder. With the `drive.file` scope each Google account sees only the files the app created with that account, so one account (the head instructor's) is the expected writer; a second account would start its own `students.json`. Not checked with two real accounts yet." And one line under it: "Known limit: two devices that add the same new name while both are offline make the same id (`ana-2`) and become one student when they sync. Add from one device, or sync before adding."
- [x] **Step 2: Edit the `students:` comment in `editor.yaml`**: "Seed list. Students added in the editor live on the device and in students.json in the Drive folder; YAML entries never override a name changed there."
- [x] **Step 3: Commit** `git commit -m "Document students in the editor"`.

### Final check (main model, not a subagent)

- [x] `npm run check && npm test && npm run build` in `sesiones/`, and `npm run build:all` at the repo root — all pass.
- [x] Screenshots at 390 px and 1280 px of `/sesiones/design/` (the three picker demos: empty, three, a hundred), `/sesiones/design/themes/desplayado/` and `/sesiones/editor/`; look at each. The editor's tag panel needs clips loaded, so the empty / few / hundred states the spec asks for are shot on the catalog demos (the same component); say so in the PR.

## Calls made at night (for the PR)

Choices the spec left open, made while planning; the PR lists them with any made during execution.

- A new footage card starts with the students of the card above; the first card starts empty (today every student starts ticked, which does not scale to hundreds). The card's help text changes to match.
- Rename is the ✎ on a selected student in the picker.
- Recent list: 8 students; a search shows at most 30.
- `added`/`updated` are UTC ISO times (`toISOString()`), not local offsets.
- The `students.json` file id is not kept on the device; each load searches the folder by name.
- A failed roster sync does not stop an upload of a review or an audio; the student stays pending and reaches Drive on the next sync. A small line in the upload panel says when students are still pending.
- Avatars of new students are seeded by name, as the spec says, so a rename changes the face of a student added in the editor (YAML students keep their files).
- A YAML name wins ties with the device copy, so a later fix of a YAML name reaches devices and Drive, unless the name was changed in the editor (an editor rename is newer and wins).
- No proposal page (AGENTS.md rule 5): the spec already fixed the picker's layout; the catalog shows it in both themes.
- The outbox filter row shows only students tagged in this folder's clips, not the whole roster.
