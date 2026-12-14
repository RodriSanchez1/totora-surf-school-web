# Sessions calendar and day pages implementation plan

> **Codex runs:** when this unit runs on Codex, write, critique and implement it yourself. Do not dispatch Claude subagents (Sonnet, Opus, Haiku): the sandbox cannot reach them, and the model names per task only apply to Claude runs. Where the procedure asks for an Opus critique or review, an independent Codex reviewer in the same run replaces it; say so in the report. The owner approved this on 2026-12-11.

> **For agentic workers:** Use superpowers:subagent-driven-development under the host rules above. Each unchecked box is one Night Queue unit, including its verification. Tick only the first open box after its check succeeds. The host commits the unit.

**Goal:** Students can browse the school's sessions by month, open a day, and see when and where they surfed and who was in the water, in Spanish, English or Brazilian Portuguese.

**Architecture:** A local command projects downloaded editor footage and roster data into one reviewed YAML file per day. An Astro collection validates the files. Static language routes share a month view, and each day renders a card per session. Calendar pages ship as HTML.

**Tech stack:** Node 24, Astro 7 content loaders, Astro's Zod export, existing js-yaml, Intl, Vitest and Playwright. Use the locked dependencies. Commands and file paths below are relative to `sesiones/` unless explicitly marked as repo root.

**Source:** `docs/superpowers/specs/2026-12-11-sesiones-calendar-design.md`, issue #9, task branch at `2b501b4`. The spec selects the design and waives the proposal page. The owner's decision on public captures and per-student analysis belongs to sesiones-10. V1 publishes first names, initials and colours alongside session details.

## File map

| Area | Files and responsibility |
| --- | --- |
| Public data | New `src/lib/session-day.ts` for the public schema and filename check. Register the collection in `src/content.config.ts`. `src/data/sessions/*.yaml` is the production input, initially empty. |
| Import | New `scripts/sessions-import.mjs`, command in `package.json`, recipe in `AGENTS.md`. Read existing `src/editor/lib/footage.ts`, `src/editor/lib/accents.ts` and `src/data/editor.yaml`. |
| Calendar model | New `src/lib/session-calendar.ts` for civil-date calculations. Load collections and the configured school clock in `src/lib/site.ts`. |
| UI | Extend `src/lib/i18n.ts`. Add `src/components/MonthCalendar.astro` and `src/components/SessionCard.astro`. Extend `src/views/HomeView.astro` for both month entry points. |
| Routes | Keep `src/pages/[...lang]/index.astro`. Add `src/pages/[...lang]/calendario/[month].astro` and `src/pages/[...lang]/sesion/[day].astro`. |
| Catalog and checks | `src/views/DesignCatalog.astro`, `tests/fixtures/sessions/{2024-02-29,2024-03-01}.yaml`, new `tests/{session-day,sessions-import,session-calendar}.test.ts`, existing `tests/{i18n,tokens}.test.ts` and `scripts/shots.mjs`. |

### Task 1 · Validate the public day format · Sonnet

