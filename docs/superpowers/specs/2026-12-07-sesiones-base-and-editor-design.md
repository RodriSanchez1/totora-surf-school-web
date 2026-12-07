# Sessions site base and decoupled video editor: design

Issues: 1 ("sesiones base") and 3 ("decoupled editor").
Plan: `docs/superpowers/plans/2026-12-07-sesiones-base-and-editor.md`.
Source of the editor: the `surftriplapedre` repo, `main` at `0061df3`.

## Assumptions to confirm

The owner did not decide these points. The plan uses the simplest option. Change the plan before execution if one is wrong.

1. **Folder.** The new project is `sesiones/` at the repo root. The editor code is `sesiones/src/editor/`.
2. **Config format.** The editor config is `sesiones/src/data/editor.yaml`: one entry, loaded as an Astro content collection and validated at build time (same pattern as `trip.yaml` in surftriplapedre). The site name is in `sesiones/src/data/site.yaml`.
3. **No Drive values yet.** The config ships without the `drive` block. Without it the editor works on the device only: no Google login, no upload, no ⬆ button. This is the existing behavior of the editor when `audio` is not set. The owner must supply the Totora Drive folder ID, the OAuth client ID and the contact name to turn on upload (recipe in `sesiones/AGENTS.md`).
4. **No students and no spots yet.** `students: []` and `spots: []`. The owner must supply the student list (id, name, color). For spots, `memory-bank/PROJECT_BRIEF.md` names Huanchaco, Chicama, Pacasmayo, Puemape and Lobitos; the plan does not add them without confirmation. With no spots, the spot is free text.
5. **Session date is a native date field.** Today the editor shows a `<select>` with the trip days. A school has no trip range, so the plan replaces the select with `<input type="date">` that starts on today in the configured time zone. The field shows the date in the browser's locale format (dd/mm/yyyy in `es-PE`). This is a visible change.
6. **Editor in Spanish only, at one route.** The editor has about 204 strings (review, audio, tour, footage, confirm). EN would be a new translation. The editor ships ES only at `/sesiones/editor/`. Its strings module is keyed by language, so PT (already translated in surftriplapedre) and EN are data-only additions later.
7. **Editor copy stays as written.** The editor strings use Rioplatense voseo ("Tocá", "Grabá"). Only the two "trip" words change ("del trip" → "de la escuela", "para este trip" → "para esta escuela"). A copy pass for Peruvian Spanish is a separate task.
8. **Language URLs.** ES at `/sesiones/`, EN at `/sesiones/en/`, PT-BR at `/sesiones/pt/` (with `<html lang="pt-BR">`). The language codes in the code are `es`, `en`, `pt`.
9. **Home page content.** `/sesiones/` (and `/en/`, `/pt/`) shows a title, one intro line (placeholder copy), and a link to the editor under "For instructors". The real session pages come in later issues.
10. **Missing paths under `/sesiones/`.** The plan does not change the landing's `public/404.html`. A missing path such as `/sesiones/xyz/` goes to the landing's SPA redirect and shows the landing header and footer with an empty body. See "404 and real files" below.
11. **Storage names.** The editor's localStorage keys, IndexedDB names, folder picker id and sign-in event use the prefix `video-editor` instead of `surftrip`. The `.analysis/` folder format does not change, so one clips folder opens in both apps.
12. **No link previews and no favicon link.** The og:image cards of surftriplapedre are not ported. The browser takes the landing's `/favicon.ico` on the same origin.

## Goal

1. A new static Astro site in `sesiones/`, served at `https://totorasurfschool.pe/sesiones/` (a path, not a subdomain), `noindex`, in ES, EN and PT-BR.
2. One GitHub Pages deploy that publishes the React/Vite landing at `/` and the new site at `/sesiones/`.
3. The video review editor of surftriplapedre at `/sesiones/editor/`, with its config in one data file and its code in one folder that names no school.

## Non-goals

