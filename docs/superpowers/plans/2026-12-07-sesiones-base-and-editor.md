# Sessions site base and decoupled video editor: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static Astro site in `sesiones/` served at `totorasurfschool.pe/sesiones/` (ES, EN, PT-BR, `noindex`), deployed with the landing in one Pages artifact, with the surftriplapedre video editor at `/sesiones/editor/`, configured from one data file and kept in a folder that names no school.

**Architecture:** Two separate builds. `vite build` writes the landing to `dist/`; `astro build` (base `/sesiones/`) writes `sesiones/dist/`; the root script `build:all` copies it to `dist/sesiones/`. The editor is a verbatim copy of surftriplapedre `0061df3` in `sesiones/src/editor/`, with its strings in its own module, a native date field instead of the trip-day select, and an `EditorConfig` schema that the host fills from `src/data/editor.yaml`.

**Tech Stack:** Astro 7.4, TypeScript 6, Vitest 5 + fake-indexeddb, Playwright (screenshots), `@fontsource/inter`, Node 24, GitHub Actions Pages.

**Spec:** `docs/superpowers/specs/2026-12-07-sesiones-base-and-editor-design.md`. Read its "Assumptions to confirm" first: if the owner changed one, update the tasks before you start.

**Validated before writing:** every file and script below was applied to a scratch copy: `npm run check` (0 errors), `npm test` (25 files, 259 tests), `npm run build` (4 pages), the combined landing + sessions `dist/`, and screenshots of `/sesiones/`, `/sesiones/pt/` and `/sesiones/editor/` at 390 and 1280 px with no console errors. Not validated: `npm install` of the exact new versions (the scratch copy used surftriplapedre's `node_modules`) and the GitHub Actions run.

**Ground rules for every task:**

- Work only in the worktree `/home/rodri/Repos Linux/totora-surf-school-web/.claude/worktrees/sesiones`, branch `feat/sesiones-base`. Never touch `/home/rodri/Repos Linux/totora-surf-school-web` itself: the owner has uncommitted work there.
- `W="/home/rodri/Repos Linux/totora-surf-school-web/.claude/worktrees/sesiones"` and `LP="/home/rodri/Repos Linux/surftriplapedre"`. Paths have spaces: always quote them.
- `SCRATCH` is your session's scratchpad directory (temporary files, screenshots). Nothing from it goes in the repo.
- Read from surftriplapedre only with `git -C "$LP" show 0061df3:<path>`. Never edit that repo.
- Node 24: `source ~/.nvm/nvm.sh && nvm use 24` once per shell.
- Implementers do not commit. The controller reviews each task and commits it with the message given in the task, in English, imperative, ending with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_0132eadudJL9Tgxo3KRdBTEJ
  ```
  Run `git branch --show-current` before each commit (expect `feat/sesiones-base`). Never push.
- Leave no server running at the end of a task.
- If a step fails in a way this plan does not describe, stop and report to the controller. Do not improvise.

## Parallel groups

Tasks in one group touch different files and can run at the same time.

| Group | Tasks | Needs |
|---|---|---|
| A | 1 (scaffold), 2 (root build + workflow), 3 (AGENTS.md) | — |
| B | 4 (site base), 5 (copy the editor + date field), 6 (scripts) | Task 1 |
| C | 7 (editor config + page) | Tasks 4 and 5 |
| D | 8 (final verification) | all |

## Files

| File | Task | Change |
|---|---|---|
| `sesiones/package.json`, `package-lock.json`, `astro.config.mjs`, `tsconfig.json`, `.nvmrc`, `.gitignore` | 1 | create |
| `package.json` (root) | 2 | add `build:all` |
| `tsconfig.json` (root) | 2 | exclude `sesiones` |
| `.github/workflows/deploy.yml` | 2 | Node 24, both builds |
| `sesiones/AGENTS.md`, `sesiones/CLAUDE.md` | 3 | create |
| `memory-bank/PROJECT_BRIEF.md` | 3 | append a section |
| `sesiones/src/styles/tokens.css`, `global.css` | 4 | create |
| `sesiones/src/lib/i18n.ts`, `src/lib/site.ts`, `src/content.config.ts`, `src/data/site.yaml` | 4 | create (7 replaces `site.ts` and `content.config.ts`) |
| `sesiones/src/components/BaseLayout.astro`, `SiteHeader.astro`, `src/views/HomeView.astro`, `src/pages/[...lang]/index.astro` | 4 | create |
| `sesiones/tests/i18n.test.ts` | 4 | create |
| `sesiones/src/editor/**` (components, lib, tests, `i18n.ts`) | 5 | copy + mechanical edits + date field |
| `sesiones/scripts/shots.mjs`, `scripts/avatars.mjs`; `sesiones/package.json` scripts | 6 | create / modify |
| `sesiones/src/editor/config.ts`, `src/editor/EditorView.astro`, `src/data/editor.yaml`, `src/pages/editor/index.astro`, `tests/editor-boundary.test.ts` | 7 | create |
| `sesiones/src/lib/site.ts`, `src/content.config.ts` | 7 | modify |

---
### Task 1: Scaffold `sesiones/`  ·  Haiku  ·  Group A

**Files:** Create `sesiones/package.json`, `sesiones/package-lock.json` (by npm), `sesiones/astro.config.mjs`, `sesiones/tsconfig.json`, `sesiones/.nvmrc`, `sesiones/.gitignore`.

- [ ] **Step 1: Create the files**

`sesiones/package.json`:

```json
{
  "name": "sesiones",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "astro dev",
    "build": "astro build",
    "preview": "astro preview",
    "check": "astro check",
    "test": "vitest run"
  },
  "engines": {
    "node": ">=24"
  }
}
```

`sesiones/astro.config.mjs`:

```js
// @ts-check
import { defineConfig } from 'astro/config';

// Served under the landing's domain at /sesiones/ (see AGENTS.md "Build and deploy").
export default defineConfig({
  site: 'https://totorasurfschool.pe',
  base: '/sesiones/',
  trailingSlash: 'always',
});
```

`sesiones/tsconfig.json`:

```json
{
  "extends": "astro/tsconfigs/strict",
  "include": [".astro/types.d.ts", "**/*"],
  "exclude": ["dist"]
}
```

`sesiones/.nvmrc`:

```
24
```

`sesiones/.gitignore` (the root `.gitignore` already covers `node_modules` and `dist` at any depth):

```
.astro/
```

- [ ] **Step 2: Install the dependencies**

```bash
cd "$W/sesiones" && source ~/.nvm/nvm.sh && nvm use 24
npm install astro@^7.4.2 @fontsource/inter@^5.3.1
npm install -D @astrojs/check@^0.9.12 typescript@^6.0.3 vitest@^5.0.5 fake-indexeddb@^6.2.6 @types/node@^24.19.2 \
  playwright@^1.64.1 js-yaml@^5.5.0 @dicebear/core@^9.4.3 @dicebear/collection@^9.4.2
