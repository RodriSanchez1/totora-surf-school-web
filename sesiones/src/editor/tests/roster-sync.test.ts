import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryDevice, type DeviceStore } from '../lib/roster/device';
import { RosterFormatError, type RosterStore, type SeedStudent, type Student } from '../lib/roster/roster';
import { Roster } from '../lib/roster/sync';

const at = (s: string) => `2026-12-0${s}T10:00:00.000Z`;
const st = (id: string, name: string, extra: Partial<Student> = {}): Student =>
  ({ id, name, color: 'sky', added: at('1'), updated: at('1'), ...extra });
const seed: SeedStudent[] = [{ id: 'bea', name: 'Bea', color: 'red' }];

class FakeDrive implements RosterStore {
  file: Student[] = [];
  loads = 0;
  saves = 0;
  fail = false;
  error?: Error;
  gate?: Promise<void>;
  afterSave?: () => void;
  async load(): Promise<Student[]> {
    this.loads++;
    await this.gate;
    if (this.error) throw this.error;
    if (this.fail) throw new TypeError('Failed to fetch');
    return [...this.file];
  }
  async save(students: Student[]): Promise<void> {
    if (this.fail) throw new TypeError('Failed to fetch');
    this.saves++;
    this.file = [...students];
    const after = this.afterSave;
    this.afterSave = undefined;
    after?.();
  }
}

let signed: boolean;
let drive: FakeDrive;
let device: MemoryDevice;
let tick: number;
const now = () => at(String(5 + tick++));
const make = (d: MemoryDevice = device) => new Roster({ seed, device: d, drive, signedIn: () => signed, now });
const flush = () => new Promise((r) => setTimeout(r, 0));
const names = (list: Student[]) => list.map((s) => s.name);

