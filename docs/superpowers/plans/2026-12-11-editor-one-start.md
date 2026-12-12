# One place to start a review — implementation plan

> **For agentic workers:** Use superpowers:subagent-driven-development. Each unchecked box is one independently verifiable Night Queue unit. Run the indicated check and inspect its result before ticking the box. The host commits the verified unit.

> **Codex runs:** when this unit runs on Codex, implement it yourself. Do not dispatch Claude subagents (Sonnet, Opus, Haiku): the sandbox cannot reach them, and the model names per task only apply to Claude runs. Where the procedure asks for an Opus critique or review, an independent Codex reviewer in the same run replaces it; say so in the report. The owner approved this on 2026-12-11.

**Goal:** A coach can describe a surf session and open its videos from one card. The same session follows the review, the archive and any recording.

**Architecture:** Give each live VideoReview one mounted footage form. Move it between the empty state and the session popover. Keep setup edits in that form until the review has a storage destination. Save the cards on the existing version 1 review log, and snapshot them when starting audio or finishing an upload.

**Tech stack:** Static Astro, TypeScript, native form controls, the existing Roster, IndexedDB and File System Access stores, Vitest and Playwright. Use Node 24. Commands below run in `sesiones/` unless indicated.

Approved design: `docs/superpowers/specs/2026-12-11-editor-one-start-design.md`. Baseline: `ed70058`, on top of the editor-7 archive work. The host targets `feat/editor-7` while PR #24 is open and `main` after it merges.

## File map

Paths in the table are relative to `sesiones/`.

| Area | Files and responsibility |
| --- | --- |
| Wire format and persistence | `src/editor/lib/footage.ts` reads cards. `src/editor/lib/review/log.ts` reads the optional field. `src/editor/lib/review/state.ts` retains it through upload. Existing `outbox.ts`, `store.ts`, `folder-store.ts`, `archived.ts` and `split.ts` already serialize or copy the enclosing records. |
| Form and recording | New `src/editor/components/SessionForm.astro` and `src/editor/lib/session-form.ts` own cards and their DOM bindings. Reuse `FootageCard.astro`, `StudentPicker.astro` and `lib/roster/picker.ts`. Adapt `src/editor/components/AudioUploader.astro` and `src/editor/lib/audio/page.ts` to use the form. |
| Review screen | `src/editor/components/VideoReview.astro`, `src/editor/lib/review/page.ts`, `src/editor/i18n.ts`. Existing `EditorView.astro` passes the time zone, spots, students and optional Drive config. |
| Tour and catalog | `src/editor/lib/review/tour.ts`, `src/editor/lib/review/tour-page.ts`, `src/views/DesignCatalog.astro`. Temporary `src/pages/design/proposals/editor-one-start.astro` for layout verification. |
| Tests and pictures | Extend `src/editor/tests/{review-log,review-state,review-store,review-folder-store,review-outbox,footage,menu,tour}.test.ts`. Use the existing `scripts/shots.mjs` for route screenshots and Playwright for the interactive states. |

### Task 1 · Carry session cards through the existing data formats · Sonnet

- [x] Round-trip the optional field through the public log reader. Add the regression below in `review-log.test.ts`. Run `npm test -- src/editor/tests/review-log.test.ts` and observe that `parseLog` drops the field. In `log.ts` add `footage?: Footage[]` to `ReviewLog`. Extract the existing array cleaning in `parseMeta` to `parseFootage(value: unknown): Footage[] | undefined` in `footage.ts` and use it from both readers. Preserve input order, trimmed custom spots, unknown surfer IDs and the current audio metadata parser. Only spread the optional property when an array was supplied. Keep Node consumers able to import the module directly (explicit `.ts` on a new runtime relative import). Run the focused test and `npm test -- src/editor/tests/footage.test.ts`. Both pass.

  ```ts
  it('reads the surf sessions in a new log and accepts an earlier log', () => {
    const date = '2026-10-27';
    const log = newLog(date, date + '_183012', new Date(date + 'T21:30:12Z'));
    const footage = [
      { date, time: 'morning' as const, surfers: ['a'] },
      { date, time: 'afternoon' as const, spot: 'North', surfers: [] },
    ];
    expect(parseLog(toJson({ ...log, footage }))?.footage).toEqual(footage);
    expect(parseLog(toJson(log))).not.toHaveProperty('footage');
  });
  ```

