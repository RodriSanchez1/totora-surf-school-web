# AGENTS.md

Guide for any AI agent working in `sesiones/`. `CLAUDE.md` only imports this file. The rest of the repo is the React/Vite landing page (see `memory-bank/PROJECT_BRIEF.md` and `.clinerules`).

## What this is

The sessions site of the surf school, at https://totorasurfschool.pe/sesiones/ (`noindex`). Today it has a home page and the video review editor at `/sesiones/editor/`. Students will see their sessions here later. The site is in Spanish (default), English and Brazilian Portuguese. The editor is in Spanish only for now.

- Stack: static Astro 7, TypeScript, Vitest, Node 24 (`nvm use`).
- Served by the same GitHub Pages deploy as the landing (see "Build and deploy").

## Project rules

1. **Data, not code.** Names, the school, the time zone, students, spots and Drive values come from `src/data/`. UI strings go in `src/lib/i18n.ts` (site) or `src/editor/i18n.ts` (editor). If you write a school name, a person's name or a date in an `.astro` or a `.ts`, it is wrong.
2. **The editor is portable.** `src/editor/` will move to its own app later. It imports nothing from the rest of this project and names no school. It gets everything through `src/editor/config.ts` (`EditorConfig`) and `EditorView.astro`. It expects from the host: the token names in `src/styles/tokens.css`, the global classes in `src/styles/global.css`, an app shell (`BaseLayout` with `app`) and avatars at `<base>avatars/<id>.svg`. `tests/editor-boundary.test.ts` enforces the imports and the names.
3. **Privacy.** Videos, audio and transcripts never go in the repo. The editor plays videos from the device and uploads only captures, logs and the student list (`students.json`: names, colours, dates) to Drive.
4. **Design system first.** The site uses the shared design system of the owner's surf projects. It has named themes with the same components and the same token names: **Marejada** (live here) and **Desplayado** (origin: surftriplapedre). A theme sets only type and shape; the colours are this project's palette in `src/styles/tokens.css`. Components read only tokens, never a font, a corner size or a case of their own, so they work under every theme unchanged. Before creating a component, check the catalog at `/sesiones/design/` and `src/components/`. If you create one, add it to the catalog and look at it in every theme (`/sesiones/design/themes/<id>/`). Long text goes in `.prose`, on paper. Delete, errors and recording use `--c-danger`, never a student accent. A new colour pair goes in `PAIRS` in `src/lib/contrast.ts`, so `tests/tokens.test.ts` checks it. Spec: `docs/superpowers/specs/2026-12-07-sesiones-design-system-design.md`.
5. **New designs are drawn locally.** A new UI design starts from the tokens and the existing components and is drawn as a proposal page: `src/pages/design/proposals/<topic>.astro`, seen at `/sesiones/design/proposals/<topic>/` in `npm run dev`. Show the options side by side, then only the chosen one. The feature's last task deletes the page; the spec records the decision.
6. **Nothing visible from outside without confirmation.** Do not push, open or merge PRs, or change GitHub settings unless the human confirms it in that conversation.
7. **Git.** Work on `feat/...` or `fix/...` branches. Commits in English, imperative mood, short.
8. **Verify before saying "done".** Run `npm run check && npm test && npm run build` in `sesiones/`. For deploy changes, also `npm run build:all` at the repo root. If you touched anything visual, take screenshots (`npm run shots`) and look at them.
9. **Everything in English.** Code, identifiers, comments, file names, docs and commits are in English. Only user-facing strings are in Spanish, English or Portuguese.

## Repo map

