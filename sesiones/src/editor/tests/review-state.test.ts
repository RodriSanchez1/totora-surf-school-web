import { describe, expect, it } from 'vitest';
import { send, UPLOAD_URL } from '../lib/audio/upload';
import type { Footage } from '../lib/footage';
import { newLog, reviewName, toJson, type ReviewEvent } from '../lib/review/log';
import { finalLog, pendingCount } from '../lib/review/outbox';
import {
  afterDiscard,
  afterUpload,
  clipTags,
  draftCaptures,
  emptyState,
  forgetClips,
  formForReview,
  fromDraft,
  hasTags,
  hasWork,
  markSplit,
  parseState,
  pendingClips,
  setTags,
  uploadedCaptures,
  withDelete,
  withFootage,
  dayLocked,
  type FolderState,
} from '../lib/review/state';

const log = newLog('2026-10-27', '2026-10-27_183012', new Date('2026-10-27T21:30:12Z'));
const open = (clip: string): ReviewEvent => ({
  type: 'open',
  at: '2026-10-27T21:31:00.000Z',
  clip,
  filmedAt: null,
  filmedAtSource: 'file-date',
  duration: 20,
});
const capture = (clip: string, n: number, surfers: string[] = []): ReviewEvent => ({
  type: 'capture',
  at: `2026-10-27T21:3${n}:00.000Z`,
  clip,
  t: n,
  id: `183012-${n}`,
  file: `2026-10-27_183012_cap-${n}.jpg`,
  surfers,
});
const working = (): FolderState => ({
  version: 1,
  clips: { 'a.mp4': { surfers: ['juan'], kinds: [] }, 'c.mp4': { surfers: [], kinds: ['delete'] } },
  draft: { log: { ...log, events: [open('a.mp4'), capture('a.mp4', 1), open('b.mp4'), capture('b.mp4', 2)] }, sessions: {}, uploaded: [] },
  uploads: [],
});

describe('tags', () => {
  it('gives a clip its tags, or none', () => {
    expect(clipTags(working(), 'a.mp4')).toEqual({ surfers: ['juan'], kinds: [] });
    expect(clipTags(working(), 'z.mp4')).toEqual({ surfers: [], kinds: [] });
  });

  it('sets tags and leaves out a clip with none, without changing the old state', () => {
    const before = working();
    const after = setTags(before, 'b.mp4', { surfers: ['rodo'], kinds: ['extras'] });
    expect(after.clips['b.mp4']).toEqual({ surfers: ['rodo'], kinds: ['extras'] });
    expect(setTags(after, 'a.mp4', { surfers: [], kinds: [] }).clips).not.toHaveProperty('a.mp4');
    expect(before.clips).not.toHaveProperty('b.mp4');
    expect(after.draft).toBe(before.draft);
  });

  it('says whether a clip has any tag', () => {
    expect(hasTags({ surfers: [], kinds: [] })).toBe(false);
    expect(hasTags({ surfers: [], kinds: ['delete'] })).toBe(true);
  });

  it('puts the delete mark on or off and keeps the rest', () => {
    expect(withDelete({ surfers: ['rodo'], kinds: ['extras'] }, true)).toEqual({ surfers: ['rodo'], kinds: ['extras', 'delete'] });
    expect(withDelete({ surfers: [], kinds: ['delete'] }, true)).toEqual({ surfers: [], kinds: ['delete'] });
    expect(withDelete({ surfers: ['rodo'], kinds: ['delete', 'landscape'] }, false)).toEqual({ surfers: ['rodo'], kinds: ['landscape'] });
  });
});

describe('captures', () => {
  it('lists the captures of the review in progress and of the uploaded ones', () => {
    expect(draftCaptures(working()).map((e) => e.id)).toEqual(['183012-1', '183012-2']);
    expect(draftCaptures(emptyState())).toEqual([]);
    const up = afterUpload(working(), '2026-10-27T22:00:00.000Z');
    expect(draftCaptures(up)).toEqual([]);
    expect(uploadedCaptures(up).map((e) => e.id)).toEqual(['183012-1', '183012-2']);
  });
});