- [x] Preserve the session after upload and on disk. In `review-state.test.ts` add a draft with two cards, call `afterUpload`, and assert `result.draft === null` and `result.uploads.at(-1)?.footage` deep-equals the cards. Run it red first. In `state.ts`, add `footage?: Footage[]` to `Upload` and include `...(draft.log.footage ? { footage: structuredClone(draft.log.footage) } : {})` in the upload snapshot. `Draft.sessions` is a map of resumable upload URLs. Keep it intact. In `review-outbox.test.ts`, assert `finalLog(state).footage` equals those cards, and a legacy final log omits the key. In the existing fake-IDB and fake-folder store tests, save and reopen a new draft with cards and an old draft without the property. Check the reopened log, group, captures, sessions and uploaded names. Check an archived FolderState with only an upload record also round-trips. Run `npm test -- src/editor/tests/review-state.test.ts src/editor/tests/review-outbox.test.ts src/editor/tests/review-store.test.ts src/editor/tests/review-folder-store.test.ts src/editor/tests/archived.test.ts`. All pass. The copied archive file is a FolderState and Drive gets the existing `<group>.review.json`. These are the two paths this test protects.

### Task 2 · Share the footage form and audio source · Sonnet

- [x] Extract the existing cards container, add button and removable-card template from AudioUploader into SessionForm. Keep the native time select. Keep `FootageCard` as the unit for one day/time/spot/picker and keep the existing add/remove and custom-spot paths. Move card-specific CSS with its markup, update the stale ownership comment in FootageCard and supply the specified surfer label and helper through i18n. In `session-form.ts` extract the read/watch/add/change logic currently in `lib/audio/page.ts`. Have one controller per form element with `read(): Footage[]`, `replace(cards: Footage[]): void`, `lock(firstDay: boolean, busy: boolean): void` and a change callback. A change includes a picker edit, input in a custom spot, select, date, add or remove. Programmatic replacement is silent. Use the following defaults, passing the same clock instant to both helpers.

  ```ts
  function defaultCard(timeZone: string, now = new Date()): Footage {
    return { date: todayIn(timeZone, now), time: defaultTime(timeIn(timeZone, now)), surfers: [] };
  }
  ```

  Keep the first card non-removable. For additional cards keep the previous date and students as the existing form does. Hydrate using the saved order, select an unlisted spot as OTHER_SPOT and put its value in the text input. For a free-text-only spot use that input directly. `picker.set(ids)` restores the selection silently. Reuse initialized card nodes when moving the form and release roster subscriptions for removed cards (expose the unsubscribe returned by `Roster.onChange` on the picker). Keep the stand-alone catalog AudioUploader rendering functional in all its existing demo states. Run `npm run check && npm test -- src/editor/tests/footage.test.ts && npm run build`. Expect zero type errors and passing tests/build.