beforeEach(() => {
  signed = true;
  drive = new FakeDrive();
  device = new MemoryDevice();
  tick = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('roster sync', () => {
  it('starts with the YAML students and adds the device copy when ready', async () => {
    await device.save([st('leo', 'Leo')]);
    const roster = make();
    expect(names(roster.list())).toEqual(['Bea']);
    await roster.ready;
    expect(names(roster.list()).sort()).toEqual(['Bea', 'Leo']);
  });

  it('adds on the device at once and marks pending', async () => {
    signed = false;
    const roster = make();
    await roster.add('Ana');
    expect(names(await device.load())).toContain('Ana');
    expect(roster.isPending()).toBe(true);
    expect(await device.pending()).toBe(true);
    expect(await roster.sync()).toBe(true);
    expect(names(drive.file)).toContain('Ana');
    expect(roster.isPending()).toBe(false);
    expect(await device.pending()).toBe(false);
  });

  it('starts a sync of its own when signed in', async () => {
    const roster = make();
    await roster.add('Ana');
    await vi.waitFor(() => expect(names(drive.file)).toContain('Ana'));
    await vi.waitFor(() => expect(roster.isPending()).toBe(false));
  });

  it('keeps a student added offline pending until a sync succeeds', async () => {
    drive.fail = true;
    const roster = make();
    await roster.add('Ana');
    expect(await roster.sync()).toBe(false);
    expect(roster.isPending()).toBe(true);
    drive.fail = false;
    expect(await roster.sync()).toBe(true);
    expect(names(drive.file)).toContain('Ana');
  });

  it('does not write Drive when not signed in', async () => {
    signed = false;
    const roster = make();
    await roster.add('Ana');
    await flush();
    expect(drive.saves).toBe(0);
  });

  it("keeps another device's student written since the last read", async () => {
    drive.file = [st('leo', 'Leo')];
    const roster = make();
    await roster.add('Ana');
    await roster.sync();
    expect(names(drive.file)).toEqual(expect.arrayContaining(['Ana', 'Leo']));
    expect(names(roster.list())).toEqual(expect.arrayContaining(['Ana', 'Leo']));
  });

  it('stays pending when a student is added during a sync', async () => {
    signed = false;
    const roster = make();
    await roster.add('Ana');
    let release!: () => void;
    drive.gate = new Promise((r) => (release = r));
    const first = roster.sync();
    await flush();
    await roster.add('Mar');
    release();
    expect(await first).toBe(true);
    expect(roster.isPending()).toBe(true);
    drive.gate = undefined;
    expect(await roster.sync()).toBe(true);
    expect(names(drive.file)).toContain('Mar');
    expect(roster.isPending()).toBe(false);
  });

  it('retries once when another device wrote between read and write', async () => {
    signed = false;
    drive.afterSave = () => (drive.file = [st('leo', 'Leo')]);
    const roster = make();
    await roster.add('Ana');
    expect(await roster.sync()).toBe(true);
    expect(drive.saves).toBe(2);
    expect(names(drive.file)).toEqual(expect.arrayContaining(['Ana', 'Leo']));
    expect(roster.isPending()).toBe(false);
  });

  it('keeps pending when the retry loses the race again', async () => {
    signed = false;
    drive.afterSave = () => (drive.file = [st('leo', 'Leo')]);
    const roster = make();
    await roster.add('Ana');
    const save = drive.save.bind(drive);
    drive.save = async (s) => {
      await save(s);
      drive.file = [st('leo', 'Leo')];
    };
    expect(await roster.sync()).toBe(true);
    expect(roster.isPending()).toBe(true);
  });

  it("keeps another tab's students", async () => {
    signed = false;
    const a = make();
    const b = make();
    await a.add('Ana');
    await b.add('Leo');
    expect(names(await device.load())).toEqual(expect.arrayContaining(['Ana', 'Leo']));
    await b.sync();
    expect(names(drive.file)).toEqual(expect.arrayContaining(['Ana', 'Leo']));
  });

  it('does not overwrite a students.json it cannot read', async () => {
    drive.error = new RosterFormatError('x');
    const roster = make();
    await roster.add('Ana');
    expect(await roster.sync()).toBe(false);
    expect(drive.saves).toBe(0);
    expect(roster.isPending()).toBe(true);
  });

  it('renames everywhere', async () => {
    const roster = make();
    const ana = await roster.add('Ana');
    await roster.sync();
    await roster.rename(ana.id, 'Anita');
    await roster.sync();
    expect(drive.file.find((s) => s.id === ana.id)?.name).toBe('Anita');
    expect(roster.get(ana.id)?.name).toBe('Anita');
  });

  it('does not set pending for a no-op rename', async () => {
    signed = false;
    const roster = make();
    await roster.ready;
    await roster.rename('bea', 'Bea');
    await roster.rename('nobody', 'X');
    expect(roster.isPending()).toBe(false);
    expect(await device.load()).toEqual([]);
  });

  it('falls back to memory when IndexedDB cannot open', async () => {
    signed = false;
    const roster = new Roster({ seed, device: Promise.reject(new Error('blocked')), drive: null, signedIn: () => false, now });
    await roster.ready;
    expect(names(roster.list())).toContain('Bea');
    await roster.add('Ana');
    expect(names(roster.list())).toContain('Ana');
    expect(console.warn).toHaveBeenCalled();
  });

  it('syncs to nothing without a drive and tracks used times and changes', async () => {
    const roster = new Roster({ seed, device, drive: null, signedIn: () => false, now });
    const listener = vi.fn();
    const off = roster.onChange(listener);
    roster.touch(['bea']);
    await roster.add('Ana');
    expect(await roster.sync()).toBe(false);
    expect(roster.used().bea).toBeTruthy();
    expect(listener).toHaveBeenCalled();
    off();
    listener.mockClear();
    await roster.add('Leo');
    expect(listener).not.toHaveBeenCalled();
    await flush();
    expect((await device.used()).bea).toBeTruthy();
  });

  it('keeps pending when a student is added during the final device read', async () => {
    signed = false;
    let roster!: Roster;
    let loads = 0;
    // The sync's final device read is its second one (step 1 is the first).
    const wrapped: DeviceStore = {
      load: async () => {
        const list = await device.load();
        if (++loads === 2) await roster.add('Mar');
        return list;
      },
      save: (x) => device.save(x),
      pending: () => device.pending(),
      setPending: (p) => device.setPending(p),
      used: () => device.used(),
      saveUsed: (u) => device.saveUsed(u),
    };
    roster = make(wrapped);
    await roster.add('Ana');
    loads = 0;
    expect(await roster.sync()).toBe(true);
    expect(roster.isPending()).toBe(true);
    expect(await device.pending()).toBe(true);
    expect(await roster.sync()).toBe(true);
    expect(names(drive.file)).toContain('Mar');
    expect(roster.isPending()).toBe(false);
  });

  it('survives a listener that throws', async () => {
    signed = false;
    const roster = make();
    roster.onChange(() => {
      throw new Error('boom');
    });
    await expect(roster.ready).resolves.toBeUndefined();
    await roster.add('Ana');
    expect(names(await device.load())).toContain('Ana');
    expect(await roster.sync()).toBe(true);
  });
});
