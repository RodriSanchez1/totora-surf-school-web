import { afterEach, describe, expect, it } from 'vitest';
import { FakeDir } from './fake-fs';
import { runSplit, type SplitRun } from '../lib/review/split';
import { leftover, type SplitItem } from '../lib/review/split-plan';
import { parseState, type FolderState } from '../lib/review/state';

const D = '2026-12-07';
const blob = (...n: number[]) => new Blob([new Uint8Array(n)]);
const file = (name: string, modified: number, ...n: number[]) => new File([new Uint8Array(n)], name, { lastModified: modified });
const text = async (d: FakeDir, path: string[]) => {
  let dir = d;
  for (const s of path.slice(0, -1)) dir = dir.entries.get(s) as FakeDir;
  return (dir.entries.get(path[path.length - 1]) as Blob).text();
};
const at = (d: FakeDir, path: string[]): FakeDir | Blob | undefined => {
  let cur: FakeDir | Blob | undefined = d;
  for (const s of path) cur = cur instanceof FakeDir ? cur.entries.get(s) : undefined;
  return cur;
};

const baseState = (): FolderState => ({
  version: 1,
  clips: {},
  draft: null,
  uploads: [{ group: 'g1', talkDate: D, at: '', captures: [], clips: {} }],
});

function setup(opts: { move?: boolean } = {}) {
  const day = new FakeDir('day', opts);
  const sub = new FakeDir('sub', opts);
  const arch = new FakeDir('arch', opts);
  const analysis = new FakeDir('.analysis', opts);
  const caps = new FakeDir('captures', opts);
  day.entries.set('.analysis', analysis);
  day.entries.set('sub', sub);
  analysis.entries.set('captures', caps);
  caps.entries.set('x_cap-1.jpg', blob(9, 9));
  analysis.entries.set('review.json', new Blob(['old']));
  day.entries.set('a.MP4', file('a.MP4', 1234, 1, 2, 3));
  const dirs = new Map<string, FileSystemDirectoryHandle>([['a.MP4', day.handle]]);
  const items: SplitItem[] = [{ clip: 'a.MP4', day: D, targets: [['Alumnos', 'Ana', D]], captures: ['x_cap-1.jpg'] }];
  const saves: FolderState[] = [];
  const progress: [number, number][] = [];
  const run: SplitRun = {
    day: day.handle,
    dirs,
    archive: arch.handle,
    items,
    state: baseState(),
    reviewDay: D,
    save: async (s) => void saves.push(s),
    onProgress: (a, b) => void progress.push([a, b]),
    now: () => 'NOW',
  };
  return { day, sub, arch, analysis, run, saves, progress, items, dirs };
}

afterEach(() => {
  FakeDir.failWrites.clear();
  FakeDir.truncateMoves.clear();
});

