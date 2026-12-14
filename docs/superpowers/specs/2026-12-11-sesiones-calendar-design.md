# Sessions site: monthly calendar and session day pages (first version)

Status: approved by the owner on 2026-12-11 ("go for it", away). Every design call below is Claude's,
made without a design round with the owner; the PR shows screenshots so the owner can correct them.
Issue: #9.

> **Codex runs:** when this unit runs on Codex, write, critique and implement it yourself. Do not dispatch Claude subagents (Sonnet, Opus, Haiku): the sandbox cannot reach them, and the model names per task only apply to Claude runs. Where the procedure asks for an Opus critique or review, an independent Codex reviewer in the same run replaces it; say so in the report. The owner approved this on 2026-12-11. Copy this note to the top of the plan.

## Intent

The owner wants Diego (a coach) to try the school's tools with the students. The students' side is the
sessions site at `/sesiones/`: today it is a title, one intro line and a link to the editor. Issue #9
asks for a monthly calendar as the home, a page per session day, and later the analysis per student.

This first version gives students a place to look: which days the school surfed, morning or afternoon,
where, and who was in the water. The analysis per student needs the pipeline of sesiones-10 and a
privacy decision about images (below); it is not in this version.

## Goals

- `/sesiones/` (and `/sesiones/en/`, `/sesiones/pt/`) opens on a monthly calendar. Days with a session
  are marked and link to that day's page.
- A page per session day: the date, each session of the day (morning/afternoon, spot), and the surfers
  in the water (initials badge in their colour + first name).
- Month navigation (previous / next month) through static pages.
- Session data lives in data files, never in code (rule 1), in a format that a script fills from what
  the editor already uploads to Drive.
- ES, EN, PT-BR; adding FR or DE later is data and strings only.
- New components (`MonthCalendar`, `SessionCard`) in the design catalog, checked in both themes.

## Non-goals

- Analysis per student, captures, video, audio or transcripts on the site (sesiones-10, and a privacy
  decision about showing images of students on a public page: that is the owner's).
- Logins, per-student private pages.
- Reading Drive from the site at runtime or at build time in CI (no credentials in CI).
- The editor (other tasks).

## Anti-goals

- A fake or example session committed as real data. With no data files the calendar shows the current
  month empty with a short "no sessions yet" line.
- A student's full name, email or any data beyond first name, colour and id on the site.
- A page that breaks the build when a session names a student that the editor seed list does not have
  (students added in the editor live on Drive, not in `editor.yaml`).

## Constraints

- `sesiones/AGENTS.md` rules: data in `src/data/`, strings in `src/lib/i18n.ts`, components read only
  tokens and work under every theme, new components go in the catalog, verify with
  `npm run check && npm test && npm run build` and screenshots; `npm run build:all` at the root.
- Static Astro on GitHub Pages: "today" means the build date. The deploy runs on each push to `main`.
- Time zone of the sessions: `timeZone` in `src/data/editor.yaml` (America/Lima).
- Rule 5 (draw the design as a proposal page with options first) is skipped this time because the owner
  is away: Claude's call. The design below is the chosen one; screenshots go in the PR.

## Approaches considered

- **A. One YAML file per session day in `src/data/sessions/`, filled by an import script from the
  editor's uploads (chosen, Claude's call).** Simple, reviewable in git, works offline and in CI. A
  person (or an agent) runs the script on a downloaded file and commits.
- B. Fetch the session list from Drive at build time. Needs credentials in CI and couples the site to
  Drive; out of scope now.
- C. Hand-written YAML only, no script. Less code, but error-prone for coaches and agents; the script is
  small.

## Design

### Data: `sesiones/src/data/sessions/<YYYY-MM-DD>.yaml`

One file per day, loaded by a new content collection `sessions` (glob loader) with a zod schema:

```yaml
date: 2026-12-11            # must match the file name
sessions:
  - time: morning           # morning | afternoon (TIMES_OF_DAY in src/editor/lib/footage.ts)
    spot: Punta Rocas       # optional
    surfers:
      - { id: ana, name: Ana, color: sky }   # color: red | sky | yellow | green | pink
```