```

- [ ] **Step 3: Check**

Run: `cd "$W/sesiones" && npx astro --version && npm ls --depth=0 >/dev/null && echo deps-ok`
Expected: an Astro version `7.x` and `deps-ok`.

Commit message: `Scaffold the sesiones Astro project`

---

### Task 2: Root build and deploy workflow  ·  Haiku  ·  Group A

**Files:** Modify `package.json`, `tsconfig.json`, `.github/workflows/deploy.yml` (all at the repo root).

- [ ] **Step 1: Add `build:all` to the root `package.json`**

Replace:

```json
    "build": "vite build",
```

with:

```json
    "build": "vite build",
    "build:all": "vite build && npm --prefix sesiones run build && rm -rf dist/sesiones && cp -r sesiones/dist dist/sesiones",
```

- [ ] **Step 2: Keep `sesiones/` out of the landing's TypeScript scope**

In the root `tsconfig.json`, replace the last lines:

```json
    "allowImportingTsExtensions": true,
    "noEmit": true
  }
}
```

with:

```json
    "allowImportingTsExtensions": true,
    "noEmit": true
  },
  "exclude": ["sesiones", "dist", "node_modules"]
}
```

- [ ] **Step 3: Replace `.github/workflows/deploy.yml` with**

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches:
      - main

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: '24'
          cache: 'npm'
          cache-dependency-path: |
            package-lock.json
            sesiones/package-lock.json

      - name: Install dependencies
        run: |
          npm ci
          npm ci --prefix sesiones

      - name: Check and test the sessions site
        run: |
          npm --prefix sesiones run check
          npm --prefix sesiones test

      # The landing goes to dist/, the sessions site to dist/sesiones/ (served at /sesiones/).
      - name: Build the landing and the sessions site
        run: npm run build:all

      - name: Setup Pages
        uses: actions/configure-pages@v4

      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: './dist'

  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

- [ ] **Step 4: Check**

Run:

```bash
cd "$W" && python3 -c "import yaml; w = yaml.safe_load(open('.github/workflows/deploy.yml')); print(w['jobs']['build']['steps'][1]['with']['node-version'])" \
  && node -p "require('./package.json').scripts['build:all']" \
  && node -e "JSON.parse(require('fs').readFileSync('tsconfig.json','utf8'))" && echo tsconfig-ok
```

Expected: `24`, the `build:all` command, `tsconfig-ok`. (The full build runs in Task 8.)

Commit message: `Build the landing and the sessions site in one Pages deploy on Node 24`

---

### Task 3: AGENTS.md, CLAUDE.md and the project brief  ·  Haiku  ·  Group A

**Files:** Create `sesiones/AGENTS.md`, `sesiones/CLAUDE.md`. Modify `memory-bank/PROJECT_BRIEF.md` (append).

- [ ] **Step 1: Create `sesiones/CLAUDE.md`**

```
@AGENTS.md
```

- [ ] **Step 2: Create `sesiones/AGENTS.md`** with exactly this content:

````markdown
# AGENTS.md

Guide for any AI agent working in `sesiones/`. `CLAUDE.md` only imports this file. The rest of the repo is the React/Vite landing page (see `memory-bank/PROJECT_BRIEF.md` and `.clinerules`).

## What this is

The sessions site of the surf school, at https://totorasurfschool.pe/sesiones/ (`noindex`). Today it has a home page and the video review editor at `/sesiones/editor/`. Students will see their sessions here later. The site is in Spanish (default), English and Brazilian Portuguese. The editor is in Spanish only for now.

- Stack: static Astro 7, TypeScript, Vitest, Node 24 (`nvm use`).
- Served by the same GitHub Pages deploy as the landing (see "Build and deploy").

## Project rules

1. **Data, not code.** Names, the school, the time zone, students, spots and Drive values come from `src/data/`. UI strings go in `src/lib/i18n.ts` (site) or `src/editor/i18n.ts` (editor). If you write a school name, a person's name or a date in an `.astro` or a `.ts`, it is wrong.
2. **The editor is portable.** `src/editor/` will move to its own app later. It imports nothing from the rest of this project and names no school. It gets everything through `src/editor/config.ts` (`EditorConfig`) and `EditorView.astro`. It expects from the host: the token names in `src/styles/tokens.css`, the global classes in `src/styles/global.css`, an app shell (`BaseLayout` with `app`) and avatars at `<base>avatars/<id>.svg`. `tests/editor-boundary.test.ts` enforces the imports and the names.
3. **Privacy.** Videos, audio and transcripts never go in the repo. The editor plays videos from the device and uploads only captures and logs to Drive.
4. **Design system first.** Use the tokens in `src/styles/tokens.css`; do not write loose colors or fonts. Long text goes in `.prose`, on paper. The token VALUES are provisional: a separate issue creates the design system (tokens, `global.css`, a `/design/` catalog) from the landing brand. It changes values, not names. Until the catalog exists, show a new component on a proposal page.
5. **New designs are drawn locally.** A new UI design starts from the tokens and the existing components and is drawn as a proposal page: `src/pages/design/proposals/<topic>.astro`, seen at `/sesiones/design/proposals/<topic>/` in `npm run dev`. Show the options side by side, then only the chosen one. The feature's last task deletes the page; the spec records the decision.
6. **Nothing visible from outside without confirmation.** Do not push, open or merge PRs, or change GitHub settings unless the human confirms it in that conversation.
7. **Git.** Work on `feat/...` or `fix/...` branches. Commits in English, imperative mood, short.
8. **Verify before saying "done".** Run `npm run check && npm test && npm run build` in `sesiones/`. For deploy changes, also `npm run build:all` at the repo root. If you touched anything visual, take screenshots (`npm run shots`) and look at them.
9. **Everything in English.** Code, identifiers, comments, file names, docs and commits are in English. Only user-facing strings are in Spanish, English or Portuguese.

## Repo map

```
astro.config.mjs              site, base '/sesiones/', trailing slashes
src/data/site.yaml            site name
src/data/editor.yaml          editor config: time zone, spots, students, Drive (schema: src/editor/config.ts)
src/content.config.ts         collections "site" and "editor"
src/lib/i18n.ts               site strings (es, en, pt), URL helpers, language routes
src/lib/site.ts               loadSite(), loadEditorConfig()
src/styles/                   tokens.css (provisional values), global.css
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

1. Add `{ id, name, color }` under `students` in `src/data/editor.yaml`. `id` is lowercase letters, digits and hyphens; `color` is `red | sky | yellow | green | pink`.
2. `npm run avatars` writes `public/avatars/<id>.svg`.
3. `npm run build`.

### Turn on the Drive upload  ·  human

The editor uploads captures and review logs straight from the browser to a Drive folder (Google Identity Services, `drive.file` scope). There is no server and no secret: the client ID and the folder ID are public.

1. Create a folder in Drive and share it as **Editor** with each instructor's Google account.
2. In Google Cloud: a project with the **Google Drive API** on.
3. Google Auth Platform → Audience: **External**, in **testing mode**, with the instructors and the organizer as **test users**. Without this Google answers `Error 403: access_denied`.
4. Clients → OAuth client ID, type **Web application**, origins `https://totorasurfschool.pe` and `http://localhost:4321`. Origins have no path.
5. In `src/data/editor.yaml`, add `drive: { folderId, clientId, contact }`. `contact` is the name shown when an account has no access.
6. Never commit the `client_secret_*.json` that Google downloads.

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
````

