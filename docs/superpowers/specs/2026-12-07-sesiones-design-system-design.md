# Sessions site design system: Marejada

Date: 2026-12-07. Status: decided by the owner. Scope: `sesiones/`.

## Decision

The sessions site uses **Marejada**. Marejada is the shared design system of the owner's surf projects. Its origin is surftriplapedre (`src/styles/tokens.css`, `src/styles/global.css`, `src/components/`, `/design/`). Between projects, only the colour tokens change. Fonts, borders, radius, hard shadows, spacing, the press pattern, the global classes and the component patterns stay the same. A component moves between projects unchanged.

The owner chose the "Marejada" column of the proposal page on 2026-12-07: "así todos los proyectos relacionados al surf que hago tienen una identidad definida". The proposal's Fredoka type, large radii and swell rings are not part of the decision. Only its colour set is.

surftriplapedre does not call its system "Marejada" yet. This work does not change that repo.

## Totora colour set

| Token | Value | Use |
|---|---|---|
| `--c-page` | `#e3f0f9` Espuma | Page background |
| `--c-brand` | `#004e86` Azul Totora | Header band, small headings in `.prose` |
| `--c-ink` | `#06294a` Fondo marino | Text, borders, hard shadows, focus ring |
| `--c-muted` | `#3b5670` | Secondary text |
| `--c-paper` | `#ffffff` | Cards and reading blocks |
| `--c-white` | `#ffffff` | White |
| `--c-yellow` | `#fecb46` Sol | Primary action, chosen language, student accent |
| `--c-danger` | `#c81e1e` Boya | Delete, errors, recording |
| `--c-red` | `#ff7a6e` Coral | Student accent |
| `--c-sky` | `#4aa0d8` Celeste | Student accent, link underline, info notice |
| `--c-green` | `#3cc46e` | Student accent, success, progress |
| `--c-pink` | `#f47ab4` | Student accent |

Token names follow surftriplapedre, with three differences:

- `--c-page` is the page background. surftriplapedre names this role `--c-orange`. The Totora editor already used `--c-page`, so the name stays.
- `--c-brand` is new. surftriplapedre has no brand colour apart from its page.
- `--c-danger` is new (see the contrast fixes).

## Type and shape (shared, from surftriplapedre)

- `--font-display`: Bungee Shade, for page titles.
- `--font-head`: Bungee, for headings, labels and buttons.
- `--font-strong`: Archivo Black, for highlighted data and names.
- `--font-body`: system-ui, for running text and fields.
- The fonts are self-hosted with `@fontsource/bungee`, `@fontsource/bungee-shade` and `@fontsource/archivo-black`. The site makes no Google Fonts request. Inter is removed.
- `--border-w: 3px` ink, `--radius: 8px`, `--shadow-d: 4px` hard ink shadow, `--lift` and `--press-time` for `.btn` and `.pressable`, spacing `--s-1` to `--s-6` on a scale of 4.

## Contrast fixes

The proposal page listed these failures. Each fix is the simplest one that stays correct when a project changes its colours.

1. **One red did two jobs.** `--c-red` was both the delete colour (it needs white text) and a student accent (it needs dark text). Fix: a new `--c-danger` token for delete, errors and recording. `--c-red` is now only a student accent. The editor's delete, record, error and seek-bar reds use `--c-danger`.
2. **Student chips on red, pink and green failed with ink text.** Fix: every student accent is light enough for ink text (4.5:1 or more). The chip text is always ink. No per-accent text token is needed. A future project must pick accents that pass with its ink.
3. **The focus ring was 2.87:1.** `global.css` drew it in sky. Fix: `:focus-visible` and `.chip:focus-within` use `--focus-ring`, which is ink (12.7:1 on the page). The header band is dark, so it sets `--focus-ring` to yellow (5.7:1 on the brand blue).
4. **The editor date was cut to "05/12/202" at 390 px.** When the bar was full, the date field shrank to nothing. Fix: the field never gets narrower than a whole date (`min-width: 8.5rem`), and the bar wraps its buttons to a second row when it is full. This also stops the upload button from going off-screen at 1280 px.
5. The prose small heading was red text on paper. With `--c-red` now a light accent, it uses `--c-brand`.

`src/lib/contrast.ts` lists every colour pair the design uses. `tests/tokens.test.ts` reads `tokens.css` and fails when a pair drops below WCAG 2.2 AA (4.5:1 for text, 3:1 for the focus ring). A new colour set is checked before it ships.

## Catalog

`/sesiones/design/` (`src/pages/design.astro`) follows surftriplapedre's `/design/`. It is not linked from the navigation. It shows:

- every colour token with its hex value, the focus ring and the student accents;
- the contrast table, built from the same pairs as the test;
- the fonts, the spacing scale and the three shadows;
- `SiteHeader`, the press pattern, buttons, notices, chips, progress, `.prose` and tables;
- `Avatar`, `AudioUploader` in each state, `VideoReview` (open clip, pending upload, login), `TourOverlay`, `ReviewKeys`, `ConfirmDialog`, `ToolIcon` and the drawing cursors.

Demo students use made-up avatars in `public/avatars/demo-*.svg`.

New components, such as a monthly calendar or a session card, use the same patterns and go into the catalog when a feature needs them.

## Header

`SiteHeader` keeps surftriplapedre's pattern: a band, the brand in Bungee and yellow, and a yellow pill language switch. The band is `--c-brand`, and the Totora logo mark stands where surftriplapedre puts an emoji.