- [x] Add the two synthetic fixtures under `tests/fixtures/sessions/` and the schema with its tests. Use the following February fixture and a second file with `date: "2024-03-01"`, one morning at South and the same Sky-coloured surfer. Both dates are historical so the two month routes remain available. Use the file names as specified in the map.

  ```yaml
  date: 2024-02-29
  sessions:
    - time: afternoon
      surfers: [{ id: wave, name: Luz, color: sky }]
    - time: morning
      spot: North
      surfers: [{ id: wave, name: Luz, color: sky }, { id: reef, name: Sol, color: green }]
  ```

  In `tests/session-day.test.ts` load both fixtures with js-yaml. Check the first date as an ISO string and as a midnight UTC Date, a wrong filename, an impossible leap day, missing sessions, an invalid time/colour and a blank name. Run `npm test -- tests/session-day.test.ts` red, then add `src/lib/session-day.ts`. Keep it importable from plain Node (`.ts` on relative runtime imports). Export `sessionDaySchema`, `surferSchema`, `sessionDate`, `dayId(entry: string, value: unknown): string` and inferred types `SessionDay` and `Session = SessionDay['sessions'][number]`. Validate surfer IDs with the editor's slug pattern and project the public name to its first whitespace-delimited word for both hand-authored files and imports.

  ```ts
  import { z } from 'astro/zod';
  import { ACCENTS } from '../editor/lib/accents.ts';
  import { TIMES_OF_DAY } from '../editor/lib/footage.ts';

  const isoDay = z.iso.date();
  export const sessionDate = z.preprocess(value =>
    value instanceof Date && Number.isFinite(value.valueOf()) && value.toISOString().endsWith('T00:00:00.000Z')
      ? value.toISOString().slice(0, 10) : value, isoDay);
  export const surferSchema = z.object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().trim().min(1).transform(name => name.split(/\s+/u)[0])
      .refine(first => !first.includes('@'), 'Expected a first name without an email address'),
    color: z.enum(ACCENTS),
  });
  export const sessionDaySchema = z.object({
    date: sessionDate,
    sessions: z.array(z.object({
      time: z.enum(TIMES_OF_DAY), spot: z.string().trim().min(1).optional(),
      surfers: z.array(surferSchema),
    })).min(1),
  });
  export function dayId(entry: string, value: unknown): string {
    const date = sessionDate.safeParse(value);
    if (!date.success || entry !== date.data + '.yaml') {
      throw new Error(`${entry}: expected a valid date matching the filename`);
    }
    return date.data;
  }
  ```

  Export `type SessionDay = z.infer<typeof sessionDaySchema>` and `type Session = SessionDay['sessions'][number]`. Use assertions such as:

  ```ts
  expect(dayId('2024-02-29.yaml', new Date('2024-02-29T00:00:00Z'))).toBe('2024-02-29');
  expect(() => dayId('2024-02-28.yaml', '2024-02-29')).toThrow(/2024-02-28.yaml/);
  expect(sessionDate.safeParse('2023-02-29').success).toBe(false);
  ```

  In the test, also pass a synthetic two-word name and a private roster field through the schema. Assert the public result contains exactly `id`, first name and `color`. Reject an email used as the display name, including when it is the first word of a longer value. Repeat the focused test and expect green.

- [x] Register the collection alongside `site` and `editor` in `src/content.config.ts`. Use `glob` from `astro/loaders` and expose the real filename to validation before Astro generates a slug. A production build with no days must succeed. The glob accepts any direct YAML filename so a misspelling is visible to validation. Astro's timestamp decoder can turn an unquoted impossible date into the following day before passing it to `generateId`. Verify the original scalar using the existing js-yaml core schema, which keeps plain dates as strings. Use the already validated ISO id for the file URL.

  ```ts
  import { readFileSync } from 'node:fs';
  import { CORE_SCHEMA, load } from 'js-yaml';

  const sessions = defineCollection({
    loader: glob({
      base: './src/data/sessions', pattern: '*.yaml',
      generateId({ entry, base, data }) {
        const id = dayId(entry, data?.date);
        const source = readFileSync(new URL(id + '.yaml', base), 'utf8');
        const raw = load(source, { schema: CORE_SCHEMA }) as { date?: unknown } | null;
        return dayId(entry, raw?.date);
      },
    }),
    schema: sessionDaySchema,
  });
  export const collections = { site, editor, sessions };
  ```

  Run `npm run check && npm run build` with the initial empty data set. Expect zero errors. Astro can warn that the directory is empty or missing. Keep fixture data outside this directory.

### Task 2 · Import footage without copying private metadata · Sonnet