- [ ] **Step 3: Append to `memory-bank/PROJECT_BRIEF.md`** (after the last line, with one blank line before):

```markdown
### Sessions site (sesiones/)
A separate static Astro 7 site in `sesiones/`, served at `/sesiones/` (ES, EN, PT-BR, `noindex`). It holds the video review editor at `/sesiones/editor/` (code in `sesiones/src/editor/`, config in `sesiones/src/data/editor.yaml`). The deploy workflow builds the landing and this site into one Pages artifact (`npm run build:all`, Node 24). Rules for agents: `sesiones/AGENTS.md`. Its styles are provisional until the design-system issue.
```

- [ ] **Step 4: Check**

Run: `cd "$W" && head -1 sesiones/CLAUDE.md && grep -c '^## ' sesiones/AGENTS.md && tail -2 memory-bank/PROJECT_BRIEF.md | head -1`
Expected: `@AGENTS.md`, `7`, `### Sessions site (sesiones/)`.

Commit message: `Add agent rules for the sesiones project`

---
### Task 4: Site base: styles, strings, layout, home  ·  Sonnet  ·  Group B

**Files:** Create `sesiones/src/styles/tokens.css`, `sesiones/src/styles/global.css`, `sesiones/src/lib/i18n.ts`, `sesiones/src/lib/site.ts`, `sesiones/src/content.config.ts`, `sesiones/src/data/site.yaml`, `sesiones/src/components/BaseLayout.astro`, `sesiones/src/components/SiteHeader.astro`, `sesiones/src/views/HomeView.astro`, `sesiones/src/pages/[...lang]/index.astro`, `sesiones/tests/i18n.test.ts`.

- [ ] **Step 1: `src/styles/tokens.css`** (PROVISIONAL values; the names are the surftriplapedre names, with `--c-orange` renamed `--c-page` and `--c-brand` added):

```css
/*
 * Design tokens. PROVISIONAL: a minimal neutral set taken from the landing page (Tailwind config in the repo's
 * index.html, Tailwind default grays, Inter). The design-system issue replaces these values; it does not need to
 * rename them. Keep the names: the editor and the site use them.
 */
:root {
  /* Base palette */
  --c-page: #f9f9f7; /* page background (landing totora.cream) */
  --c-paper: #ffffff; /* cards and reading blocks */
  --c-white: #ffffff;
  --c-ink: #1f2937; /* text and borders (Tailwind gray-800) */
  --c-muted: #6b7280; /* secondary text (Tailwind gray-500) */
  --c-brand: #004e86; /* landing totora.dark */
  --c-yellow: #fecb46; /* primary action (landing totora.yellow) */
  --c-red: #dc2626; /* delete, recording (Tailwind red-600) */

  /* Dims the screen around what the guided tour points at */
  --scrim: color-mix(in srgb, var(--c-ink) 62%, transparent);

  /* Keyboard focus ring */
  --focus-ring: var(--c-brand);

  /* Student accents (src/data/editor.yaml → students[].color) */
  --c-sky: #4aa0d8; /* landing totora.light */
  --c-green: #16a34a; /* Tailwind green-600 */
  --c-pink: #db2777; /* Tailwind pink-600 */

  /* Typography: Inter everywhere, like the landing */
  --font-display: 'Inter', system-ui, sans-serif;
  --font-head: 'Inter', system-ui, sans-serif;
  --font-strong: 'Inter', system-ui, sans-serif;
  --font-body: 'Inter', system-ui, sans-serif;

  /* Shape */
  --border-w: 2px;
  --border: var(--border-w) solid var(--c-ink);
  --radius: 8px;
  --shadow-d: 2px;
  --shadow: var(--shadow-d) var(--shadow-d) 0 var(--c-ink);

  /* Pressing (.pressable): see global.css */
  --lift: calc(var(--shadow-d) / 2);
  --shadow-hover: calc(var(--shadow-d) + var(--lift)) calc(var(--shadow-d) + var(--lift)) 0 var(--c-ink);
  --shadow-press: calc(var(--shadow-d) - var(--lift)) calc(var(--shadow-d) - var(--lift)) 0 var(--c-ink);
  --press-time: 0.12s;

  /* Spacing (scale of 4) */
  --s-1: 4px;
  --s-2: 8px;
  --s-3: 12px;
  --s-4: 16px;
  --s-5: 24px;
  --s-6: 48px;

  --max-w: 960px;
}
```

- [ ] **Step 2: `src/styles/global.css`** from surftriplapedre, with the page background token renamed:

```bash
cd "$W/sesiones" && mkdir -p src/styles
git -C "$LP" show 0061df3:src/styles/global.css > src/styles/global.css
sed -i 's/background: var(--c-orange);/background: var(--c-page);/; s/never directly on the orange/never directly on the page background/' src/styles/global.css
grep -c 'c-orange' src/styles/global.css   # expect 0
```

- [ ] **Step 3: `src/lib/i18n.ts`**

```ts
/**
 * UI strings of the sessions site, one table per language. To add a language: add its code to LANGS and its table
 * to `ui`. The routes come from LANGS (src/pages/[...lang]/), so no page file changes.
 * The editor has its own strings in src/editor/i18n.ts.
 */
export const LANGS = ['es', 'en', 'pt'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'es';

const es = {
  'site.langLabel': 'Idioma',
  'site.htmlLang': 'es',
  'home.title': 'Sesiones',
  'home.intro': 'Aquí vas a encontrar tus sesiones de surf: los videos analizados y en qué trabajar.',
  'home.tools': 'Para los instructores',
  'home.editor': 'Editor de video',
  'home.editorText': 'Mira los videos de la sesión, dibuja sobre las olas y guarda capturas.',
} as const;

export type UiKey = keyof typeof es;

const en: Record<UiKey, string> = {
  'site.langLabel': 'Language',
  'site.htmlLang': 'en',
  'home.title': 'Sessions',
  'home.intro': 'Your surf sessions will be here: the reviewed videos and what to work on.',
  'home.tools': 'For instructors',
  'home.editor': 'Video editor',
  'home.editorText': 'Watch the session videos, draw on the waves and save captures.',
};

const pt: Record<UiKey, string> = {
  'site.langLabel': 'Idioma',
  'site.htmlLang': 'pt-BR',
  'home.title': 'Sessões',
  'home.intro': 'Aqui você vai encontrar suas sessões de surf: os vídeos analisados e no que trabalhar.',
  'home.tools': 'Para os instrutores',
  'home.editor': 'Editor de vídeo',
  'home.editorText': 'Veja os vídeos da sessão, desenhe sobre as ondas e salve capturas.',
};

const ui: Record<Lang, Record<UiKey, string>> = { es, en, pt };

export function t(lang: Lang, key: UiKey): string {
  return ui[lang][key];
}

export function isLang(value: string): value is Lang {
  return (LANGS as readonly string[]).includes(value);
}

function trimSlashes(s: string): string {
  return s.replace(/^\/+|\/+$/g, '');
}

/** Builds an internal URL: base + language prefix + path, always with a trailing slash. */
export function pathFor(lang: Lang, path: string, base: string): string {
  const parts = [trimSlashes(base), lang === DEFAULT_LANG ? '' : lang, trimSlashes(path)].filter(Boolean);
  return parts.length ? `/${parts.join('/')}/` : '/';
}

/** Splits an internal URL into language and path, without base or prefix. */
export function parsePath(pathname: string, base: string): { lang: Lang; path: string } {
  let rest = trimSlashes(pathname);
  const b = trimSlashes(base);
  if (b && (rest === b || rest.startsWith(`${b}/`))) rest = trimSlashes(rest.slice(b.length));
  const [first, ...others] = rest.split('/');
  if (first && first !== DEFAULT_LANG && isLang(first)) return { lang: first, path: others.join('/') };
  return { lang: DEFAULT_LANG, path: rest };
}

/** The same page in another language. */
export function switchLang(pathname: string, base: string, target: Lang): string {
  return pathFor(target, parsePath(pathname, base).path, base);
}

/** The route parameter of each language: none for the default one, so it lives at the root. */
export function langPaths() {
  return LANGS.map((lang) => ({ params: { lang: lang === DEFAULT_LANG ? undefined : lang }, props: { lang } }));
}
```