- [x] Give the embedded recorder an explicit session source. Add an embedded prop to AudioUploader. In this mode omit its date, cards, slots and template and skip its independent script initializer. Have `review/page.ts` initialize the nested live `[data-audio]` once with the shared form, after that form is ready. Introduce this dependency at the audio `init` boundary and have standalone live initialization adapt its own form to the same interface. Keep demo instances inert. Remove all unconditional embedded reads of `[data-date]`, slots and template, including the bottom-of-file startup listeners. Keep the no-Drive notice branch and skip audio initialization there.

  ```ts
  type SessionSource = {
    reviewIdentity(): symbol;
    read(): Footage[];
    onChange(listener: () => void): () => void;
  };

  function audioSession(source: SessionSource) {
    const footage = structuredClone(source.read());
    return { date: footage[0].date, footage };
  }
  ```

  Test this production snapshot with a two-card source, mutate the source, and assert `JSON.parse(toMeta(date, footage, audio))` still has the original first date, both original cards and the file timestamps. For a new recording and the first upload of a picked audio file, capture date and footage together, before async work. Use the existing file name, group, meta URL and completed flags on retries. Continue a cut group with its original date/group and saved footage. While recording or cut, persist deliberate form edits to the current recording when it still belongs to the same review and first day. Capture the source’s in-memory identity at recording start. Keep it when the coach opens fresh videos for that setup; replace it when another review takes over, even on the same date. A standalone source keeps its own symbol. Silent restores, folder switches and pending groups from another visit must never rewrite saved recording metadata. Test recording in A, loading B for the same day, editing B and finishing A. A’s sidecar must still contain A’s students. Keep the last-part and missing-footage behavior in `uploadGroup`. Run `npm test -- src/editor/tests/footage.test.ts src/editor/tests/filenames.test.ts src/editor/tests/upload.test.ts && npm run check`. Verify tests use the production source path and pass. Integrate the first editor form mount in this unit so both editor and catalog work at the checkpoint.

### Task 3 · Start and resume a review from the same card · Sonnet

- [x] Stage the approved layout in the temporary proposal route using the existing tokens, catalog components and fictitious roster. Then render it in VideoReview. In the empty state include, in order, “Nueva revisión”, SessionForm, “Abrir los videos”, “Grabar la charla en este dispositivo”, archive and remembered-folder actions. Keep `[data-empty-note]` for the no-videos warning. Localize the new copy, including “¿Quién estuvo en el agua?” and “Así aparecen primero cuando etiquetás.” Keep the primary copy the same for native and fallback pickers by limiting the old startup `[data-pick-label]` rewrite to controls with a browser-dependent label. Use the existing synchronous `actions.pick` dispatch so both folder and file selection retain the click gesture. The record link opens the existing panel and focuses it without requesting the microphone. At 1280 px center the card at about 34rem. At 390 px allow vertical scrolling within the app shell and keep all actions reachable as cards are added. Include the form in the catalog (also inspect both theme routes). Run `npm run check && npm run build`; verify one live session form and exactly one video input (`[data-files]`) in the built editor HTML. A Drive-configured recorder also has its own audio input (`[data-file]`).

  **Owner checks for the PR:** Chromium could not launch in the sandbox, and the escalation request was rejected. Use the `npm run dev` and `npm run shots` commands in Task 5 to review the start card in the proposal, the editor and both theme catalogs at 390 and 1280 px. Dismiss the first-visit tour, add sessions to fill the start card, and check that its actions remain reachable by scrolling inside the editor. This unit kept the native time select and pointed the existing tour step at the primary video button.

- [x] Add the pure selector `formForReview` (code in the next unit) to `state.ts` with its table-driven tests in `review-state.test.ts` (every row of the table in the next unit, legacy omission, draft before upload). Run `npm test -- src/editor/tests/review-state.test.ts`. Pass. This unit touches no DOM, so a resumed run can tick it on its own.