describe.each([
  ['without move', {}],
  ['with move', { move: true }],
])('runSplit %s', (_n, opts) => {
  it('places one clip for one student and archives the analysis', async () => {
    const t = setup(opts);
    const r = await runSplit(t.run);
    expect(r.failed).toEqual([]);
    expect(r.done).toEqual(['a.MP4']);
    expect(at(t.arch, ['Alumnos', 'Ana', D, 'a.MP4'])).toBeDefined();
    expect(at(t.day, ['a.MP4'])).toBeUndefined();
    expect(at(t.arch, ['Alumnos', 'Ana', D, 'capturas', 'x_cap-1.jpg'])).toBeDefined();
    expect(at(t.day, ['.analysis'])).toBeUndefined();
    expect(at(t.arch, ['Registro', D, 'analisis', 'captures', 'x_cap-1.jpg'])).toBeDefined();
    expect(r.analysis).toBe(`Registro/${D}/analisis`);
    expect(r.state.split!['a.MP4']).toEqual({ at: 'NOW', to: [`Alumnos/Ana/${D}/a.MP4`], modified: 1234 });
    expect(parseState(await text(t.arch, ['Registro', D, 'analisis', 'review.json']))).toEqual(r.state);
  });

  it('retries a journaled move when the source remains in a nested day folder', async () => {
    const t = setup(opts);
    t.sub.entries.set('a.MP4', t.day.entries.get('a.MP4')!);
    t.day.entries.delete('a.MP4');
    t.dirs.set('a.MP4', t.sub.handle);
    let saved = '';
    t.run.save = async (next) => {
      saved = JSON.stringify(next);
      throw new Error('interrupted');
    };
    expect((await runSplit(t.run)).failed).toEqual(['a.MP4']);
    expect(at(t.sub, ['a.MP4'])).toBeDefined();
    const resumed = await runSplit({ ...t.run, state: parseState(saved), save: async () => {} });
    expect(resumed.done).toEqual(['a.MP4']);
    expect(at(t.sub, ['a.MP4'])).toBeUndefined();
    expect(resumed.analysis).toBe(`Registro/${D}/analisis`);
  });

  it('recovers the exact collision-renamed paths when the last move succeeds and the record write fails', async () => {
    const t = setup(opts);
    t.items[0].targets.push(['Alumnos', 'Beto', D]);
    const students = await t.arch.getDirectoryHandle('Alumnos', { create: true });
    const student = await students.getDirectoryHandle('Beto', { create: true });
    const date = await student.getDirectoryHandle(D, { create: true });
    date.entries.set('a.MP4', blob(9, 8, 7));
    let saved = '';
    t.run.save = async (next) => {
      if (next.split) throw new Error('disk');
      saved = JSON.stringify(next);
    };
    expect((await runSplit(t.run)).failed).toEqual(['a.MP4']);
    expect(at(t.day, ['a.MP4'])).toBeUndefined();
    const retry = { ...t.run, items: [], dirs: new Map(), state: parseState(saved), save: async () => {} };
    // Same size, different contents: a changed destination cannot complete the review.
    date.entries.set('a-2.MP4', blob(7, 7, 7));
    expect((await runSplit(retry)).failed).toEqual(['a.MP4']);
    expect(at(t.day, ['.analysis'])).toBeDefined();
    date.entries.set('a-2.MP4', blob(1, 2, 3));
    const resumed = await runSplit(retry);
    expect(resumed.done).toEqual(['a.MP4']);
    expect(resumed.state.split!['a.MP4'].to).toEqual([`Alumnos/Ana/${D}/a.MP4`, `Alumnos/Beto/${D}/a-2.MP4`]);
    expect(resumed.state.splitPending).toBeUndefined();
    expect(resumed.analysis).toBe(`Registro/${D}/analisis`);
  });

  it('copies to every student and keeps item order in to', async () => {
    const t = setup(opts);
    t.items[0].targets = [['Alumnos', 'Ana', D], ['Alumnos', 'Beto', D]];
    const r = await runSplit(t.run);
    expect(at(t.arch, ['Alumnos', 'Ana', D, 'a.MP4'])).toBeDefined();
    expect(at(t.arch, ['Alumnos', 'Beto', D, 'a.MP4'])).toBeDefined();
    expect(at(t.arch, ['Alumnos', 'Beto', D, 'capturas', 'x_cap-1.jpg'])).toBeDefined();
    expect(at(t.day, ['a.MP4'])).toBeUndefined();
    expect(r.state.split!['a.MP4'].to).toEqual([`Alumnos/Ana/${D}/a.MP4`, `Alumnos/Beto/${D}/a.MP4`]);
  });
});