- [ ] **Step 4: `tests/i18n.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { LANGS, isLang, langPaths, parsePath, pathFor, switchLang, t } from '../src/lib/i18n';

const BASE = '/sesiones/';

describe('t', () => {
  it('has every text in every language', () => {
    for (const lang of LANGS) expect(t(lang, 'home.title'), lang).toBeTruthy();
  });
});

describe('isLang', () => {
  it('accepts only known languages', () => {
    expect(isLang('en')).toBe(true);
    expect(isLang('pt')).toBe(true);
    expect(isLang('fr')).toBe(false);
  });
});

describe('pathFor', () => {
  it('adds no prefix for Spanish', () => {
    expect(pathFor('es', '/', BASE)).toBe('/sesiones/');
    expect(pathFor('es', 'editor', BASE)).toBe('/sesiones/editor/');
  });
  it('adds the language for the others', () => {
    expect(pathFor('en', '/', BASE)).toBe('/sesiones/en/');
    expect(pathFor('pt', '/', BASE)).toBe('/sesiones/pt/');
  });
});

describe('parsePath', () => {
  it('detects language and path under the base', () => {
    expect(parsePath('/sesiones/en/', BASE)).toEqual({ lang: 'en', path: '' });
    expect(parsePath('/sesiones/', BASE)).toEqual({ lang: 'es', path: '' });
  });
});

describe('switchLang', () => {
  it('keeps the page when switching language', () => {
    expect(switchLang('/sesiones/', BASE, 'pt')).toBe('/sesiones/pt/');
    expect(switchLang('/sesiones/en/', BASE, 'es')).toBe('/sesiones/');
  });
});

describe('langPaths', () => {
  it('puts the default language at the root and the others under their code', () => {
    expect(langPaths().map((p) => p.params.lang)).toEqual([undefined, 'en', 'pt']);
  });
});
```

- [ ] **Step 5: Data and content collection**

`src/data/site.yaml`:

```yaml
# The sessions site. One entry only.
- id: site
  name: Totora Surf School
```

`src/content.config.ts` (Task 7 adds the `editor` collection):

```ts
import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';

const site = defineCollection({
  loader: file('src/data/site.yaml'),
  schema: z.object({ name: z.string().min(1) }),
});

export const collections = { site };
```

`src/lib/site.ts` (Task 7 adds `loadEditorConfig`):

```ts
import { getCollection } from 'astro:content';

function only<T>(entries: { data: T }[], file: string): T {
  if (entries.length !== 1) throw new Error(`${file} must have exactly one entry (it has ${entries.length})`);
  return entries[0].data;
}

/** The site data (src/data/site.yaml). */
export async function loadSite() {
  return only(await getCollection('site'), 'src/data/site.yaml');
}
```

- [ ] **Step 6: `src/components/SiteHeader.astro`**

```astro
---
import { LANGS, pathFor, switchLang, t, type Lang } from '../lib/i18n';

interface Props {
  lang: Lang;
  name: string;
  langSwitch?: boolean;
}

const { lang, name, langSwitch = true } = Astro.props;
const base = import.meta.env.BASE_URL;
---

<header>
  <div class="wrap bar">
    <a class="brand" href={pathFor(lang, '/', base)}>{name}</a>
    {
      langSwitch && (
        <nav class="lang" aria-label={t(lang, 'site.langLabel')}>
          {LANGS.map((l) => (
            <a href={switchLang(Astro.url.pathname, base, l)} aria-current={l === lang ? 'page' : undefined} hreflang={t(l, 'site.htmlLang')} lang={t(l, 'site.htmlLang')}>
              {l.toUpperCase()}
            </a>
          ))}
        </nav>
      )
    }
  </div>
</header>

<style>
  header {
    background: var(--c-brand);
    color: var(--c-white);
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-3);
    padding-block: var(--s-3);
  }
  .brand {
    font: 700 15px var(--font-head);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-decoration: none;
    color: var(--c-white);
  }
  .brand:hover {
    text-decoration: underline;
  }
  .lang {
    display: flex;
    border: 2px solid var(--c-yellow);
    border-radius: 999px;
    overflow: hidden;
  }
  .lang a {
    font: 13px var(--font-head);
    padding: 4px 12px;
    text-decoration: none;
    color: var(--c-yellow);
  }
  .lang a:not([aria-current='page']):hover {
    background: color-mix(in srgb, var(--c-yellow) 22%, transparent);
  }
  .lang a[aria-current='page'] {
    background: var(--c-yellow);
    color: var(--c-ink);
  }
</style>
```

- [ ] **Step 7: `src/components/BaseLayout.astro`** (from surftriplapedre without the link-preview tags; Inter instead of the Bungee fonts; `noindex` on every page)

```astro
---
import '@fontsource/inter/400.css';
import '@fontsource/inter/700.css';
import '../styles/tokens.css';
import '../styles/global.css';
import SiteHeader from './SiteHeader.astro';
import { t, type Lang } from '../lib/i18n';
import { loadSite } from '../lib/site';

interface Props {
  title: string;
  lang: Lang;
  /** Text under the title in search results and link previews. */
  description?: string;
  /** false on pages that exist in one language only, like the editor. */
  langSwitch?: boolean;
  /** App shell: fills the screen (100dvh), no footer and no page scroll. For tools like the editor. */
  app?: boolean;
}

const { title, lang, description, langSwitch = true, app = false } = Astro.props;
const site = await loadSite();
---

<!doctype html>
<html lang={t(lang, 'site.htmlLang')}>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content={app ? 'width=device-width, initial-scale=1, viewport-fit=cover' : 'width=device-width, initial-scale=1'} />
    <meta name="robots" content="noindex" />
    <title>{title}</title>
    {description && <meta name="description" content={description} />}
  </head>
  <body data-app={app ? '' : undefined}>
    <SiteHeader lang={lang} name={site.name} langSwitch={langSwitch} />
    <main>
      <slot />
    </main>
  </body>
</html>

<style is:global>
  /* App shell: the header and one cell that takes the rest of the screen. Nothing scrolls the page. */
  body[data-app] {
    height: 100vh;
    height: 100dvh;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    overflow: hidden;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  }
  body[data-app] > main {
    /* Always the second row, also when the header is hidden. */
    grid-row: 2;
    position: relative;
    overflow: hidden;
    min-width: 0;
    min-height: 0;
  }
  /* The app starts at the screen edge, so the header does too (not centred at the site's reading width). */
  body[data-app] > header .wrap {
    max-width: none;
    margin: 0;
  }
  /* "Immersive" hides the site header; a phone held sideways has no height to spare for it either. */
  body[data-app][data-immersive] > header {
    display: none;
  }
  @media (orientation: landscape) and (max-height: 500px) {
    body[data-app] > header {
      display: none;
    }
  }
</style>
```

