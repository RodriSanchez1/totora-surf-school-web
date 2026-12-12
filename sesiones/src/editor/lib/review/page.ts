/**
 * Controller of the video review page (VideoReview.astro).
 * Plays the reviewer's clips from disk, keeps the review log and the captures on the device,
 * and uploads them to Drive at the end with the same login and resumable upload as the audio.
 */
import { dayMonth, todayIn } from '../calendar';
import { format } from '../../i18n';
import { ask, confirmIn } from '../confirm';
import { googleAccount, loadGoogle, LoginError, SIGNED_IN } from '../audio/google';
import type { Footage } from '../footage';
import { init as initAudio } from '../audio/page';
import { folderIn, send, verifyAccess, PermissionError, type Dependencies } from '../audio/upload';
import { adjacentClip, clock, DEFAULT_FPS, length, middleEllipsis, position, scrubFrames, sortClips, stepFrame, type Clip } from './clips';
import { Sketch, type Tool } from './draw';
import { initZoom } from './zoom-page';
import { initMotion } from './motion-page';
import { initReverse } from './reverse-page';
import { initPlayback } from './playback-page';
import { cursorFor, ICONS } from './icons';
import { archiveActions, placeMenu, shortcutsAvailable } from './menu';
import { askWrite, canPickFolder, canRead, isVideo, pickFolder, removeVideos, uniqueDirs, videosIn } from './folder';
import { FolderStore } from './folder-store';
import { apart, pickArchive } from './archive-fs';
import { findClips, listArchived, type ArchivedReview } from './archived';
import { matchesSplitArchive, pinSplitArchive, resumingSplit, splitDestination } from './split-archive';
import { runSplit, type SplitResult } from './split';
import { planSplit, reviewDay, studentFolders, summarize } from './split-plan';
import {
  addEvent,
  captureId,
  captureName,
  clockIn,
  filmedMoment,
  newLog,
  nextCaptureNumber,
  reviewName,
  toJson,
  type ClipKind,
  type ClipTags,
  type ReviewEvent,
} from './log';
import { fileReader, readClipInfo } from './mp4';
import { filterStudents, finalLog, outbox, pendingCount, type Filter } from './outbox';
import {
  afterDiscard,
  afterUpload,
  allCaptures as allCapturesOf,
  clipTags,
  draftCaptures,
  emptyState,
  forgetClips,
  formForReview,
  dayLocked,
  hasWork,
  setTags as withTags,
  uploadedCaptures,
  withDelete,
  withFootage,
  type Draft,
  type FolderState,
} from './state';
import { openReviewStore, type ReviewStore, type StateStore } from './store';
import { thumbKey, thumbTime } from './thumbs';
import { initListWidth } from './list-width-page';
import { initTour, type Tour } from './tour-page';
import { initPicker } from '../roster/picker';
import { rosterFor } from '../roster/sync';
import { defaultCard, initSessionForm } from '../session-form';

/** Texts built by the script; the rest already comes in the HTML. */
export interface Texts {
  reopen: string;
  noVideos: string;
  unplayable: string;
  approx: string;
  captureTagged: string;
  captureUntagged: string;
  openCapture: string;
  clipTagged: string;
  deleteCapture: string;
  finishCount: string;
  sessionLocked: string;
  sessionComplete: string;
  sessionTime: Record<Footage['time'], string>;
  restored: string;
  restoredFolder: string;
  folderReadOnly: string;
  saveFailed: string;
  uploadedMark: string;
  nothing: string;
  uploading: string;
  done: string;
  errorUpload: string;
  errorPermission: string;
  errorLogin: string;
  whoSurfs: string;
  tags: string;
  willDelete: string;
  kindNames: Record<ClipKind, string>;
  keep: string;
  upload: string;
  uploadAndDelete: string;
  uploadAndDeleteOne: string;
  deleteWarn: string;
  deleteCant: string;
  doneDeleted: string;
  doneDeletedOne: string;
  deleteStays: string;
  deleteDenied: string;
  deleteFailed: string;
  deleteClip: string;
  keepClip: string;
  deleteClipTitle: string;
  deleteClipBody: string;
  deleteClipYes: string;
  deleteCaptureTitle: string;
  deleteCaptureBody: string;
  deleteCaptureYes: string;
  discardTitle: string;
  discardBody: string;
  discardYes: string;
  discardNo: string;
  split: string;
  splitWaitUpload: string;
  splitTitle: string;
  splitBody: string;
  splitResumeBody: string;
  splitRecordBody: string;
  splitClips: string;
  splitClipsOne: string;
  splitStudents: string;
  splitStudentsOne: string;
  splitRecord: string;
  splitYes: string;
  splitProgress: string;
  splitDone: string;
  splitFailed: string;
  splitRepeated: string;
  splitArchiveFailed: string;
  splitNested: string;
  splitDenied: string;
  splitOriginal: string;
  splitPickOriginal: string;
  splitNote: string;
  openArchived: string;
  archivedClips: string;
  archivedClipsOne: string;
  archivedMissing: string;
  archivedMissingOne: string;
  archivedOpened: string;
  archivedNone: string;
  changeArchive: string;
}

/** An event as the page records it: the time and the clip are filled in by record(). */
type NewEvent = ReviewEvent extends infer E ? (E extends ReviewEvent ? Omit<E, 'at' | 'clip'> : never) : never;

interface Entry extends Clip {
  url: string;
  /** When its keyframes are shown (mp4.ts); null when the header has no table. */
  keyframes: number[] | null;
  duration: number | null;
  error: boolean;
  item: HTMLElement;
}

interface SetupSession {
  cards: Footage[];
  identity: symbol;
}

interface ReviewStart {
  /** Only a start from the empty setup can bring unsaved cards to a different destination. */
  setup?: SetupSession;
}

/** Characters of a file name shown in the clip list before the middle is cut. */
const NAME_MAX = 14;
/** While playing, the time readout and the seek bar are painted at most this often (ms). */
const READOUT_MS = 30;
/** Landscape, extras and delete as icons, in the order of the kinds. */
const KIND_ICONS: Record<ClipKind, string> = { landscape: '🏞', extras: '🎉', delete: '🗑' };
function kindIcons(kinds: ClipKind[]): string {
  return kinds.map((k) => KIND_ICONS[k]).join('');
}

/** Waits for a media event, or fails after `ms`. */
function once(el: HTMLMediaElement, event: string, ms = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error(`${event} timed out`)), ms);
    const ok = () => done();
    const ko = () => done(new Error(`media error on ${event}`));
    function done(e?: Error) {
      clearTimeout(timer);
      el.removeEventListener(event, ok);
      el.removeEventListener('error', ko);
      if (e) reject(e);
      else resolve();
    }
    el.addEventListener(event, ok);
    el.addEventListener('error', ko);
  });
}

