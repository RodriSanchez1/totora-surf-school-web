import { describe, expect, it } from 'vitest';
import { matchesSplitArchive, pinSplitArchive, splitDestination } from '../lib/review/split-archive';
import { emptyState, markSplit, parseState } from '../lib/review/state';
import { FakeDir } from './fake-fs';

describe('the archive of an interrupted split', () => {
  const noHandle = async () => undefined;
  const noSave = async () => {};

  it('pins before the first move, survives reload, and leaves a changed default for the next review', async () => {
    const original = new FakeDir('archive').handle;
    const current = new FakeDir('archive').handle;
    let saved = '';
    const pinned = await pinSplitArchive(emptyState(), original, async (s) => { saved = JSON.stringify(s); });
    const restored = parseState(saved);
    const lookup = async (id: string) => id === pinned.splitArchive ? original : undefined;
    expect(await splitDestination(restored, current, lookup)).toBe(original);
    expect(await matchesSplitArchive(restored, original)).toBe(true);
    expect(await matchesSplitArchive(restored, current)).toBe(false);
    expect(await splitDestination(restored, current, noHandle)).toBeNull();
    expect(await splitDestination(emptyState(), current, lookup)).toBe(current);
    expect((await pinSplitArchive(emptyState(), original, noSave)).splitArchive).toBe(pinned.splitArchive);
  });

  it('offers the original-folder picker when a cached handle is denied, deleted or lacks the marker', async () => {
    const original = new FakeDir('archive').handle;
    const current = new FakeDir('archive').handle;
    const pinned = await pinSplitArchive(emptyState(), original, noSave);
    const denied = Object.assign(new FakeDir('archive').handle, { queryPermission: async () => 'denied' });
    const deleted = Object.assign(new FakeDir('archive').handle, { getDirectoryHandle: async () => {
      throw new DOMException('deleted', 'InvalidStateError');
    } });
    for (const stale of [denied, deleted, current]) {
      expect(await splitDestination(pinned, current, async () => stale)).toBeNull();
    }
    expect(await matchesSplitArchive(pinned, original)).toBe(true);
    expect(await matchesSplitArchive(pinned, current)).toBe(false);
  });

  it('requires an explicit folder with the recorded clips for a legacy partial split', async () => {
    const original = new FakeDir('archive');
    const current = new FakeDir('archive');
    const dir = await original.getDirectoryHandle('extras', { create: true });
    dir.entries.set('clip.mp4', new Blob(['clip']));
    const old = markSplit(emptyState(), 'clip.mp4', { at: '', modified: 1, to: ['extras/clip.mp4'] });
    expect(await splitDestination(old, current.handle, noHandle)).toBeNull();
    expect(await matchesSplitArchive(old, current.handle)).toBe(false);
    expect(await matchesSplitArchive(old, original.handle)).toBe(true);
  });

  it('gives each split its own id, kept across reruns', async () => {
    const archive = new FakeDir('archive').handle;
    const a = await pinSplitArchive(emptyState(), archive, noSave);
    const b = await pinSplitArchive(emptyState(), archive, noSave);
    expect(a.splitId).toBeTruthy();
    expect(b.splitId).toBeTruthy();
    expect(a.splitId).not.toBe(b.splitId);
    expect(a.splitArchive).toBe(b.splitArchive);
    expect((await pinSplitArchive(a, archive, noSave)).splitId).toBe(a.splitId);
  });

  it('gives an id to a split interrupted before split ids existed, and saves it before resuming', async () => {
    const archive = new FakeDir('archive').handle;
    const { splitId: _drop, ...old } = await pinSplitArchive(emptyState(), archive, noSave);
    let saved = '';
    const resumed = await pinSplitArchive(old, archive, async (s) => { saved = JSON.stringify(s); });
    expect(resumed.splitArchive).toBe(old.splitArchive);
    expect(resumed.splitId).toBeTruthy();
    expect(parseState(saved).splitId).toBe(resumed.splitId);
  });

  it('stops when the day folder cannot save the destination', async () => {
    await expect(pinSplitArchive(emptyState(), new FakeDir('archive').handle, async () => {
      throw new Error('disk');
    })).rejects.toThrow('disk');
  });
});
