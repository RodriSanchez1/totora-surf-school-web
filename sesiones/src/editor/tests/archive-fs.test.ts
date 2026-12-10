import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeDir } from './fake-fs';
import { apart, copyTree, writeText, dirAt, fileAt, placeFile, type Mover } from '../lib/review/archive-fs';

const bytes = (...n: number[]) => new Blob([new Uint8Array(n)]);
const sizeOf = async (d: FakeDir, name: string) => (await (await d.getFileHandle(name)).getFile()).size;
const has = (d: FakeDir, name: string) => d.entries.has(name);
const mover = (): Mover => ({ canMove: null });

afterEach(() => {
  FakeDir.failWrites.clear();
  FakeDir.truncateMoves.clear();
});

describe('placeFile', () => {
  it('copies and leaves the source', async () => {
    const a = new FakeDir('a');
    const b = new FakeDir('b');
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    expect(await placeFile(a.handle, 'C1.MP4', b.handle, 'copy', mover())).toBe('C1.MP4');
    expect(has(a, 'C1.MP4')).toBe(true);
    expect(new Uint8Array(await (b.entries.get('C1.MP4') as Blob).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('moves with the native move', async () => {
    const a = new FakeDir('a', { move: true });
    const b = new FakeDir('b', { move: true });
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    const m = mover();
    expect(await placeFile(a.handle, 'C1.MP4', b.handle, 'move', m)).toBe('C1.MP4');
    expect(has(a, 'C1.MP4')).toBe(false);
    expect(has(b, 'C1.MP4')).toBe(true);
    expect(m.canMove).toBe(true);
  });

  it('falls back to copy and remove without move, and stops trying', async () => {
    const a = new FakeDir('a');
    const b = new FakeDir('b');
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    a.entries.set('C2.MP4', bytes(4));
    const m = mover();
    await placeFile(a.handle, 'C1.MP4', b.handle, 'move', m);
    expect(has(a, 'C1.MP4')).toBe(false);
    expect(await sizeOf(b, 'C1.MP4')).toBe(3);
    expect(m.canMove).toBe(false);
    const spy = vi.spyOn(a, 'getFileHandle');
    await placeFile(a.handle, 'C2.MP4', b.handle, 'move', m);
    expect(has(a, 'C2.MP4')).toBe(false);
    expect(has(b, 'C2.MP4')).toBe(true);
    spy.mockRestore();
  });

  it('does not try move once canMove is false', async () => {
    const a = new FakeDir('a', { move: true });
    const b = new FakeDir('b', { move: true });
    a.entries.set('C1.MP4', bytes(1));
    const move = vi.fn();
    const orig = a.getFileHandle.bind(a);
    a.getFileHandle = async (name, o) => ({ ...(await orig(name, o)), move });
    await placeFile(a.handle, 'C1.MP4', b.handle, 'move', { canMove: false });
    expect(move).not.toHaveBeenCalled();
    expect(has(a, 'C1.MP4')).toBe(false);
    expect(has(b, 'C1.MP4')).toBe(true);
  });

  it('falls back when move throws NotSupportedError', async () => {
    const a = new FakeDir('a', { move: true });
    const b = new FakeDir('b', { move: true });
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    const orig = a.getFileHandle.bind(a);
    a.getFileHandle = async (name, o) => ({
      ...(await orig(name, o)),
      move: async () => {
        throw new DOMException('x', 'NotSupportedError');
      },
    });
    const m = mover();
    expect(await placeFile(a.handle, 'C1.MP4', b.handle, 'move', m)).toBe('C1.MP4');
    expect(has(a, 'C1.MP4')).toBe(false);
    expect(await sizeOf(b, 'C1.MP4')).toBe(3);
    expect(m.canMove).toBe(false);
  });

  it('falls back for one file when move throws another error and nothing moved', async () => {
    const a = new FakeDir('a', { move: true });
    const b = new FakeDir('b', { move: true });
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    const orig = a.getFileHandle.bind(a);
    a.getFileHandle = async (name, o) => ({
      ...(await orig(name, o)),
      move: async () => {
        throw new DOMException('x', 'InvalidModificationError');
      },
    });
    expect(await placeFile(a.handle, 'C1.MP4', b.handle, 'move', mover())).toBe('C1.MP4');
    expect(has(a, 'C1.MP4')).toBe(false);
    expect(await sizeOf(b, 'C1.MP4')).toBe(3);
  });

  it('numbers the name when the target holds other bytes of another size', async () => {
    const a = new FakeDir('a');
    const b = new FakeDir('b');
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    b.entries.set('C1.MP4', bytes(9, 9));
    expect(await placeFile(a.handle, 'C1.MP4', b.handle, 'copy', mover())).toBe('C1-2.MP4');
    expect(await sizeOf(b, 'C1-2.MP4')).toBe(3);
    expect(await sizeOf(b, 'C1.MP4')).toBe(2);
  });

  it('numbers the name when the size matches but the bytes differ', async () => {
    const a = new FakeDir('a');
    const b = new FakeDir('b');
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    b.entries.set('C1.MP4', bytes(9, 2, 3));
    expect(await placeFile(a.handle, 'C1.MP4', b.handle, 'copy', mover())).toBe('C1-2.MP4');
  });

  it('treats identical bytes as already placed, writing nothing and removing the source on move', async () => {
    const a = new FakeDir('a');
    const b = new FakeDir('b');
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    b.entries.set('C1.MP4', bytes(1, 2, 3));
    const spy = vi.spyOn(b, 'getFileHandle');
    expect(await placeFile(a.handle, 'C1.MP4', b.handle, 'move', mover())).toBe('C1.MP4');
    expect(spy).not.toHaveBeenCalledWith('C1.MP4', expect.objectContaining({ create: true }));
    expect(has(a, 'C1.MP4')).toBe(false);
    expect(has(b, 'C1-2.MP4')).toBe(false);
  });

  it('overwrites a 0-byte file in the target', async () => {
    const a = new FakeDir('a');
    const b = new FakeDir('b');
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    b.entries.set('C1.MP4', bytes());
    expect(await placeFile(a.handle, 'C1.MP4', b.handle, 'copy', mover())).toBe('C1.MP4');
    expect(await sizeOf(b, 'C1.MP4')).toBe(3);
  });

  it('throws when the native move leaves a short target, keeping that target', async () => {
    const a = new FakeDir('a', { move: true });
    const b = new FakeDir('b', { move: true });
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    FakeDir.truncateMoves.add('C1.MP4');
    await expect(placeFile(a.handle, 'C1.MP4', b.handle, 'move', mover())).rejects.toThrow(/moved|bytes/i);
    expect(has(b, 'C1.MP4')).toBe(true);
  });

  it('keeps the source and leaves no target when the write fails', async () => {
    const a = new FakeDir('a');
    const b = new FakeDir('b');
    a.entries.set('C1.MP4', bytes(1, 2, 3));
    FakeDir.failWrites.add('C1.MP4');
    await expect(placeFile(a.handle, 'C1.MP4', b.handle, 'move', mover())).rejects.toThrow();
    expect(has(a, 'C1.MP4')).toBe(true);
    expect(has(b, 'C1.MP4')).toBe(false);
  });
});

describe('FakeDir.removeEntry', () => {
  it('refuses a non-empty folder without recursive', async () => {
    const a = new FakeDir('a');
    const sub = await a.getDirectoryHandle('sub', { create: true });
    sub.entries.set('x', bytes(1));
    await expect(a.removeEntry('sub')).rejects.toThrow();
    await a.removeEntry('sub', { recursive: true });
    expect(has(a, 'sub')).toBe(false);
  });
});

describe('apart', () => {
  it('tells whether two folders are separate', async () => {
    const day = new FakeDir('day');
    const archive = await day.getDirectoryHandle('archive', { create: true });
    const x = new FakeDir('x');
    const y = new FakeDir('y');
    expect(await apart(day.handle, day.handle)).toBe(false);
    expect(await apart(day.handle, archive.handle)).toBe(false);
    expect(await apart(archive.handle, day.handle)).toBe(false);
    expect(await apart(x.handle, y.handle)).toBe(true);
  });
});

describe('copyTree', () => {
  it('copies every file recursively and leaves the source', async () => {
    const a = new FakeDir('a');
    const b = new FakeDir('b');
    a.entries.set('review.json', bytes(1, 2));
    a.entries.set('skipme.MP4', bytes(7));
    const cap = await a.getDirectoryHandle('captures', { create: true });
    cap.entries.set('a.jpg', bytes(1, 2, 3));
    await copyTree(a.handle, b.handle, ['skipme.MP4']);
    expect(await sizeOf(b, 'review.json')).toBe(2);
    expect(has(b, 'skipme.MP4')).toBe(false);
    expect(await sizeOf(await b.getDirectoryHandle('captures'), 'a.jpg')).toBe(3);
    expect(has(a, 'review.json')).toBe(true);
    expect(has(cap, 'a.jpg')).toBe(true);
  });
});

describe('overwriting', () => {
  it('keeps an existing non-empty file when writeText fails', async () => {
    const a = new FakeDir('a');
    a.entries.set('review.json', bytes(1, 2, 3));
    FakeDir.failWrites.add('review.json');
    await expect(writeText(a.handle, 'review.json', 'new')).rejects.toThrow();
    expect(await sizeOf(a, 'review.json')).toBe(3);
  });

  it('keeps an existing non-empty file when copyTree fails', async () => {
    const a = new FakeDir('a');
    const b = new FakeDir('b');
    a.entries.set('review.json', bytes(9, 9));
    b.entries.set('review.json', bytes(1, 2, 3));
    FakeDir.failWrites.add('review.json');
    await expect(copyTree(a.handle, b.handle)).rejects.toThrow();
    expect(await sizeOf(b, 'review.json')).toBe(3);
  });
});

describe('dirAt and fileAt', () => {
  it('return null for missing steps', async () => {
    const a = new FakeDir('a');
    expect(await dirAt(a.handle, ['x', 'y'], false)).toBeNull();
    expect(await fileAt(a.handle, ['x', 'f.json'])).toBeNull();
    expect(await fileAt(a.handle, ['f.json'])).toBeNull();
    expect(await dirAt(a.handle, ['x', 'y'], true)).not.toBeNull();
    a.entries.set('f.json', bytes(1));
    expect((await fileAt(a.handle, ['f.json']))?.size).toBe(1);
  });
});