- [ ] **Step 8: `src/views/HomeView.astro`** (placeholder copy; see spec assumption 9)

```astro
---
import BaseLayout from '../components/BaseLayout.astro';
import { DEFAULT_LANG, pathFor, t, type Lang } from '../lib/i18n';
import { loadSite } from '../lib/site';

interface Props {
  lang: Lang;
}

const { lang } = Astro.props;
const site = await loadSite();
const base = import.meta.env.BASE_URL;
---

<BaseLayout title={`${t(lang, 'home.title')} · ${site.name}`} lang={lang} description={t(lang, 'home.intro')}>
  <div class="wrap">
    <h1 class="section-title">{t(lang, 'home.title')}</h1>
    <p class="prose">{t(lang, 'home.intro')}</p>
    <h2 class="section-title">{t(lang, 'home.tools')}</h2>
    <a class="btn primary" href={pathFor(DEFAULT_LANG, 'editor', base)}>{t(lang, 'home.editor')}</a>
    <p>{t(lang, 'home.editorText')}</p>
  </div>
</BaseLayout>
```

- [ ] **Step 9: `src/pages/[...lang]/index.astro`**

```astro
---
import HomeView from '../../views/HomeView.astro';
import { langPaths } from '../../lib/i18n';

export const getStaticPaths = langPaths;
const { lang } = Astro.props;
---

<HomeView lang={lang} />
```

- [ ] **Step 10: Check**

Run: `cd "$W/sesiones" && npx vitest run tests/i18n.test.ts && npm run build && npm run check`
Expected: `Test Files 1 passed`, `Tests 7 passed`; the build lists `/index.html`, `/en/index.html`, `/pt/index.html`; `0 errors`. Task 5 runs at the same time: if `check` reports errors only under `src/editor/`, Task 5 is not finished; run `npm run check` again after it. Then `grep -o '<html lang="pt-BR"' dist/pt/index.html` prints one match.

Commit message: `Add the sessions site base in three languages`

---

### Task 5: Copy the editor and make the date a date field  ·  Haiku  ·  Group B

**Files:** Create everything under `sesiones/src/editor/components/`, `sesiones/src/editor/lib/`, `sesiones/src/editor/tests/`, and `sesiones/src/editor/i18n.ts`. No other file.

Two given scripts: a mechanical copy of surftriplapedre `0061df3`, then the date change. Do not change anything that the scripts do not change. If a script stops with an error, report it: do not edit by hand.

- [ ] **Step 1: Save this script as `$SCRATCH/copy-editor.sh`**

```bash
set -euo pipefail
LP="/home/rodri/Repos Linux/surftriplapedre"; REV=0061df3
get() { git -C "$LP" show "$REV:$1" > "$2"; }
mkdir -p src/editor/components src/editor/lib/review src/editor/lib/audio src/editor/tests

# 1. Copy the files as they are at 0061df3.
for c in VideoReview AudioUploader FootageCard Avatar ReviewKeys ConfirmDialog TourOverlay ToolIcon; do
  get "src/components/$c.astro" "src/editor/components/$c.astro"
done
for f in clips draw folder-store folder icons list-width-page list-width log menu motion-page motion mp4 outbox page \
         playback-page reverse-page reverse state store thumbs tour-page tour volume zoom-page zoom; do
  get "src/lib/review/$f.ts" "src/editor/lib/review/$f.ts"
done
for f in filenames google page recorder store upload; do get "src/lib/audio/$f.ts" "src/editor/lib/audio/$f.ts"; done
for f in confirm footage; do get "src/lib/$f.ts" "src/editor/lib/$f.ts"; done
for t in clips draw filenames footage icons list-width menu motion mp4 reverse review-folder-store review-folder \
         review-log review-outbox review-state review-store store thumbs tour upload volume zoom; do
  get "tests/$t.test.ts" "src/editor/tests/$t.test.ts"
done
get tests/fake-fs.ts src/editor/tests/fake-fs.ts

# 2. The editor's strings: the Spanish table of the review, audio, tour, footage and confirm keys.
{
  cat <<'TS'
/** The editor's UI strings. Spanish only for now: to add a language, add its code to LANGS and its table to `ui`. */
export const LANGS = ['es'] as const;
export type Lang = (typeof LANGS)[number];

const es = {
TS
  git -C "$LP" show "$REV:src/lib/i18n.ts" \
    | awk '/^const es = \{/{f=1;next} /^\} as const;/{f=0} f' \
    | grep -E "^  '(review|audio|tour|footage|confirm)\." \
    | sed "s/ del trip\./ de la escuela./; s/ para este trip\./ para esta escuela./"
  cat <<'TS'
} as const;

export type UiKey = keyof typeof es;

const ui: Record<Lang, Record<UiKey, string>> = { es };

export function t(lang: Lang, key: UiKey): string {
  return ui[lang][key];
}

/** Replaces {name} with its value: format('at {min} min', { min: 3 }) → 'at 3 min'. */
export function format(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}
TS
} > src/editor/i18n.ts

# 3. Only the two date helpers the editor uses.
cat > src/editor/lib/calendar.ts <<'TS'
/** Dates in ISO format 'YYYY-MM-DD'. */
export type IsoDate = string;

/** '2026-10-26' → '26/10' */
export function dayMonth(date: IsoDate): string {
  const [, m, d] = date.split('-');
  return `${d}/${m}`;
}

/** Today's date in a time zone, as 'YYYY-MM-DD'. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
TS
cat > src/editor/tests/calendar.test.ts <<'TS'
import { describe, expect, it } from 'vitest';
import { dayMonth, todayIn } from '../lib/calendar';

describe('dayMonth', () => {
  it('formats day/month', () => {
    expect(dayMonth('2026-11-01')).toBe('01/11');
  });
});

describe('todayIn', () => {
  it('uses the requested time zone, not UTC', () => {
    // 02:00 UTC on 27/10 is still 26/10 in Lima (UTC-5).
    const now = new Date('2026-10-27T02:00:00Z');
    expect(todayIn('America/Lima', now)).toBe('2026-10-26');
    expect(todayIn('UTC', now)).toBe('2026-10-27');
  });
});
TS

# 4. Import paths: the strings module moved, the tests sit next to the code.
sed -i "s#'\.\./lib/i18n'#'../i18n'#" src/editor/components/*.astro
sed -i "s#'\.\./i18n'#'../../i18n'#" src/editor/lib/review/*.ts src/editor/lib/audio/*.ts
sed -i "s#'\.\./src/lib/#'../lib/#" src/editor/tests/*.ts
sed -i "s#from '\.\./lib/i18n'#from '../i18n'#" src/editor/tests/*.ts

# 5. Neutral names: storage keys, database names, the folder picker id and the sign-in event.
grep -rl surftrip src/editor | xargs sed -i 's/surftrip/video-editor/g'
sed -i 's/GoPro_HERO12_La_Pedrera_playa_GX010123/GoPro_HERO12_morning_beach_GX010123/' src/editor/tests/clips.test.ts

# 6. The tour test loops over the editor's languages.
sed -i "s#^import { t } from '\.\./i18n';#import { LANGS, t } from '../i18n';#" src/editor/tests/tour.test.ts
sed -i "s/for (const lang of \['es', 'pt'\] as const)/for (const lang of LANGS)/; s/has every text in both languages,/has every text in each language,/" src/editor/tests/tour.test.ts

# 7. The page background token is --c-page here (see src/styles/tokens.css).
sed -i 's/var(--c-orange)/var(--c-page)/' src/editor/components/TourOverlay.astro
```