```
astro.config.mjs              site, base '/sesiones/', trailing slashes
src/data/site.yaml            site name and theme (the live design system theme)
src/data/editor.yaml          editor config: time zone, spots, students, Drive (schema: src/editor/config.ts)
src/content.config.ts         collections "site" and "editor"
src/lib/i18n.ts               site strings (es, en, pt), URL helpers, language routes
src/lib/site.ts               loadSite(), loadEditorConfig()
src/styles/                   tokens.css (this project's palette, shared token names), global.css
src/styles/themes/            one CSS file per theme (marejada.css, desplayado.css) and registry.ts (the list of themes)
src/lib/contrast.ts           colour pairs and their WCAG contrast (catalog + tests/tokens.test.ts)
src/pages/design.astro        design system catalog at /sesiones/design/, in the live theme (demo students: public/avatars/demo-*.svg)
src/pages/design/themes/      the catalog in each registered theme, at /sesiones/design/themes/<id>/
src/components/               BaseLayout (app shell with `app`), SiteHeader
src/views/                    body of each page (they receive lang)
src/pages/[...lang]/          home in every language (paths from LANGS)
src/pages/editor/             the editor page (Spanish)
src/editor/                   THE EDITOR (portable, see rule 2)
  config.ts                   EditorConfig schema
  EditorView.astro            entry component
  i18n.ts                     editor strings (es)
  components/                 VideoReview (the screen), AudioUploader (recording panel), FootageCard, Avatar,
                              ReviewKeys, ConfirmDialog, TourOverlay, ToolIcon
  lib/review/                 page.ts (controller), clips, draw, zoom, motion, reverse, playback, folder (.analysis/),
                              store (IndexedDB), log, state, outbox, tour, mp4 (clip header)...
  lib/audio/                  Google login (google.ts), Drive upload (upload.ts), recorder, store, filenames
  lib/roster/                 students: pure functions (roster.ts), device and Drive stores, the shared Roster (sync.ts), the picker, avatars
  tests/                      unit tests of the editor
tests/                        site tests and the editor boundary test
scripts/shots.mjs             screenshots at 390 px and 1280 px
scripts/avatars.mjs           public/avatars/<id>.svg for each student
```

## Workflow

The project uses the **superpowers** skills, in two moments.

1. **Define** (main model, with the human): `brainstorming` → spec in `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md` (repo root), approved by the human; `writing-plans` → plan in `docs/superpowers/plans/YYYY-MM-DD-<topic>.md`, with small tasks, complete code, check commands with their expected result, and the model of each task.
2. **Execute**: `subagent-driven-development`, a fresh subagent per task, with a review between tasks. Use the cheapest model that is enough:

| Model | What for |
|---|---|
| **Haiku** | Mechanical tasks with closed instructions: config, data files, copying given content. |
| **Sonnet** | Code with clear instructions: components, pages, tests, scripts, translations. |
| **Opus (main)** | Design, specs, plans, final review, visual verification, open decisions. |

If a subagent gets stuck or finds an open decision, it goes back to the main model. Close with `verification-before-completion` → `requesting-code-review` → `finishing-a-development-branch`.

## Recipes

### Add a student  ·  Haiku

