# Sessions site design system: two themes, Marejada live

Date: 2026-12-07. Status: decided by the owner. Scope: `sesiones/`.

## Decision

The owner's surf projects share **one design system with named themes**. The themes use the same components and the same token names. A component works under any theme with no change. A theme sets only type and shape. Colours are the project's palette and stay apart from the theme.

There are two themes, kept in parallel:

- **Marejada** is the live theme of the Totora sessions site. Origin: Totora, 2026-12-07 (it began as the proposal page `/design/proposals/marejada/`). Fredoka for titles, buttons and numbers, Inter for body text, sentence case, pill buttons, very rounded cards (18 px), 3 px ink borders, a 4 px hard ink shadow and swell rings on the header band.
- **Desplayado** is the look of surftriplapedre, the La Pedrera surftrip site. Bungee Shade, Bungee and Archivo Black, a system body font, uppercase heads, 8 px corners, 3 px ink borders, a 4 px hard ink shadow and a flat header band. surftriplapedre has not adopted the theme files yet.

An earlier version of this spec called the La Pedrera look "Marejada" and kept the proposal's Fredoka look out. The owner reversed that on 2026-12-07: the rounded look took the name Marejada and became live; the La Pedrera look took the name Desplayado.

## How themes work

- `src/styles/tokens.css` holds the palette (`--c-*`), the spacing scale, `--max-w` and the tokens that derive from the theme (`--border`, `--shadow`, `--lift`, `--shadow-hover`, `--shadow-press`).
- `src/styles/themes/<id>.css` sets every theme token inside `:root[data-theme='<id>']`. It also imports its fonts from `@fontsource`.
- `src/styles/themes/registry.ts` lists the themes (id, name, a one-line Spanish description, origin, fonts, shape, projects) and `THEME_TOKENS`, the tokens each theme must set.
- `src/data/site.yaml` picks the live theme (`theme: marejada`). The schema rejects an id that is not in the registry.
- `BaseLayout` puts `data-theme` on `<html>`. It bundles every theme file, but a browser downloads only the fonts a page uses, so a page fetches only its own theme's fonts. The editor page uses the same layout, so it follows the site's theme. `src/editor/` names no theme.
- `tests/themes.test.ts` fails when a registered theme has no CSS file, when a CSS file has no registry entry, when a theme sets a different token list, or when `tokens.css` sets a theme token.

The theme tokens:

| Token | Marejada | Desplayado |
|---|---|---|
| `--font-display`, `--font-head`, `--font-strong` | Fredoka (semibold) | Bungee Shade, Bungee, Archivo Black |
| `--font-body` | Inter | system-ui |
| `--head-case` | `none` | `uppercase` |
| `--head-tracking` | `0` | `0.06em` |
| `--h3-size` (`.prose h3`) | 17 px | 15 px |
| `--border-w` | 3 px | 3 px |
| `--radius` (cards, notices) | 18 px | 8 px |
| `--radius-control` (`.btn`) | 999 px (pill) | 8 px |
| `--shadow-d` | 4 px | 4 px |
| `--band-pattern` (over `--c-brand`) | swell rings | `none` |
| `--band-border-w` | 3 px | 0 |
| `--band-pad` | `--s-4` | `--s-3` |
| `--brand-size` (site name) | 21 px | 15 px |

One Marejada detail stays a rule in `marejada.css`: the logo mark sits on a white round badge. A token cannot express it without several single-use tokens.

Desplayado uses one tracking value for every head. surftriplapedre uses 0.04em on table heads and 0.08em on the site name; the difference is too small to need more tokens.

### Add a theme

1. Write `src/styles/themes/<id>.css`: import its fonts from `@fontsource` and set every token in `THEME_TOKENS` inside `:root[data-theme='<id>']`.
2. Add an entry to `THEMES` in `src/styles/themes/registry.ts`.
3. `npm test` checks that the two match. The catalog gets `/sesiones/design/themes/<id>/` on its own.
4. To make it live, set `theme: <id>` in `src/data/site.yaml`.

### Palette per project

Each project sets its own colour values in `tokens.css` and keeps the names. The Totora palette is below. surftriplapedre keeps its own colours.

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

Colour token names follow surftriplapedre, with three differences:

- `--c-page` is the page background. surftriplapedre names this role `--c-orange`. The Totora editor already used `--c-page`, so the name stays.
- `--c-brand` is new. surftriplapedre has no brand colour apart from its page.
- `--c-danger` is new (see the contrast fixes).

## Contrast fixes

The proposal page listed these failures. Each fix is the simplest one that stays correct when a project changes its colours.

1. **One red did two jobs.** `--c-red` was both the delete colour (it needs white text) and a student accent (it needs dark text). Fix: a new `--c-danger` token for delete, errors and recording. `--c-red` is now only a student accent. The editor's delete, record, error and seek-bar reds use `--c-danger`.
2. **Student chips on red, pink and green failed with ink text.** Fix: every student accent is light enough for ink text (4.5:1 or more). The chip text is always ink. No per-accent text token is needed. A future project must pick accents that pass with its ink.
3. **The focus ring was 2.87:1.** `global.css` drew it in sky. Fix: `:focus-visible` and `.chip:focus-within` use `--focus-ring`, which is ink (12.7:1 on the page). The header band is dark, so it sets `--focus-ring` to yellow (5.7:1 on the brand blue).
4. **The editor date was cut to "05/12/202" at 390 px.** When the bar was full, the date field shrank to nothing. Fix: the field never gets narrower than a whole date (`min-width: 8.5rem`), and the bar wraps its buttons to a second row when it is full. This also stops the upload button from going off-screen at 1280 px.
5. The prose small heading was red text on paper. With `--c-red` now a light accent, it uses `--c-brand`.

`src/lib/contrast.ts` lists every colour pair the design uses. `tests/tokens.test.ts` reads `tokens.css` and fails when a pair drops below WCAG 2.2 AA (4.5:1 for text, 3:1 for the focus ring). A new colour set is checked before it ships.

## Catalog

`/sesiones/design/` (`src/pages/design.astro`) follows surftriplapedre's `/design/`. It is not linked from the navigation. It renders in the live theme. `/sesiones/design/themes/<id>/` (`src/pages/design/themes/[id].astro`) renders the same view, `src/views/DesignCatalog.astro`, in each registered theme. The pages come from the registry. It shows:

- the themes from the registry, with a switch to each theme's page;
- every colour token with its hex value, the focus ring and the student accents;
- the contrast table, built from the same pairs as the test;
- the fonts of the theme, the spacing scale, the three shadows and the theme token list;
- `SiteHeader`, the press pattern, buttons, notices, chips, progress, `.prose` and tables;
- `Avatar`, `AudioUploader` in each state, `VideoReview` (open clip, pending upload, login), `TourOverlay`, `ReviewKeys`, `ConfirmDialog`, `ToolIcon` and the drawing cursors.

Demo students use made-up avatars in `public/avatars/demo-*.svg`.

New components, such as a monthly calendar or a session card, use the same patterns and go into the catalog when a feature needs them. Check them in both themes.

## Header

`SiteHeader` keeps surftriplapedre's pattern: a band, the site name in `--font-head` and yellow, and a yellow pill language switch. The band is `--c-brand` with the theme's `--band-pattern` on top, and the Totora logo mark stands where surftriplapedre puts an emoji.