- [x] In `tests/sessions-import.test.ts`, exercise a pure `mergeDays(footage, existingDays, seeds, rosterStudents)` exported by `scripts/sessions-import.mjs`. Return `{days, unknownIds}` for **affected dates only**. Write the focused test first and run `npm test -- tests/sessions-import.test.ts` red. Implement using `mergeFootage` from `../src/editor/lib/footage.ts`, the Task 1 schemas, and the first accent in the editor's `ACCENTS` for an unresolved id. Use a Zod object with a required `footage` array for input, accepting extra top-level keys. Each card needs an ISO day, a time from `TIMES_OF_DAY` and a list of valid ids. Trim an optional spot, treating whitespace as absent. Only the footage array crosses the import boundary. `parseMeta` requires a talkDate and silently drops malformed cards, so it cannot validate this command's input.

  ```js
  const touched = new Set(footage.map(card => card.date));
  const savedDays = existingDays.filter(day => touched.has(day.date));
  const savedCards = savedDays.flatMap(({ date, sessions }) => sessions.map(s => ({
    date, time: s.time, spot: s.spot, surfers: s.surfers.map(person => person.id),
  })));
  const cards = mergeFootage([savedCards, footage].map(list =>
    list.map(card => ({ ...card, surfers: [...new Set(card.surfers)] }))
  ));
  ```

  Index the roster and seeds by id. For incoming ids, use the supplied Drive roster, then the saved public entry for that day, then the seed. The editor's data recipe gives a Drive rename precedence over its older seed. A rosterless retry must retain that rename. A later import with the roster can enrich a saved unknown-id entry. Carry forward saved-only surfers with their existing public details. Resolve saved data per date so differing historical snapshots cannot overwrite one another. For an unknown id, store `{id, name: id, color: ACCENTS[0]}` and warn once per id in that run. Project each resolved person explicitly through `surferSchema`. Group the sorted merged cards by date and drop their repeated date inside each session. Use a stable id order within a card so repeat imports produce the same YAML. Keep separate cards for different trimmed spots during one morning. The editor defines session identity in `mergeFootage` and its footage tests as day, time **and spot**. This preserves the spot and the surfers attached to it.

  Test a repeated id within one card, two overlapping cards, a second spot at the same time, morning before afternoon, two dates, an empty list, and a second import into saved data. Include a roster rename with surname and private fields, a seed-only id and an unknown id. Assert exact public shapes, distinct spots, exclusion of unrelated saved dates (including empty input), and byte-equivalent output on an identical retry. Import a Drive rename for an id that also has a seed, repeat without the roster, and assert the saved name and colour survive. Run the focused test and expect green.

- [x] Wire `"sessions:import": "node scripts/sessions-import.mjs"` in `package.json`. In the same script make `importFile(inputPath, rosterPath, projectDir)` the testable filesystem entry point. Invoke it behind `if (import.meta.main)` with the two CLI arguments and the npm project's directory. Show the documented usage and exit nonzero for wrong arguments, missing files, malformed JSON, invalid cards or invalid existing day YAML. Reuse `load`/`dump` from the installed js-yaml. The seed document is an array with one editor config. The Drive roster is an object with a `students` array; parse only its public fields. Read existing YAML only for distinct validated input dates, check each filename and schema, and treat only ENOENT as an absent day. Validate all affected documents before writing. Create the directory as needed, write a temporary sibling then rename for each changed file. An interrupted import can safely be rerun.

  ```js
  const daysToRead = [...new Set(footage.map(card => card.date))];
  const people = z.array(surferSchema);
  const [{ students: seeds = [] }] = load(await readFile(seedFile, 'utf8'));
  const rosterStudents = rosterPath
    ? people.parse(JSON.parse(await readFile(rosterPath, 'utf8')).students)
    : [];
  const result = mergeDays(footage, existingDays, people.parse(seeds), rosterStudents);
  ```

  Extend the focused test using a fresh `mkdtemp` projectDir, synthetic `src/data/editor.yaml` and metadata with only `footage`. Check a first import, merge into existing YAML, an untouched unrelated file, same import twice, optional roster precedence, unknown-id warning, and a failing import that leaves the previous bytes intact. Exercise a roster display name that consists of an email address. Report the source file and offending id, keep the address out of CLI output, and assert that no day file is written. Check `node scripts/sessions-import.mjs` reports usage with nonzero exit. Run `npm test -- tests/sessions-import.test.ts && npm run check`. Both succeed.