- [x] Connect draft creation, restore and edits in `review/page.ts`, using the selector from the previous unit. Remove the old bar-date queries, initialization and lock listeners. Choose the session to display when `show(next, inFolder)` attaches the store, with the precedence below. Use a first-day fallback from the archive row only when the stored review has no more specific date. A form reset must never call the user-change handler. Retain a fresh card the coach filled before opening videos, including when asynchronous browser startup finishes. Never carry an unrelated folder's cards into a new folder.

  | Destination | Session shown | When to write |
  | --- | --- | --- |
  | Setup, no videos or restored draft | Local prefilled cards, editable | Keep setup inputs in memory until the coach has a review destination. Cancel, denial and empty results preserve them. |
  | Explicit start, videos found, no saved review | Cards from setup | Bind the destination first, then save the new draft with those cards and `talkDate = cards[0].date`. A passive restore, split reload or a repaint must not create a draft. |
  | Current draft with footage | Its saved cards | On user edit, update only `draft.log.footage`, queue `persist()`, refresh chip and lock. |
  | Legacy draft without footage | Its talkDate and current configured time default | Keep “Completar” and the absent field through open/close/reload. Only a deliberate edit accepts the form; preserve group, events, capture names and upload progress. |
  | Uploaded or archived history without an active draft | Latest upload's footage, else its talkDate/archive day plus defaults | Viewing creates no work. A new edit or new review event starts a fresh draft using the shown cards. |

  Exercise `ensureDraft`, `show`, `restore`, `useBrowser`, `useFolder`, `loadFolder`, file input, drop, reopen and `openArchivedReview`; remove its unconditional reset to `review.day`. Retain the existing legacy adoption sequence. After discard or upload release the first-day lock and reflect the surviving state; never silently create a new draft as a side effect. Feed `reviewDay(state, firstDay)` to the existing split path. Keep all other dates editable, and handle a cleared required date with the existing fallback behavior. Bind the existing lock icon, tooltip, described reason and touch announcement to the first date label. Freeze every mutable session control, including pickers, during store transitions, upload and split. Recompute the date lock on unlock. Use the existing queued store write capturing its destination. Pass a snapshot through asynchronous pick/load so a late restore cannot attach the wrong metadata. Cover session-only drafts as work in `hasWork` where relevant; preserve legacy empty drafts in their original migration behavior. Keep existing pending counts and eligibility for the outbox.

  For the restore path, use a pure selector in `state.ts`. The caller provides the appropriate fresh setup or archive-day default. The draft check comes before the upload lookup so an older active draft never inherits surfers from the previous upload.

  ```ts
  export function formForReview(state: FolderState, fallback: Footage[]) {
    const record = state.draft ? state.draft.log : state.uploads.at(-1);
    if (record?.footage?.length) {
      return { cards: structuredClone(record.footage), incomplete: false };
    }
    if (record) {
      const first = { ...fallback[0], date: record.talkDate, spot: undefined, surfers: [] };
      return { cards: [first], incomplete: Boolean(state.draft) };
    }
    return { cards: structuredClone(fallback), incomplete: false };
  }
  ```

  For a legacy record, construct `fallback[0]` from `defaultCard(timeZone)` so its time comes from the configured clock. In the no-record branch of an explicit start, pass the snapshot supplied by the start card. If a coach edits session data after a failed resumable log upload, invalidate only the URL for `reviewName(draft.log.group)` before persisting the new bytes. Preserve all completed capture names and their URLs. Test that a retry sends a consistent JSON body. Serialize overlapping folder, file and drop loads, and recheck the active destination after awaits during startup restore. Keep file/folder chooser invocation synchronous with its user gesture. Share the `openReviewStore()` readiness promise with `useBrowser()`. Await it after file selection and before binding the browser store or creating the draft. If opening IDB fails, retain the in-memory fallback. Test a delayed IDB open followed by an early file pick and reload: the chosen cards and draft must still be there when IDB is available.

  Check the selection precedence and legacy omission with table-driven tests in `review-state.test.ts` against the same selector the controller uses. Run `npm test -- src/editor/tests/review-state.test.ts src/editor/tests/review-store.test.ts src/editor/tests/split-plan.test.ts && npm run check`. Smoke-test a no-Drive pick, edit, reload and reopen with two different sessions and confirm the restored date, spot and selected IDs. For fallback files on reload the chip is reachable before reselecting the videos.

  **Calls made at night**

  Keep read-only folder drafts and captures in IndexedDB under their directory handle identity. If the folder becomes writable again, its browser review remains available from the same store. Older browser drafts whose directory was never recorded remain available when selecting or dropping files. Remember the most recent file pick so reloading can restore its browser draft while still offering to reopen the remembered folder.

  **Owner checks for the PR**

  Chromium launch was blocked and escalation was rejected. Astro check, all 415 tests, the static build and an independent Codex review ran. The DOM harness exercised early file picks with delayed IndexedDB, reload and edits, cancellation, an empty result, discard and date unlock, switching folders, an interrupted split reopened without clips, legacy edits, read-only isolation and archive-day fallback. Use `npm run dev -- --host 127.0.0.1` and open `http://127.0.0.1:4321/sesiones/editor/` in Chromium. With Drive unconfigured, start two reviews with different spots and student selections, reload, and reopen each. Check the first-day lock icon and explanation and verify the selected students return. After the chip unit, test the file-picker fallback in a browser without folder picking and check the restored chip before selecting the clips again. Capture the resulting states at both widths using the commands in Task 5.