- `name` is shown as written, but only its first word (first name) is rendered.
- The schema reuses the editor's types where it can (`TimeOfDay`, the colour list); the site may import
  from `src/editor/` (the boundary rule only forbids the other direction).
- A broken file fails the build with a clear message, like `editor.yaml` does.

### Import script: `npm run sessions:import -- <file.json> [students.json]`

- Input: any JSON with `footage: Footage[]` (the `meta.json` uploaded next to an audio, or a review log
  once the editor stores the session in it, see `2026-12-11-editor-one-start-design.md`) and optionally
  the Drive roster `students.json` to turn ids into names and colours. Without the roster, names come
  from `editor.yaml` students, and unknown ids are kept with the id as name and a warning.
- Groups the footage by day and writes or merges `src/data/sessions/<day>.yaml` (merge = same day and
  time join their surfers, like `mergeFootage` does).
- Plain Node (`scripts/sessions-import.mjs`), no new dependency; YAML written by hand or with a library
  already in the project. Unit-tested on its pure part.
- Recipe added to `sesiones/AGENTS.md` ("Add a session day").

### Pages and routes

Keep the existing language routing (`src/pages/[...lang]/`, `pathFor`, `LANGS`):

- Home `/sesiones/[lang]/`: title, the calendar of the **month of the latest session** (or the build
  month when there is none), then the existing intro and "For instructors" link to the editor, below.
- Month `/sesiones/[lang]/calendario/<YYYY-MM>/` for every month from the first session's month to the
  build month. The home and the month pages share one view.
- Day `/sesiones/[lang]/sesion/<YYYY-MM-DD>/` for each data file.
- Path segments stay `calendario` and `sesion` in every language (simple; Claude's call).

### MonthCalendar

```
‹  Diciembre 2026  ›
 L  M  X  J  V  S  D
       1  2  3  4  5  6
 7  8  9 10 [11] 12 13      [11] = day with a session: filled, linked,
14 15 16 17 18 19 20               small dots or "AM/PM" marks per session
...
```

- Weeks start on Monday. Month and weekday names from `Intl.DateTimeFormat` in the page's language.
- A day with sessions is a link (whole cell, large enough to tap at 390 px), shows one mark per session
  (morning/afternoon) and has an accessible label like "11 de diciembre: 2 sesiones".
- The build day is outlined. Days outside the month are blank.
- ‹ › link to the previous / next month page when it exists in the range; otherwise disabled.
- Below the grid, a list of the month's session days (date, spot, surfer count) for small screens and
  screen readers. Builder's call whether it shows at all sizes.

### SessionCard (on the day page)

```
Jueves 11 de diciembre de 2026
┌ Mañana · Punta Rocas ─────────────┐
│ (A) Ana   (L) Leo   (S) Sofi       │
└────────────────────────────────────┘
┌ Tarde · Señoritas ────────────────┐
│ ...                                │
└────────────────────────────────────┘
‹ Volver al calendario
```

- Initials badge in the student's colour token (`--c-<color>`), with a contrast pair checked in
  `src/lib/contrast.ts` if a new pair appears. No avatar SVG needed (students added in the editor have
  none).
- Morning before afternoon.

### Strings

New keys in `src/lib/i18n.ts` for es, en, pt: calendar title, previous/next month, "no sessions this
month", morning, afternoon, back to calendar, the accessible day label (with a count), surfers heading.

## Testing

- Unit tests: the schema (valid file, date that does not match the name, bad colour), month grid
  building (Monday start, month lengths, leap year), month range from data, the import script's
  grouping and merge.
- Build with zero data files and with two test fixtures (fixtures live under `tests/`, not in
  `src/data/sessions/`).
- Screenshots at 390 px and 1280 px: home in es and pt, a month page, a day page (built against the
  fixtures), and the catalog entries in both themes. Look at them.

## Left to the builder

Component file split, CSS details within the tokens, how fixtures are fed to the build for screenshots,
the YAML writer, exact wording. Calls go in the PR under "Calls made at night".

## Open for the owner (does not block this version)

- Showing captures or analysis per student on a public `noindex` page: yes / no / only with a private
  link. Needed before sesiones-10 shows anything per student.