- [x] Add “Add a session day” to `AGENTS.md`. From `sesiones/`, run `npm run sessions:import -- /path/to/meta.json /path/to/students.json`, or omit the second argument for seeds. Explain that a review log needs a top-level footage list, how to choose the oldest Drive roster when duplicates exist, what the unknown-id warning means and how to rerun with the roster. Tell the operator to inspect only the resulting day YAML for date, time, spot, first names and colours before committing it. Keep download paths outside git. Verify the documented command with disposable footage and the prior test's filesystem setup. Expect a first-name-only day file and no upload.

### Task 3 · Compute the month model and translated labels · Sonnet

- [x] Add UTC civil-date helpers to `src/lib/session-calendar.ts` with focused tests in `tests/session-calendar.test.ts`. Run `npm test -- tests/session-calendar.test.ts` red first. Implement `monthCells(month): (string | null)[]` as full Monday–Sunday weeks, `calendarRange(dates, today): {homeMonth: string; months: string[]}`, and `utcDay(iso)` for Intl formatting. Treat YYYY-MM-DD as a calendar date. Move between months using the first day at UTC midnight.

  ```ts
  export function utcDay(iso: string) { return new Date(iso + 'T00:00:00Z'); }
  export function monthCells(month: string): (string | null)[] {
    const d = utcDay(month + '-01');
    const cells: (string | null)[] = Array((d.getUTCDay() + 6) % 7).fill(null);
    while (d.toISOString().startsWith(month + '-')) {
      cells.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() + 1);
    }
    while (cells.length % 7) cells.push(null);
    return cells;
  }
  export function calendarRange(dates: string[], today: string) {
    const sorted = [...dates].sort();
    const build = today.slice(0, 7);
    const first = sorted[0]?.slice(0, 7) ?? build;
    const homeMonth = sorted.at(-1)?.slice(0, 7) ?? build;
    const months: string[] = [];
    const d = utcDay(first + '-01');
    while (d.toISOString().slice(0, 7) <= build) {
      months.push(d.toISOString().slice(0, 7));
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
    return { homeMonth, months };
  }
  ```

  Assert February 2024 has three leading blanks, day 29 and three trailing blanks, February 2021 has 28 cells starting on Monday and August 2021 needs six weeks. Cross December/January with an empty intermediate month, give dates out of order, and check empty input yields one build-month route. In `src/lib/site.ts` export `loadCalendar()`: use `getCollection('sessions')`, map to data sorted by date, and `todayIn((await loadEditorConfig()).timeZone, instant)` using the existing `src/editor/lib/calendar.ts` helper. Use one module-level build instant across calls. Return `{ days, today, ...calendarRange(days.map(d => d.date), today) }`. Test the school-clock boundary with `2024-03-01T02:00:00Z` and the configured Lima zone in a test case (still February). Run the focused test, existing editor calendar test and `npm run check`. Expect green.