- [x] Mount the chip and its popover. Render a single SessionForm subtree and move it with `destination.append(formElement)` when the start card gives way to the chip. Use a setup slot and an edit slot. Show the chip for an opened folder, selected files or restored draft, including the browser-draft-without-clips case. Keep video selection, reopen and archive reachable in the empty viewer when the form is in the chip. Build the normal chip from `dayMonth(first.date)`, localized time, optional first spot and number of distinct surfers across the cards; hide only the spot at the narrow breakpoint. For a legacy draft use the date and “Completar”. Read tag priority from the current form's cards instead of querying every picker on the document. Use ordinary focusable buttons, `aria-expanded`, outside dismissal, Escape with focus return, and guard editor shortcuts inside the form. Opening/closing the popover must preserve values and create no writes. A busy transition closes open editing controls. Run `npm run check && npm run build`. At 390 and 1280 px check that adding a second session, opening/closing the popover, editing its day and tagging a clip all use the same selected roster IDs.

  **Calls made at night**

  Focus the popover container when it opens so opening it on a phone keeps the on-screen keyboard closed. Return focus to the chip on Escape. Moving focus outside the disclosure closes it. Escape inside an inline roster rename cancels the rename and returns focus to its pencil first.

  **Owner checks for the PR**

  Astro check, all 415 tests, the static build and independent Codex reviews ran. The DOM harness verified the original form node moves, toggling and dismissing cause zero review writes, two cards preserve the roster IDs and count each surfer once, edits persist, tagging uses the same ID, and busy transitions close and disable editing. It also verified keyboard focus, restore before file reselection and the legacy “Completar” label. Chromium launch was blocked and the approval request was rejected. Start the editor with `npm run dev -- --host 127.0.0.1`. At 390×900 and 1280×900 in Chromium, open the live editor, pick a playable clip, open the chip, add a second session, change its day, reopen the popover and tag the clip from the same roster. Check that only the spot disappears at 390 px and that the popover scrolls with multiple cards. Capture and inspect the closed and open states using the screenshot steps in Task 5.

### Task 4 · Move secondary actions and update the tour · Sonnet

- [x] Move archive lookup, change archive folder, shortcuts and tour replay into a “Más” disclosure. Retain the list, chip, change day folder (or fallback file control), split, mic, discard and outbox in the bar under their existing action/lock conditions. Replace the CSS that hides the entire loaded bar picker. Allow a compact or wrapping bar if needed for the specified controls. Keep the native archive dialog's own change button separate. Use a button list with native tab order, Escape, outside click and return focus to the visible trigger on dialog close. `menu.ts/placeMenu` positions an arrow palette relative to a rail; a disclosure anchored to the bar only needs CSS. Update `paintSplit` to reach both start and menu archive entries, and the specific menu change button (currently selected by `.bar-archive`). Render reopen from the remembered handle/permission path and keep its dynamic label. Preserve busy locks on both copies. Update menu/recorder click-away logic to recognize every opener and prevent the same tap from reopening or activating a control behind a popover.

  Add cases to `menu.test.ts` against the visibility predicates used in production. With no folder picker both archive actions are hidden; with picker and no archive only open is available; with picker and remembered archive both are available; while busy the archive actions are disabled. Keep tour dialog support detection in `initTour`; hide the shortcuts item for a coarse pointer, and for the existing loaded narrow layout (max-width 479px). Keep replay reachable on phones even when the old separate bar replay button would have been hidden. Exercise those branches and a browser without modal dialog support alongside the archive cases. Run `npm test -- src/editor/tests/menu.test.ts && npm run check`. Verify action clicks invoke their original handlers once, including the first user gesture for native pickers.

  **Calls made at night**

  Use ordinary buttons below the right edge of the wrapping bar. Opening Más or the recorder with the keyboard closes the other panel. The tour’s completion hint points to Más. Without modal support, keep native folder actions available and hide actions that require a modal.

  **Owner checks for the PR**

  Astro check, all 426 tests, the static build and independent Codex reviews passed. The built-editor DOM harness verified disclosure visibility, remembered permission and picker dispatch, busy locks, focus return and outside tap handling. Chromium launch was blocked and automatic approval review rejected the request to launch it outside the sandbox. Run `npm run dev -- --host 127.0.0.1` in `sesiones/` and open `http://127.0.0.1:4321/sesiones/editor/` at 390×900 and 1280×900. With a local clip loaded, verify the bar fits, open Más, and capture the two open states as `<width>-more.png` using Task 5. On a touch device check that one tap outside dismisses the panel without activating the underlying control. With a real folder picker, verify that selecting each folder action opens its chooser on the first activation.

