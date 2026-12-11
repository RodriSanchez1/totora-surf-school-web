# Landing type and translation checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** CI type-checks the landing and checks its translations, so a type error or a missing key fails the PR instead of showing in production.

**Architecture:** Fix the 32 `TS2322` errors in `pages/SurfSchoolPage.tsx` with `intl.formatMessage` where a prop wants a string, add `check` (`tsc --noEmit`) and `test` (`node --test i18n/*.test.ts`) scripts to the root `package.json`, and run both in `.github/workflows/ci.yml` before the build. The translation test is one `node:test` file that imports the four locale files directly.

**Tech Stack:** React 19 + react-intl 7, TypeScript 5.8, Node 24 (`node:test`, native `.ts` type stripping, `fs.globSync`), GitHub Actions.

**Spec:** GitHub issue #22 (approved design; context in `progress/tasks/env-guardrails.md` §2 on `main`).

## Global Constraints

- No new dependencies. The test runner is `node --test`.
- Branch `feat/landing-checks` from `main`, worktree `.claude/worktrees/landing-checks`, its own PR to `main`. Merging deploys.
- `"test": "node --test i18n/*.test.ts"`: name the file; a bare `node --test` also picks up the Vitest tests in `sesiones/`.
- The four locales: `es`, `en-US`, `fr`, `pt-BR` in `i18n/locales/` (exports `es`, `enUS`, `fr`, `ptBR`). Today each has 335 keys.
- Import the locale files directly with their `.ts` extension (`./locales/es.ts`). `i18n/messages.ts` can't be imported by Node: its imports have no extension.
- The page must show the same text before and after the fix, in all four locales.
- Leave `SEO_IMPLEMENTATION_PLAN.md` (untracked, repo root) and `git stash` alone.

## Review Focus

- **Alt text changes on purpose.** Today `imageAlt={<FormattedMessage …/>}` renders `alt="[object Object]"` on the 6 equipment and surf-trip images. After the fix the alt is the translated text. The before/after comparison in Task 2 must show this as the only difference.
- **HTML ids are not message ids.** `id="testimonios"`, `id="reserva"`, `id="casa-tour-title"` have no dot and must not be reported as missing keys; `id: 'beginner'` in `SurfSchoolPage.tsx` likewise. Task 1's extractor only takes dotted strings; its test pins this.
- **Ids built at run time** (template literals such as `` `casaPage.booking.${option}` ``, or variables like `id={titleId}`) are skipped. The literal strings those variables hold (`titleId: "services.hostel.title"`) are checked, because the extractor also reads `<name>Id:` properties.
- **Worktree copies under `.claude/worktrees/`** hold other checkouts of the repo. The test must list only the landing's own folders, never `**/*.tsx` from the root.
- **A locale with an extra key** (not only a missing one) must fail the same-keys test, naming the key and the locale.

---

### Task 1: Translation test, `test` script, CI step

**Files:**
- Create: `i18n/locales.test.ts`
- Modify: `package.json` (scripts), `.github/workflows/ci.yml`

**Interfaces:**
- Produces: `npm test` at the root runs the translation test; CI step "Check and test the landing" (Task 2 adds `npm run check` to it).

- [ ] **Step 1: Write the test, `i18n/locales.test.ts`**

Imports `test` from `node:test`, `assert` from `node:assert/strict`, `globSync` and `readFileSync` from `node:fs`, and the four locales: `import { es } from './locales/es.ts'` (and `enUS`, `fr`, `ptBR`). Paths are resolved from the repo root (`new URL('..', import.meta.url)`), so the test works from any working directory.

Helper in the same file:

```ts
// Fixed message ids in a source file: id="a.b", id: 'a.b', titleId: "a.b",
// formatMessage({ id: 'a.b' }). Only dotted strings, so HTML ids
// (id="reserva") are left out. Ids built at run time (template literals,
// variables) can't be read this way and are skipped.
const ID = /\b(?:id|[a-z][A-Za-z]*Id)\s*[=:]\s*(["'])([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+)\1/g;
export function fixedIds(source: string): string[]
```

Landing files: `globSync(['*.tsx', 'components/**/*.tsx', 'pages/**/*.tsx', 'i18n/**/*.tsx'], { cwd: root })`. A comment says why the folders are listed (`sesiones/`, `node_modules`, `dist` and `.claude/worktrees/` copies stay out).