- [ ] **Step 2: Run it**

```bash
cd "$W/sesiones" && bash "$SCRATCH/copy-editor.sh"
```

- [ ] **Step 3: Check the copy**

```bash
cd "$W/sesiones" && source ~/.nvm/nvm.sh && nvm use 24
npx vitest run src/editor
ls src/editor/components | wc -l; ls src/editor/lib/review | wc -l; ls src/editor/lib/audio | wc -l
grep -c "^  '" src/editor/i18n.ts
grep -rniE "surftrip|pedrera|c-orange|src/lib/" src/editor || echo clean
```

Expected: `Test Files 23 passed`, `Tests 250 passed`; `8`, `25`, `6`; `204`; `clean`.

- [ ] **Step 4: The date field.** The editor listed the trip days in a `<select>`; a school has no trip range. The field now starts on today in the configured time zone and accepts any date (spec assumption 5). Save this script as `$SCRATCH/date-field.py` and run it from `sesiones/`:

Each replacement asserts how many times it matched, so a mismatch stops the script with the file and the text.

```python
"""The session date becomes a native date field that starts on today. Run from sesiones/."""
import re
from pathlib import Path

C = Path('src/editor/components')
L = Path('src/editor/lib')


def sub(path, old, new, count=1, regex=False):
    s = path.read_text()
    if regex:
        s, n = re.subn(old, new, s, count=count, flags=re.S)
    else:
        n = s.count(old)
        s = s.replace(old, new)
    assert n == count, f'{path}: expected {count} match(es) of {old!r}, found {n}'
    path.write_text(s)


# VideoReview.astro: the date select becomes a date field; no more `dates` prop.
v = C / 'VideoReview.astro'
sub(v, r'<select data-date aria-describedby="lock-why">.*?</select>', '<input type="date" data-date required aria-describedby="lock-why" />', regex=True)
sub(v, "\n  dates: string[];", '')
sub(v, 'const { lang, dates, timeZone,', 'const { lang, timeZone,')
sub(v, '<AudioUploader lang={lang} dates={dates} ', '<AudioUploader lang={lang} ')
sub(v, "import { dayMonth, weekdayOf } from '../lib/calendar';\n", '')
sub(v, "import { WEEKDAYS, format, t, type Lang } from '../i18n';", "import { format, t, type Lang } from '../i18n';")
sub(v, '    flex: 0 1 8rem;\n', '    flex: 0 1 10rem;\n')
sub(v, '  select {\n    font: 16px var(--font-body);\n    min-height: var(--hit);', "  select,\n  input[type='date'] {\n    font: 16px var(--font-body);\n    min-height: var(--hit);")
sub(v, '    max-width: 9rem;\n', '    max-width: 10rem;\n')
sub(v, '  select:disabled {', "  select:disabled,\n  input[type='date']:disabled {")
sub(v, '    select {\n      width: auto;\n    }', "    select,\n    input[type='date'] {\n      width: auto;\n    }")

# AudioUploader.astro (the recording panel): same change.
a = C / 'AudioUploader.astro'
sub(a, r'<select data-date>.*?</select>', '<input type="date" data-date required />', regex=True)
sub(a, "\n  dates: string[];", '')
sub(a, 'const { lang, dates, ', 'const { lang, ')
sub(a, '<FootageCard lang={lang} dates={dates} spots={spots} surfers={surfers} date={dates[0]} ', '<FootageCard lang={lang} spots={spots} surfers={surfers} ', count=2)
sub(a, '{demo ? `${dates[0]}_1830.webm` : \'\'}', "{demo ? '2026-12-07_1830.webm' : ''}")
sub(a, "import { dayMonth, weekdayOf } from '../lib/calendar';\n", '')
sub(a, "import { WEEKDAYS, format, t, type Lang } from '../i18n';", "import { format, t, type Lang } from '../i18n';")
sub(a, '  select {\n    font: 16px var(--font-body);\n    padding: var(--s-2);', "  select,\n  input[type='date'] {\n    font: 16px var(--font-body);\n    padding: var(--s-2);")

# FootageCard.astro: the footage day is a date field too; the new card copies the last one (audio/page.ts).
f = C / 'FootageCard.astro'
sub(f, r'<select data-footage-date>.*?</select>', '<input type="date" data-footage-date required />', regex=True)
sub(f, "\n  dates: string[];", '')
sub(f, "\n  date: string;", '')
sub(f, 'const { lang, dates, spots, surfers, date, time,', 'const { lang, spots, surfers, time,')
sub(f, "import { dayMonth, weekdayOf } from '../lib/calendar';\n", '')
sub(f, "import { WEEKDAYS, t, type Lang } from '../i18n';", "import { t, type Lang } from '../i18n';")
sub(f, "  select,\n  input[type='text'] {", "  select,\n  input[type='text'],\n  input[type='date'] {")

# The two client modules: start on today; a cleared field goes back to today (file names need a date).
STARTUP_OLD = """  const dates = [...dateSelect.options].map((o) => o.value);
  dateSelect.value = clampToTrip(dates[0], dates[dates.length - 1], todayIn(timeZone));
"""
STARTUP_NEW = """  dateInput.value = todayIn(timeZone);
  // A cleared date field goes back to today: the review and the audio need a date for their file names.
  dateInput.addEventListener('change', () => {
    if (!dateInput.value) dateInput.value = todayIn(timeZone);
  });
"""
for path in (L / 'review' / 'page.ts', L / 'audio' / 'page.ts'):
    sub(path, "import { clampToTrip, dayMonth, todayIn } from '../calendar';", "import { dayMonth, todayIn } from '../calendar';")
    sub(path, "const dateSelect = $<HTMLSelectElement>('[data-date]');", "const dateInput = $<HTMLInputElement>('[data-date]');")
    sub(path, STARTUP_OLD.replace('dateInput', 'dateSelect'), STARTUP_NEW.replace('dateInput', 'dateSelect'))
    s = path.read_text().replace('dateSelect', 'dateInput')
    s = s.replace("HTMLSelectElement>('[data-footage-date]')", "HTMLInputElement>('[data-footage-date]')")
    path.write_text(s)
print('ok')
```