- [x] Add the following site strings to the typed ES/EN/PT tables in `src/lib/i18n.ts`. Use `site.htmlLang` (including `pt-BR`) for all Intl formatters. Keep route generation driven by `langPaths()`.

  | Key | es | en | pt |
  | --- | --- | --- | --- |
  | calendar.title | Calendario de sesiones | Session calendar | Calendário de sessões |
  | calendar.previous | Mes anterior | Previous month | Mês anterior |
  | calendar.next | Mes siguiente | Next month | Próximo mês |
  | calendar.empty | Aún no hay sesiones este mes. | No sessions this month yet. | Ainda não há sessões neste mês. |
  | calendar.dayOne | {date}: {count} sesión | {date}: {count} session | {date}: {count} sessão |
  | calendar.dayMany | {date}: {count} sesiones | {date}: {count} sessions | {date}: {count} sessões |
  | session.morning | Mañana | Morning | Manhã |
  | session.afternoon | Tarde | Afternoon | Tarde |
  | session.back | Volver al calendario | Back to calendar | Voltar ao calendário |
  | session.surfers | En el agua | In the water | Na água |
  | calendar.surferOne | {count} surfista | {count} surfer | {count} surfista |
  | calendar.surferMany | {count} surfistas | {count} surfers | {count} surfistas |

  Export `dayLabel(lang, dateText, count)` and `surferCount(lang, count)` using those keys and token replacement. In `tests/i18n.test.ts` cover one and two in each locale, zero surfers and language switches that preserve nested month/day paths. Run `npm test -- tests/i18n.test.ts && npm run check`. Expect translated counts and the same date segment in all three links.

### Task 4 · Render the calendar, session cards and catalog examples · Sonnet

- [x] Add `src/components/MonthCalendar.astro`. Take `{lang, month, today, days, months, demo?: boolean}` where `days: SessionDay[]` and `months: string[]`. Select the current month's days, sort ascending, and index by date. Set the section's accessible name to `calendar.title`. Use an h2 with Intl month and year, with adjacent previous/next controls named from the tables. Find the adjacent **calendar** months by offsetting the first UTC date by ±1 month, and enable a link only when the target is present in `months`. At an endpoint use a disabled button. Use a seven-column CSS grid separate from the global mobile table styles. Generate Monday-first headings from the seven UTC dates beginning on the Monday at or before the first of this month. Format short/narrow weekday labels plus accessible long names in the page locale. Apply UTC to all formatting of calendar dates.

  ```ts
  const locale = t(lang, 'site.htmlLang');
  const dateText = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const monthText = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dayHref = (date: string) => demo ? '#session-card' : pathFor(lang, 'sesion/' + date, import.meta.env.BASE_URL);
  const monthHref = (value: string) => demo ? '#month-calendar' : pathFor(lang, 'calendario/' + value, import.meta.env.BASE_URL);
  ```

  A blank cell occupies one grid slot. An ordinary day is plain text. A session day is a filled, full-cell anchor with the day number, a small mark per session (e.g. a filled dot for morning and a hollow dot for afternoon), and `aria-label={dayLabel(lang, dateText.format(utcDay(date)), day.sessions.length)}`. Show the time names as accessible text in the day detail. Outline the build day and give it `aria-current="date"`; retain an independently visible keyboard focus ring. Use existing ink/paper/yellow pairs, theme border/radius, spacing tokens, `minmax(0, 1fr)` columns, modest gaps and 44px minimum link height. Check at 390px that each whole-cell target is at least 44px wide too. Beneath the grid show the list at all sizes. Each day links to the same page and lists its distinct nonempty spots and distinct surfer count by id across sessions. Empty months get `calendar.empty`. Run `npm run check && npm test -- tests/i18n.test.ts tests/session-calendar.test.ts tests/tokens.test.ts`. Expect zero errors. The catalog in this task supplies the rendering check.

- [x] Add `src/components/SessionCard.astro` with props `{lang: Lang; session: Session}`. Put the localized time and optional spot in an h2, then the surfers heading and list. Use a decorative initial beside the visible first name. With zero surfers the heading and empty list remain valid. Components receive public schema output. Derive the initial from the first Unicode code point and use the locale's casing. Use the existing chip styling on the badge, with checked ink-on-accent token pairs (already in `src/lib/contrast.ts`). Use the school theme's surface/border/radius on the card and a wrapping list.

  ```astro
  <h2>{t(lang, session.time === 'morning' ? 'session.morning' : 'session.afternoon')}{session.spot && ' · ' + session.spot}</h2>
  <h3>{t(lang, 'session.surfers')}</h3>
  <ul>
    {session.surfers.map(({ name, color }) => (
      <li>
        <span aria-hidden="true" class="chip" style={`--accent: var(--c-${color})`}>
          {Array.from(name)[0]?.toLocaleUpperCase(t(lang, 'site.htmlLang'))}
        </span>
        {name}
      </li>
    ))}
  </ul>
  ```

  Add examples to `src/views/DesignCatalog.astro` with anchors `month-calendar` and `session-card`. Import the two synthetic YAML fixtures as raw text at build time and parse with js-yaml and `sessionDaySchema`. Derive year, day and month range from that example data. Use demo mode for local example links. Both variant pages and the live catalog already render this view. Alias the site's translation import when needed because the catalog already imports the editor's `t`. Run `npm run check && npm test -- tests/tokens.test.ts && npm run build`. Inspect the generated catalog HTML for both component anchors under both `dist/design/themes/{marejada,desplayado}/`. Expect four matches across the two documents.