Diego adds students from the editor (the picker's «Agregar» line); they live on the device and in `students.json` in the Drive folder.

To seed students in bulk (developer):

1. Add `{ id, name, color }` under `students` in `src/data/editor.yaml`. `id` is lowercase letters, digits and hyphens (not `demo-...`: the catalog uses those); `color` is `red | sky | yellow | green | pink`.
2. `npm run avatars` writes `public/avatars/<id>.svg`. The script draws the same avatar the editor draws in the browser (`src/editor/lib/roster/avatar.ts`).
3. `npm run build`.

### Add a session day  ·  Sonnet

1. Download `meta.json` and, if available, `students.json` from Drive to a directory outside the git checkout. If Drive has more than one `students.json`, use the one with the earliest creation date. You can use a review log in place of `meta.json` if it contains a top-level `footage` array.
2. From `sesiones/`, run `npm run sessions:import -- /path/to/meta.json /path/to/students.json`. Omit the second path to use the students seeded in `src/data/editor.yaml` and any details already saved for the day. The command runs locally and writes or updates `src/data/sessions/<YYYY-MM-DD>.yaml` for each imported day.
3. A `Missing student ID` warning means the importer used the ID as the display name with a default colour. The editor can derive an ID from a full name. If the fallback would show a surname, resolve it before publishing. Download the Drive roster and rerun the same import with `students.json` to fill in the first name and colour. Check the day YAML before publishing, including any unresolved IDs.
4. Before committing, inspect only the resulting day YAML for the date, morning or afternoon, spot, and surfers’ first names and colours. Commit only those day files. Keep the downloaded JSON outside git.

If another import is running in this checkout, wait for it to finish and retry. If an interrupted import left a lock, confirm the importer has stopped, run `rmdir src/data/.sessions-import.lock` from `sesiones/`, and repeat the import.

### Turn on the Drive upload  ·  human

The editor uploads captures and review logs straight from the browser to a Drive folder (Google Identity Services, `drive.file` scope). There is no server and no secret: the client ID and the folder ID are public.

1. Create a folder in Drive and share it as **Editor** with each instructor's Google account.
2. In Google Cloud: a project with the **Google Drive API** on.
3. Google Auth Platform → Audience: **External**, in **testing mode**, with the instructors and the organizer as **test users**. Without this Google answers `Error 403: access_denied`.
4. Clients → OAuth client ID, type **Web application**, origins `https://totorasurfschool.pe` and `http://localhost:4321`. Origins have no path.
5. In `src/data/editor.yaml`, add `drive: { folderId, clientId, contact }`. `contact` is the name shown when an account has no access.
6. Never commit the `client_secret_*.json` that Google downloads.
7. The editor writes `students.json` at the root of the folder. With the `drive.file` scope each Google account sees only the files the app created with that account, so one account (the head instructor's) is the expected writer; a second account would start its own `students.json`. Not checked with two real accounts yet.

   Known limit: two devices that add the same new name between syncs make the same id (`ana-2`) and become one student when they sync. A device syncs at sign-in, on an add while signed in, and before an upload. Add from one device, or sync before adding.

   If two `students.json` ever end up in the folder (two devices creating it at once), the editor reads the oldest one and merges into it. Anything else that reads the roster (the later pipeline) must also take the oldest.

### Switch or add a theme  ·  Sonnet

- **Switch:** set `theme: <id>` in `src/data/site.yaml`. The id must be in `src/styles/themes/registry.ts`, or the build fails. `BaseLayout` puts it on `<html data-theme>`, for the site and the editor.
- **Add:** write `src/styles/themes/<id>.css`. Import its fonts from `@fontsource` and set every token in `THEME_TOKENS` (registry.ts) inside `:root[data-theme='<id>']`. Prefer a new token, added to every theme, over a rule for one component. Then add the theme to `THEMES` in `registry.ts`. `tests/themes.test.ts` fails if the file and the entry do not match. The catalog page `/sesiones/design/themes/<id>/` appears on its own.

### Add a language to the site  ·  Sonnet

Add the code to `LANGS` in `src/lib/i18n.ts` and its table to `ui` (TypeScript fails if a key is missing). The routes come from `LANGS`; no page file changes. The editor is separate: add a table to `src/editor/i18n.ts`.

## Build and deploy

- `astro build` writes `sesiones/dist/` with every URL under `/sesiones/`.
- At the repo root, `npm run build:all` builds the landing into `dist/` and copies `sesiones/dist/` to `dist/sesiones/`. The workflow `.github/workflows/deploy.yml` runs it on push to `main` (Node 24), after `check` and `test` of this project.
- GitHub Pages serves real files first. Only a missing path uses the landing's `404.html`, which sends it to the landing app.
- Screenshots of the combined site: `npm run build:all` at the root, then `python3 -m http.server 4417 -d dist` and `npm run shots -- http://localhost:4417 <folder> /sesiones/ /sesiones/editor/`. Stop the server after.

## Commands

```
nvm use                 Node 24
npm run dev             local server at http://localhost:4321/sesiones/
npm run check           Astro and TypeScript types
npm test                unit tests (site and editor)
npm run build           generates dist/ (fails on a broken data file)
npm run avatars         generates missing student avatars
npm run shots -- <base-url> <folder> [route ...]   screenshots at 390 px and 1280 px
npm run build:all       (repo root) landing + sessions site into dist/
```