export function init(root: HTMLElement): void {
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const folderId = root.dataset.folder;
  const timeZone = root.dataset.timeZone!;
  const texts = JSON.parse(root.dataset.texts!) as Texts;
  const account = folderId ? googleAccount(root.dataset.clientId!) : null;
  const deps: Dependencies | null = account && {
    fetch: window.fetch.bind(window),
    token: (force) => account.token(force),
    waitForConnection: () =>
      navigator.onLine ? Promise.resolve() : new Promise((r) => addEventListener('online', () => r(), { once: true })),
  };

  const field = $('[data-field]');
  const lockIcon = $('[data-lock-icon]');
  const lockWhy = $('[data-lock-why]');
  const announce = $('[data-announce]');
  const list = $('[data-clip-list]');
  const itemTemplate = $<HTMLTemplateElement>('[data-clip-template]');
  const video = $<HTMLVideoElement>('[data-video]');
  const stage = $('[data-stage]');
  const seek = $<HTMLInputElement>('[data-seek]');
  const readoutPos = $('[data-pos]');
  const readoutWave = $('[data-wave]');
  const shots = $('[data-shots]');
  const uploadedShots = $('[data-uploaded-shots]');
  const message = $('[data-message]');
  const messageBox = $('[data-message-box]');
  const retryButton = $('[data-action="retry"]');
  const { roster, config } = rosterFor()!;
  const sessionListeners = new Set<() => void>();
  let reviewIdentity = Symbol();
  let reviewAttached = false;
  const firstDay = $<HTMLInputElement>('[data-footage-date]');
  lockWhy.id = 'lock-why';
  firstDay.setAttribute('aria-describedby', lockWhy.id);
  const sessionElement = $<HTMLFieldSetElement>('[data-footage]');
  const sessionSetup = $('[data-session-setup]');
  const sessionPop = $('[data-session-pop]');
  const sessionChip = $<HTMLButtonElement>('[data-session-chip]');
  const sessionDay = $('[data-session-day]');
  const sessionSpot = $('[data-session-spot]');
  const sessionSurfers = $('[data-session-surfers]');
  const sessionCount = $('[data-session-count]');
  const session = initSessionForm(sessionElement, {
    roster,
    config,
    timeZone,
    onChange: editSession,
  });
  const tagPop = $('[data-tag-pop]');
  /** Who surfs in the open clip: the roster's picker. The footage cards' picks come first in its list. */
  const tagPicker = initPicker($('[data-tag-pop] [data-student-picker]'), {
    roster,
    config,
    priority: () => session.read().flatMap((card) => card.surfers),
    onChange: () => tagClip(),
  });
  const tagPill = $('[data-action="toggle-tags"]');
  const outboxPanel = $('[data-outbox-panel]');
  const outboxToggle = root.querySelector<HTMLElement>('[data-outbox-toggle]');
  const viewer = $('[data-viewer]');
  const locked = () => [...root.querySelectorAll<HTMLButtonElement | HTMLInputElement>('[data-lock]')];
  const interactive = [...root.querySelectorAll<HTMLElement>('.rail, .transport, .tagger')];
  const clipsPanel = $('[data-clip-list]').closest<HTMLElement>('.clips')!;
  const moreToggle = $('[data-action="toggle-more"]');
  const morePop = $('[data-more-pop]');
  const keysDialog = root.querySelector<HTMLDialogElement>('[data-keys]');
  const keysButton = $<HTMLButtonElement>('[data-action="keys"]');
  const coarsePointer = matchMedia('(pointer: coarse)');
  const narrowBar = matchMedia('(max-width: 479px)');
  /** The question before deleting (ConfirmDialog.astro). The recorder panel inside has its own. */
  const confirmDialog = confirmIn(root);
  const filesInput = $<HTMLInputElement>('[data-files]');
  /** A phone: the clip list is a drawer over the picture instead of a column. */
  const compact = matchMedia('(max-width: 760px), (orientation: landscape) and (max-height: 500px)');
  /** A phone on its side: the picture is short, so nothing may cover it. */
  const landscape = matchMedia('(orientation: landscape) and (max-height: 500px)');
  const sketchCanvas = $<HTMLCanvasElement>('[data-sketch]');
  const sketch = new Sketch(sketchCanvas);
  const openArchivedButtons = root.querySelectorAll<HTMLButtonElement>('[data-action="open-archived"]');
  const reopenButtons = root.querySelectorAll<HTMLButtonElement>('[data-action="reopen"]');
  const splitButton = $<HTMLButtonElement>('[data-action="split"]');
  const changeArchiveButton = morePop.querySelector<HTMLButtonElement>('[data-action="change-archive"]')!;
  const splitWhy = $('[data-split-why]');
  const splitNote = $('[data-split-note]');
  const archivedDialog = $<HTMLDialogElement>('dialog[data-archived]');
  const archiveModal = typeof archivedDialog.showModal === 'function';
  const archivedList = $('[data-archived-list]');
  const archivedEmpty = $('[data-archived-empty]');
  let archiveOpener: HTMLElement | undefined;

  /** The browser's store: the last folder, and the work when the clips come without a folder to write to. */
  let browser: ReviewStore | null = null;
  /** Where the work is kept now: the folder's .analysis/ or the browser. */
  let store: StateStore | null = null;
  let diskCaptures: FolderStore | null = null;
  /** Which store the shown state came from: nothing loaded yet, the browser, or a folder. */
  let place: 'none' | 'browser' | 'folder' = 'none';
  let destinationLoad: Promise<void> | undefined;
  let restoringFolder: Promise<void> | undefined;
  /** The work on the clips open now: tags, the review in progress and the uploaded reviews. */
  let state: FolderState = emptyState();
  /** Captures kept in memory too, in case the store fails. */
  const blobs = new Map<string, Blob>();
  /** Whether the reviewer was already told that the folder could not be written. */
  let saveWarned = false;
  /** Counts paints of the captures, so a slow one can tell that a newer one started. */
  let shotsGen = 0;
  let writes: Promise<unknown> = Promise.resolve();
  let clips: Entry[] = [];
  let current: Entry | null = null;
  let pinned = false;
  let uploading = false;
  /** While a split moves the clips out, nothing may touch the state, the folder or a clip file. */
  let splitting = false;
  /** Work stays with the current store until a destination change, upload or split finishes. */
  const busy = () => uploading || splitting || !!destinationLoad;
  /** The folder the split archives into, remembered in the browser; null until picked. */
  let archiveHandle: FileSystemDirectoryHandle | null = null;
  /** Non-null while an archived review is open (its clips come from the archive, not from a day folder). */
  let archived: { day: string; label: string } | null = null;
  /** The reviews listed in the archived-review dialog, by row index. */
  let archivedReviews: ArchivedReview[] = [];
  /** Thumbnail passes that may still hold a clip file, including a pass from the previous folder load. */
  let thumbPass: Promise<void> = Promise.resolve();
  let lastRate = 1;
  /** What the pending panel shows: everything, one surfer, landscape or extras. */
  let filter: Filter = 'all';
  /** The student filters now on the page (ids and names), so they are rebuilt only when that changes. */
  let filtersKey = '';
  /** The generated avatar of a student without a file; loaded on demand, since it pulls in a library. */
  let avatarOf: ((name: string) => string) | null = null;
  /** The folder the clips came from and, by file name, the subfolder of each: deleting a clip needs both. */
  let folderHandle: FileSystemDirectoryHandle | null = null;
  let dirs = new Map<string, FileSystemDirectoryHandle>();
  /** Counts folder loads, so a slow thumbnail pass can tell that another folder was opened. */
  let loadGen = 0;
  /** The thumbnails' object URLs, let go when another folder opens. */
  let thumbUrls: string[] = [];
  /** The guided tour: while it is open the shortcuts are off and messages wait for it to close. */
  let tour: Tour | null = null;
  let heldMessage: Parameters<typeof say> | null = null;
  /** The speed menu and the volume popover; opening one puts the arrow menu away. */
  const playback = initPlayback(root, video, () => setArrowMenu(false));
  /** Slow motion for the held frame buttons and arrow keys and for the drag across the picture. */
  const reverse = initReverse($<HTMLCanvasElement>('[data-reverse]'), video, () => current?.fps ?? DEFAULT_FPS);
  const motion = initMotion(video, {
    fps: () => current?.fps ?? DEFAULT_FPS,
    reverse,
    onTap: (dir) => step(dir),
    onStart: () => ensureOpened(),
    // The log keeps only where it stopped, like any seek.
    onStop: () => {
      recordRate();
      recordSeek();
    },
  });

  // --- Messages and state ---

  /** What the picture area shows: nothing to play yet, a clip loading, the clip, or one that does not play. */
  type View = 'empty' | 'loading' | 'ready' | 'error';
  function setView(view: View) {
    root.dataset.view = view;
    // Greyed out by CSS; inert keeps the keyboard and screen readers out of them too.
    for (const el of interactive) el.inert = view !== 'ready';
    if (view !== 'ready') setTags(false);
    if (view !== 'ready') setArrowMenu(false);
    if (view !== 'ready') playback.close();
    $('[data-next-clip]').hidden = clips.length < 2;
  }

  /** Messages float over the picture; the quick ones fade after 4 s, the others stay until dismissed. */
  let messageTimer = 0;
  function say(text: string, kind: 'ok' | 'warn' | 'error' = 'ok', sticky = false, retry = false) {
    if (tour?.isOpen()) {
      heldMessage = [text, kind, sticky, retry];
      return;
    }
    clearTimeout(messageTimer);
    message.textContent = text;
    messageBox.className = `notice ${kind === 'ok' ? '' : kind}`;
    messageBox.hidden = !text;
    retryButton.hidden = !retry;
    if (!sticky && text) messageTimer = window.setTimeout(() => (messageBox.hidden = true), 4000);
  }

  /** The time a clip shows in the list, or nothing when it is not in the list. */
  function clipTime(clip: string): string {
    const entry = clips.find((c) => c.file.name === clip);
    return entry?.item.querySelector('[data-clip-time]')?.textContent ?? '';
  }

  function taggedRow(clip: string, tags: ClipTags): HTMLElement {
    const li = document.createElement('li');
    const time = document.createElement('strong');
    time.textContent = clipTime(clip) || clip;
    const who = document.createElement('span');
    who.className = 'tagged-who';
    who.textContent = [surfersOf(tags.surfers).map((w) => w.name).join(', '), ...tags.kinds.map((k) => texts.kindNames[k])]
      .filter(Boolean)
      .join(' · ');
    const marks = document.createElement('span');
    marks.className = 'tagged-marks';
    marks.setAttribute('aria-hidden', 'true');
    marks.append(...dotsOf(tags.surfers), kindIcons(tags.kinds));
    li.append(time, who, marks);
    return li;
  }

  function deleteRow(clip: string, stays: boolean): HTMLElement {
    const li = document.createElement('li');
    li.classList.toggle('stays', stays);
    const label = document.createElement('span');
    label.className = 'del-name';
    const time = document.createElement('strong');
    time.textContent = clipTime(clip);
    label.append(time, ` ${clip}`);
    if (stays) {
      const note = document.createElement('em');
      note.className = 'del-stays';
      note.textContent = ` ${texts.deleteStays}`;
      label.append(note);
    }
    const keep = document.createElement('button');
    keep.type = 'button';
    keep.className = 'btn small';
    keep.textContent = texts.keep;
    keep.dataset.action = 'keep-clip';
    keep.dataset.clip = clip;
    keep.dataset.lock = '';
    li.append(label, keep);
    return li;
  }

  /** The pending panel: filters, captures, tagged clips, clips to delete, uploaded captures and the label of its button. */
  function paintShots() {
    paintFilters();
    const box = outbox(state, clips.map((c) => c.file.name), filter);
    const shown = new Set([...box.captures, ...box.uploaded].map((e) => e.file));
    for (const f of root.querySelectorAll<HTMLElement>('[data-shots] .shot, [data-uploaded-shots] .shot')) {
      f.hidden = !shown.has(f.dataset.file!);
      paintShotTags(f);
    }
    for (const b of root.querySelectorAll<HTMLElement>('[data-filter]')) {
      b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
    }
    $('[data-count-captures]').textContent = String(box.captures.length);
    $('[data-none]').hidden = box.captures.length > 0 || box.tagged.length > 0 || box.uploaded.length > 0;
    $('[data-count-tagged]').textContent = String(box.tagged.length);
    $('[data-tagged]').replaceChildren(...box.tagged.map(({ clip, tags }) => taggedRow(clip, tags)));
    $('[data-uploaded-part]').hidden = !uploadedCaptures(state).length;
    $('[data-count-uploaded]').textContent = String(box.uploaded.length);
    // Deleting needs the folder (Chrome and Edge); clips picked one by one are only marked.
    const deletable = box.deletes.filter((c) => folderHandle && dirs.has(c));
    $('[data-deletes]').hidden = !box.deletes.length;
    $('[data-count-deletes]').textContent = String(box.deletes.length);
    // Some can go and some cannot (other folder, file picker, same name twice): say both, and mark the ones that stay.
    $('[data-delete-warn]').hidden = !deletable.length;
    $('[data-delete-cant]').hidden = deletable.length === box.deletes.length;
    // The note on a row only matters when some of the others do go.
    $('[data-delete-list]').replaceChildren(...box.deletes.map((c) => deleteRow(c, deletable.length > 0 && !deletable.includes(c))));
    const n = deletable.length;
    const label = n === 0 ? texts.upload : n === 1 ? texts.uploadAndDeleteOne : format(texts.uploadAndDelete, { n });
    const upload = root.querySelector('[data-upload-label]');
    if (upload && !uploading) upload.textContent = label;
  }

  /** One filter button per student tagged on a clip. Rebuilt only when the ids or a name change, to keep the focus. */
  function paintFilters() {
    const ids = filterStudents(state);
    // A student no clip has anymore cannot stay as the filter.
    if (filter !== 'all' && filter !== 'landscape' && filter !== 'extras' && !ids.includes(filter)) filter = 'all';
    const box = root.querySelector('[data-student-filters]');
    if (!box) return;
    const key = ids.map((id) => `${id}:${roster.get(id)?.name ?? id}`).join('|') + (avatarOf ? '+' : '');
    if (key === filtersKey) return;
    filtersKey = key;
    box.replaceChildren(
      ...ids.map((id) => {
        const s = roster.get(id);
        const name = s?.name ?? id;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'filter';
        b.dataset.action = 'filter';
        b.dataset.filter = id;
        b.title = name;
        b.setAttribute('aria-label', name);
        b.setAttribute('aria-pressed', 'false');
        if (s) b.style.setProperty('--accent', `var(--c-${s.color})`);
        const img = document.createElement('img');
        img.className = 'avatar';
        img.alt = '';
        img.width = 32;
        img.height = 32;
        if (config.avatarFiles.includes(id)) img.src = `${config.base.replace(/\/$/, '')}/avatars/${id}.svg`;
        else if (avatarOf) img.src = avatarOf(name);
        b.append(img);
        return b;
      }),
    );
  }

  function captureEvents() {
    return draftCaptures(state);
  }

  /** Pending and uploaded captures: both can be opened. */
  function allCaptures() {
    return allCapturesOf(state);
  }

  function paintStatus() {
    const draft = state.draft;
    const pending = pendingCount(state);
    if (outboxToggle) {
      // The panel also holds the uploaded captures, so it stays in reach after an upload.
      outboxToggle.hidden = !pending && !uploadedCaptures(state).length;
      if (!uploading) paintFinish(format(texts.finishCount, { n: pending }), String(pending));
    }
    const finishButton = outboxPanel.querySelector<HTMLButtonElement>('[data-action="finish"]');
    // Not while lock() holds it: a split reloads the folder (and paints this) before it lets go.
    if (finishButton && !busy()) finishButton.disabled = !pending;
    paintSession();
    $('[data-action="discard"]').hidden = !draft;
    for (const c of clips) {
      c.item.classList.toggle('has-capture', allCaptures().some((e) => e.clip === c.file.name));
      paintClipTags(c);
    }
    paintShots();
    paintSplit();
  }

  function paintSession() {
    const draft = state.draft;
    // A recording names its files after the day too, so the day waits until it ends.
    const talk = root.querySelector<HTMLElement>('[data-audio]')?.dataset.state;
    const locked = dayLocked(draft) || talk === 'recording' || talk === 'cut';
    session.lock(locked, busy());
    const why = locked ? texts.sessionLocked : '';
    firstDay.title = why;
    field.title = why;
    field.toggleAttribute('data-locked', locked);
    lockIcon.hidden = !locked;
    lockWhy.textContent = why;
    const destination = reviewAttached ? sessionPop : sessionSetup;
    if (sessionElement.parentElement !== destination) destination.append(sessionElement);
    sessionSetup.hidden = reviewAttached;
    sessionChip.hidden = !reviewAttached;
    if (!reviewAttached) {
      setSessionOpen(false);
      return;
    }

    const incomplete = !!draft && !draft.log.footage?.length;
    const cards = session.read();
    const first = cards[0];
    sessionDay.textContent = `${dayMonth(first.date)} · ${incomplete ? texts.sessionComplete : texts.sessionTime[first.time]}`;
    sessionSpot.hidden = incomplete || !first.spot;
    sessionSpot.textContent = sessionSpot.hidden ? '' : `· ${first.spot}`;
    sessionSpot.title = first.spot ?? '';
    sessionSurfers.hidden = incomplete;
    sessionCount.textContent = String(new Set(cards.flatMap((card) => card.surfers)).size);
  }

  /** What a split would move now: each clip on the day the list shows for it, to its students or the record. */
  function splitItems() {
    return planSplit(
      clips.map((c) => ({ name: c.file.name, day: todayIn(timeZone, c.filmedAt) })),
      state,
      studentFolders(roster.list(), filterStudents(state)),
    );
  }

  /** With Drive, a review with work not uploaded yet waits: the uploaded log describes the clips while they are here. */
  const splitWaits = () => !!deps && pendingCount(state) > 0;

  // A run may have moved every clip before it could archive the review itself.
  function hasSplitWork(items: ReturnType<typeof splitItems>) {
    return items.length > 0 || Object.keys(state.split ?? {}).length > 0 || Object.keys(state.splitPending ?? {}).length > 0;
  }

  /** The archive buttons (only where a folder can be picked) and the note on a clip that was already split. */
  function paintSplit() {
    const can = canPickFolder();
    const archive = archiveActions(can, !!archiveHandle, busy(), archiveModal);
    for (const button of openArchivedButtons) {
      button.hidden = !archive.open;
      button.disabled = archive.disabled;
    }
    changeArchiveButton.hidden = !archive.change;
    changeArchiveButton.disabled = archive.disabled;
    splitButton.hidden = !(can && store instanceof FolderStore && folderHandle && !archived && hasSplitWork(splitItems()));
    const waits = splitWaits();
    const why = waits ? texts.splitWaitUpload : '';
    // While an upload or a split runs, lock() holds every button: nothing is enabled from here.
    splitButton.disabled = waits || busy();
    splitButton.title = why || texts.split;
    splitWhy.textContent = why;
    paintSplitNote();
    paintMore();
  }

  function paintSplitNote() {
    splitNote.hidden = !(current && state.split?.[current.file.name]);
  }

  /** Who surfs in a clip and what it is, next to it in the list. */
  function paintClipTags(entry: Entry) {
    const tags = clipTags(state, entry.file.name);
    entry.item.querySelector('[data-clip-tags]')!.replaceChildren(...dotsOf(tags.surfers));
    entry.item.querySelector('[data-clip-kinds]')!.textContent = kindIcons(tags.kinds.filter((k) => k !== 'delete'));
    entry.item.classList.toggle('to-delete', tags.kinds.includes('delete'));
    const names = surfersOf(tags.surfers).map((w) => w.name).join(', ');
    const words = [
      names ? format(texts.clipTagged, { names }) : '',
      ...tags.kinds.map((k) => (k === 'delete' ? texts.willDelete : texts.kindNames[k])),
    ];
    entry.item.querySelector('[data-clip-who]')!.textContent = words.filter(Boolean).join(' · ');
    const del = entry.item.querySelector<HTMLButtonElement>('[data-clip-delete]')!;
    const marked = tags.kinds.includes('delete');
    del.setAttribute('aria-pressed', String(marked));
    // A toggle keeps its name; the pressed state says it is marked, and the tooltip says what a tap does.
    del.setAttribute('aria-label', format(texts.deleteClip, { name: entry.file.name }));
    del.title = format(marked ? texts.keepClip : texts.deleteClip, { name: entry.file.name });
  }

  /** The text of the upload button: the long form, and the short one a narrow phone shows next to the icon. */
  function paintFinish(long: string, short: string) {
    $('[data-finish-label]').textContent = long;
    $('[data-finish-short]').textContent = short;
    // The long text is hidden on a phone: without this the button would be announced as just a number.
    outboxToggle?.setAttribute('aria-label', long);
  }

  /** Keep review controls still during destination changes, uploads and splits. */
  function lock(on: boolean) {
    root.dataset.uploading = String(uploading || splitting);
    for (const b of locked()) b.disabled = on;
    if (on) {
      setSessionOpen(false);
      setTags(false);
    }
    paintSession();
    tagPicker.setDisabled(on);
    list.inert = on;
  }

  /** Queues a write of the state. If the store fails, everything stays in memory. */
  function persist() {
    const s = store;
    if (!s) return;
    const copy = structuredClone(state);
    writes = writes.then(() => s.saveState(copy)).catch(saveFailed);
  }

  /** A write failed: logged, and in a folder the reviewer is told once, since closing the page would lose the work. */
  function saveFailed(e: unknown) {
    console.error(e);
    if (saveWarned || !(store instanceof FolderStore)) return;
    saveWarned = true;
    say(texts.saveFailed, 'error', true);
  }

  /** The review in progress, started by the first thing done after an upload (or in a new folder). */
  function ensureDraft(): Draft {
    if (!state.draft) {
      const now = new Date();
      const footage = session.read();
      const date = footage[0].date;
      const log = { ...newLog(date, `${date}_${clockIn(timeZone, now)}`, now), footage };
      state = { ...state, draft: { log, sessions: {}, uploaded: [] } };
    }
    return state.draft!;
  }

  function editSession() {
    if (busy()) return;
    if (reviewAttached) {
      if (state.draft) state = { ...state, draft: withFootage(state.draft, session.read()) };
      else ensureDraft();
      persist();
      paintStatus();
    }
    sessionListeners.forEach((listener) => listener());
  }

  function record(event: NewEvent) {
    if (!current || busy()) return;
    const d = ensureDraft();
    d.log = addEvent(d.log, { at: new Date().toISOString(), clip: current.file.name, ...event } as ReviewEvent);
    persist();
    paintStatus();
  }

  // --- Clips ---

  function waveTime(entry: Entry, t: number): string {
    const moment = filmedMoment(entry.filmedAt.toISOString(), t)!;
    return `${entry.filmedAtSource === 'file-date' ? '≈' : ''}${clock(timeZone, moment)}`;
  }

  function paintItem(entry: Entry) {
    const el = entry.item;
    el.querySelector('[data-clip-time]')!.textContent =
      `${entry.filmedAtSource === 'file-date' ? '≈' : ''}${clock(timeZone, entry.filmedAt, false)}`;
    el.querySelector('[data-clip-length]')!.textContent = entry.duration ? length(entry.duration) : '';
    const note = entry.error ? texts.unplayable : entry.filmedAtSource === 'file-date' ? texts.approx : '';
    // The visible name is cut in the middle; screen readers get the whole name and the note as text.
    el.querySelector('[data-clip-name]')!.textContent = middleEllipsis(entry.file.name, NAME_MAX);
    el.querySelector('[data-clip-full]')!.textContent = entry.file.name;
    el.querySelector('[data-clip-note]')!.textContent = note;
    const button = el.querySelector<HTMLButtonElement>('[data-clip-button]')!;
    button.title = note ? `${entry.file.name}\n${note}` : entry.file.name;
    el.classList.toggle('broken', entry.error);
  }

  async function loadFiles(files: File[]) {
    const gen = ++loadGen;
    reverse.load(null);
    for (const c of clips) URL.revokeObjectURL(c.url);
    for (const u of thumbUrls) URL.revokeObjectURL(u);
    thumbUrls = [];
    clips = [];
    current = null;
    root.dataset.hasClips = files.length ? 'true' : 'false';
    paintSplit();
    list.replaceChildren();
    const note = $('[data-empty-note]');
    note.hidden = !!files.length;
    note.textContent = texts.noVideos;
    video.removeAttribute('src');
    video.load();
    setView(files.length ? 'loading' : 'empty');
    if (!files.length) return;

    const read = await Promise.all(
      files.map(async (file) => {
        const info = await readClipInfo(fileReader(file), file.size);
        return {
          file,
          filmedAt: info.filmedAt ?? new Date(file.lastModified),
          filmedAtSource: info.filmedAt ? ('metadata' as const) : ('file-date' as const),
          fps: info.fps,
          keyframes: info.keyframes,
        };
      }),
    );
    clips = sortClips(read).map((clip) => {
      const item = itemTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement;
      const entry: Entry = { ...clip, url: URL.createObjectURL(clip.file), duration: null, error: false, item };
      const button = item.querySelector<HTMLButtonElement>('[data-clip-button]')!;
      button.addEventListener('click', (e) => {
        if (busy()) return;
        void open(entry);
        // A mouse click keeps the focus on the button, and the space bar would press it again instead of playing.
        if (e.detail > 0) button.blur();
      });
      paintItem(entry);
      return entry;
    });
    list.replaceChildren(...clips.map((c) => c.item));
    paintStatus();
    void open(clips[0], false);
    thumbPass = Promise.allSettled([thumbPass, thumbnails(clips, gen)]).then(() => {});
  }

  function showThumb(entry: Entry, image: Blob) {
    const url = URL.createObjectURL(image);
    thumbUrls.push(url);
    entry.item.querySelector<HTMLImageElement>('[data-clip-thumb]')!.src = url;
  }

  // A video that errored may never report paused, so it counts as idle too.
  const idle = () => (video.paused || video.error !== null) && !motion.quiet;
  /** While the video plays or slow motion moves it, thumbnails wait: they would take the decoder from the picture. */
  async function whenIdle(gen: number) {
    while (gen === loadGen && !idle()) await new Promise((r) => setTimeout(r, 250));
  }

  /**
   * Duration, a thumbnail and whether it plays: the ones kept from an earlier visit at once, then the rest one clip
   * at a time with a hidden video, each kept for next time.
   */
  async function thumbnails(entries: Entry[], gen: number) {
    const missing: Entry[] = [];
    for (const entry of entries) {
      const saved = await browser?.thumb(thumbKey(entry.file)).catch(() => undefined);
      if (gen !== loadGen) return; // another folder was opened
      if (!saved) {
        missing.push(entry);
        continue;
      }
      entry.duration = saved.duration;
      showThumb(entry, saved.image);
      paintItem(entry);
    }
    if (!missing.length) return;
    const probe = document.createElement('video');
    probe.muted = true;
    // Only the header up front; the seek reads the frame. loadeddata need not come with this preload.
    probe.preload = 'metadata';
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    for (const entry of missing) {
      if (!idle()) {
        // Do not hold the last clip's file open while waiting: on Windows it could not be deleted.
        probe.removeAttribute('src');
        probe.load();
        await whenIdle(gen);
      }
      if (gen !== loadGen) break; // another folder was opened
      if (!clips.includes(entry)) continue; // deleted after the upload
      try {
        probe.src = entry.url;
        await once(probe, 'loadedmetadata');
        entry.duration = probe.duration;
        if (!probe.videoWidth) throw new Error('no video track the browser can decode');
        probe.currentTime = thumbTime(probe.duration, entry.keyframes, entry.fps ?? DEFAULT_FPS);
        await once(probe, 'seeked');
        const ctx = canvas.getContext('2d')!;
        canvas.height = Math.round((160 * probe.videoHeight) / probe.videoWidth);
        ctx.drawImage(probe, 0, 0, canvas.width, canvas.height);
        const image = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.7));
        if (image && gen === loadGen) {
          showThumb(entry, image);
          void browser?.saveThumb(thumbKey(entry.file), image, probe.duration).catch(() => {});
        }
      } catch {
        entry.error = true;
      }
      paintItem(entry);
    }
    probe.removeAttribute('src');
    probe.load();
  }

  async function open(entry: Entry, log = true) {
    // Folder reloads and post-upload deletion can select the first remaining clip while locked.
    if (log && busy()) return;
    if (current === entry && root.dataset.view === 'ready') return;
    // A hold or drag on the clip being left ends without a seek in the log.
    dropScrub(false);
    motion.stop(false);
    current = entry;
    for (const c of clips) {
      c.item.classList.toggle('active', c === entry);
      const button = c.item.querySelector('button')!;
      if (c === entry) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
    entry.item.scrollIntoView({ block: 'nearest' });
    // On a phone the list is a drawer: picking a clip puts it away.
    if (compact.matches) root.dataset.list = 'closed';
    sketch.clear();
    // A new clip starts on the whole frame.
    zoom.reset();
    // Each clip brings back its tags.
    syncTags();
    // The picture area stays in place; it only shows what is going on.
    setView('loading');
    video.src = entry.url;
    reverse.load(entry.url);
    try {
      await once(video, 'loadedmetadata', 15000);
    } catch {
      if (current !== entry) return;
      entry.error = true;
      paintItem(entry);
      return setView('error');
    }
    if (current !== entry) return;
    entry.duration = video.duration;
    paintItem(entry);
    stage.style.setProperty('--ar', String(video.videoWidth / video.videoHeight || 16 / 9));
    seek.max = String(video.duration);
    setView('ready');
    paintTime();
    if (log) ensureOpened();
  }

  /** N and Shift+N: the clip after or before the open one in the list; nothing at the ends. */
  function goClip(dir: 1 | -1) {
    if (!current || busy()) return;
    const i = adjacentClip(clips.indexOf(current), clips.length, dir);
    if (i !== null) void open(clips[i]);
  }

  /** From a clip that does not play to the next one that might. */
  function nextClip() {
    if (!current || clips.length < 2 || busy()) return;
    const i = clips.indexOf(current);
    const others = clips.map((_, k) => clips[(i + 1 + k) % clips.length]).filter((c) => c !== current);
    void open(others.find((c) => !c.error) ?? others[0]);
  }

  /** Opening a clip by keyboard or on load counts as showing it only when it is played or drawn on. */
  function ensureOpened() {
    if (!current || !video.duration) return;
    const last = [...(state.draft?.log.events ?? [])].reverse().find((e) => e.type === 'open');
    if (last?.clip !== current.file.name) {
      record({
        type: 'open',
        filmedAt: current.filmedAt.toISOString(),
        filmedAtSource: current.filmedAtSource,
        duration: Math.round(video.duration * 100) / 100,
      });
    }
  }

  function step(dir: number) {
    if (!current || !video.duration) return;
    video.pause();
    video.currentTime = stepFrame(video.currentTime, current.fps ?? DEFAULT_FPS, dir, video.duration);
  }

  function jump(seconds: number) {
    if (!video.duration) return;
    video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + seconds));
  }

  function toggle() {
    // While slow motion moves the clip, the space bar waits for it to end.
    if (motion.quiet) return;
    if (!current || !video.duration) return;
    if (video.paused) void video.play();
    else video.pause();
  }

  function paintTime() {
    if (!current) return;
    const t = video.currentTime;
    seek.value = String(t);
    seek.style.setProperty('--played', `${video.duration ? (t / video.duration) * 100 : 0}%`);
    setText(readoutPos, position(t));
    setText(readoutWave, waveTime(current, t));
    // Where it stopped, for a screen reader; not 30 times a second while it plays.
    if (video.paused) seek.setAttribute('aria-valuetext', position(t));
  }

  /** Writing the same text again still costs the page a layout. */
  function setText(el: HTMLElement, text: string) {
    if (el.textContent !== text) el.textContent = text;
  }

  // --- Drawing ---

  const rail = $('.rail');
  const arrowButton = $('[data-action="arrow"]');
  const arrowMenu = $('[data-arrow-menu]');
  /** The arrow the arrow button turns on: the last one picked in its menu (straight at first). */
  let lastArrow: Tool = 'arrow';
  const isArrow = (tool: Tool | null) => tool === 'arrow' || tool === 'freeArrow';

  function setTool(tool: Tool | null) {
    sketch.tool = sketch.tool === tool ? null : tool;
    root.dataset.tool = sketch.tool ?? '';
    for (const b of root.querySelectorAll<HTMLElement>('[data-tool]')) {
      b.setAttribute('aria-pressed', String(b.dataset.tool === sketch.tool));
    }
    setArrowMenu(false);
    paintCursor();
    if (sketch.tool) {
      video.pause();
      ensureOpened();
    }
  }

  /** The page's colours for the cursor: an SVG cursor cannot read CSS variables. */
  function cursorColors() {
    const css = getComputedStyle(root);
    return { ink: css.getPropertyValue('--c-ink').trim(), paper: css.getPropertyValue('--c-paper').trim(), accent: sketch.color };
  }

  /** Over the picture, the pointer shows the tool in use and its colour; without a tool, the CSS cursors. */
  function paintCursor() {
    sketchCanvas.style.cursor = sketch.tool ? cursorFor(sketch.tool, cursorColors()) : '';
  }

  /** Opens the straight / free menu next to the arrow button (to the side of a column rail, above a row). */
  function setArrowMenu(open: boolean) {
    if (arrowMenu.hidden === !open) return;
    arrowMenu.hidden = !open;
    arrowButton.setAttribute('aria-expanded', String(open));
    if (!open) return;
    playback.close();
    const gap = parseFloat(getComputedStyle(root).getPropertyValue('--s-2')) || 8;
    const place = placeMenu(
      arrowButton.getBoundingClientRect(),
      rail.getBoundingClientRect(),
      { width: arrowMenu.offsetWidth, height: arrowMenu.offsetHeight },
      root.getBoundingClientRect(),
      gap,
    );
    arrowMenu.style.left = `${place.left}px`;
    arrowMenu.style.top = `${place.top}px`;
  }

  /** The arrow button shows, names and turns on the arrow picked in the menu. */
  function setArrow(kind: Tool) {
    lastArrow = kind;
    const item = arrowMenu.querySelector<HTMLElement>(`[data-kind="${kind}"]`)!;
    arrowButton.dataset.tool = kind;
    arrowButton.title = item.dataset.label!;
    arrowButton.setAttribute('aria-label', item.dataset.label!);
    arrowButton.querySelector('svg')!.innerHTML = ICONS[kind];
    for (const i of arrowMenu.querySelectorAll<HTMLElement>('[data-kind]')) i.setAttribute('aria-checked', String(i === item));
  }

  /** The colour button shows the colour in use. */
  function setColor(color: string) {
    sketch.color = color;
    for (const b of root.querySelectorAll<HTMLElement>('[data-action="color"]')) {
      const all = JSON.parse(b.dataset.colors!) as { value: string; token: string }[];
      b.dataset.color = color;
      b.style.setProperty('--swatch', all.find((c) => c.value === color)?.token ?? color);
    }
    paintCursor();
  }

  // --- Captures ---

  function kindChips() {
    return [...root.querySelectorAll<HTMLInputElement>('input[data-kind]')];
  }

  /** Name and colour of each tagged surfer, from the roster. */
  function surfersOf(ids: string[]) {
    return ids.map((id) => {
      const s = roster.get(id);
      return { name: s?.name ?? id, accent: s ? `var(--c-${s.color})` : '' };
    });
  }

  /** A dot in each surfer's colour, for the pill, the clip list and the captures. */
  function dotsOf(ids: string[]): HTMLElement[] {
    return surfersOf(ids).map((w) => {
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.setProperty('--accent', w.accent);
      return dot;
    });
  }

  /** The pill says who surfs in this clip and what it is. */
  function paintPill() {
    const ids = tagPicker.value();
    const kinds = kindChips().filter((c) => c.checked).map((c) => c.value as ClipKind);
    // The delete mark is set from the clip list, not the selector; the pill still shows it, so Supr never acts unseen.
    if (current && clipTags(state, current.file.name).kinds.includes('delete')) kinds.push('delete');
    const names = surfersOf(ids).map((w) => w.name).join(', ');
    $('[data-pill-dots]').replaceChildren(...dotsOf(ids));
    $('[data-pill-label]').textContent = [names, kindIcons(kinds)].filter(Boolean).join(' · ') || texts.whoSurfs;
    const words = [names, ...kinds.map((k) => texts.kindNames[k])].filter(Boolean).join(', ');
    tagPill.setAttribute('aria-label', words ? `${texts.tags}: ${words}` : texts.tags);
  }

  /** Shows the current clip's saved tags in the selector and the pill (none when there is no draft). */
  function syncTags() {
    const tags = clipTags(state, current?.file.name ?? '');
    tagPicker.set(tags.surfers);
    for (const c of kindChips()) c.checked = tags.kinds.includes(c.value as ClipKind);
    paintPill();
    paintSplitNote();
  }

  /** The tags picked on a clip are kept with the draft, so going back to it brings them back. */
  function tagClip() {
    paintPill();
    if (!current || busy()) return;
    ensureOpened();
    const surfers = tagPicker.value();
    const kinds = kindChips().filter((c) => c.checked).map((c) => c.value as ClipKind);
    const name = current.file.name;
    // Tags belong to the folder, not to a review: they live outside the draft and count as pending until uploaded.
    state = withTags(state, name, withDelete({ surfers, kinds }, clipTags(state, name).kinds.includes('delete')));
    persist();
    paintStatus();
  }

  /** Takes the delete mark off a clip, from the panel or the clip list. */
  function keepClip(clip: string) {
    if (busy()) return;
    state = withTags(state, clip, withDelete(clipTags(state, clip), false));
    persist();
    paintPill();
    paintStatus();
  }

  /** From the clip list or the Delete key: marks the clip to delete after the upload (asking first), or takes the mark off. */
  async function toggleDelete(entry: Entry) {
    if (busy()) return;
    const name = entry.file.name;
    if (clipTags(state, name).kinds.includes('delete')) return keepClip(name);
    const yes = await ask(confirmDialog, {
      title: format(texts.deleteClipTitle, { name }),
      body: texts.deleteClipBody,
      confirm: texts.deleteClipYes,
    });
    if (!yes || busy()) return;
    state = withTags(state, name, withDelete(clipTags(state, name), true));
    persist();
    paintPill();
    paintStatus();
  }

  function toggleDeleteFrom(target: Element) {
    const entry = clips.find((c) => c.item.contains(target)) ?? current;
    if (entry) void toggleDelete(entry);
  }

  /** The dots of who surfs in the capture's clip: captures follow their clip's tags. */
  function paintShotTags(figure: HTMLElement) {
    const ids = clipTags(state, figure.dataset.clip!).surfers;
    const names = surfersOf(ids).map((w) => w.name).join(', ');
    const label = names ? `${texts.openCapture}: ${names}` : texts.openCapture;
    const view = figure.querySelector<HTMLElement>('.shot-open')!;
    view.title = label;
    view.setAttribute('aria-label', label);
    figure.querySelector('.shot-tags')!.replaceChildren(...dotsOf(ids));
  }

  /** A capture's thumbnail: a pending one with ✕ in the captures, an uploaded one with ✓ in "Ya subidas". */
  function addShot(file: string, id: string, blob: Blob, clip: string, uploaded = false) {
    const figure = document.createElement('figure');
    figure.className = 'shot';
    figure.dataset.file = file;
    figure.dataset.clip = clip;
    const view = document.createElement('button');
    view.type = 'button';
    view.className = 'shot-open';
    view.dataset.action = 'open-capture';
    view.dataset.file = file;
    const img = document.createElement('img');
    img.src = URL.createObjectURL(blob);
    img.alt = id;
    view.append(img);
    const tags = document.createElement('span');
    tags.className = 'shot-tags';
    tags.setAttribute('aria-hidden', 'true');
    if (uploaded) {
      // Already in Drive: it stays, so it has a mark instead of a delete button.
      const done = document.createElement('span');
      done.className = 'shot-done';
      done.textContent = '✓';
      done.title = texts.uploadedMark;
      done.setAttribute('role', 'img');
      done.setAttribute('aria-label', texts.uploadedMark);
      figure.append(view, tags, done);
      uploadedShots.prepend(figure);
    } else {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'shot-remove';
      remove.textContent = '✕';
      remove.title = texts.deleteCapture;
      remove.setAttribute('aria-label', texts.deleteCapture);
      remove.dataset.action = 'delete-capture';
      remove.dataset.file = file;
      remove.dataset.lock = '';
      figure.append(view, tags, remove);
      // Newest first.
      shots.prepend(figure);
    }
    paintShotTags(figure);
    paintShots();
  }

  /** Paints every capture of the state again, pending and uploaded, from memory or the store. */
  async function renderShots() {
    const gen = ++shotsGen;
    for (const img of root.querySelectorAll<HTMLImageElement>('[data-shots] img, [data-uploaded-shots] img')) URL.revokeObjectURL(img.src);
    shots.replaceChildren();
    uploadedShots.replaceChildren();
    for (const [events, uploaded] of [
      [uploadedCaptures(state), true],
      [draftCaptures(state), false],
    ] as const) {
      for (const e of events) {
        const blob = await blobOf(e.file);
        if (gen !== shotsGen) return;
        if (blob) addShot(e.file, e.id, blob, e.clip, uploaded);
      }
    }
    paintShots();
  }

  /** Confirms a capture on the upload button, which is always in view (a toast would cover a short picture). */
  function pulseShots() {
    if (!outboxToggle) return;
    outboxToggle.classList.remove('pulse');
    void outboxToggle.offsetWidth;
    outboxToggle.classList.add('pulse');
  }

  async function saveCapture() {
    const entry = current;
    if (!entry || !video.videoWidth || busy()) return;
    // In slow motion the picture may be the backwards canvas, ahead of the video: capture after the release.
    if (motion.quiet || reverse.showing !== null) return;
    const clip = entry.file.name;
    video.pause();
    ensureOpened();
    const blob = await sketch.capture(video);
    if (busy() || current !== entry) return;
    const d = ensureDraft();
    const n = nextCaptureNumber(d.log);
    const file = captureName(d.log.group, n);
    const id = captureId(d.log.group, n);
    blobs.set(file, blob);
    const s = store;
    if (s) writes = writes.then(() => s.saveCapture(file, blob)).catch(saveFailed);
    // A capture takes its clip's surfers; the upload writes them again in case the clip is tagged later.
    const tagged = clipTags(state, clip).surfers;
    record({
      type: 'capture',
      t: Math.round(video.currentTime * 1000) / 1000,
      id,
      file,
      surfers: tagged,
    });
    addShot(file, id, blob, clip);
    pulseShots();
    const names = surfersOf(tagged).map((w) => w.name).join(', ');
    const text = tagged.length ? format(texts.captureTagged, { n, names }) : format(texts.captureUntagged, { n });
    // A short picture is not covered by a toast: the counter pulses and screen readers hear a hidden message.
    if (landscape.matches) announce.textContent = text;
    else say(text, tagged.length ? 'ok' : 'warn');
    tour?.captureSaved();
  }

  async function deleteCapture(file: string) {
    if (!state.draft || busy()) return;
    const thumb = shots.querySelector<HTMLImageElement>(`[data-file="${CSS.escape(file)}"] img`)?.src;
    const yes = await ask(confirmDialog, {
      title: texts.deleteCaptureTitle,
      body: texts.deleteCaptureBody,
      confirm: texts.deleteCaptureYes,
      thumb,
    });
    const draft = state.draft;
    if (!yes || !draft || busy()) return;
    draft.log = { ...draft.log, events: draft.log.events.filter((e) => !(e.type === 'capture' && e.file === file)) };
    blobs.delete(file);
    persist();
    const s = store;
    if (s) writes = writes.then(() => s.removeCapture(file)).catch(saveFailed);
    shots.querySelector(`[data-file="${CSS.escape(file)}"]`)?.remove();
    paintShots();
    paintStatus();
  }

  /** Goes to the clip and the moment of a capture. */
  async function openCapture(file: string) {
    const event = allCaptures().find((e) => e.file === file);
    const entry = clips.find((c) => c.file.name === event?.clip);
    if (!event || !entry || busy()) return;
    // On a phone the panel covers the picture: going to the moment puts it away.
    if (compact.matches) setOutbox(false);
    video.pause();
    await open(entry);
    if (!busy() && current === entry && root.dataset.view === 'ready') video.currentTime = event.t;
  }

  // --- Upload ---

  async function blobOf(file: string): Promise<Blob | undefined> {
    const disk = diskCaptures;
    return blobs.get(file)
      ?? (await store?.capture(file).catch(() => undefined))
      ?? (await disk?.capture(file).catch(() => undefined));
  }

  /** "Subiendo 2 de 4…" in the toast and inside the upload button. */
  function progress(i: number, n: number) {
    const text = format(texts.uploading, { i, n });
    say(text, 'ok', true);
    paintFinish(text, `${i}/${n}`);
  }

  /** Deletes the clips marked to delete from the folder, once the review is safe in Drive. */
  async function deleteClips(names: string[]) {
    const { removed, failed } = await removeVideos(names.map((name) => ({ name, dir: dirs.get(name)! })));
    for (const name of removed) {
      const entry = clips.find((c) => c.file.name === name);
      dirs.delete(name);
      if (!entry) continue;
      // Release the file first: on Windows a file the player holds open cannot be removed.
      if (current === entry) {
        current = null;
        video.pause();
        video.removeAttribute('src');
        video.load();
        reverse.load(null);
      }
      URL.revokeObjectURL(entry.url);
      entry.item.remove();
      clips = clips.filter((c) => c !== entry);
    }
    if (!current && clips.length) void open(clips[0], false);
    if (!clips.length) {
      root.dataset.hasClips = 'false';
      paintMore();
      setView('empty');
    }
    return { removed, failed };
  }

  async function finish() {
    if (busy()) return;
    if (!pendingCount(state)) return say(texts.nothing, 'warn');
    if (!deps || !folderId) return;
    // Only changed tags and no review yet: the upload is a review with no captures.
    const d = ensureDraft();
    const toDelete = outbox(state, clips.map((c) => c.file.name), 'all').deletes.filter((c) => dirs.has(c));
    // Order matters: requestPermission has to be called first and synchronously, while the tap still counts as a
    // user gesture. The token may open a Google popup and use that gesture up, so it is asked only after.
    const writable = toDelete.length && folderHandle ? askWrite(folderHandle) : Promise.resolve(false);
    account!.token().catch(() => {});
    uploading = true;
    lock(true);
    // The panel would cover the progress bar and the retry toast.
    setOutbox(false);
    video.pause();
    const files = captureEvents().map((e) => e.file);
    const total = files.length + 1;
    try {
      await writes;
      await roster.sync();
      // Each review gets its own folder, named like its files. A retry finds the one it already made.
      const folder = await folderIn(deps, folderId, d.log.group);
      for (const [i, file] of files.entries()) {
        if (d.uploaded.includes(file)) continue;
        progress(i + 1, total);
        const blob = await blobOf(file);
        if (!blob) continue; // lost with the device storage: the log still says it existed
        await send(deps, {
          file: { name: file, mime: 'image/jpeg', size: blob.size, folder },
          blob,
          url: d.sessions[file],
          onSessionCreated: (url) => {
            d.sessions[file] = url;
            persist();
          },
        });
        d.uploaded.push(file);
        persist();
      }
      progress(total, total);
      const name = reviewName(d.log.group);
      // The tags of each clip and the surfers of each capture as they are now.
      const blob = new Blob([toJson(finalLog(state))], { type: 'application/json' });
      await send(deps, {
        file: { name, mime: 'application/json', size: blob.size, folder },
        blob,
        url: d.sessions[name],
        onSessionCreated: (url) => {
          d.sessions[name] = url;
          persist();
        },
      });
      // Everything stays: the review joins the uploads and its captures get their ✓.
      state = afterUpload(state, new Date().toISOString());
      replaceSession(state, undefined, archived?.day);
      persist();
      await writes;
      $('[data-restored]').hidden = true;
      syncTags();
      setOutbox(false);
      void renderShots();
      // Only now, with everything in Drive, the marked clips leave the folder.
      if (!toDelete.length) {
        say(texts.done, 'ok', true);
      } else if (!(await writable)) {
        say(texts.deleteDenied, 'warn', true);
      } else {
        const { removed, failed } = await deleteClips(toDelete);
        if (removed.length) {
          state = forgetClips(state, removed);
          persist();
        }
        if (failed.length) say(format(texts.deleteFailed, { names: failed.join(', ') }), 'warn', true);
        else say(removed.length === 1 ? texts.doneDeletedOne : format(texts.doneDeleted, { n: removed.length }), 'ok', true);
      }
    } catch (e) {
      console.error(e);
      say(
        e instanceof PermissionError ? texts.errorPermission : e instanceof LoginError ? texts.errorLogin : texts.errorUpload,
        'error',
        true,
        // With the retry button: a message held by the tour comes back with it.
        true,
      );
    } finally {
      uploading = false;
      lock(false);
      paintStatus();
    }
  }

  async function discard() {
    const draft = state.draft;
    if (!draft || busy()) return;
    const yes = await ask(confirmDialog, {
      title: texts.discardTitle,
      body: texts.discardBody,
      confirm: texts.discardYes,
      cancel: texts.discardNo,
    });
    if (!yes || busy() || state.draft !== draft) return;
    const files = draftCaptures(state).map((e) => e.file);
    state = afterDiscard(state);
    reviewIdentity = Symbol();
    replaceSession(state, undefined, archived?.day);
    persist();
    const s = store;
    for (const file of files) {
      blobs.delete(file);
      if (s) writes = writes.then(() => s.removeCapture(file)).catch(saveFailed);
    }
    await writes;
    void renderShots();
    $('[data-restored]').hidden = true;
    syncTags();
    setOutbox(false);
    paintStatus();
  }

  // --- Login: the review is only for accounts with access to the configured Drive folder ---

  async function signIn() {
    const error = $('[data-gate-error]');
    error.hidden = true;
    try {
      await account!.token();
      await verifyAccess(deps!, folderId!);
      void roster.sync();
      root.dataset.signedIn = 'true';
      // The recording panel shares the account: it signs in without another tap.
      dispatchEvent(new Event(SIGNED_IN));
    } catch (e) {
      console.error(e);
      error.textContent = e instanceof PermissionError ? texts.errorPermission : texts.errorLogin;
      error.hidden = false;
    }
  }

  // --- Folder ---

  function startReview(): ReviewStart {
    return { setup: reviewAttached ? undefined : { cards: session.read(), identity: reviewIdentity } };
  }

  function replaceSession(next: FolderState, setup?: SetupSession, archiveDay?: string) {
    const defaults = defaultCard(timeZone);
    if (archiveDay) defaults.date = archiveDay;
    const { cards } = formForReview(next, setup?.cards ?? [defaults], { archive: !!archiveDay });
    session.replace(cards);
  }

  /** Shows the review belonging to the store already selected by the caller. */
  async function show(next: FolderState, inFolder: boolean, options: {
    start?: ReviewStart;
    attached?: boolean;
    sameReview?: boolean;
    archiveDay?: string;
  } = {}) {
    // Only a draft carries a session forward: after an upload the next review starts from the start card.
    const record = next.draft?.log;
    const { start, attached = true, sameReview, archiveDay } = options;
    // An empty passive restore leaves the editable setup alone, even if it finished after the coach typed.
    const keepSetup = !start && !reviewAttached && !record && !archiveDay;
    const setup = record ? undefined : start?.setup;
    if (!keepSetup) {
      if (!sameReview) reviewIdentity = setup?.identity ?? Symbol();
      replaceSession(next, setup, archiveDay);
    }
    state = next;
    reviewAttached = attached || !!record;
    if (start && !record) {
      ensureDraft();
      persist();
    }
    blobs.clear();
    const draft = state.draft;
    $('[data-restored]').hidden = !draft?.log.events.length;
    $('[data-restored-text]').textContent = draft
      ? format(inFolder ? texts.restoredFolder : texts.restored, { date: dayMonth(firstDay.value), n: draftCaptures(state).length })
      : '';
    syncTags();
    paintStatus();
    await renderShots();
  }

  /** Serialize destination changes, including file and drop loads, before any new work can use the store. */
  function changeDestination(load: () => Promise<void>) {
    if (busy()) return;
    destinationLoad = Promise.resolve().then(load).catch((error) => {
      if ((error as DOMException).name !== 'AbortError') console.error(error);
    }).finally(() => {
      destinationLoad = undefined;
      lock(false);
      paintStatus();
    });
    lock(true);
    return destinationLoad;
  }

  /** Files picked individually share the browser review, apart from any directory. */
  async function useBrowser(start?: ReviewStart) {
    await browserReady;
    await writes;
    if (start && place === 'browser' && reviewAttached) {
      // Reselecting files keeps the open review and its audio identity.
      if (!state.draft && !state.uploads.length) {
        ensureDraft();
        persist();
      }
      return;
    }
    const next = place === 'browser' ? state : (await browser?.state().catch(() => undefined)) ?? emptyState();
    if (!start) {
      while (destinationLoad) await destinationLoad;
      if (place !== 'none') return;
    }
    place = 'browser';
    store = browser;
    diskCaptures = null;
    saveWarned = false;
    await show(next, false, { start, attached: !!start });
  }

  async function folderFallback(handle: FileSystemDirectoryHandle, create = true) {
    await browserReady;
    const scoped = create ? browser?.forFolder(handle) : browser?.forFolder(handle, false);
    return (await scoped?.catch((error) => console.error(error))) ?? null;
  }

  /** Use the directory's own state or its browser fallback. Never overwrite an unreadable review.json. */
  async function useFolder(handle: FileSystemDirectoryHandle, foundClips: boolean) {
    await writes;
    const folder = new FolderStore(handle);
    let next: FolderState | undefined;
    try {
      next = await folder.state();
    } catch (error) {
      console.error(error);
      say(texts.saveFailed, 'error', true);
      const fallback = await folderFallback(handle);
      return { target: fallback, next: await fallback?.state().catch(() => undefined) };
    }
    const writable = await folder.writable();
    const fallback = await folderFallback(handle, !writable);
    const saved = await fallback?.state().catch(() => undefined);
    // A review already stored by this browser stays available if the directory becomes writable.
    if (writable && !saved) {
      next ??= foundClips ? await adopt(folder) : undefined;
      return { target: folder, next };
    }
    if (!writable) say(texts.folderReadOnly, 'warn');
    return { target: fallback, next: saved ?? next, disk: folder };
  }

  /**
   * Moves the old single draft (from before the folder kept its work) into a folder that has none: each image,
   * then the state, then the browser forgets it. Other browser work stays put: it may belong to other clips.
   */
  async function adopt(folder: FolderStore): Promise<FolderState | undefined> {
    const old = browser && (await browser.legacy().catch(() => undefined));
    if (!browser || !old || !hasWork(old)) return undefined;
    const files = draftCaptures(old).map((e) => e.file);
    try {
      for (const file of files) {
        const blob = await browser.capture(file);
        if (blob) await folder.saveCapture(file, blob);
      }
      await folder.saveState(old);
    } catch (e) {
      console.error(e);
      say(texts.saveFailed, 'error', true);
      return undefined;
    }
    // The folder has it now; if the browser cannot forget it, it is only offered again.
    await browser.forgetLegacy(files).catch((e) => console.error(e));
    return old;
  }

  async function loadFolder(handle: FileSystemDirectoryHandle, start?: ReviewStart, reloadAfterSplit = false) {
    const found = await videosIn(handle);
    await browserReady;
    const { target, next, disk } = await useFolder(handle, found.length > 0);
    const sameFolder = handle === folderHandle ||
      (!!folderHandle && await handle.isSameEntry?.(folderHandle).catch(() => false));
    const keepMemory = sameFolder && reviewAttached && !target && !store;
    const saved = keepMemory || (next && (next.draft || hasWork(next) || resumingSplit(next) || Object.keys(next.splitPending ?? {}).length));
    if (start && !found.length && !saved) {
      const note = $('[data-empty-note]');
      note.textContent = texts.noVideos;
      note.hidden = false;
      if (root.dataset.view !== 'empty') say(texts.noVideos, 'warn');
      return;
    }
    const group = state.draft?.log.group ?? state.uploads.at(-1)?.group;
    const nextGroup = next?.draft?.log.group ?? next?.uploads.at(-1)?.group;
    const sameReview = !!group && group === nextGroup && (reloadAfterSplit || sameFolder);
    folderHandle = handle;
    archived = null;
    // Names that repeat across subfolders are left out (they cannot be deleted safely, see uniqueDirs).
    dirs = uniqueDirs(found);
    place = 'folder';
    store = target;
    diskCaptures = disk ?? null;
    saveWarned = false;
    if (!keepMemory) {
      await show(next ?? emptyState(), true, {
        start: found.length ? start : undefined,
        attached: found.length > 0 || !!saved,
        sameReview,
      });
    }
    await loadFiles(found.map((v) => v.file));
    if (start) {
      for (const button of reopenButtons) button.hidden = true;
      paintMore();
      await browser?.saveFolder(handle).catch(() => {});
    }
  }

  async function chooseFolder() {
    if (busy()) return;
    const start = startReview();
    try {
      // The native picker must be invoked inside the original click.
      const picked = pickFolder();
      await changeDestination(async () => loadFolder(await picked, start));
    } catch (error) {
      if ((error as DOMException).name !== 'AbortError') console.error(error);
    }
  }

  function reopen() {
    const start = startReview();
    return changeDestination(async () => {
      const handle = await browser?.folder();
      if (handle && (await canRead(handle, true))) await loadFolder(handle, start);
    });
  }

  async function loadPickedFiles(files: File[], start: ReviewStart) {
    if (!files.length) return;
    // A file chooser opened before startup finished still gets to select the destination.
    if (restoringFolder) await restoringFolder;
    await changeDestination(async () => {
      folderHandle = null;
      dirs = new Map();
      archived = null;
      await useBrowser(start);
      await loadFiles(files);
      await browser?.rememberFilePick().catch(() => {});
    });
  }

  /** On load: the remembered folder if readable without asking, otherwise the browser's work. */
  async function restore(s: ReviewStore) {
    const [handle, lastPickWasFiles] = await Promise.all([
      canPickFolder() ? s.folder() : undefined,
      s.lastPickWasFiles(),
    ]);
    const readable = handle && !lastPickWasFiles && (await canRead(handle, false));
    while (destinationLoad) await destinationLoad;
    if (place !== 'none') return;
    if (readable) {
      restoringFolder = changeDestination(() => loadFolder(handle));
      try {
        await restoringFolder;
      } finally {
        restoringFolder = undefined;
      }
      return;
    }
    await useBrowser();
    if (!handle || busy() || folderHandle || archived) return;
    for (const button of reopenButtons) {
      button.textContent = format(texts.reopen, { name: handle.name });
      button.hidden = false;
    }
    paintMore();
  }

  // --- Split and archive ---

  /** Remembers the archive folder, here and in the browser, and shows the buttons that need it. */
  function keepArchive(handle: FileSystemDirectoryHandle) {
    archiveHandle = handle;
    void browser?.saveArchive(handle).catch(() => {});
    paintSplit();
  }

  /** Lets go of every clip file: Windows cannot move a file the page holds open. */
  async function letGo() {
    dropScrub(false);
    motion.stop(false);
    video.pause();
    video.removeAttribute('src');
    video.load();
    reverse.load(null);
    ++loadGen; // stops the thumbnail pass
    for (const c of clips) URL.revokeObjectURL(c.url);
    // Its hidden video may still hold a clip for one more step.
    await thumbPass;
  }

  /**
   * Moves the tagged clips into the archive (a folder per student, the record for the rest), then the review.
   * The prompts come first, while the tap still counts: the archive picker or its permission, then the question.
   */
  async function split() {
    const day = folderHandle;
    const dayStore = store;
    if (busy() || !day || !(dayStore instanceof FolderStore) || archived) return;
    if (splitWaits()) return say(texts.splitWaitUpload, 'warn');
    const resuming = resumingSplit(state);
    let handle: FileSystemDirectoryHandle | null;
    try {
      handle = await splitDestination(state, archiveHandle, async (id) => browser?.splitArchive(id).catch(() => undefined));
      if (handle && !resuming && !(await canRead(handle, true))) return say(texts.splitDenied, 'warn');
      if (!handle) {
        if (resuming && !(await ask(confirmDialog, { title: texts.splitTitle, body: texts.splitOriginal, confirm: texts.splitPickOriginal }))) return;
        handle = await pickArchive();
        if (!(await matchesSplitArchive(state, handle))) return say(texts.splitOriginal, 'warn', true);
      }
      // A refused folder just picked is neither kept nor saved; a remembered one waits for «change folder».
      if (!(await apart(day, handle))) return say(texts.splitNested, 'warn', true);
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') console.error(e);
      return;
    }
    if (busy() || folderHandle !== day || store !== dayStore) return;
    const archive = handle;
    if (!resuming && !archiveHandle) keepArchive(archive);
    const planned = splitItems();
    if (!hasSplitWork(planned)) return;
    const sum = summarize(planned);
    const count = (n: number) => (n === 1 ? texts.splitClipsOne : format(texts.splitClips, { n }));
    const yes = await ask(confirmDialog, {
      title: texts.splitTitle,
      body: !planned.length ? format(texts.splitResumeBody, { archive: archive.name })
        // Only extras or landscape: no student folders to count.
        : !sum.clips ? format(texts.splitRecordBody, { clips: count(sum.record), archive: archive.name })
        : format(texts.splitBody, {
          clips: count(sum.clips),
          students: sum.students === 1 ? texts.splitStudentsOne : format(texts.splitStudents, { n: sum.students }),
          record: sum.record ? format(texts.splitRecord, { n: sum.record }) : '',
          archive: archive.name,
        }),
      confirm: texts.splitYes,
    });
    if (!yes || busy() || folderHandle !== day || store !== dayStore) return;
    if (splitWaits()) return say(texts.splitWaitUpload, 'warn');
    // A capture can finish saving while the confirmation is open.
    const items = splitItems();
    if (!hasSplitWork(items)) return;
    splitting = true;
    lock(true);
    // The panel would cover the progress toast.
    setOutbox(false);
    try {
      await letGo();
      await writes;
      // Commit the destination before any copy or move, even when no clip has finished yet.
      try {
        const pinned = await pinSplitArchive(state, archive, (next) => dayStore.saveState(next));
        state = pinned;
        await browser?.saveSplitArchive(pinned.splitArchive, archive).catch(() => {});
      } catch (e) {
        console.error(e);
        await loadFolder(day, undefined, true);
        return say(texts.saveFailed, 'error', true);
      }
      const result = await runSplit({
        day,
        dirs,
        archive,
        items,
        state,
        reviewDay: reviewDay(state, firstDay.value),
        // Straight to the folder, not through persist(), which swallows a failed write: the run has to see it.
        save: async (next) => {
          state = next;
          await writes;
          await dayStore.saveState(next);
        },
        onProgress: (i, n) => say(format(texts.splitProgress, { i, n }), 'ok', true),
      });
      // Moved clips leave the list; with .analysis/ archived, what is left starts a fresh review.
      await loadFolder(day, undefined, true);
      splitMessage(result, archive);
    } catch (e) {
      console.error(e);
      say(texts.splitArchiveFailed, 'error', true);
      await loadFolder(day, undefined, true).catch((err) => console.error(err));
    } finally {
      splitting = false;
      lock(false);
      paintStatus();
    }
  }

  /** Where it all went, what stayed and why. Each say() replaces the one before: the last one is what stays. */
  function splitMessage(result: SplitResult, archive: FileSystemDirectoryHandle) {
    if (result.analysis) say(format(texts.splitDone, { archive: archive.name, path: result.analysis }), 'ok', true);
    const others = result.failed.filter((c) => !result.repeated.includes(c));
    // Both kinds of failure in one message, so neither hides the other.
    const failures = [
      result.repeated.length ? format(texts.splitRepeated, { names: result.repeated.join(', ') }) : '',
      others.length ? format(texts.splitFailed, { names: others.join(', ') }) : '',
    ].filter(Boolean);
    if (failures.length) say(failures.join(' '), 'warn', true);
    // Not archived, or archived but not cleaned up: running it again finishes (it reuses the same analisis folder).
    if (result.analysisError) say(texts.splitArchiveFailed, 'error', true);
  }

  /** Another archive folder. From the archived-review dialog, the list then shows that folder's reviews. */
  async function changeArchive(inDialog: boolean) {
    if (busy()) return;
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await pickArchive();
      if (folderHandle && !(await apart(folderHandle, handle))) {
        // The dialog would cover the message.
        if (inDialog) archivedDialog.close();
        return say(texts.splitNested, 'warn', true);
      }
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') console.error(e);
      return;
    }
    keepArchive(handle);
    if (inDialog) await fillArchived();
  }

  /** «Abrir una revisión»: the archive folder (picked the first time, else its permission asked), then its reviews. */
  async function openArchived(opener: HTMLElement) {
    if (busy() || !archiveModal) return;
    try {
      if (!archiveHandle) keepArchive(await pickArchive());
      else if (!(await canRead(archiveHandle, true))) return say(texts.splitDenied, 'warn');
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') console.error(e);
      return;
    }
    if ((await fillArchived()) && !busy() && !archivedDialog.open) {
      archiveOpener = opener;
      archivedDialog.showModal();
    }
  }

  /** The dialog's rows, newest first; false (and the dialog closed) when the folder cannot be read. */
  async function fillArchived(): Promise<boolean> {
    const archive = archiveHandle;
    if (!archive) return false;
    try {
      archivedReviews = await listArchived(archive);
    } catch (e) {
      console.error(e);
      archivedReviews = [];
      archivedDialog.close();
      say(texts.splitDenied, 'warn');
      return false;
    }
    archivedList.replaceChildren(...archivedReviews.map((r, i) => archivedRow(r, i)));
    archivedEmpty.hidden = archivedReviews.length > 0;
    return true;
  }

  function archivedRow(review: ArchivedReview, index: number): HTMLElement {
    const part = (className: string, text: string) => {
      const span = document.createElement('span');
      span.className = className;
      span.textContent = text;
      return span;
    };
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'archived-item';
    button.dataset.archivedItem = '';
    button.dataset.index = String(index);
    button.append(
      part('archived-day', dayMonth(review.day)),
      part('archived-clips', review.clips === 1 ? texts.archivedClipsOne : format(texts.archivedClips, { n: review.clips })),
      part('archived-names', review.students.map((id) => roster.get(id)?.name ?? id).join(', ')),
    );
    const li = document.createElement('li');
    li.append(button);
    return li;
  }

  /** Opens an archived review: its work stays in its analisis folder, its clips come from wherever the split put them. */
  function openArchivedReview(review: ArchivedReview) {
    archivedDialog.close();
    const archive = archiveHandle;
    // A folder still loading would take over halfway (its state shown with this review's store, or the reverse).
    if (!archive) return;
    return changeDestination(async () => {
      let found: File[];
      let missing: number;
      try {
        ({ found, missing } = await findClips(archive, review.state));
      } catch (e) {
        console.error(e);
        return say(texts.splitDenied, 'warn');
      }
      await writes;
      const folder = new FolderStore(review.dir, []);
      // Media that refuses writes: the work goes to the browser, as for a day folder (said with the rest, below).
      const readOnly = !(await folder.writable());
      const fallback = await folderFallback(review.dir, readOnly);
      const saved = await fallback?.state().catch(() => undefined);
      const inBrowser = readOnly || !!saved;
      folderHandle = null;
      dirs = new Map();
      archived = { day: review.day, label: `${review.day}/${review.folder}` };
      place = 'folder';
      store = inBrowser ? fallback : folder;
      diskCaptures = inBrowser ? folder : null;
      saveWarned = false;
      await show(structuredClone(saved ?? review.state), true, { archiveDay: review.day });
      await loadFiles(found);
      const text = [
        format(texts.archivedOpened, { date: dayMonth(review.day), archive: archive.name }),
        missing === 0 ? '' : missing === 1 ? texts.archivedMissingOne : format(texts.archivedMissing, { n: missing }),
        readOnly ? texts.folderReadOnly : '',
        // Read-only media and no browser storage either: nothing done here can be kept.
        store ? '' : texts.saveFailed,
      ];
      say(text.filter(Boolean).join(' '), !store ? 'error' : readOnly ? 'warn' : 'ok', true);
    });
  }

  // --- Immersive: only the picture, the tools and the controls ---

  /** Hides the site header, the top bar and the clip list. Real fullscreen too, where the browser has it (not iPhone). */
  function setImmersive(on: boolean) {
    root.toggleAttribute('data-immersive', on);
    if (on) setOutbox(false); // the panel is hidden in immersive and out of reach
    document.body.toggleAttribute('data-immersive', on);
    root.querySelector('[data-action="fullscreen"]')!.setAttribute('aria-pressed', String(on));
    const page = document.documentElement;
    if (on && !document.fullscreenElement && page.requestFullscreen) void page.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }
  // The browser's own way out of fullscreen (Esc) leaves immersive too.
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && root.hasAttribute('data-immersive')) setImmersive(false);
  });

  // --- Events ---

  video.addEventListener('play', () => {
    // Slow motion plays, pauses and changes the rate for itself: that is not the reviewer playing.
    if (motion.quiet) return;
    ensureOpened();
    if (!pinned) sketch.clear();
    if (sketch.tool) setTool(null);
    record({ type: 'play', t: Math.round(video.currentTime * 1000) / 1000, rate: video.playbackRate });
    root.dataset.playing = 'true';
  });
  video.addEventListener('pause', () => {
    // Slow motion plays, pauses and changes the rate for itself: that is not the reviewer playing.
    if (motion.quiet) return;
    root.dataset.playing = 'false';
    if (!video.ended) record({ type: 'pause', t: Math.round(video.currentTime * 1000) / 1000 });
  });
  video.addEventListener('ended', () => {
    root.dataset.playing = 'false';
    paintTime();
  });
  video.addEventListener('seeked', () => {
    paintTime();
    // Slow motion goes through many frames; it records where it stopped when it ends.
    if (motion.quiet) return;
    recordSeek();
  });
  video.addEventListener('ratechange', () => {
    // The menu shows the speed picked (the default), not slow motion's own rate; even one picked mid-hold.
    for (const b of root.querySelectorAll<HTMLElement>('[data-rate]')) {
      b.setAttribute('aria-checked', String(Number(b.dataset.rate) === video.defaultPlaybackRate));
    }
    $('[data-rate-label]').textContent = `${video.defaultPlaybackRate}×`;
    // Slow motion plays, pauses and changes the rate for itself: that is not the reviewer playing. Its stop logs a pick.
    if (motion.quiet) return;
    recordRate();
  });
  function recordRate() {
    // Loading a clip resets the rate to the default, and setting the default fires it too: only real changes count.
    if (video.readyState === 0 || video.playbackRate === lastRate) return;
    lastRate = video.playbackRate;
    record({ type: 'rate', t: Math.round(video.currentTime * 1000) / 1000, rate: video.playbackRate });
  }
  video.addEventListener('timeupdate', paintTime);
  // Smooth readout while playing (timeupdate alone ticks about 4 times a second), but not on every frame:
  // each paint costs the page a layout, and every other frame at 60 Hz looks just as smooth.
  let lastPaint = 0;
  const tick = (now: number) => {
    if (!video.paused && now - lastPaint >= READOUT_MS) {
      lastPaint = now;
      paintTime();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  function recordSeek() {
    if (state.draft?.log.events.some((e) => e.clip === current?.file.name)) {
      record({ type: 'seek', t: Math.round(video.currentTime * 1000) / 1000 });
    }
  }

  seek.addEventListener('input', () => {
    video.pause();
    video.currentTime = Number(seek.value);
  });

  /** The tap that puts away a popover or the drawer must not also play the clip (and wipe the drawing). */
  let swallowTap = false;
  let swallowTimer = 0;
  function swallowNextTap() {
    swallowTap = true;
    clearTimeout(swallowTimer);
    swallowTimer = window.setTimeout(() => (swallowTap = false), 500);
  }

  // Paused and without a tool, dragging across the picture goes through the clip frame by frame:
  // to the right forward, to the left back. Declared here because a drag must not also count as a tap.
  const scrub = { id: null as number | null, x: 0, from: 0, moved: false };

  // Without a tool, a click on the picture plays or pauses.
  stage.addEventListener('click', (e) => {
    if (swallowTap) {
      swallowTap = false;
      return;
    }
    // The end of a drag through the clip, or of moving the zoomed picture, is not a tap.
    if (scrub.moved || zoom.panned) return;
    if (!sketch.tool && (e.target as Element).matches('[data-sketch], video')) toggle();
  });

  stage.addEventListener('pointerdown', (e) => {
    scrub.moved = false;
    if (sketch.tool || zoom.zoomed || !current || !video.duration || !video.paused || !e.isPrimary || e.button !== 0) return;
    if (!(e.target as Element).matches('[data-sketch], video')) return;
    Object.assign(scrub, { id: e.pointerId, x: e.clientX, from: video.currentTime, moved: false });
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== scrub.id || !current) return;
    const frames = scrubFrames(e.clientX - scrub.x);
    if (!scrub.moved) {
      if (frames === 0) return;
      scrub.moved = true;
      stage.setPointerCapture(e.pointerId);
      root.dataset.scrubbing = 'true';
    }
    motion.follow(stepFrame(scrub.from, current.fps ?? DEFAULT_FPS, frames, video.duration));
  });
  function endScrub(e: PointerEvent) {
    if (e.pointerId === scrub.id) dropScrub();
  }
  /** Ends the drag across the picture; with report false (another clip opens) it is not logged. */
  function dropScrub(report = true) {
    if (scrub.id === null) return;
    scrub.id = null;
    if (!scrub.moved) return;
    delete root.dataset.scrubbing;
    motion.stop(report);
  }
  stage.addEventListener('pointerup', endScrub);
  stage.addEventListener('pointercancel', endScrub);
  stage.addEventListener('lostpointercapture', endScrub);

  // |◀ and ▶|: a tap is one frame, holding plays slow motion until they are let go.
  for (const b of root.querySelectorAll<HTMLElement>('[data-action="prev-frame"], [data-action="next-frame"]')) {
    const dir = b.dataset.action === 'next-frame' ? 1 : -1;
    b.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      b.setPointerCapture(e.pointerId);
      motion.press(dir, 'pointer');
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, () => motion.release('pointer'));
    // A long press on a phone must not open the system menu.
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Zoom: the rail button, + - 0, the wheel, two fingers and dragging the zoomed picture (zoom-page.ts).
  // After the scrub's listeners, so a second finger's pointerdown reaches the scrub first and the zoom stops it.
  const zoom = initZoom(root, sketch, {
    ready: () => root.dataset.view === 'ready',
    drawing: () => sketch.tool !== null,
    twoFingers: () => {
      sketch.cancel();
      if (scrub.id === null) return;
      // The scrub's own pointerdown already reset scrub.moved for this second finger; the flag on the root still says.
      const moved = root.dataset.scrubbing === 'true';
      scrub.id = null;
      scrub.moved = true;
      delete root.dataset.scrubbing;
      if (moved) motion.stop();
    },
  });

  const recordPop = $('[data-record-pop]');
  const recordToggles = root.querySelectorAll<HTMLElement>('[data-action="toggle-record"]');
  let recordOpener: HTMLElement | undefined;
  const listToggle = $('[data-action="toggle-list"]');

  function setRecord(open: boolean) {
    root.dataset.record = open ? 'open' : 'closed';
    for (const toggle of recordToggles) toggle.setAttribute('aria-expanded', String(open));
  }

  function setSessionOpen(open: boolean) {
    sessionPop.hidden = !open;
    sessionChip.setAttribute('aria-expanded', String(open));
  }

  function setMoreOpen(open: boolean) {
    morePop.hidden = !open;
    moreToggle.setAttribute('aria-expanded', String(open));
  }

  /** Closes Más. A keyboard user gets the focus back on it; after a mouse click nothing keeps it, so Space plays. */
  function closeMoreAndFocus(byPointer = false) {
    setMoreOpen(false);
    if (byPointer) (document.activeElement as HTMLElement | null)?.blur();
    else moreToggle.focus();
  }

  /** Whether the shortcuts dialog was opened with the mouse, to decide where the focus goes when it closes. */
  let keysByPointer = false;

  function paintMore() {
    keysButton.hidden = !shortcutsAvailable({
      modal: typeof keysDialog?.showModal === 'function',
      coarse: coarsePointer.matches,
      narrow: narrowBar.matches,
      loaded: root.dataset.hasClips === 'true',
    });
    moreToggle.hidden = !morePop.querySelector('button:not([hidden])');
    if (moreToggle.hidden) setMoreOpen(false);
  }

  /** The toggle says whether the clip list is showing (the CSS decides that, so it is read back). */
  function paintList() {
    listToggle.setAttribute('aria-expanded', String(getComputedStyle(clipsPanel).display !== 'none'));
  }

  /** The clip tags selector, next to its pill. */
  function setTags(open: boolean) {
    if (open) tagPicker.refresh();
    root.dataset.tags = open ? 'open' : 'closed';
    tagPill.setAttribute('aria-expanded', String(open));
  }

  /** The panel with what waits to be uploaded. */
  function setOutbox(open: boolean) {
    root.dataset.outbox = open ? 'open' : 'closed';
    outboxToggle?.setAttribute('aria-expanded', String(open));
    if (open) paintShots();
  }

  function focusFirstIn(container: HTMLElement) {
    const first = [...container.querySelectorAll<HTMLElement>('button, select, input, a[href], [tabindex]:not([tabindex="-1"])')].find(
      (el) => !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0,
    );
    first?.focus();
  }

  const actions: Record<string, (b: HTMLElement, e: MouseEvent) => void> = {
    'pick-folder': () => void chooseFolder(),
    reopen: () => void reopen(),
    // Open or closed by what is on screen (CSS decides the default for the screen size).
    'toggle-list': () => {
      root.dataset.list = getComputedStyle(clipsPanel).display === 'none' ? 'open' : 'closed';
    },
    keys: (_b, e) => {
      keysByPointer = e.detail > 0;
      keysDialog?.showModal?.();
    },
    'toggle-more': (_b, e) => {
      const open = morePop.hasAttribute('hidden');
      if (open) setRecord(false);
      setMoreOpen(open);
      if (e.detail === 0) moreToggle.focus();
    },
    'toggle-session': () => {
      if (busy() || !reviewAttached) return;
      const open = sessionPop.hasAttribute('hidden');
      setSessionOpen(open);
      if (open) sessionPop.focus();
      else sessionChip.focus();
    },
    'toggle-record': (button) => {
      const open = root.dataset.record !== 'open';
      if (open) setMoreOpen(false);
      setRecord(open);
      // The popover is after other buttons in the tab order: the focus goes into it.
      if (open) {
        recordOpener = button;
        focusFirstIn(recordPop);
        if (!recordPop.contains(document.activeElement)) recordPop.focus();
      }
    },
    pick: () => (canPickFolder() ? void chooseFolder() : filesInput.click()),
    'next-clip': () => nextClip(),
    dismiss: (b) => {
      b.closest<HTMLElement>('.notice')!.hidden = true;
    },
    play: () => toggle(),
    'prev-frame': (_b, e) => e.detail === 0 && step(-1),
    'next-frame': (_b, e) => e.detail === 0 && step(1),
    speed: () => playback.toggleSpeed(),
    rate: (b) => playback.pickRate(b),
    volume: () => playback.pressVolume(),
    fullscreen: () => setImmersive(!root.hasAttribute('data-immersive')),
    tool: (b) => setTool(b.dataset.tool as Tool),
    // Off: turns on the last arrow. On: opens the straight / free menu, with the focus on the arrow in use.
    arrow: () => {
      if (!isArrow(sketch.tool)) return setTool(lastArrow);
      const open = arrowMenu.hidden === true;
      setArrowMenu(open);
      if (open) arrowMenu.querySelector<HTMLElement>('[aria-checked="true"]')!.focus();
    },
    'arrow-kind': (b) => {
      const kind = b.dataset.kind as Tool;
      const fromKeyboard = b.matches(':focus-visible');
      setArrow(kind);
      setArrowMenu(false);
      if (sketch.tool !== kind) setTool(kind);
      if (fromKeyboard) arrowButton.focus();
    },
    // One button that steps through the colours (the list is in the markup).
    color: (b) => {
      const all = JSON.parse(b.dataset.colors!) as { value: string; token: string }[];
      const next = all[(all.findIndex((c) => c.value === sketch.color) + 1) % all.length];
      setColor(next.value);
    },
    undo: () => sketch.undo(),
    clear: () => sketch.clear(),
    pin: (b) => {
      pinned = !pinned;
      b.setAttribute('aria-pressed', String(pinned));
    },
    zoom: () => zoom.toggle(),
    'toggle-tags': () => {
      if (busy()) return;
      const open = root.dataset.tags !== 'open';
      setTags(open);
      if (open) {
        // On a touch screen the search box would raise the keyboard over the video.
        if (matchMedia('(pointer: coarse)').matches) focusFirstIn(tagPop.querySelector<HTMLElement>('[data-picker-list]') ?? tagPop);
        else tagPicker.focus();
      } else tagPill.focus();
    },
    'toggle-outbox': () => {
      const open = root.dataset.outbox !== 'open';
      setOutbox(open);
      if (open) focusFirstIn(outboxPanel);
      else outboxToggle?.focus();
    },
    filter: (b) => {
      filter = b.dataset.filter as Filter;
      paintShots();
    },
    'keep-clip': (b) => keepClip(b.dataset.clip!),
    'delete-clip': (b) => {
      const entry = clips.find((c) => c.item.contains(b));
      if (entry) void toggleDelete(entry);
    },
    capture: () => void saveCapture(),
    'open-capture': (b) => void openCapture(b.dataset.file!),
    'delete-capture': (b) => void deleteCapture(b.dataset.file!),
    finish: () => void finish(),
    retry: (b) => {
      b.hidden = true;
      void finish();
    },
    discard: () => void discard(),
    'sign-in': () => void signIn(),
    split: () => void split(),
    'open-archived': (b) => void openArchived(morePop.contains(b) ? moreToggle : b),
    // One in Más and one in the archived-review dialog.
    'change-archive': (b) => void changeArchive(!!b.closest('[data-archived]')),
  };

  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-action]');
    // The audio panel has buttons named like ours (finish, retry) and handles them itself.
    if (!b || !root.contains(b) || b.closest('[data-audio], [data-footage]')) return;
    if (morePop.contains(b)) closeMoreAndFocus(e.detail > 0);
    actions[b.dataset.action!]?.(b, e);
    // A clicked button keeps the focus; the space bar would press it again instead of playing.
    if (e.detail > 0) b.blur();
  });

  for (const c of kindChips()) c.addEventListener('change', tagClip);

  // A rename or a load from Drive shows everywhere the names and colours are used.
  const rosterPending = root.querySelector<HTMLElement>('[data-roster-pending]');
  const paintRoster = () => {
    paintPill();
    for (const c of clips) paintClipTags(c);
    paintShots();
    if (rosterPending) rosterPending.hidden = !roster.isPending();
  };
  roster.onChange(paintRoster);
  paintRoster();
  void import('../roster/avatar')
    .then((m) => {
      avatarOf = m.avatarUrl;
      paintShots();
    })
    .catch((e) => console.warn('Review: could not load the avatars', e));

  // The disabled date's label still takes a tap and says why it is locked.
  field.addEventListener('click', () => {
    if (firstDay.disabled && !busy()) say(texts.sessionLocked, 'warn');
  });

  let fileStart: ReviewStart | undefined;
  filesInput.addEventListener('click', () => { fileStart = startReview(); });
  filesInput.addEventListener('cancel', () => { fileStart = undefined; });
  filesInput.addEventListener('change', () => {
    const files = [...(filesInput.files ?? [])];
    const start = fileStart ?? startReview();
    fileStart = undefined;
    filesInput.value = '';
    void loadPickedFiles(files, start);
  });

  // Drop video files on the picture.
  viewer.addEventListener('dragover', (e) => {
    if (![...(e.dataTransfer?.types ?? [])].includes('Files')) return;
    e.preventDefault();
    viewer.toggleAttribute('data-dragging', true);
  });
  viewer.addEventListener('dragleave', () => viewer.removeAttribute('data-dragging'));
  viewer.addEventListener('drop', (e) => {
    e.preventDefault();
    viewer.removeAttribute('data-dragging');
    const dropped = [...(e.dataTransfer?.files ?? [])].filter((file) => isVideo(file.name));
    void loadPickedFiles(dropped, startReview());
  });

  // A tap that dismisses Más or the recorder must not reach a control or the picture behind it.
  let dismissedOnPointerDown = false;
  document.addEventListener('pointerdown', (e) => {
    const target = e.target as Element;
    const outsideMore = !morePop.hidden && !morePop.contains(target) && !moreToggle.contains(target);
    const outsideRecord = root.dataset.record === 'open' &&
      !target.closest('[data-record-pop], [data-action="toggle-record"]');
    dismissedOnPointerDown = outsideMore || outsideRecord;
    if (!dismissedOnPointerDown) return;
    if (outsideMore) {
      if (morePop.contains(document.activeElement)) closeMoreAndFocus();
      else setMoreOpen(false);
    }
    if (outsideRecord) setRecord(false);
    e.preventDefault();
    e.stopPropagation();
  }, true);
  document.addEventListener('click', (e) => {
    if (!dismissedOnPointerDown || e.detail === 0) return;
    dismissedOnPointerDown = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  // A tap outside puts away the other popovers and, on a phone, the clip drawer.
  document.addEventListener('pointerdown', (e) => {
    const target = e.target as Element;
    if (playback.closeIfOutside(target)) swallowNextTap();
    if (!arrowMenu.hidden && !target.closest('[data-arrow-menu], [data-action="arrow"]')) {
      setArrowMenu(false);
      swallowNextTap();
    }
    if (!sessionPop.hidden && !sessionPop.contains(target) && !sessionChip.contains(target)) {
      setSessionOpen(false);
      swallowNextTap();
    }
    if (root.dataset.tags === 'open' && !target.closest('.tagger')) {
      setTags(false);
      swallowNextTap();
    }
    if (compact.matches && root.dataset.list === 'open' && !target.closest('.clips, [data-action="toggle-list"]')) {
      root.dataset.list = 'closed';
      swallowNextTap();
    }
  });

  // The menu is placed for the layout it opened in.
  window.addEventListener('resize', () => setArrowMenu(false));
  // Tabbing out of the menu puts it away, so it does not float over the picture with the focus elsewhere.
  arrowMenu.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Node | null;
    if (to && !arrowMenu.contains(to) && to !== arrowButton) setArrowMenu(false);
  });
  sessionPop.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Node | null;
    if (to && !sessionPop.contains(to) && to !== sessionChip) setSessionOpen(false);
  });
  function onMoreFocusOut(e: FocusEvent) {
    const to = e.relatedTarget as Node | null;
    if (to && !morePop.contains(to) && !moreToggle.contains(to)) setMoreOpen(false);
  }
  morePop.addEventListener('focusout', onMoreFocusOut);
  moreToggle.addEventListener('focusout', onMoreFocusOut);

  document.addEventListener('keydown', (e) => {
    // The tour's dialog handles its own keys (Esc is Saltar); none of the editor's shortcuts run under it.
    if (tour?.isOpen()) return;
    // The shortcuts dialog handles its own keys (Esc closes it); none of the editor's shortcuts run under it.
    if (keysDialog?.open) return;
    // Likewise the list of archived reviews.
    if (archivedDialog.open) return;
    // A confirmation handles its own keys (Esc is no): Supr does not ask again and Space does not play under it.
    // The recorder panel inside has its own, so any open one counts.
    if (root.querySelector('dialog[data-confirm][open]')) return;
    if (root.dataset.signedIn === 'false') return;
    const target = e.target as HTMLElement;
    if (e.key === 'Escape' && !morePop.hidden) {
      e.preventDefault();
      closeMoreAndFocus();
      return;
    }
    if (morePop.contains(target) && e.key !== '?') return;
    if (e.key === 'Escape' && !sessionPop.hidden) {
      e.preventDefault();
      setSessionOpen(false);
      sessionChip.focus();
      return;
    }
    if (target.closest('[data-footage], [data-session-pop], [data-session-chip]')) return;
    // Escape puts away the arrow menu first and gives the focus back to its button.
    if (e.key === 'Escape' && !arrowMenu.hidden) {
      setArrowMenu(false);
      arrowButton.focus();
      return;
    }
    // In the arrow menu, ↑ and ↓ go between the two arrows, and Enter or Space press the button; no shortcut runs.
    if (target.closest('[data-arrow-menu]')) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = [...arrowMenu.querySelectorAll<HTMLElement>('[data-kind]')];
        const i = items.indexOf(target.closest<HTMLElement>('[data-kind]')!);
        items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
      }
      return;
    }
    // Esc puts away the speed menu or the volume; inside them, their own keys work and no shortcut runs.
    if (playback.key(e)) return;
    if (e.key === 'Escape' && root.dataset.tags === 'open') {
      setTags(false);
      tagPill.focus();
      return;
    }
    if (e.key === 'Escape' && root.dataset.outbox === 'open') {
      setOutbox(false);
      outboxToggle?.focus();
      return;
    }
    if (e.key === 'Escape' && root.hasAttribute('data-immersive')) return setImmersive(false);
    // Escape puts away the recording popover, then the clip drawer, and gives the focus back to their buttons.
    if (e.key === 'Escape' && root.dataset.record === 'open') {
      setRecord(false);
      const opener = recordOpener?.getClientRects().length ? recordOpener : recordToggles[0];
      opener?.focus();
      return;
    }
    if (e.key === 'Escape' && compact.matches && root.dataset.list === 'open' && root.dataset.hasClips === 'true') {
      root.dataset.list = 'closed';
      listToggle.focus();
      return;
    }
    // T closes the selector from its chips; in the student search box T is a letter (Esc closes there).
    if (e.key.toLowerCase() === 't' && !e.altKey && !e.metaKey && !e.ctrlKey && target.closest('[data-tag-pop]') && !target.matches('input[type="search"], input[type="text"]')) {
      e.preventDefault();
      setTags(false);
      tagPill.focus();
      return;
    }
    if (target.closest('input:not([type="range"]), select, textarea, [contenteditable], [data-audio]')) return;
    if (e.altKey || e.metaKey) return;
    if (e.ctrlKey) {
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        sketch.undo();
      }
      return;
    }
    if (e.key === '?') {
      if (!e.repeat && tour?.replay()) e.preventDefault();
      return;
    }
    // On a focused button the space bar presses it (a mouse click already blurs it, so focus here means keyboard).
    if (e.key === ' ' && target.closest('button, label.btn, [role="button"], a')) return;
    // ← → : a tap is one frame, held is slow motion until keyup. Auto-repeat is ignored. Shift jumps 5 s (below).
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.shiftKey) {
      e.preventDefault();
      if (!e.repeat) motion.press(e.key === 'ArrowRight' ? 1 : -1, e.key);
      return;
    }
    const keys: Record<string, () => void> = {
      ' ': toggle,
      ArrowLeft: () => jump(-5),
      ArrowRight: () => jump(5),
      n: () => goClip(1),
      N: () => goClip(e.shiftKey ? -1 : 1),
      l: actions['toggle-list'] as () => void,
      L: actions['toggle-list'] as () => void,
      f: actions.fullscreen as () => void,
      F: actions.fullscreen as () => void,
      s: () => void saveCapture(),
      S: () => void saveCapture(),
      t: () => root.dataset.view === 'ready' && (actions['toggle-tags'] as () => void)(),
      T: () => root.dataset.view === 'ready' && (actions['toggle-tags'] as () => void)(),
      // The row with the focus, or else the open clip. Backspace is the delete key on a Mac keyboard.
      Delete: () => toggleDeleteFrom(target),
      Backspace: () => toggleDeleteFrom(target),
      '+': () => zoom.step(1),
      '=': () => zoom.step(1),
      '-': () => zoom.step(-1),
      '0': () => zoom.reset(),
      ArrowUp: () => playback.stepVolume(1),
      ArrowDown: () => playback.stepVolume(-1),
      m: () => playback.toggleMute(),
      M: () => playback.toggleMute(),
      Escape: () => setTool(null),
    };
    const run = keys[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') motion.release(e.key);
  });
  // Switching windows mid-hold never sends the keyup.
  window.addEventListener('blur', () => {
    motion.release();
    dropScrub();
  });

  sketch.onChange = (count) => {
    if (count) ensureOpened();
  };

  // While audio is recorded in the panel, its summary says so, even when folded.
  const uploader = root.querySelector<HTMLElement>('[data-audio]');
  if (uploader) {
    initAudio(uploader, {
      reviewIdentity: () => reviewIdentity,
      read: session.read,
      onChange(listener) {
        sessionListeners.add(listener);
        return () => sessionListeners.delete(listener);
      },
    });
    const paintRecording = () => {
      root.dataset.recording = String(uploader.dataset.state === 'recording');
      paintSession();
    };
    new MutationObserver(paintRecording).observe(uploader, { attributes: true, attributeFilter: ['data-state'] });
  }

  addEventListener('beforeunload', (e) => {
    // Leaving stops an upload or a split halfway.
    if (uploading || splitting) e.preventDefault();
  });

  new MutationObserver(paintList).observe(root, { attributes: true, attributeFilter: ['data-list', 'data-has-clips'] });
  compact.addEventListener('change', paintList);
  matchMedia('(min-width: 761px) and (min-height: 501px)').addEventListener('change', paintList);

  if (keysDialog) {
    keysDialog.querySelector('[data-keys-close]')!.addEventListener('click', () => keysDialog.close());
    // A click on the dimmed screen around the card lands on the dialog itself: it closes too.
    keysDialog.addEventListener('click', (e) => {
      if (e.target === keysDialog) keysDialog.close();
    });
    keysDialog.addEventListener('close', () => {
      if (keysByPointer) (document.activeElement as HTMLElement | null)?.blur();
      else moreToggle.focus();
    });
  }

  archivedList.addEventListener('click', (e) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-archived-item]');
    const review = row && archivedReviews[Number(row.dataset.index)];
    if (review) void openArchivedReview(review);
  });
  archivedDialog.querySelector('[data-archived-close]')!.addEventListener('click', () => archivedDialog.close());
  // A click on the dimmed screen around the card lands on the dialog itself: it closes too.
  archivedDialog.addEventListener('click', (e) => {
    if (e.target === archivedDialog) archivedDialog.close();
  });
  archivedDialog.addEventListener('close', () => {
    const to = archiveOpener?.getClientRects().length && !archiveOpener.matches(':disabled') ? archiveOpener : moreToggle;
    to.focus();
  });

  // --- Startup ---

  if (!canPickFolder()) {
    $('[data-action="pick-folder"]').hidden = true;
    $('[data-pick-files]').hidden = false;
    for (const button of root.querySelectorAll<HTMLElement>('[data-label-files]')) {
      button.querySelector('[data-pick-label]')!.textContent = button.dataset.labelFiles!;
    }
  }
  setView('empty');
  setTags(false);
  setOutbox(false);
  paintSplit();
  paintList();
  initListWidth(root, $('[data-list-handle]'));
  setColor(sketch.color);
  tour = initTour(root, {
    compact,
    landscape,
    replayTrigger: moreToggle,
    say: (text) => say(text),
    putAway: () => {
      if (!morePop.hidden) closeMoreAndFocus();
      setRecord(false);
      setSessionOpen(false);
      setArrowMenu(false);
      setTags(false);
      setOutbox(false);
      if (compact.matches) root.dataset.list = 'closed';
    },
    closed: () => {
      const held = heldMessage;
      heldMessage = null;
      if (held) say(...held);
      return !!held;
    },
  });
  coarsePointer.addEventListener('change', paintMore);
  narrowBar.addEventListener('change', paintMore);
  paintMore();
  if (account) loadGoogle().catch(() => {});
  const browserReady = openReviewStore().then((s) => {
    browser = s;
    return s;
  }).catch((error) => {
    console.error(error);
    return null;
  });
  void browserReady.then(async (s) => {
    if (!s) return;
    const previousArchive = await s.archive().catch(() => undefined);
    archiveHandle ??= previousArchive ?? null;
    paintSplit();
    await restore(s);
  }).catch((error) => console.error(error));
}
