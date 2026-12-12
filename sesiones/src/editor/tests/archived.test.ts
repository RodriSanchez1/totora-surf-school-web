import { describe, expect, it } from 'vitest';
import type { Footage } from '../lib/footage';
import { findClips, listArchived } from '../lib/review/archived';
import { FolderStore } from '../lib/review/folder-store';
import { emptyState, type FolderState } from '../lib/review/state';
import { FakeDir } from './fake-fs';

async function put(root: FakeDir, path: string[], content: Blob | string) {
  let dir = root;
  for (const step of path.slice(0, -1)) dir = await dir.getDirectoryHandle(step, { create: true });
  dir.entries.set(path[path.length - 1], typeof content === 'string' ? new Blob([content]) : content);
}

const state = (split: FolderState['split'], clips: FolderState['clips'] = {}): FolderState => ({ ...emptyState(), clips, split });
const rec = (to: string[], modified = 1) => ({ at: '2026-12-07T10:00:00Z', to, modified });

describe('listArchived', () => {
  it('lists the reviews newest day first, then the higher analisis number', async () => {
    const root = new FakeDir('archive');
    const tags = { surfers: ['ana'], kinds: [] };
    const s = state(
      { 'a.MP4': rec(['x']), 'b.MP4': rec(['y']), 'c.MP4': rec(['z']) },
      { 'a.MP4': tags, 'b.MP4': { surfers: ['ana', 'bo'], kinds: [] }, 'c.MP4': { surfers: ['cy'], kinds: [] } },
    );
    await put(root, ['Registro', '2026-12-06', 'analisis', 'review.json'], JSON.stringify(s));
    await put(root, ['Registro', '2026-12-07', 'analisis', 'review.json'], JSON.stringify(s));
    await put(root, ['Registro', '2026-12-07', 'analisis-2', 'review.json'], JSON.stringify(s));
    await put(root, ['Registro', '2026-12-07', 'analisis-10', 'review.json'], JSON.stringify(s));
    await put(root, ['Registro', '2026-12-07', 'extras', 'x.MP4'], 'x');
    await put(root, ['Registro', 'notes.txt'], 'hi');
    await put(root, ['Registro', '2026-12-05', 'analisis', 'review.json'], '{ damaged');
    const list = await listArchived(root.handle);
    expect(list.map((r) => `${r.day} ${r.folder}`)).toEqual([
      '2026-12-07 analisis-10',
      '2026-12-07 analisis-2',
      '2026-12-07 analisis',
      '2026-12-06 analisis',
    ]);
    expect(list[0].clips).toBe(3);
    expect(list[0].students).toEqual(['ana', 'bo', 'cy']);
    expect(list[0].state.split).toBeDefined();
  });

  it('is empty without a Registro folder', async () => {
    expect(await listArchived(new FakeDir('archive').handle)).toEqual([]);
  });

  it('reopens an archived upload with its session cards and no draft', async () => {
    const root = new FakeDir('archive');
    const day = '2026-12-07';
    const footage: Footage[] = [
      { date: day, time: 'morning', surfers: ['ana'] },
      { date: day, time: 'afternoon', spot: 'North', surfers: ['bo'] },
    ];
    const saved: FolderState = {
      ...emptyState(),
      uploads: [{ group: `${day}_183012`, talkDate: day, at: `${day}T22:00:00.000Z`, captures: [], clips: {}, footage }],
    };
    const store = new FolderStore(root.handle, ['Registro', day, 'analisis']);
    await store.saveState(saved);

    const [review] = await listArchived(root.handle);
    expect(review?.state).toStrictEqual(saved);
  });
});

describe('findClips', () => {
  const file = (text: string) => new Blob([text], { type: 'video/mp4' });

  it('finds every clip', async () => {
    const root = new FakeDir('archive');
    await put(root, ['Alumnos', 'Ana', '2026-12-07', 'a.MP4'], file('a'));
    await put(root, ['Alumnos', 'Bo', '2026-12-07', 'b.MP4'], file('b'));
    const s = state({ 'a.MP4': rec(['Alumnos/Ana/2026-12-07/a.MP4']), 'b.MP4': rec(['Alumnos/Bo/2026-12-07/b.MP4']) });
    const r = await findClips(root.handle, s);
    expect(r.found.map((f) => f.name)).toEqual(['a.MP4', 'b.MP4']);
    expect(r.missing).toBe(0);
  });

  it('counts a clip whose folder is gone as missing', async () => {
    const root = new FakeDir('archive');
    await put(root, ['Alumnos', 'Ana', '2026-12-07', 'a.MP4'], file('a'));
    const s = state({ 'a.MP4': rec(['Alumnos/Ana/2026-12-07/a.MP4']), 'b.MP4': rec(['Alumnos/Bo/2026-12-07/b.MP4']) });
    const r = await findClips(root.handle, s);
    expect(r.found.map((f) => f.name)).toEqual(['a.MP4']);
    expect(r.missing).toBe(1);
  });

  it('falls back to the second path', async () => {
    const root = new FakeDir('archive');
    await put(root, ['Alumnos', 'Bo', '2026-12-07', 'a.MP4'], file('a'));
    const s = state({ 'a.MP4': rec(['Alumnos/Ana/2026-12-07/a.MP4', 'Alumnos/Bo/2026-12-07/a.MP4']) });
    const r = await findClips(root.handle, s);
    expect(r.found).toHaveLength(1);
    expect(r.missing).toBe(0);
  });

  it('restores the original name and time of a renamed clip', async () => {
    const root = new FakeDir('archive');
    await put(root, ['Alumnos', 'Ana', '2026-12-07', 'a-2.MP4'], file('a'));
    const s = state({ 'a.MP4': rec(['Alumnos/Ana/2026-12-07/a-2.MP4'], 123456) });
    const [f] = (await findClips(root.handle, s)).found;
    expect(f.name).toBe('a.MP4');
    expect(f.lastModified).toBe(123456);
    expect(await f.text()).toBe('a');
  });
});
