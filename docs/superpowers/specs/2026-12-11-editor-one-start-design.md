# Editor: one place to start a review

Status: approved by the owner on 2026-12-11 ("go for it", away). Every design call below is Claude's,
made without a design round with the owner; the PR shows screenshots so the owner can correct them.

## Intent

Diego (a coach) is about to try the editor with the students. Today, starting a review is two separate
jobs in two places:

- In the top bar: the **Sesión** date field and **Elegir carpeta de videos**.
- Inside the microphone popover (`record-pop` in `VideoReview.astro`, through `AudioUploader.astro`): a
  second date field and the **Video analizado** form (footage cards: day, morning/afternoon, spot, who
  was in the water, "Agregar otra sesión").

So the session itself (which surf session is being reviewed and who was in the water) is hidden behind
the mic button, has its own date, and is only saved as `<date>_<HHmm>.meta.json` next to an **audio**
upload. A coach who reviews video without recording audio never records the session at all. The owner:
"no es una experiencia de usuario amigable. Tiene que ser fácil de usar para los coaches."

The change: one start card where the coach says which session it is and opens the videos, in one step.
The session then travels with the review (and with the audio, if any).

## Goals

- A coach who opens `/sesiones/editor/` sees one card that asks, in order: the day and morning or
  afternoon, the spot, who was in the water, and then a big **Abrir los videos** button. Nothing else is
  needed to start.
- The session form exists once. The audio recorder uses it; it no longer has its own date or footage form.
- The session is saved with the review draft and uploaded with the review log, with or without audio.
- The top bar has fewer controls; rare ones move to a menu.
- Works the same at 390 px (phone/tablet) and 1280 px.

## Non-goals

- Drone footage (editor-11), the split and archive logic (editor-7), the Drive folder layout (beyond
  adding the session to the review log), languages other than Spanish.
- The sessions site calendar (sesiones-9). It will read the session this change saves, later.
- Changing how clips, drawing, captures, tagging or the outbox work.

## Anti-goals (failure even if it works)

- More steps than today before the coach sees a video. The card is one screen; only the day and the
  morning/afternoon are required, and both come prefilled.
- Forcing the coach to fill in the spot or the surfers.
- Losing or breaking a draft that exists on a device today (drafts saved before this change have no
  session in them).
- Breaking "Abrir una revisión" (archived reviews) or "Abrir de nuevo «carpeta»".

## Constraints

- `sesiones/AGENTS.md` rules hold: the editor stays portable (`src/editor/` imports nothing from the
  site), strings in `src/editor/i18n.ts`, components read only tokens, delete and errors use
  `--c-danger`, verify with `npm run check && npm test && npm run build` in `sesiones/`, look at
  screenshots (`npm run shots`).
