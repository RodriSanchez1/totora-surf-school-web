import { describe, expect, it } from 'vitest';
import { newLog, type ClipTags } from '../lib/review/log';
import { pendingCount } from '../lib/review/outbox';
import { emptyState, type CaptureEvent, type FolderState } from '../lib/review/state';
import { leftover, numbered, planSplit, reviewDay, safeName, studentFolders, summarize } from '../lib/review/split-plan';

const cap = (clip: string, file: string): CaptureEvent => ({ type: 'capture', at: '2026-12-07T10:00:00.000Z', clip, t: 1, id: file, file, surfers: [] });
const tags = (surfers: string[], kinds: ClipTags['kinds'] = []): ClipTags => ({ surfers, kinds });
const upload = (talkDate: string, captures = [cap('a.MP4', 'x_cap-2.jpg')], clips: Record<string, ClipTags> = {}) => ({
  group: 'g1',
  talkDate,
  at: '2026-12-07T12:00:00.000Z',
  captures,
  clips,
});

describe('names', () => {
  it('cleans names for Windows', () => {
    expect(safeName('Ana/Pérez')).toBe('Ana-Pérez');
    expect(safeName(' Leo: "el" <rápido>? ')).toBe('Leo- -el- -rápido--');
    expect(safeName('Juan.')).toBe('Juan');
    expect(safeName('a\\b|c*d')).toBe('a-b-c-d');
    expect(safeName('...')).toBe('-');
  });
  it('gives the second of two equal folder names its id, ignoring case, by roster order', () => {
    const roster = [{ id: 'ana', name: 'Ana/Pérez' }, { id: 'ana-2', name: 'ana-pérez' }, { id: 'leo', name: 'Leo' }];
    const m = studentFolders(roster, ['ghost', 'leo']);
    expect([...m]).toEqual([['ana', 'Ana-Pérez'], ['ana-2', 'ana-pérez (ana-2)'], ['leo', 'Leo'], ['ghost', 'ghost']]);
    expect(studentFolders(roster, []).get('ana-2')).toBe('ana-pérez (ana-2)');
  });
  it('numbers colliding names before the extension', () => {
    expect(numbered('C0231.MP4', 1)).toBe('C0231.MP4');
    expect(numbered('C0231.MP4', 2)).toBe('C0231-2.MP4');
    expect(numbered('clip', 3)).toBe('clip-3');
  });
});

describe('planSplit', () => {
  const folders = new Map([['ana', 'Ana'], ['leo', 'Leo']]);
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => `${n}.MP4`);
  const clips = names.map((name) => ({ name, day: name === 'c.MP4' ? '2026-12-08' : '2026-12-07' }));
  const state: FolderState = {
    ...emptyState(),
    clips: {
      'a.MP4': tags(['ana', 'leo']),
      'b.MP4': tags([], ['extras', 'landscape']),
      'c.MP4': tags([], ['landscape']),
      'd.MP4': tags(['ana'], ['delete']),
      'f.MP4': tags(['leo'], ['extras']),
      'g.MP4': tags(['ana']),
    },
    draft: { log: { ...newLog('2026-12-07', 'g1', new Date()), events: [cap('a.MP4', 'x_cap-1.jpg')] }, sessions: {}, uploaded: [] },
    uploads: [upload('2026-12-07')],
    split: { 'g.MP4': { at: 'x', to: [], modified: 1 } },
  };
  const items = planSplit(clips, state, folders);

  it('plans each tagged clip', () => {
    expect(items).toEqual([
      { clip: 'a.MP4', day: '2026-12-07', targets: [['Alumnos', 'Ana', '2026-12-07'], ['Alumnos', 'Leo', '2026-12-07']], captures: ['x_cap-1.jpg', 'x_cap-2.jpg'] },
      { clip: 'b.MP4', day: '2026-12-07', targets: [['Registro', '2026-12-07', 'extras']], captures: [] },
      { clip: 'c.MP4', day: '2026-12-08', targets: [['Registro', '2026-12-08', 'paisaje']], captures: [] },
      { clip: 'f.MP4', day: '2026-12-07', targets: [['Alumnos', 'Leo', '2026-12-07']], captures: [] },
    ]);
  });
  it('summarizes', () => {
    expect(summarize(items)).toEqual({ clips: 2, students: 2, record: 2 });
  });
});

describe('reviewDay', () => {
  it('takes the last upload, then the draft, then the fallback', () => {
    const draft = { log: newLog('2026-12-05', 'g', new Date()), sessions: {}, uploaded: [] };
    expect(reviewDay({ ...emptyState(), uploads: [upload('2026-12-01'), upload('2026-12-02')] }, 'fb')).toBe('2026-12-02');
    expect(reviewDay({ ...emptyState(), draft }, 'fb')).toBe('2026-12-05');
    expect(reviewDay(emptyState(), 'fb')).toBe('fb');
  });
});

describe('leftover', () => {
  const clips = { 'd.MP4': tags(['ana'], ['delete']), 'a.MP4': tags(['leo']) };
  const draft = { log: newLog('2026-12-07', 'g2', new Date()), sessions: {}, uploaded: [] };
  it('keeps only the clips marked delete, without captures', () => {
    const last = upload('2026-12-07', [cap('a.MP4', 'x.jpg')], clips);
    const out = leftover({ ...emptyState(), clips, draft, uploads: [last] });
    const kept = { 'd.MP4': clips['d.MP4'] };
    expect(out).toEqual({ version: 1, clips: kept, draft: null, uploads: [{ ...last, captures: [], clips: kept }] });
    expect(pendingCount(out!)).toBe(0);
  });
  it('is null with nothing marked, and has no uploads when there were none', () => {
    expect(leftover({ ...emptyState(), clips: { 'a.MP4': tags(['leo']) } })).toBeNull();
    expect(leftover({ ...emptyState(), clips })?.uploads).toEqual([]);
  });
});