describe('afterUpload', () => {
  it('moves the session cards into the upload as a detached snapshot', () => {
    const state = working();
    const footage: Footage[] = [
      { date: log.talkDate, time: 'morning', surfers: ['juan'] },
      { date: log.talkDate, time: 'afternoon', spot: 'North', surfers: ['rodo'] },
    ];
    state.draft!.log.footage = footage;
    const up = afterUpload(state, '2026-10-27T22:00:00.000Z');

    expect(up.draft).toBeNull();
    expect(up.uploads.at(-1)?.footage).toEqual(footage);
    footage[1].surfers.push('ciro');
    expect(up.uploads.at(-1)?.footage?.[1].surfers).toEqual(['rodo']);
  });

  it('moves the review to the uploads with its captures and a copy of the tags', () => {
    const up = afterUpload(working(), '2026-10-27T22:00:00.000Z');
    expect(up.draft).toBeNull();
    expect(up.clips).toEqual(working().clips);
    expect(up.uploads).toStrictEqual([
      {
        group: '2026-10-27_183012',
        talkDate: '2026-10-27',
        at: '2026-10-27T22:00:00.000Z',
        captures: [
          { ...capture('a.mp4', 1), surfers: ['juan'] },
          { ...capture('b.mp4', 2), surfers: [] },
        ],
        clips: working().clips,
      },
    ]);
  });

  it('changes nothing without a review in progress', () => {
    expect(afterUpload(emptyState(), '2026-10-27T22:00:00.000Z')).toEqual(emptyState());
  });
});

describe('formForReview', () => {
  const defaults: Footage[] = [{ date: '2026-10-28', time: 'afternoon', surfers: [] }];
  const setupCards: Footage[] = [
    { date: '2026-10-26', time: 'morning', spot: 'North', surfers: ['rodo'] },
    ...defaults,
  ];
  const draftCards: Footage[] = [
    { date: log.talkDate, time: 'morning', surfers: ['juan'] },
    { date: log.talkDate, time: 'afternoon', spot: 'North', surfers: ['rodo'] },
  ];
  const uploadCards: Footage[] = [{ date: '2026-10-25', time: 'morning', spot: 'South', surfers: ['ciro'] }];
  const upload = {
    group: '2026-10-25_180000', talkDate: uploadCards[0].date, at: '2026-10-25T22:00:00.000Z', captures: [], clips: {},
  };
  const savedUpload = { ...upload, footage: uploadCards };
  const legacyDraft = { log, sessions: {}, uploaded: [] };
  const savedDraft = { ...legacyDraft, log: { ...log, footage: draftCards } };

  it.each<{
    name: string;
    state: FolderState;
    fallback: Footage[];
    cards: Footage[];
    incomplete: boolean;
    archive?: boolean;
  }>([
    { name: 'setup defaults before videos are open', state: emptyState(), fallback: defaults, cards: defaults, incomplete: false },
    { name: 'edited setup cards on explicit start', state: emptyState(), fallback: setupCards, cards: setupCards, incomplete: false },
    {
      name: 'saved draft ahead of an upload',
      state: { ...emptyState(), draft: savedDraft, uploads: [savedUpload] },
      fallback: defaults, cards: draftCards, incomplete: false,
    },
    {
      name: 'legacy draft with defaults ahead of an upload with footage',
      state: { ...emptyState(), draft: legacyDraft, uploads: [savedUpload] },
      fallback: setupCards,
      cards: [{ date: log.talkDate, time: 'morning', spot: undefined, surfers: [] }], incomplete: true,
    },
    {
      name: 'latest upload with footage',
      state: { ...emptyState(), uploads: [{ ...upload, footage: draftCards }, savedUpload] },
      fallback: defaults, cards: uploadCards, incomplete: false, archive: true,
    },
    {
      name: 'the fallback for a new review after an upload',
      state: { ...emptyState(), uploads: [savedUpload] },
      fallback: setupCards, cards: setupCards, incomplete: false,
    },
    {
      name: 'legacy archive with its date and defaults',
      state: { ...emptyState(), uploads: [savedUpload, { ...upload, talkDate: '2026-10-26' }] },
      fallback: defaults,
      cards: [{ date: '2026-10-26', time: 'afternoon', spot: undefined, surfers: [] }], incomplete: false, archive: true,
    },
    {
      name: 'archive day when a legacy upload has no day',
      state: { ...emptyState(), uploads: [{ ...upload, talkDate: '' }] },
      fallback: defaults,
      cards: [{ ...defaults[0], spot: undefined }], incomplete: false, archive: true,
    },
  ])('returns $name', ({ state, fallback, cards, incomplete, archive }) => {
    const originalState = structuredClone(state);
    const originalFallback = structuredClone(fallback);
    const form = formForReview(state, fallback, { archive });

    expect(form).toStrictEqual({ cards, incomplete });
    form.cards[0].surfers.push('another-surfer');
    form.cards.pop();
    expect(state).toStrictEqual(originalState);
    expect(fallback).toStrictEqual(originalFallback);
  });
});