- No La Pedrera content (trip, surfers, sessions, insights, captures).
- No session pages, no student profiles, no `/upload/` page, no session processing scripts (`session-auto`, `transcribe`, `review-timeline`, `recording`, `import-session`).
- No design system work. A separate issue creates tokens, global styles and the `/design/` catalog from the landing brand.
- No editor list of students stored in Drive. A later issue designs it.
- No change to the landing's pages, components or translations.

## Architecture

### Repository layout

```
.github/workflows/deploy.yml    builds the landing and sesiones/ into one Pages artifact
package.json                    new script build:all
tsconfig.json                   excludes sesiones/ (the landing's TypeScript scope)
memory-bank/PROJECT_BRIEF.md    short section about sesiones/
sesiones/
  AGENTS.md, CLAUDE.md          project rules for agents (CLAUDE.md imports AGENTS.md)
  package.json, package-lock.json, astro.config.mjs, tsconfig.json, .nvmrc, .gitignore
  scripts/shots.mjs             screenshots at 390 px and 1280 px
  scripts/avatars.mjs           public/avatars/<id>.svg for each student
  public/avatars/               student avatars, made by `npm run avatars` (none until there are students)
  src/content.config.ts         collections "site" and "editor"
  src/data/site.yaml            site name
  src/data/editor.yaml          editor config (the one file)
  src/styles/tokens.css         PROVISIONAL token values
  src/styles/global.css         copied from surftriplapedre
  src/lib/i18n.ts               site strings ES/EN/PT, URL helpers, language routes
  src/lib/site.ts               loadSite(), loadEditorConfig()
  src/components/BaseLayout.astro, SiteHeader.astro
  src/views/HomeView.astro
  src/pages/[...lang]/index.astro   home in every language
  src/pages/editor/index.astro      the editor page (ES)
  src/editor/                   THE EDITOR: portable, no school names
    config.ts                   zod schema + EditorConfig type
    EditorView.astro            entry component: takes an EditorConfig
    i18n.ts                     editor strings (ES)
    components/                 VideoReview, AudioUploader, FootageCard, Avatar, ReviewKeys, ConfirmDialog,
                                TourOverlay, ToolIcon
    lib/review/                 25 client and pure modules (page.ts is the controller)
    lib/audio/                  filenames, google, page, recorder, store, upload
    lib/calendar.ts, confirm.ts, footage.ts
    tests/                      the editor's unit tests (23 files)
  tests/i18n.test.ts            site strings and URLs
  tests/editor-boundary.test.ts the editor imports nothing from outside src/editor/ and names no school
```

### Build and deploy

- `sesiones/astro.config.mjs`: `site: 'https://totorasurfschool.pe'`, `base: '/sesiones/'`, `trailingSlash: 'always'`.
- The two builds stay separate. `vite build` writes the landing to `dist/`. `astro build` writes the site to `sesiones/dist/`. The root script `build:all` runs both and copies `sesiones/dist/` to `dist/sesiones/`.
- The workflow uses Node 24, installs both lockfiles (`npm ci` and `npm ci --prefix sesiones`), runs `check` and `test` of `sesiones/`, runs `npm run build:all` and uploads `dist/`. It still deploys only on push to `main`.
- Validated in a scratch copy: Astro 7.4 with `base: '/sesiones/'` gives `import.meta.env.BASE_URL === '/sesiones/'`. Links, avatars (`${BASE_URL}avatars/…`), client scripts and `@fontsource` font files resolve under `/sesiones/` (`/sesiones/_astro/…`). The landing's `vite build` under Node 24 works. Copying `sesiones/dist/` into `dist/sesiones/` gives `dist/index.html` (landing) and `dist/sesiones/{index,en/index,pt/index,editor/index}.html`. The landing dev server (`vite`) is not affected by `sesiones/`.
- The editor uses no web workers and no `?worker`/`?url` imports at `0061df3`. The WebCodecs work in surftriplapedre is not on `main` and is not ported.
- `_astro/` starts with an underscore. GitHub Actions deploys do not run Jekyll, and the landing already ships `.nojekyll`. No change is necessary.

### 404 and real files