- [x] In `tour.ts` replace the three intro entries with one `start` entry pointing at the start card, retaining `welcome`, four tool steps and the upload tip. Supply “Empezá acá” and “Elegí el día y quién estuvo en el agua, y abrí la carpeta con los videos. Si nadie graba la charla, grabala desde acá.” In `tour-page.ts`, spotlight the card but resolve the tour's primary action to its explicit `[data-action="pick"]` button. Keep the native picker call in the click gesture. Skip unavailable targets and keep compact targeting. Remove the unused date-specific gate from the tour and its tests. Wire the physical `?` key to the same replay action as the menu (the existing question-mark button alone doesn't bind a key); honor form, login and modal guards. Close Más before opening a tour and restore visible focus afterwards. Remove unused old keys, keeping `review.noVideos` and every key still consumed by catalog or controls. Update `tour.test.ts` to expect `[2, 4, 1]`, both widths targeting the card, hidden-card skipping and unchanged replay/seen behavior. Run `npm test -- src/editor/tests/tour.test.ts && npm run check`. Smoke-test both replay entry points, first-time startup and typing a question mark into a custom spot.

  **Calls made at night**

  Keep “Después” as the start step’s skip label. Return focus to Más when the tour opened without a visible control to return to.

  **Owner checks for the PR**

  Astro check, all 425 tests, the build and independent Codex review ran. The built-editor DOM smoke test exercised first-visit startup, both layouts, a hidden start card, synchronous picker dispatch and file fallback, both replay paths, focus return, and the custom spot, login and modal guards. Chromium launch was blocked and automatic approval review rejected escalation. Run `npm run dev -- --host 127.0.0.1` in `sesiones/`. At 390×900 and 1280×900, open `http://127.0.0.1:4321/sesiones/editor/` in a fresh browser profile, advance to “Empezá acá,” and check that the spotlight frames the start card and the primary button opens the native chooser on the first click. Check replay from Más and with `?`, then type `?` in the custom spot field. Capture the start step at both widths.

### Task 5 · Verify the real editor and prepare screenshot evidence · Opus

**If the run's sandbox cannot launch Chromium** (earlier night runs on this repo hit that): do every non-browser check of the unit, write the exact commands and the states to capture into the PR under "Owner checks", tick the box with that note, and go on. A missing browser never blocks the task. The same applies to the 390/1280 checks in Task 3. The first unit below (stubbed Google, captured upload blobs) is best effort: unit tests already cover the JSON; list what was skipped in the PR.