describe('pendingClips', () => {
  it('is every tagged clip before the first upload', () => {
    expect(pendingClips(working())).toEqual(['a.mp4', 'c.mp4']);
  });

  it('is the tagged clips whose tags changed since the last upload; a clip that lost every tag is not', () => {
    let s = afterUpload(working(), '2026-10-27T22:00:00.000Z');
    expect(pendingClips(s)).toEqual([]);
    s = setTags(s, 'b.mp4', { surfers: ['ciro'], kinds: [] });
    s = setTags(s, 'a.mp4', { surfers: [], kinds: [] });
    s = setTags(s, 'c.mp4', { surfers: ['rodo'], kinds: ['delete'] });
    expect(pendingClips(s)).toEqual(['b.mp4', 'c.mp4']);
  });
});

describe('forgetClips', () => {
  it('drops deleted clips from the tags and from the last upload copy', () => {
    const s = forgetClips(afterUpload(working(), '2026-10-27T22:00:00.000Z'), ['c.mp4']);
    expect(s.clips).toEqual({ 'a.mp4': { surfers: ['juan'], kinds: [] } });
    expect(s.uploads[0].clips).toEqual({ 'a.mp4': { surfers: ['juan'], kinds: [] } });
    expect(pendingClips(s)).toEqual([]);
  });
});

describe('afterDiscard', () => {
  it('drops the review in progress and keeps the tags and the uploads', () => {
    const up = setTags(afterUpload(working(), '2026-10-27T22:00:00.000Z'), 'b.mp4', { surfers: ['ciro'], kinds: [] });
    const withDraft: FolderState = { ...up, draft: working().draft };
    const s = afterDiscard(withDraft);
    expect(s.draft).toBeNull();
    expect(s.clips).toEqual(up.clips);
    expect(s.uploads).toEqual(up.uploads);
  });
});

describe('hasWork', () => {
  it('is false only for a state with nothing in it', () => {
    expect(hasWork(emptyState())).toBe(false);
    expect(hasWork({ ...emptyState(), draft: { log, sessions: {}, uploaded: [] } })).toBe(false);
    expect(hasWork(working())).toBe(true);
    expect(hasWork(setTags(emptyState(), 'a.mp4', { surfers: ['juan'], kinds: [] }))).toBe(true);
  });

  it('keeps a session-only draft without changing the pending count', () => {
    const footage: Footage[] = [{ date: log.talkDate, time: 'morning', surfers: ['juan'] }];
    const draft = { log: { ...log, footage }, sessions: {}, uploaded: [] };
    const state = { ...emptyState(), draft };
    expect(hasWork(state)).toBe(true);
    expect(fromDraft(draft).draft).toEqual(draft);
    expect(pendingCount(state)).toBe(0);
  });
});

describe('dayLocked', () => {
  const empty = { log, sessions: {}, uploaded: [] };
  it('leaves the day free while the draft has no work', () => {
    expect(dayLocked(null)).toBe(false);
    expect(dayLocked(empty)).toBe(false);
  });
  it('locks it once the draft has an event or an uploaded part', () => {
    expect(dayLocked(working().draft)).toBe(true);
    expect(dayLocked({ ...empty, uploaded: ['x.jpg'] })).toBe(true);
  });
});