GitHub Pages serves an existing file before it uses `404.html`. So every real file under `/sesiones/` is served as is. A directory URL without a slash (`/sesiones/editor`) gets a redirect to `/sesiones/editor/`. Only a missing path uses the root `404.html`, which sends it to the landing SPA (`/?p=/sesiones/xyz`). The landing router has no match and shows its header and footer with an empty body. Astro makes no `404.html` because the site has no `404.astro`. This cannot be tested locally; the final task checks it on the live site after deploy (owner action).

### Languages

- `src/lib/i18n.ts`: `LANGS = ['es', 'en', 'pt']`, `DEFAULT_LANG = 'es'`, one strings table per language (`Record<UiKey, string>`, so a missing key fails `npm run check`).
- `src/pages/[...lang]/index.astro` takes its paths from `langPaths()`: `es` at the root, the others under their code. To add FR or DE: add the code to `LANGS` and its table to `ui`. No page file changes.
- `site.htmlLang` gives the `<html lang>` value (`es`, `en`, `pt-BR`).
- The header has the language switch on the home pages. The editor page has no switch.

### The editor

**Boundary.** `src/editor/` imports only from itself, from npm packages (`astro`, `astro/zod`, `vitest`, `fake-indexeddb`) and expects these from the host:

1. The token names in `src/styles/tokens.css` and the global classes in `src/styles/global.css` (`.btn`, `.notice`, `.chip`, `.prose`, `.visually-hidden`, `[hidden]`).
2. An app shell: a parent box with a fixed height that does not scroll (`BaseLayout` with `app`).
3. Student avatars at `<base>avatars/<id>.svg`.

`tests/editor-boundary.test.ts` fails if a relative import leaves `src/editor/` or if a file there contains `totora`, `huanchaco`, `pedrera` or `surftrip`.

**Config.** `src/editor/config.ts` exports `editorConfigSchema` and `EditorConfig`:

| Field | Type | From trip.yaml today | Notes |
|---|---|---|---|
| `timeZone` | string (IANA) | `timeZone` | `America/Lima`. Review file names and clip times use it. |
| `spots` | string[] (default `[]`) | `spots` | Footage form options; empty = free text. |
| `students` | `{ id, name, color }[]` (default `[]`) | `surfers.yaml` | `id` is `[a-z0-9-]+`; `color` is `red`, `sky`, `yellow`, `green` or `pink`. |
| `drive` | `{ folderId, clientId, contact }`, optional | `audio.driveFolder`, `audio.googleClientId`, `audio.contact` | `clientId` must end with `.apps.googleusercontent.com`. |

`startDate`/`endDate` (the date list) go away: see assumption 5. `trip.name` and `trip.team` were page chrome (tab title and header). The editor page now takes them from `site.yaml`, which is not trip data. The editor component does not need a name.

`EditorView.astro` maps the config to the props of `VideoReview` (`students` → `surfers`, `drive` → `audio`). Internal names (`surfers`, `audio`) stay as they are to keep the port small.

**Google login.** No change. `lib/audio/google.ts` asks for the `drive.file` scope; `verifyAccess` checks write access to the folder; the gate covers the editor until sign-in. All of it is off when `drive` is absent. To turn it on, the OAuth client must list the origins `https://totorasurfschool.pe` and `http://localhost:4321`. Paths do not matter to OAuth origins.

**Port changes** (everything else is a verbatim copy of `0061df3`):

1. Import paths: `../lib/i18n` → the editor's `i18n.ts`; tests move next to the code (`src/editor/tests/`).
2. `i18n.ts`: the Spanish keys with the prefixes `review.`, `audio.`, `tour.`, `footage.`, `confirm.` (204 keys), plus `t` and `format`.
3. `lib/calendar.ts`: only `dayMonth` and `todayIn` stay (the rest served the trip calendar).
4. Session date field (assumption 5) in `VideoReview.astro`, `AudioUploader.astro`, `FootageCard.astro`, `lib/review/page.ts`, `lib/audio/page.ts`. A cleared field goes back to today. The date box gets `flex: 0 1 10rem` and `max-width: 10rem` so `dd/mm/yyyy` fits at 390 px (checked by screenshot).
5. Names: `surftrip` → `video-editor` (assumption 11); one test file name sample drops "La_Pedrera".
6. `TourOverlay.astro`: `var(--c-orange)` → `var(--c-page)`.
7. The tour test loops over the editor's `LANGS`.