Tests:
- `fixedIds reads the literal forms and skips HTML ids and run-time ids`: on a fixture string containing `id="nav.about"`, `formatMessage({ id: 'whatsapp.tooltip' })`, `titleId: "services.hostel.title"`, `id="reserva"`, `id: 'beginner'`, `` id={`casaPage.booking.${option}`} ``, `id={titleId}`, assert the result deep-equals `['nav.about', 'whatsapp.tooltip', 'services.hostel.title']`.
- `the four locales have the same keys`: for each of `en-US`, `fr`, `pt-BR`, assert keys missing from it (present in `es`) and extra keys in it (absent from `es`) are both `[]`; the assertion message names the locale.
- `every fixed id in the landing exists in the locales`: collect `{ file, id }` for each landing file; assert the list of pairs whose id is not in `es` is `[]` (the pairs in the failure output say where to look). Also assert at least 300 ids were found, so a broken pattern can't pass on zero.

- [ ] **Step 2: Add the script and run the test green**

`package.json` scripts: `"test": "node --test i18n/*.test.ts"`.

Run: `npm test`
Expected: 3 tests pass (Node may print an `ExperimentalWarning`; fine).

- [ ] **Step 3: See it fail on a missing key, then restore**

Delete `'whatsapp.tooltip'` from `i18n/locales/fr.ts`, run `npm test`: the same-keys test fails naming `fr` and `whatsapp.tooltip`. Delete it from all four locales: the fixed-id test fails naming `components/ui/WhatsAppButton.tsx`. Restore with `git checkout i18n/locales/` and run `npm test` green again.

- [ ] **Step 4: CI step**

In `.github/workflows/ci.yml`, after "Check and test the sessions site" and before the build, add:

```yaml
      - name: Check and test the landing
        run: npm test
```

- [ ] **Step 5: Commit**

```bash
git add i18n/locales.test.ts package.json .github/workflows/ci.yml
git commit -m "test(landing): check translations: same keys in 4 locales, fixed ids exist"
```

### Task 2: Fix the 32 type errors, `check` script

**Files:**
- Modify: `pages/SurfSchoolPage.tsx` (lines ~384-492: `EquipmentCard`, `VideoServiceCard`, `SurfTripCard` props), `package.json`, `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: Task 1's CI step "Check and test the landing".
- Produces: `npm run check` (`tsc --noEmit`) passes with 0 errors.

- [ ] **Step 1: Record the page before the fix**

Write a throwaway script in the session scratchpad (not committed) that, with `chromium` from `sesiones/node_modules/playwright` (run `npm ci --prefix sesiones` first if missing; browsers are in `~/.cache/ms-playwright`), opens `/surf-school` of a running `npx vite --port <port>` once per browser locale `es-PE`, `en-US`, `fr-FR`, `pt-BR` (`browser.newContext({ locale })`; the app picks its locale from `navigator.language`), waits for `networkidle`, and writes per locale: `document.body.innerText`, the list of `img` `alt` values, and a full-page screenshot at 1280 px. Run it against the unfixed code into `before/`.

Run: `npx tsc --noEmit 2>&1 | grep -c 'error TS'`
Expected: `32`

- [ ] **Step 2: Fix the props**

In `SurfSchoolPage`, `const intl = useIntl();` (import from `react-intl`) and replace every `<FormattedMessage id="…" />` passed as `title`, `description`, `features` items, `name` or `imageAlt` with `intl.formatMessage({ id: '…' })`. Don't change the card components' prop types. Leave `<FormattedMessage>` used as JSX children alone.

- [ ] **Step 3: Add the script and check**

`package.json` scripts: `"check": "tsc --noEmit"`.

Run: `npm run check`
Expected: exits 0, no errors.

- [ ] **Step 4: Compare after the fix**

Run the Step 1 script into `after/` and `diff -r before after` on the text and alt files.
Expected: `innerText` identical in all four locales; the only alt differences are the 6 images (2 equipment, 4 surf trips) going from `[object Object]` to their translated text. Look at the four after-screenshots next to the before ones; they match.

- [ ] **Step 5: CI step and full run**

Change the Task 1 CI step's `run` to:

```yaml
        run: |
          npm run check
          npm test
```

Run: `npm run check && npm test && npm run build:all`
Expected: all three succeed.

- [ ] **Step 6: Commit**

```bash
git add pages/SurfSchoolPage.tsx package.json .github/workflows/ci.yml
git commit -m "fix(landing): pass strings, not elements, to Surf School card props; type check in CI"
```

### After the tasks

Push `feat/landing-checks`, open a PR to `main` (`Closes #22`) with the before/after summary (text identical in 4 locales; alt text fixed on 6 images) and two after-screenshots attached or described. CI must show "CI / check" green.
