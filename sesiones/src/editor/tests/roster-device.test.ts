import { IDBFactory as FakeIDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { MemoryDevice, openDeviceRoster, type DeviceStore } from '../lib/roster/device';
import type { Student } from '../lib/roster/roster';

const fresh = () => new FakeIDBFactory() as unknown as IDBFactory;
const at = (s: string) => `2026-12-0${s}T10:00:00.000Z`;
const st = (id: string, name: string, extra: Partial<Student> = {}): Student =>
  ({ id, name, color: 'sky', added: at('1'), updated: at('1'), ...extra });

describe.each<[string, () => Promise<DeviceStore>]>([
  ['IndexedDB', () => openDeviceRoster(fresh())],
  ['memory', async () => new MemoryDevice()],
])('device roster (%s)', (_name, open) => {
  it('starts empty', async () => {
    const d = await open();
    expect(await d.load()).toEqual([]);
    expect(await d.pending()).toBe(false);
    expect(await d.used()).toEqual({});
  });
  it('keeps students, the pending mark and the used times', async () => {
    const d = await open();
    await d.save([st('ana', 'Ana')]);
    await d.setPending(true);
    await d.saveUsed({ ana: at('2') });
    expect(await d.load()).toEqual([st('ana', 'Ana')]);
    expect(await d.pending()).toBe(true);
    expect(await d.used()).toEqual({ ana: at('2') });
  });
  it('keeps unknown fields', async () => {
    const d = await open();
    await d.save([st('ana', 'Ana', { level: 'x' })]);
    expect(await d.load()).toEqual([st('ana', 'Ana', { level: 'x' })]);
  });
  it('merges instead of overwriting', async () => {
    const d = await open();
    await d.save([st('ana', 'Ana')]);
    await d.save([st('leo', 'Leo', { added: at('2'), updated: at('2') })]);
    expect((await d.load()).map((s) => s.id)).toEqual(['ana', 'leo']);
    await d.saveUsed({ ana: at('2') });
    await d.saveUsed({ leo: at('3') });
    expect(await d.used()).toEqual({ ana: at('2'), leo: at('3') });
  });
});

describe('device roster (IndexedDB only)', () => {
  it('survives reopening the same database', async () => {
    const idb = fresh();
    const a = await openDeviceRoster(idb);
    await a.save([st('ana', 'Ana')]);
    await a.setPending(true);
    await a.saveUsed({ ana: at('2') });
    const b = await openDeviceRoster(idb);
    expect(await b.load()).toEqual([st('ana', 'Ana')]);
    expect(await b.pending()).toBe(true);
    expect(await b.used()).toEqual({ ana: at('2') });
  });
  it("two stores on one database keep each other's writes", async () => {
    const idb = fresh();
    const a = await openDeviceRoster(idb);
    const b = await openDeviceRoster(idb);
    const leo = st('leo', 'Leo', { added: at('2'), updated: at('2') });
    await Promise.all([a.save([st('ana', 'Ana')]), b.save([leo])]);
    await Promise.all([a.saveUsed({ ana: at('2') }), b.saveUsed({ leo: at('3') })]);
    const c = await openDeviceRoster(idb);
    expect((await c.load()).map((s) => s.id)).toEqual(['ana', 'leo']);
    expect(await c.used()).toEqual({ ana: at('2'), leo: at('3') });
  });
});