### Task 5 · Connect the static pages · Sonnet

- [x] Extend `src/views/HomeView.astro` with `month?: string`. Load the shared model and render MonthCalendar with `month ?? homeMonth` immediately below the existing h1. On home keep the intro, instructor heading, Spanish editor link via `pathFor(DEFAULT_LANG, 'editor', base)` and editor description below the calendar. Use the same view on a month route; show the instructor block only on home. Preserve the BaseLayout shell and its noindex and language-switch behavior on every public route. The existing index continues to pass just `lang`. Add `src/pages/[...lang]/calendario/[month].astro` with these static paths and render `<HomeView lang={lang} month={month} />`.

  ```ts
  export async function getStaticPaths() {
    const { months } = await loadCalendar();
    return langPaths().flatMap(({ params, props }) => months.map(month => ({
      params: { ...params, month }, props: { ...props, month },
    })));
  }
  ```

  Run `npm run check && npm run build`. With zero data, inspect the three home and three current-month HTML files. Expect the localized empty message, seven weekday headings, disabled arrows and working language switches. In every language the home instructor link goes to `/sesiones/editor/`.

- [x] Add `src/pages/[...lang]/sesion/[day].astro`. Use imports relative to this route (three levels back to `src/`). Generate paths once per day per language and pass the validated entry to the page. Use the full localized date as the h1 and in the document title. Sort a copy of `day.sessions` by `TIMES_OF_DAY.indexOf(time)` so hand-written YAML in reverse order still renders morning first. Preserve all sessions, including those with a missing spot. The back link points to that month's localized calendar; if a supplied day falls outside the specified first-session-through-build range, link to the localized calendar home. Render one SessionCard per session inside BaseLayout. Sorting and link decisions are server-side.

  ```ts
  export async function getStaticPaths() {
    const { days, months } = await loadCalendar();
    return langPaths().flatMap(({ params, props }) => days.map(day => {
      const month = day.date.slice(0, 7);
      return { params: { ...params, day: day.date },
        props: { ...props, day, back: months.includes(month) ? 'calendario/' + month : '' } };
    }));
  }
  ```

  Run `npm run check && npm test && npm run build`. Expect zero errors and no day HTML with empty production data. Exercise populated routes in Task 6.

### Task 6 · Verify the two builds and collect PR evidence · Opus