**Kept as is but unused here:** the `demo` props of `VideoReview` and `AudioUploader`. The design-system issue can show them in `/design/`.

**Not ported:** `lib/review/spike-webcodecs.ts`, `timeline.ts`, `recording.ts`, `lib/audio/pending.ts`, `lib/og/`, the `/upload/` and `/design/` pages, `scripts/perf/`.

**Drawing colors.** The pen colors stay as fixed values (`#ffd400`, `#e4261c`, `#ffffff`) because they mark waves on video. Their swatches use tokens, so a swatch can differ a little from its stroke until the design system sets the values.

### Styles: provisional tokens

**PROVISIONAL.** The structure of `tokens.css` and `global.css` comes from surftriplapedre. The values are a minimal neutral set from the landing (`index.html` Tailwind config, Tailwind grays, Inter). The design-system issue changes values only; it does not rename tokens.

| Token | Value | Source |
|---|---|---|
| `--c-page` (was `--c-orange`) | `#f9f9f7` | `totora.cream` |
| `--c-paper`, `--c-white` | `#ffffff` | — |
| `--c-ink` | `#1f2937` | Tailwind gray-800 |
| `--c-muted` | `#6b7280` | Tailwind gray-500 |
| `--c-brand` (new) | `#004e86` | `totora.dark`; header background and focus ring |
| `--c-yellow` | `#fecb46` | `totora.yellow`; primary buttons |
| `--c-sky` | `#4aa0d8` | `totora.light` |
| `--c-red`, `--c-green`, `--c-pink` | `#dc2626`, `#16a34a`, `#db2777` | Tailwind 600 shades |
| `--font-*` (4 tokens) | `'Inter', system-ui, sans-serif` | landing font |
| `--border-w`, `--shadow-d` | `2px`, `2px` | lighter than surftriplapedre's 3px/4px |

Inter comes from `@fontsource/inter` (weights 400 and 700), self-hosted under `/sesiones/_astro/`.

## Testing

- `cd sesiones && npm run check && npm test && npm run build`: 0 errors, 25 test files and 259 tests pass (validated in a scratch copy with Astro 7.4.2; `npm install` now resolves 7.4.14), 4 pages built.
- From the repo root: `npm run build:all` gives `dist/index.html` and `dist/sesiones/{index,en/index,pt/index,editor/index}.html`; every page under `dist/sesiones/` has `noindex`.
- Screenshots (`npm run shots`) of `/sesiones/`, `/sesiones/en/`, `/sesiones/pt/` and `/sesiones/editor/` at 390 px and 1280 px, served from the combined `dist/`. The editor loads with no console errors and the date field shows today.
- After deploy (owner): open `/sesiones/editor/` on the live site; open a missing path under `/sesiones/` to see the behavior in "404 and real files".

## Risks

- **Same origin as the landing.** The editor's localStorage and IndexedDB share the origin with the landing. The `video-editor` prefix avoids collisions.
- **Two lockfiles in CI.** The cache key uses both lockfiles. A change in either one invalidates the cache.
- **Node 24 for the landing.** Validated locally with Vite 6. The landing has no type-check step, so the workflow does not add one.
- **Upload is off until the owner gives Drive values.** Until then the editor never talks to Google.
- **Owner's uncommitted work.** The owner's main checkout has uncommitted changes in landing files. This work does not touch those files (`App.tsx`, `components/`, `constants.ts`, `i18n/`), so a merge has no conflict there.

## Notes

- `docs/` is not in this repo's `.gitignore` (checked on `feat/sesiones-base` and in the main checkout). A plain `git add` works.
- `.clinerules` asks for `memory-bank/PROJECT_BRIEF.md` updates on structure changes. The plan adds a short section about `sesiones/`.
- Out of scope, suggested: a `pull_request` trigger that builds without deploying, like surftriplapedre's workflow.
