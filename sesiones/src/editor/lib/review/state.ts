/**
 * What a folder of clips remembers about its review work: the tags of each clip, the review in progress and the
 * reviews already in Drive. Kept in the folder (folder-store.ts) or, without one, in this browser (store.ts).
 * Pure: every change returns a new state.
 */
import type { Footage } from '../footage';
import { reviewName, type ClipTags, type ReviewEvent, type ReviewLog } from './log';

export type CaptureEvent = Extract<ReviewEvent, { type: 'capture' }>;

/** The review in progress: what the next upload sends. */
export interface Draft {
  log: ReviewLog;
  /** Upload session URL by file name, so an upload resumes after a reload. */
  sessions: Record<string, string>;
  /** File names already in Drive (an upload cut halfway). */
  uploaded: string[];
}

/** A review already in Drive. */
export interface Upload {
  group: string;
  talkDate: string;
  /** Surf sessions included in the uploaded review. Missing in older uploads. */
  footage?: Footage[];
  /** When the upload finished (ISO). */
  at: string;
  /** Its captures as uploaded, each with its clip's surfers. The images stay in the store. */
  captures: CaptureEvent[];
  /** The tags as they were uploaded, to tell which changed since. */
  clips: Record<string, ClipTags>;
}

/** A clip that left the folder for the archive. */
export interface SplitRecord {
  /** When it was moved (ISO). */
  at: string;
  /** Where it went: paths relative to the archive folder, joined with `/`. */
  to: string[];
  /** The clip's `lastModified` before it left. */
  modified: number;
}

export interface FolderState {
  version: 1;
  /** Tags of each clip, by clip file name. Clips with no tags are left out. */
  clips: Record<string, ClipTags>;
  /** The review in progress, or null when nothing was done since the last upload. */
  draft: Draft | null;
  /** Reviews already in Drive, oldest first. */
  uploads: Upload[];
  /** Identity of the archive selected before the first clip moves. */
  splitArchive?: string;
  /**
   * Identity of this split run, set with splitArchive and written into the archived review.json. An analisis
   * folder is reused only by the run with the same id. Absent in files from before it existed.
   */
  splitId?: string;
  /** Final moves prepared on disk but awaiting confirmation, by clip name. */
  splitPending?: Record<string, { source: string[]; fingerprint: string; record: SplitRecord }>;
  /** Clips already moved to the archive, by clip file name. Absent in files from before the split. */
  split?: Record<string, SplitRecord>;
}

/** The single browser draft from before the folder kept its work: the tags were inside it, or missing. */
export interface LegacyDraft extends Draft {
  clips?: Record<string, ClipTags>;
}

export function emptyState(): FolderState {
  return { version: 1, clips: {}, draft: null, uploads: [] };
}

/**
 * Selects editable session cards. A draft keeps its own; a new review starts from the fallback (the start card
 * or today's defaults). Only an archived review (`archive`) shows the session of its last upload.
 */
export function formForReview(state: FolderState, fallback: Footage[], { archive = false }: { archive?: boolean } = {}) {
  const record = state.draft ? state.draft.log : archive ? state.uploads.at(-1) : undefined;
  if (record?.footage?.length) {
    return { cards: structuredClone(record.footage), incomplete: false };
  }
  if (record) {
    const first = { ...fallback[0], date: record.talkDate || fallback[0].date, spot: undefined, surfers: [] };
    return { cards: [first], incomplete: Boolean(state.draft) };
  }
  return { cards: structuredClone(fallback), incomplete: false };
}

/** The first day names the review's files, so it is fixed once the draft has an event or an uploaded part. */
export function dayLocked(draft: Draft | null): boolean {
  return !!draft && (draft.log.events.length > 0 || draft.uploaded.length > 0);
}

/** Edited JSON needs a new resumable upload. Completed captures can still be reused. */
export function withFootage(draft: Draft, footage: Footage[]): Draft {
  const sessions = { ...draft.sessions };
  delete sessions[reviewName(draft.log.group)];
  const { talkDate, group } = draft.log;
  const day = footage[0]?.date;
  // While nothing is named after the day, the review follows its first session's day.
  const move = day && day !== talkDate && !dayLocked(draft) && group.startsWith(talkDate);
  const named = move ? { talkDate: day, group: day + group.slice(talkDate.length) } : {};
  return { ...draft, log: { ...draft.log, ...named, footage }, sessions };
}

export function hasTags(tags: ClipTags): boolean {
  return tags.surfers.length > 0 || tags.kinds.length > 0;
}

export function clipTags(state: FolderState, clip: string): ClipTags {
  return state.clips[clip] ?? { surfers: [], kinds: [] };
}

/** A clip's tags with the delete mark put on or taken off; the surfers and the other kinds stay. */
export function withDelete(tags: ClipTags, on: boolean): ClipTags {
  const kinds = tags.kinds.filter((k) => k !== 'delete');
  return { surfers: tags.surfers, kinds: on ? [...kinds, 'delete'] : kinds };
}