- [x] Verify the complete production and fixture routes. Start in the task worktree with Node 24 and dependencies installed (`npm ci` at repo root and `npm ci` in `sesiones/` on a clean checkout). Run `npm run check && npm test && npm run build` in `sesiones/` and `npm run build:all` at repo root. Verify the empty collection on this initial checkout generates three localized homes, one build-month page per language, zero day pages, and no fixture day on any home. Check the generated HTML under `dist/sesiones/` in the combined site.

  Exercise a populated build in an isolated disposable copy of the Astro project so a test fixture never enters the real collection. From `sesiones/`, the following commands prepare the copy. Run the remaining commands in the same shell or save the printed directory. The separate node_modules directory keeps Astro's content cache local to the copy. An output directory named `sesiones` serves the matching base with a plain static file server.

  ```sh
  preview_dir=$(mktemp -d)
  tar --exclude=node_modules --exclude=dist --exclude=.astro -cf - . | tar -xf - -C "$preview_dir"
  cp -a node_modules "$preview_dir/node_modules"
  mkdir -p "$preview_dir/src/data/sessions"
  cp tests/fixtures/sessions/*.yaml "$preview_dir/src/data/sessions/"
  (cd "$preview_dir" && npm run build -- --outDir "$preview_dir/www/sesiones")
  echo "$preview_dir"
  ```

  Expect exactly two day pages per language and one month page for every month from February 2024 through the build month. On home, March 2024 appears even when the build month is later. Follow February's next arrow and March's previous arrow. For every language check the day link, language switch preserving the day, back link, noindex tag, distinct surfer count of two on February 29, two marks, two session cards with morning first, optional spot omitted on afternoon, and disabled navigation at the ends. Inspect an intervening empty month. In a separate build of this same disposable copy, rename a fixture to a different valid date and expect a nonzero exit naming the file. Restore it, substitute an invalid colour and expect validation failure. Also test an email address as a surfer name in the authored YAML, and a file named `2023-03-01.yaml` with the unquoted scalar `date: 2023-02-29`. Each build must fail. Restore the two original fixtures and rebuild successfully before screenshots. Keep the untouched production build available for comparison.

- [x] Recreate the disposable fixture build with the preceding shell block if this unit starts in a fresh host session. Serve `"$preview_dir/www"` with `python3 -m http.server 4417 --bind 127.0.0.1 --directory "$preview_dir/www"`. From the worktree's `sesiones/`, run the supplied screenshot tool. Inspect both widths of every requested page, zooming into the calendar and card sections in the two long catalog screenshots. Capture a focused crop with Playwright's locator screenshot when attaching the catalog examples to the PR. Stop the server afterwards.

  ```sh
  npm run shots -- http://127.0.0.1:4417 "$preview_dir/shots" \
    /sesiones/ /sesiones/pt/ /sesiones/calendario/2024-02/ \
    /sesiones/sesion/2024-02-29/ \
    /sesiones/design/themes/marejada/ /sesiones/design/themes/desplayado/
  ```

  Expect 12 HTTP 200 screenshots across 390px and 1280px. Check Monday alignment, current-day outline (visit the build month for this check), link focus and tap area, legible marks, wrapping of translated headings and spots, and contrast in both themes. With keyboard only, reach a marked day, follow it and return to the same month. Verify the mobile layout has no horizontal scrolling. Record actual screenshot paths for the host's PR, including fixture context and any corrections made after inspection. Keep synthetic input and generated builds out of production data.

  The host-local screenshot manifest is `/tmp/sesiones-9-task6.ivi1yz/shots/README.md`. It lists the 12 inspected page captures and eight focused catalog crops for the PR, plus keyboard focus, the build-day outline and English and Portuguese day pages. The captures use the two synthetic dates from the disposable fixture build. Firefox loaded the generated files through Playwright request interception after the sandbox blocked the local server and Chromium. The keyboard round trip, 47.7 × 44 px mobile tap target, mobile wrapping and contrast in both themes passed. Independent Codex review agreed. No visual corrections were needed.

## Handoff for the PR

Under “Calls made at night”, record the layout and wording actually shipped, the all-width day list, local fixture setup, unknown-id colour, and the editor's merge key and its treatment of different spots. Under “Needs the owner to test”, ask Diego to import a real downloaded metadata/roster pair locally, confirm dates, spots and first names, and try navigation on his phone. Carry the existing public-image question to sesiones-10. The review unit supplies screenshots and `Closes #9` for the host.

**Planning review:** An independent Codex reviewer checked the plan against the approved spec and the editor. The plan now tests email addresses used as names, Astro's normalization of an impossible unquoted date, rosterless retries after a Drive rename, and exclusion of unrelated days from a merge. The screenshot unit can recreate its fixture build in a fresh host session.
