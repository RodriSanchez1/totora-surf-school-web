import { describe, expect, it } from 'vitest';
import type { Footage } from '../lib/footage';
import { ANALYSIS_DIR, FolderStore } from '../lib/review/folder-store';
import { videosIn } from '../lib/review/folder';
import { newLog } from '../lib/review/log';
import { emptyState, setTags, type Draft } from '../lib/review/state';
import { FakeDir } from './fake-fs';

const tagged = setTags(emptyState(), 'C0001.MP4', { surfers: ['juan'], kinds: [] });

describe('FolderStore', () => {
  it('has no state and writes nothing in a folder never used', async () => {
    const root = new FakeDir('clips');
    const store = new FolderStore(root.handle);
    expect(await store.state()).toBeUndefined();
    expect(await store.capture('a.jpg')).toBeUndefined();
    await store.removeCapture('a.jpg');
    expect([...root.entries.keys()]).toEqual([]);
  });

  it('keeps the state in .analysis/review.json and reads it back', async () => {
    const root = new FakeDir('clips');
    await new FolderStore(root.handle).saveState(tagged);
    const analysis = root.entries.get(ANALYSIS_DIR) as FakeDir;
    expect([...analysis.entries.keys()]).toEqual(['review.json']);
    expect(await new FolderStore(root.handle).state()).toEqual(tagged);
  });

  it.each(['with cards', 'without cards'])('reopens a saved draft %s', async (variant) => {
    const root = new FakeDir('clips');
    const log = newLog('2026-10-27', '2026-10-27_183012', new Date('2026-10-27T21:30:12Z'));
    const footage: Footage[] = [
      { date: log.talkDate, time: 'morning', surfers: ['juan'] },
      { date: log.talkDate, time: 'afternoon', spot: 'North', surfers: [] },
    ];
    const file = `${log.group}_cap-1.jpg`;
    const draft: Draft = {
      log: {
        ...log,
        events: [{ type: 'capture', at: log.startedAt, clip: 'C0001.MP4', t: 1, id: '183012-1', file, surfers: ['juan'] }],
        ...(variant === 'with cards' ? { footage } : {}),
      },
      sessions: { [`${log.group}.review.json`]: 'https://upload' },
      uploaded: [file],
    };
    const state = { ...tagged, draft };
    await new FolderStore(root.handle).saveState(state);

    expect(await new FolderStore(root.handle).state()).toStrictEqual(state);
  });

  it('keeps each capture in .analysis/captures and removes it', async () => {
    const root = new FakeDir('clips');
    const store = new FolderStore(root.handle);
    await store.saveCapture('2026-10-27_183012_cap-1.jpg', new Blob(['jpeg']));
    expect(await (await store.capture('2026-10-27_183012_cap-1.jpg'))!.text()).toBe('jpeg');
    const captures = (root.entries.get(ANALYSIS_DIR) as FakeDir).entries.get('captures') as FakeDir;
    expect([...captures.entries.keys()]).toEqual(['2026-10-27_183012_cap-1.jpg']);
    await store.removeCapture('2026-10-27_183012_cap-1.jpg');
    expect(await store.capture('2026-10-27_183012_cap-1.jpg')).toBeUndefined();
  });

  it('throws on a damaged review.json instead of taking it as empty', async () => {
    const root = new FakeDir('clips');
    const analysis = await root.getDirectoryHandle(ANALYSIS_DIR, { create: true });
    analysis.entries.set('review.json', new Blob(['{"version":1,']));
    await expect(new FolderStore(root.handle).state()).rejects.toThrow();
  });

  it('finds out whether the folder takes writes and leaves nothing behind', async () => {
    const root = new FakeDir('clips');
    expect(await new FolderStore(root.handle).writable()).toBe(true);
    expect([...root.entries.keys()]).toEqual([]);

    const locked = new FakeDir('card');
    locked.getFileHandle = async () => {
      throw new DOMException('read-only', 'NoModificationAllowedError');
    };
    expect(await new FolderStore(locked.handle).writable()).toBe(false);
  });

  it('is never listed as clips', async () => {
    const root = new FakeDir('clips');
    await new FolderStore(root.handle).saveState(tagged);
    root.entries.set('C0001.MP4', new Blob(['x']));
    expect((await videosIn(root.handle)).map((v) => v.file.name)).toEqual(['C0001.MP4']);
  });
});

describe('FolderStore with an empty base', () => {
  it('keeps review.json and captures at the root of the folder', async () => {
    const root = new FakeDir('analisis');
    const store = new FolderStore(root.handle, []);
    await store.saveState(tagged);
    await store.saveCapture('a.jpg', new Blob(['jpeg']));
    expect([...root.entries.keys()].sort()).toEqual(['captures', 'review.json']);
    expect(await store.state()).toEqual(tagged);
    expect(await (await store.capture('a.jpg'))!.text()).toBe('jpeg');
  });
});