```bash
cd "$W/sesiones" && python3 "$SCRATCH/date-field.py"
```

Expected: `ok`.

- [ ] **Step 5: Check the date field**

```bash
cd "$W/sesiones"
npx vitest run src/editor
grep -rnE "dateSelect|clampToTrip|WEEKDAYS|weekdayOf|dates" src/editor/components src/editor/lib/review/page.ts src/editor/lib/audio/page.ts || echo clean
grep -c "input\[type='date'\]" src/editor/components/VideoReview.astro src/editor/components/AudioUploader.astro src/editor/components/FootageCard.astro
```

Expected: `Tests 250 passed`; `clean`; counts `3`, `1`, `1`. (The full `npm run check` runs in Task 7, when a page renders the editor.)

Commit message: `Copy the video editor from surftriplapedre 0061df3 with a date field for the session`

---

### Task 6: Screenshot and avatar scripts  ·  Haiku  ·  Group B

**Files:** Create `sesiones/scripts/shots.mjs`, `sesiones/scripts/avatars.mjs`. Modify `sesiones/package.json` (two scripts).

- [ ] **Step 1: `scripts/shots.mjs`** from surftriplapedre, with this site's default routes:

```bash
cd "$W/sesiones" && mkdir -p scripts
git -C "$LP" show 0061df3:scripts/shots.mjs > scripts/shots.mjs
sed -i "s#const paths = routes.length ? routes : \['/', '/pt/', '/design/'\];#const paths = routes.length ? routes : ['/sesiones/', '/sesiones/en/', '/sesiones/pt/', '/sesiones/editor/'];#" scripts/shots.mjs
sed -i "s#// E.g.: node scripts/shots.mjs http://localhost:4321 /tmp/shots / /pt/ /surfers/juan/#// E.g.: node scripts/shots.mjs http://localhost:4321 /tmp/shots /sesiones/ /sesiones/editor/#" scripts/shots.mjs
```

- [ ] **Step 2: `scripts/avatars.mjs`**

```js
// Generates public/avatars/<id>.svg for every student in src/data/editor.yaml that has no avatar yet.
// Usage: npm run avatars   (to regenerate one, delete its file and run it again)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createAvatar } from '@dicebear/core';
import { adventurer } from '@dicebear/collection';
import { load } from 'js-yaml';

const [config] = load(readFileSync('src/data/editor.yaml', 'utf8'));
mkdirSync('public/avatars', { recursive: true });

for (const { id, name } of config.students ?? []) {
  const out = `public/avatars/${id}.svg`;
  if (existsSync(out)) {
    console.log(`= ${out} (already exists)`);
    continue;
  }
  // PROVISIONAL background colors, like the values in src/styles/tokens.css.
  const svg = createAvatar(adventurer, { seed: name, backgroundColor: ['fecb46', '4aa0d8', 'f9f9f7'] }).toString();
  writeFileSync(out, svg);
  console.log(`+ ${out}`);
}
```

- [ ] **Step 3: Add the npm scripts.** In `sesiones/package.json`, replace:

```json
    "test": "vitest run"
```

with:

```json
    "test": "vitest run",
    "shots": "node scripts/shots.mjs",
    "avatars": "node scripts/avatars.mjs"
```

- [ ] **Step 4: Check**

Run: `cd "$W/sesiones" && node --check scripts/shots.mjs && node --check scripts/avatars.mjs && grep -c "/sesiones/editor/" scripts/shots.mjs && node -p "Object.keys(require('./package.json').scripts).join(' ')"`
Expected: `2`, then `dev build preview check test shots avatars`. (`npm run avatars` needs `src/data/editor.yaml` from Task 7; Task 8 runs it.)

Commit message: `Add screenshot and avatar scripts to sesiones`

---
### Task 7: Editor config, entry component and page  ·  Sonnet  ·  Group C

**Files:** Create `sesiones/src/editor/config.ts`, `sesiones/src/editor/EditorView.astro`, `sesiones/src/data/editor.yaml`, `sesiones/src/pages/editor/index.astro`, `sesiones/tests/editor-boundary.test.ts`. Modify (replace whole file) `sesiones/src/content.config.ts`, `sesiones/src/lib/site.ts`.

- [ ] **Step 1: `src/editor/config.ts`**

```ts
/**
 * What the editor needs from the app that hosts it. The app keeps these values in one data file and passes them in.
 */
import { z } from 'astro/zod';

/** Accent colors a student can have (tokens --c-<color> in the host's tokens.css). */
export const ACCENTS = ['red', 'sky', 'yellow', 'green', 'pink'] as const;

export const editorConfigSchema = z.object({
  /** IANA time zone of the sessions, e.g. America/Lima. Review file names and clip times use it. */
  timeZone: z.string().min(1),
  /** Surf spots offered in the footage form. Empty: the spot is free text. */
  spots: z.array(z.string().min(1)).default([]),
  /** Who can be tagged in a clip or a capture. */
  students: z
    .array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), name: z.string().min(1), color: z.enum(ACCENTS) }))
    .default([]),
  /** Google Drive upload. Without it there is no login and nothing is uploaded: the work stays on this device. */
  drive: z
    .object({
      folderId: z.string().min(1),
      clientId: z.string().endsWith('.apps.googleusercontent.com'),
      /** Who to ask for access, shown when an account cannot write to the folder. */
      contact: z.string().min(1),
    })
    .optional(),
});

export type EditorConfig = z.infer<typeof editorConfigSchema>;
```

- [ ] **Step 2: `src/editor/EditorView.astro`**

```astro
---
/** The whole editor, from its config. The host page puts it inside an app shell (a box that does not scroll). */
import VideoReview from './components/VideoReview.astro';
import type { EditorConfig } from './config';
import type { Lang } from './i18n';

interface Props {
  config: EditorConfig;
  lang?: Lang;
}

const { config, lang = 'es' } = Astro.props;
const audio = config.drive && {
  driveFolder: config.drive.folderId,
  googleClientId: config.drive.clientId,
  contact: config.drive.contact,
};
---

<VideoReview lang={lang} timeZone={config.timeZone} spots={config.spots} surfers={config.students} audio={audio} />
```

- [ ] **Step 3: `src/data/editor.yaml`** (no students, no spots, no Drive: spec assumptions 3 and 4)