- Built on top of `feat/editor-7` (PR #24, not merged yet), because it changes the same bar.
- Drive is not configured yet (env-8). Without `drive` in `editor.yaml` there is no login and no upload:
  the start card must work in that mode too (roster from the YAML seed and the device).

## Approaches considered

- **A. Start card in the empty state + session chip in the bar (chosen, Claude's call).** The empty
  state, which today only says "Elegí los videos" and has one button, becomes the start card. After the
  folder opens, a chip in the bar shows the session and reopens the same form in a popover. One form,
  two places to see it.
- B. A step-by-step wizard (day → spot → surfers → folder). Clear, but more taps than today, which is an
  anti-goal.
- C. Keep the layout and only move the footage form out of the mic popover into a bar popover. Smallest
  change, but the coach still has to find it; the start remains "pick a folder" with no session.

## Design

### The start card (empty state)

Replaces the content of `.state[data-state="empty"]` in `VideoReview.astro`. Sketch (390 px and up;
at 1280 px the card is centered, `max-width` about 34rem):

```
┌──────────────────────────────────────────┐
│ Nueva revisión                           │
│                                          │
│ Día  [11/12/2026]   (Mañana)(Tarde)      │
│ Spot [Elegí… ▾]                          │
│ ¿Quién estuvo en el agua?                │
│ [Buscar o agregar…      ]                │
│ (Ana ✓) (Leo ✓) (Sofi)                   │
│ + Agregar otra sesión                    │
│                                          │
│ [ 📁  Abrir los videos ]   ← primary, big │
│ 🎙 Grabar la charla en este dispositivo   │
│ ──────────────────────────────────────── │
│ 🗂 Abrir una revisión archivada           │
│ ↻ Abrir de nuevo «Carpeta»   (if any)    │
└──────────────────────────────────────────┘
```

- Built from the existing `FootageCard.astro` (day, morning/afternoon, spot, "En el agua" student
  picker) and the "Agregar otra sesión" button. Morning/afternoon becomes a two-button segmented control
  if that is a small change; otherwise the existing select stays (builder's call).
- Defaults: day = today in the configured time zone; morning/afternoon from `defaultTime()` (before
  15:00 morning); spot empty; surfers empty.
- Help under the surfers field: "Así aparecen primero cuando etiquetás." (they already come first in
  the tagging panel through the picker `priority`).
- **Abrir los videos** does what `data-action="pick"` does today (folder picker, or file picker where
  the browser has no folder access).
- **Grabar la charla en este dispositivo** opens the existing record panel (the mic popover) with the
  session already set; it does not start recording by itself.
- **Abrir una revisión archivada** and **Abrir de nuevo «…»** are the existing actions
  (`open-archived`, `reopen`), shown here as secondary links when they apply today.
- The existing first-time tour hint text in the empty state goes away; the tour (below) covers it.

### Which date is the review's date

Today the bar's Sesión date is the review's date (`talkDate` of the log; it names files and the
`Registro/<date>/` archive folder). From now on it is the **day of the first session** in the form.
Further sessions ("Agregar otra sesión") may have other days. The lock stays as today: while a draft
exists, the first session's day cannot change (same reason text), the rest of the form can.

### The session chip in the bar

Once a folder is open (or a draft is restored), the bar's date field is gone and a chip takes its place:

```
[☰] [ 11/12 · Mañana · Punta Rocas · 👥 3 ▾ ]  …  [📦] [🎙] [🗑] [⬆ Subir (3)] [⋯]
```

- Short form at 390 px: `11/12 · Mañana · 👥 3`.
- Tapping it opens a popover with the same form (the cards, "Agregar otra sesión"). Changes save at once
  to the draft, like tags do.
- A draft restored from before this change has no session: the chip shows only the date and the word
  "Completar", and opening it shows the form with day = the draft's date and today's defaults for the rest.

### The bar

Stays in the bar: list toggle ☰, session chip, change folder 📁 (with its lock), Repartir y archivar 📦,
record 🎙, discard 🗑, Subir ⬆.
Moves to a new **⋯** menu (use `lib/review/menu.ts` if it fits): Abrir una revisión, Cambiar carpeta de
archivo, Atajos de teclado, Ver cómo se usa. The keyboard shortcut `?` for the tour stays.
Buttons that are hidden today in some states keep the same rules inside the menu (an item is hidden or
disabled where its button is today).

### Audio

- The record panel (`AudioUploader.astro` inside the editor) no longer shows its own date field nor the
  **Video analizado** fieldset. It reads the session from the shared state: talk date = first session's
  day; footage = the session's cards.
- `meta.json` next to the audio is still written, with the same format (`toMeta` in `lib/footage.ts`),
  from the shared session.
- In the design catalog (`/sesiones/design/`) the demo `AudioUploader` may keep showing the form if it
  is rendered standalone; inside the editor it does not. Builder's call how (a prop is the obvious way).

### Saving and uploading the session

- The session (`Footage[]`, the type in `lib/footage.ts`) is stored in the review draft, next to the
  log's `talkDate`, so it survives a reload (IndexedDB store and the folder's `.analysis/`, wherever the
  draft lives today).
- The uploaded review log gains an optional `footage: Footage[]` field. Readers must accept logs
  without it (older logs, archived reviews). The split/archive step copies the log as it does today, so
  the archived log carries the session too.
- No new file on Drive.

### The tour

`tour.day`, `tour.record` and `tour.folder` become one step, "Empezá acá", pointing at the start card:
"Elegí el día y quién estuvo en el agua, y abrí la carpeta con los videos. Si nadie graba la charla,
grabala desde acá." The other steps stay. The compact (phone) variants follow the same rule as today.

### Strings (Spanish, `src/editor/i18n.ts`)

New or changed, wording is Claude's call: "Nueva revisión", "Abrir los videos", "Grabar la charla en
este dispositivo", "Abrir una revisión archivada", "¿Quién estuvo en el agua?", "Así aparecen primero
cuando etiquetás.", "Completar", "Más" (menu label), "Empezá acá" and its body. Remove keys that are no
longer used (`review.empty`, the three old tour steps, …).

## Testing

- Unit tests: the session in the draft (save, restore, draft without session), the log with and without
  `footage`, the audio meta built from the shared session, the menu items' visibility rules.
- Screenshots at 390 px and 1280 px of: the start card, the bar with the chip, the chip popover open,
  the ⋯ menu open, the record panel without the form. Look at them.
- The existing 392 tests, `npm run check` and `npm run build` pass; `npm run build:all` at the root.

## Left to the builder

File split, whether the session form becomes its own component, the segmented control vs. select, how
the AudioUploader drops its form inside the editor, and exact wording of help text, within the rules
above. Each call goes in the PR under "Calls made at night".