describe('runSplit', () => {
  it('keeps the source and .analysis when the intent cannot be saved', async () => {
    const t = setup();
    t.run.save = async () => {
      throw new Error('disk');
    };
    const r = await runSplit(t.run);
    expect(r.failed).toEqual(['a.MP4']);
    expect(r.done).toEqual([]);
    expect(at(t.arch, ['Alumnos', 'Ana', D, 'a.MP4'])).toBeUndefined();
    expect(at(t.day, ['a.MP4'])).toBeDefined();
    expect(at(t.day, ['.analysis'])).toBeDefined();
  });

  it('leaves delete-marked clips and rewrites .analysis from leftover', async () => {
    const t = setup();
    t.day.entries.set('del.MP4', file('del.MP4', 1, 5));
    t.run.state = { ...baseState(), clips: { 'del.MP4': { surfers: ['s1'], kinds: ['delete'] } } };
    t.run.save = async (s) => {
      const dir = await t.day.getDirectoryHandle('.analysis', { create: true });
      dir.entries.set('review.json', new Blob([JSON.stringify(s)]));
      t.saves.push(s);
    };
    const r = await runSplit(t.run);
    expect(at(t.day, ['del.MP4'])).toBeDefined();
    expect(parseState(await text(t.day, ['.analysis', 'review.json']))).toEqual(leftover(r.state));
    expect(t.saves.at(-1)).toEqual(leftover(r.state));
  });

  it('leaves no .analysis without marked clips', async () => {
    const t = setup();
    await runSplit(t.run);
    expect(at(t.day, ['.analysis'])).toBeUndefined();
  });

  it('puts extras and landscape in the record', async () => {
    const t = setup();
    t.day.entries.set('b.MP4', file('b.MP4', 1, 7));
    t.dirs.set('b.MP4', t.day.handle);
    t.items[0].targets = [['Registro', D, 'extras']];
    t.items[0].captures = [];
    t.items.push({ clip: 'b.MP4', day: D, targets: [['Registro', D, 'paisaje']], captures: [] });
    await runSplit(t.run);
    expect(at(t.arch, ['Registro', D, 'extras', 'a.MP4'])).toBeDefined();
    expect(at(t.arch, ['Registro', D, 'paisaje', 'b.MP4'])).toBeDefined();
  });

  it('takes a same-size copy already there as placed', async () => {
    const t = setup();
    const date = new FakeDir(D);
    date.entries.set('a.MP4', blob(1, 2, 3));
    const ana = new FakeDir('Ana');
    ana.entries.set(D, date);
    const al = new FakeDir('Alumnos');
    al.entries.set('Ana', ana);
    t.arch.entries.set('Alumnos', al);
    await runSplit(t.run);
    expect(at(t.arch, ['Alumnos', 'Ana', D, 'a-2.MP4'])).toBeUndefined();
    expect(at(t.day, ['a.MP4'])).toBeUndefined();
  });

  it('reuses the analysis folder of an interrupted run and overwrites its review.json', async () => {
    const t = setup();
    t.items.length = 0;
    t.run.state = { ...baseState(), split: { 'a.MP4': { at: 'T', to: ['x'], modified: 1 } } };
    const half = new FakeDir('analisis');
    half.entries.set('review.json', new Blob([JSON.stringify({ ...baseState(), clips: { z: { surfers: [], kinds: [] } } })]));
    const reg = new FakeDir('Registro');
    const dd = new FakeDir(D);
    dd.entries.set('analisis', half);
    reg.entries.set(D, dd);
    t.arch.entries.set('Registro', reg);
    const r = await runSplit(t.run);
    expect(r.analysis).toBe(`Registro/${D}/analisis`);
    expect(at(t.arch, ['Registro', D, 'analisis-2'])).toBeUndefined();
    expect(parseState(await text(t.arch, ['Registro', D, 'analisis', 'review.json']))).toEqual(r.state);
  });

  it('records an archive failure without rejecting', async () => {
    const t = setup();
    FakeDir.failWrites.add('x_cap-1.jpg');
    t.items[0].captures = [];
    const r = await runSplit(t.run);
    expect(r.failed).toEqual([]);
    expect(r.analysis).toBeNull();
    expect(r.analysisError).not.toBeNull();
    expect(at(t.day, ['.analysis'])).toBeDefined();
    expect(t.progress.at(-1)).toEqual([2, 2]);
  });

  it('renames on a full collision', async () => {
    const t = setup();
    const ana = new FakeDir('Ana');
    const date = new FakeDir(D);
    date.entries.set('a.MP4', blob(8, 8, 8, 8));
    ana.entries.set(D, date);
    const al = new FakeDir('Alumnos');
    al.entries.set('Ana', ana);
    t.arch.entries.set('Alumnos', al);
    const r = await runSplit(t.run);
    expect(at(t.arch, ['Alumnos', 'Ana', D, 'a-2.MP4'])).toBeDefined();
    expect(r.state.split!['a.MP4'].to).toEqual([`Alumnos/Ana/${D}/a-2.MP4`]);
  });

  it('sends a different review of the same day to analisis-2', async () => {
    const t = setup();
    const other = new FakeDir('analisis');
    other.entries.set('review.json', new Blob([JSON.stringify({ ...baseState(), uploads: [{ group: 'other', talkDate: D, at: '', captures: [], clips: {} }] })]));
    const dd = new FakeDir(D);
    dd.entries.set('analisis', other);
    const reg = new FakeDir('Registro');
    reg.entries.set(D, dd);
    t.arch.entries.set('Registro', reg);
    const r = await runSplit(t.run);
    expect(r.analysis).toBe(`Registro/${D}/analisis-2`);
    expect(await text(t.arch, ['Registro', D, 'analisis', 'review.json'])).toContain('other');
  });

  it('reports failed and repeated clips and keeps .analysis', async () => {
    const t = setup();
    for (const n of ['b.MP4', 'c.MP4', 'd.MP4']) {
      t.day.entries.set(n, file(n, 1, 4));
      t.items.push({ clip: n, day: D, targets: [['Alumnos', 'Ana', D]], captures: [] });
    }
    t.dirs.set('b.MP4', t.day.handle);
    t.dirs.set('d.MP4', t.day.handle);
    FakeDir.failWrites.add('b.MP4');
    const r = await runSplit(t.run);
    expect(r.failed.sort()).toEqual(['b.MP4', 'c.MP4']);
    expect(r.repeated).toEqual(['c.MP4']);
    expect(at(t.day, ['b.MP4'])).toBeDefined();
    expect(at(t.day, ['c.MP4'])).toBeDefined();
    expect(at(t.day, ['a.MP4'])).toBeUndefined();
    expect(at(t.day, ['d.MP4'])).toBeUndefined();
    expect(at(t.day, ['.analysis'])).toBeDefined();
    expect(r.analysis).toBeNull();
  });

  it('saves after each moved clip and ends progress at the last step', async () => {
    const t = setup();
    t.day.entries.set('b.MP4', file('b.MP4', 1, 4));
    t.dirs.set('b.MP4', t.day.handle);
    t.items.push({ clip: 'b.MP4', day: D, targets: [['Alumnos', 'Ana', D]], captures: [] });
    await runSplit(t.run);
    expect(t.saves.length).toBe(4);
    expect(t.saves.map((s) => Object.keys(s.splitPending ?? {}))).toEqual([['a.MP4'], [], ['b.MP4'], []]);
    expect(t.progress).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it('keeps the archive path when the leftover save fails', async () => {
    const t = setup();
    t.day.entries.set('del.MP4', file('del.MP4', 1, 5));
    t.run.state = { ...baseState(), clips: { 'del.MP4': { surfers: ['s1'], kinds: ['delete'] } } };
    t.run.save = async (s) => {
      if (s.clips['del.MP4'] && !s.split && !s.splitPending) throw new Error('disk');
      t.saves.push(s);
    };
    const r = await runSplit(t.run);
    expect(r.failed).toEqual([]);
    expect(r.analysis).toBe(`Registro/${D}/analisis`);
    expect(r.analysisError).not.toBeNull();
    expect(at(t.arch, ['Registro', D, 'analisis', 'review.json'])).toBeDefined();
  });

  it('keeps the archive path when removing .analysis fails', async () => {
    const t = setup();
    const remove = t.day.removeEntry.bind(t.day);
    t.day.removeEntry = async (name, o) => {
      if (name === '.analysis') throw new Error('locked');
      return remove(name, o);
    };
    const r = await runSplit(t.run);
    expect(r.analysis).toBe(`Registro/${D}/analisis`);
    expect(r.analysisError).not.toBeNull();
    expect(t.progress.at(-1)).toEqual([2, 2]);
  });
});