- [x] Exercise the start flows in a fresh browser profile on the real editor route. Use generated local media for this check. Cover folder selection, file fallback, empty/canceled picker, read-only folder fallback, remembered reopen, archive open, no-Drive seeded/device roster, restoration of a pre-feature draft and a new draft from each store. Include an older archive with no draft and no footage. Verify a legacy group and its capture references survive an edit and reload. For Drive mode use a local temporary test configuration and stub Google sign-in and upload in the browser. Capture the actual outbound JSON blobs for a review with tags and no audio, a new recording and an audio file upload. Check the first session day/group, both cards, and the existing audio time map and retry behavior. Compare post-upload archive state to the same cards. Keep accounts, credentials, recordings and generated media outside Git. Expect zero uncaught page errors and no external requests carrying test data.

- [x] Run `npm run dev -- --host 127.0.0.1` then `npm run shots -- http://127.0.0.1:4321 /tmp/editor-one-start /sesiones/editor/ /sesiones/design/themes/marejada/ /sesiones/design/themes/desplayado/ /sesiones/design/proposals/editor-one-start/`. Inspect the proposal and both catalog themes. For the PR, use Playwright on the live editor in separate 390×900 and 1280×900 contexts. Dismiss the first-visit tour, set the form, pick a generated playable clip, wait for ready, and open each disclosure by its real control. Capture the populated ready recorder with a local configured, stubbed account. Save five distinct PNGs per width named `<width>-start.png`, `<width>-chip.png`, `<width>-session-open.png`, `<width>-more.png`, and `<width>-record.png`. Open all ten images. Inspect legibility, first-day lock, full action visibility, focus, horizontal overflow and form duplication. Keep a path or attachment for each image for the host PR. A screenshot of the unconfigured notice alone cannot demonstrate the recorder layout.

- [x] Remove the temporary proposal and local test configuration. Run `npm run check && npm test && npm run build` in `sesiones/`, then `npm run build:all` at the repo root. Expected: no type errors, all existing coverage (392 tests at spec time) plus the new regressions green, both static builds succeed. Inspect the final diff and run an independent code review before handing off the PR. The PR should include the ten reviewed screenshots, builder choices below, and owner checks for real accounts/Drive, folder permissions, microphone and appearance on the coach's devices. Host handles publication and checks PR #24's live merge state.

**Task 5 (day session, 2026-12-12):** Playwright in Chromium with an origin-private folder standing in for the picker and a stubbed Google/Drive. Checked: start, cancel, file fallback, read-only fallback, reload restore, pre-feature draft ("Completar"), recording, audio file and review uploads (all three JSON carry the session, including edits after the draft existed), zero page errors, no external requests. Found and fixed: at 390 px "Abrir los videos" sat below the fold inside the picture area; it is now sticky inside the editor (1e1615a and the next commit). Independent final review (Claude subagent) found five issues, all fixed and rechecked in Chromium: a new review inherited the last upload's session and date (now only a draft or an archive carries a session); the first day locked as soon as the videos opened (now only once the draft has an event or an uploaded part, and an empty draft follows a new day); the day could change during a recording (now locked while recording); Space reopened the chip or Más after a mouse click (focus now returns only after keyboard use); an archived review on media with no storage at all saved nothing silently (now says so). Not run in a browser: opening an archived review, and reload after a read-only folder (the stub handle cannot be stored); both go to the owner checks.

**Calls made at night for the eventual PR:** Keep the native time select. Reuse one mounted SessionForm and the existing student picker. Keep the standalone catalog recorder form and supply the editor's recorder with the current session. Use the approved Spanish wording. The chip summarizes the first card and counts distinct students across the session. Keep the published component examples in the catalog and remove the temporary proposal after visual review. Record any further design or wording choices in the PR.

**Opus critique (day session, 2026-12-11 19:05):** claims checked against the code (`parseMeta`, `afterUpload`, `finalLog`, `placeMenu`, no `?` key binding today). Changes: the restore step is split so the pure selector is its own unit; a sandbox without a browser never blocks (Task 5 note); the stubbed-Google flow test is best effort. No design change.

**Planning review:** An independent Codex review against the design and implementation identified three corrections, incorporated above: distinguish same-day folders when updating audio, await IndexedDB readiness for early file picks, and count the recorder and video inputs separately. The requested Opus review is pending because the sandbox could not reach the service and its network approval request failed.