```yaml
# Config of the video editor at /sesiones/editor/ (schema: src/editor/config.ts). One entry only.
- id: editor
  # Time zone of the sessions. Review file names and clip times use it.
  timeZone: America/Lima
  # Surf spots offered in the footage form. Empty: the instructor types the spot.
  spots: []
  # Who can be tagged in a clip. color: red | sky | yellow | green | pink. After a change, run `npm run avatars`.
  students: []
  #   - { id: ana, name: Ana, color: sky }
  # Google Drive upload. Without this block the work stays on the device: no login, no upload.
  # drive:
  #   folderId: "<Drive folder id>"
  #   clientId: "<OAuth client id>.apps.googleusercontent.com"
  #   contact: "<who gives access to the folder>"
```

- [ ] **Step 4: Replace `src/content.config.ts`**

```ts
import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';
import { editorConfigSchema } from './editor/config';

const site = defineCollection({
  loader: file('src/data/site.yaml'),
  schema: z.object({ name: z.string().min(1) }),
});

/** The video editor's config (see src/editor/config.ts). */
const editor = defineCollection({ loader: file('src/data/editor.yaml'), schema: editorConfigSchema });

export const collections = { site, editor };
```

- [ ] **Step 5: Replace `src/lib/site.ts`**

```ts
import { getCollection } from 'astro:content';

function only<T>(entries: { data: T }[], file: string): T {
  if (entries.length !== 1) throw new Error(`${file} must have exactly one entry (it has ${entries.length})`);
  return entries[0].data;
}

/** The site data (src/data/site.yaml). */
export async function loadSite() {
  return only(await getCollection('site'), 'src/data/site.yaml');
}

/** The editor config (src/data/editor.yaml). */
export async function loadEditorConfig() {
  return only(await getCollection('editor'), 'src/data/editor.yaml');
}
```

- [ ] **Step 6: `src/pages/editor/index.astro`**

```astro
---
import BaseLayout from '../../components/BaseLayout.astro';
import EditorView from '../../editor/EditorView.astro';
import { t } from '../../editor/i18n';
import { loadEditorConfig, loadSite } from '../../lib/site';

const [site, config] = await Promise.all([loadSite(), loadEditorConfig()]);
---

<BaseLayout title={`${t('es', 'review.title')} · ${site.name}`} lang="es" langSwitch={false} app>
  <h1 class="visually-hidden">{t('es', 'review.title')}</h1>
  <EditorView config={config} lang="es" />
</BaseLayout>
```

- [ ] **Step 7: `tests/editor-boundary.test.ts`**

```ts
/**
 * The editor (src/editor/) must be movable to its own app later: it imports nothing from the rest of this project
 * and names no school. The host passes everything in through src/editor/config.ts.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve('src/editor');
/** Names that belong to the host, not to the editor. */
const HOST_NAMES = /totora|huanchaco|pedrera|surftrip/i;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const path = join(dir, f);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const sources = files(ROOT).filter((f) => /\.(ts|astro)$/.test(f));

describe('src/editor', () => {
  it('imports only from inside itself', () => {
    const outside = sources.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/(?:from|import) '(\.[^']+)'/g)]
        .map((m) => m[1])
        .filter((spec) => !resolve(dirname(file), spec).startsWith(ROOT + sep))
        .map((spec) => `${file} → ${spec}`),
    );
    expect(outside).toEqual([]);
  });

  it('names no school or trip', () => {
    const named = sources.filter((file) => HOST_NAMES.test(readFileSync(file, 'utf8')));
    expect(named).toEqual([]);
  });
});
```

- [ ] **Step 8: Check**

Run: `cd "$W/sesiones" && npm run check && npm test && npm run build`
Expected: `0 errors`; `Test Files 25 passed`, `Tests 259 passed`; the build lists `/editor/index.html`, `/index.html`, `/en/index.html`, `/pt/index.html`. Then:

```bash
grep -o 'type="date"' dist/editor/index.html | head -1      # type="date"
grep -c 'class="gate"' dist/editor/index.html               # 0: no Drive config, no login gate
```

To see that the boundary test works, add `import x from '../../lib/site';` at the end of `src/editor/lib/footage.ts`, run `npx vitest run tests/editor-boundary.test.ts` (expect 1 failure that names the file), then remove the line and run it again (expect pass).

Commit message: `Configure the editor from src/data/editor.yaml and serve it at /sesiones/editor/`

---

### Task 8: Final verification  ·  Opus  ·  Group D

**Files:** none (only if a check fails: fix it in the task that owns the file, then come back).

- [ ] **Step 1: The sessions site alone**

```bash
cd "$W/sesiones" && source ~/.nvm/nvm.sh && nvm use 24
npm run avatars && npm run check && npm test && npm run build
```

Expected: `avatars` prints nothing (no students); `0 errors`; `25 passed` / `259 passed`; 4 pages.

- [ ] **Step 2: The whole repo**

```bash
cd "$W" && npm ci && npm run build:all
for f in index.html sesiones/index.html sesiones/en/index.html sesiones/pt/index.html sesiones/editor/index.html; do
  test -f "dist/$f" && echo "ok $f"
done
grep -L 'name="robots" content="noindex"' $(find dist/sesiones -name '*.html') || true   # expect no file listed
test ! -e dist/sesiones/404.html && echo "no sesiones 404"
grep -c 'id="root"' dist/index.html                                                       # 1: the landing
```

Expected: five `ok` lines, no file listed, `no sesiones 404`, `1`.

- [ ] **Step 3: Screenshots from the combined `dist/`**

Screenshots go to `OUT="$SCRATCH/shots"`.

```bash
cd "$W" && (python3 -m http.server 4417 -d dist >/dev/null 2>&1 & echo $! > "$SCRATCH/srv.pid") && sleep 1
cd sesiones && npm run shots -- http://localhost:4417 "$OUT" / /sesiones/ /sesiones/en/ /sesiones/pt/ /sesiones/editor/
node -e "
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'es-PE' });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto('http://localhost:4417/sesiones/editor/', { waitUntil: 'networkidle' });
  console.log('date', await p.inputValue('[data-date]'), 'errors', JSON.stringify(errors));
  await b.close();
})();"
kill "$(cat "$SCRATCH/srv.pid")" && rm "$SCRATCH/srv.pid"
```

Expected: every shot prints `200`; the editor line prints today's date in Lima (`YYYY-MM-DD`) and `errors []`. If Playwright says the browser is missing: `npx playwright install chromium`, then run again. Confirm that nothing listens on port 4417 after.

- [ ] **Step 4: Look at the screenshots** (10 files: 5 routes × 2 widths)

- `/`: the landing, unchanged.
- `/sesiones/`, `/sesiones/en/`, `/sesiones/pt/`: brand-blue header with the site name and the ES/EN/PT switch (current language filled); title, intro on a white card, "For instructors" and a yellow editor button. Inter font.
- `/sesiones/editor/`: header without language switch; the tour card on the first visit; the date field shows the full date at 390 px (not cut); no orange anywhere; text readable on every surface.

Report anything that looks broken. Look questions are for the owner: the tokens are provisional.

- [ ] **Step 5: Report**

Report to the owner: the checks above, the screenshot folder, and the owner actions still open: the spec's "Assumptions to confirm", the Drive values, the student list, and after deploy a check of `/sesiones/editor/` and of a missing path under `/sesiones/` on the live site. Do not push.