export function setTags(state: FolderState, clip: string, tags: ClipTags): FolderState {
  const clips = { ...state.clips };
  if (hasTags(tags)) clips[clip] = tags;
  else delete clips[clip];
  return { ...state, clips };
}

export function draftCaptures(state: FolderState): CaptureEvent[] {
  return (state.draft?.log.events ?? []).filter((e): e is CaptureEvent => e.type === 'capture');
}

/** Every uploaded capture, oldest review first. */
export function uploadedCaptures(state: FolderState): CaptureEvent[] {
  return state.uploads.flatMap((u) => u.captures);
}

/** Draft captures, then uploaded ones: all can be opened. */
export function allCaptures(state: FolderState): CaptureEvent[] {
  return [...draftCaptures(state), ...uploadedCaptures(state)];
}

/** Notes that a clip left for the archive; the tags stay. */
export function markSplit(state: FolderState, clip: string, record: SplitRecord): FolderState {
  return { ...state, split: { ...state.split, [clip]: record } };
}

/** Tags are kept in roster order and CLIP_KINDS order, so comparing the lists in order is enough. */
function sameTags(a: ClipTags, b: ClipTags): boolean {
  return a.surfers.join('\n') === b.surfers.join('\n') && a.kinds.join('\n') === b.kinds.join('\n');
}

/**
 * Tagged clips whose tags differ from the last upload (every tagged clip before the first one), by name.
 * A clip whose tags were all taken off does not count: the log has no way to say "no tags" (clips without tags
 * are left out of it), so there would be nothing to send.
 */
export function pendingClips(state: FolderState): string[] {
  const last = state.uploads.at(-1)?.clips ?? {};
  return Object.keys(state.clips)
    .filter((c) => !sameTags(clipTags(state, c), last[c] ?? { surfers: [], kinds: [] }))
    .sort();
}

/** The review in progress is in Drive: it joins the uploads, with its captures and a copy of the tags. */
export function afterUpload(state: FolderState, at: string): FolderState {
  const draft = state.draft;
  if (!draft) return state;
  const captures = draftCaptures(state).map((e) => ({ ...e, surfers: clipTags(state, e.clip).surfers }));
  const upload: Upload = {
    group: draft.log.group,
    talkDate: draft.log.talkDate,
    at,
    captures,
    clips: { ...state.clips },
    ...(draft.log.footage ? { footage: structuredClone(draft.log.footage) } : {}),
  };
  return { ...state, draft: null, uploads: [...state.uploads, upload] };
}

/** Clips deleted from the folder leave the tags and the last upload's copy, so they do not count as changed. */
export function forgetClips(state: FolderState, names: string[]): FolderState {
  const keep = (clips: Record<string, ClipTags>) => Object.fromEntries(Object.entries(clips).filter(([c]) => !names.includes(c)));
  const uploads = state.uploads.map((u, i) => (i === state.uploads.length - 1 ? { ...u, clips: keep(u.clips) } : u));
  return { ...state, clips: keep(state.clips), uploads };
}

/** Drops the review in progress; the tags and the uploads stay. */
export function afterDiscard(state: FolderState): FolderState {
  return { ...state, draft: null };
}

/** Whether there is anything worth keeping. */
export function hasWork(state: FolderState): boolean {
  return hasDraftWork(state.draft) || Object.keys(state.clips).length > 0 || state.uploads.length > 0;
}

function hasDraftWork(draft: Draft | null): boolean {
  return !!(draft?.log.events.length || draft?.log.footage?.length);
}

/** The state from an old browser draft. A draft older than tags gets them from its captures' surfers. */
export function fromDraft(old: LegacyDraft): FolderState {
  const { clips, ...draft } = old;
  let tags = clips;
  if (!tags) {
    const surfers: Record<string, string[]> = {};
    for (const e of draft.log.events) {
      if (e.type === 'capture') surfers[e.clip] = [...new Set([...(surfers[e.clip] ?? []), ...e.surfers])];
    }
    tags = Object.fromEntries(Object.entries(surfers).map(([c, ids]) => [c, { surfers: ids, kinds: [] }]));
  }
  return {
    version: 1,
    clips: Object.fromEntries(Object.entries(tags).filter(([, t]) => hasTags(t))),
    draft: hasDraftWork(draft) ? draft : null,
    uploads: [],
  };
}

/** Reads a saved state. Throws on anything else, so a damaged file is never taken as empty and overwritten. */
export function parseState(text: string): FolderState {
  const data = JSON.parse(text) as Partial<FolderState> | null;
  if (!data || data.version !== 1 || typeof data.clips !== 'object' || !Array.isArray(data.uploads) || data.draft === undefined) {
    throw new Error('Not a review state');
  }
  return data as FolderState;
}