describe('withFootage', () => {
  it('moves an empty draft to the new first day, keeping its time', () => {
    const draft = { log, sessions: {}, uploaded: [] };
    const footage: Footage[] = [{ date: '2026-10-29', time: 'morning', surfers: [] }];
    const edited = withFootage(draft, footage);
    expect(edited.log).toEqual({ ...log, talkDate: '2026-10-29', group: '2026-10-29_183012', footage });
  });

  it('keeps the day of a draft with work', () => {
    const draft = working().draft!;
    const footage: Footage[] = [{ date: '2026-10-29', time: 'morning', surfers: [] }];
    const edited = withFootage(draft, footage);
    expect(edited.log.talkDate).toBe(draft.log.talkDate);
    expect(edited.log.group).toBe(draft.log.group);
  });

  it('restarts a failed JSON upload while preserving the legacy draft and completed capture', async () => {
    const state = working();
    const draft = state.draft!;
    const name = reviewName(draft.log.group);
    const file = draftCaptures(state)[0].file;
    draft.sessions = { [name]: 'previous-log-url', [file]: 'capture-url' };
    draft.uploaded = [file];
    const footage: Footage[] = [{ date: draft.log.talkDate, time: 'afternoon', spot: 'North', surfers: ['juan'] }];
    const edited = withFootage(draft, footage);
    const before = toJson(finalLog(state));
    const after = toJson(finalLog({ ...state, draft: edited }));
    expect(edited).toEqual({
      ...draft, log: { ...draft.log, footage }, sessions: { [file]: 'capture-url' },
    });
    expect(draft.sessions[name]).toBe('previous-log-url');
    expect(JSON.parse(after)).toEqual({ ...JSON.parse(before), footage });

    const calls: string[] = [];
    const blob = new Blob([after], { type: 'application/json' });
    const uploadUrl = 'https://new-log-upload.example/';
    await send({
      fetch: async (input, options) => {
        const url = String(input);
        calls.push(url);
        if (options?.method === 'POST') {
          expect(url).toBe(UPLOAD_URL);
          return new Response(null, { headers: { Location: uploadUrl } });
        }
        expect(url).toBe(uploadUrl);
        if (!options?.body) return new Response(null, { status: 308 });
        expect(await (options.body as Blob).text()).toBe(after);
        return new Response(null);
      },
      token: async () => 'test-token',
      waitForConnection: async () => {},
    }, {
      file: { name, mime: blob.type, size: blob.size, folder: 'test-folder' },
      blob,
      url: edited.sessions[name],
    });
    expect(calls).toEqual([UPLOAD_URL, uploadUrl, uploadUrl]);
  });
});

describe('fromDraft', () => {
  it('takes the tags out of an old draft and keeps the rest as the review in progress', () => {
    const old = { log: { ...log, events: [capture('a.mp4', 1)] }, sessions: { x: 'u' }, uploaded: ['x'], clips: { 'a.mp4': { surfers: ['rodo'], kinds: [] }, 'b.mp4': { surfers: [], kinds: [] } } };
    expect(fromDraft(old)).toEqual({
      version: 1,
      clips: { 'a.mp4': { surfers: ['rodo'], kinds: [] } },
      draft: { log: old.log, sessions: { x: 'u' }, uploaded: ['x'] },
      uploads: [],
    });
  });

  it('builds the tags from the captures of a draft older than tags', () => {
    const old = { log: { ...log, events: [capture('a.mp4', 1, ['juan']), capture('a.mp4', 2, ['juan', 'rodo']), capture('b.mp4', 3)] }, sessions: {}, uploaded: [] };
    expect(fromDraft(old).clips).toEqual({ 'a.mp4': { surfers: ['juan', 'rodo'], kinds: [] } });
  });

  it('has no review in progress for an empty draft', () => {
    expect(fromDraft({ log, sessions: {}, uploaded: [] }).draft).toBeNull();
  });
});

describe('parseState', () => {
  it('reads a saved state back', () => {
    expect(parseState(JSON.stringify(working()))).toEqual(working());
  });

  it('throws on something that is not a state', () => {
    expect(() => parseState('{"version":2}')).toThrow();
    expect(() => parseState('not json')).toThrow();
  });
});

describe('split', () => {
  const record = { at: '2026-12-08T10:00:00.000Z', to: ['Alumnos/Ana/2026-12-07/a.MP4'], modified: 5 };
  it('markSplit adds the record without touching the tags', () => {
    const state = setTags(emptyState(), 'a.MP4', { surfers: ['ana'], kinds: [] });
    const out = markSplit(state, 'a.MP4', record);
    expect(out.split).toEqual({ 'a.MP4': record });
    expect(out.clips).toEqual(state.clips);
  });
  it('parseState keeps split when present and adds none when absent', () => {
    expect('split' in parseState(JSON.stringify(emptyState()))).toBe(false);
    const withSplit = markSplit(emptyState(), 'a.MP4', record);
    expect(parseState(JSON.stringify(withSplit)).split).toEqual({ 'a.MP4': record });
  });
});
