/**
 * The roster one page shares: students on the device at once, and on Drive whenever a sync gets through.
 * Several parts of the page (and several tabs) use it; nothing here may drop what another one wrote.
 */
import { googleAccount } from '../audio/google';
import { DriveRoster } from './drive';
import { MemoryDevice, openDeviceRoster, type DeviceStore } from './device';
import {
  addStudent,
  cleanName,
  fromSeed,
  merge,
  renameStudent,
  sameStudents,
  type RosterStore,
  type SeedStudent,
  type Student,
} from './roster';

export interface RosterDeps {
  seed: SeedStudent[];
  device: DeviceStore | Promise<DeviceStore>;
  /** Null when the page has no Drive folder: the roster then lives on the device only. */
  drive: RosterStore | null;
  signedIn: () => boolean;
  now?: () => string;
}

export class Roster {
  readonly ready: Promise<void>;
  private students: Student[];
  private usedAt: Record<string, string> = {};
  private pending = false;
  /** Moves on every add and rename, so a sync can tell something changed while it ran. */
  private changes = 0;
  private device: DeviceStore = new MemoryDevice();
  private chain: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  private now: () => string;

  constructor(private deps: RosterDeps) {
    this.now = deps.now ?? (() => new Date().toISOString());
    this.students = fromSeed(deps.seed);
    this.ready = this.open();
  }

  private async open(): Promise<void> {
    try {
      this.device = await this.deps.device;
    } catch (e) {
      console.warn('Roster: device storage unavailable, keeping the roster in memory', e);
      this.device = new MemoryDevice();
    }
    try {
      const [stored, pending, used] = await Promise.all([this.device.load(), this.device.pending(), this.device.used()]);
      this.students = merge(fromSeed(this.deps.seed), stored, this.students);
      this.pending ||= pending;
      this.usedAt = { ...used, ...this.usedAt };
    } catch (e) {
      console.warn('Roster: could not read the device copy', e);
    }
    this.emit();
  }

  list(): Student[] {
    return this.students;
  }
  get(id: string): Student | undefined {
    return this.students.find((s) => s.id === id);
  }
  used(): Record<string, string> {
    return this.usedAt;
  }
  isPending(): boolean {
    return this.pending;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  private emit(): void {
    for (const l of [...this.listeners]) {
      try {
        l();
      } catch (e) {
        console.warn('Roster: a listener failed', e);
      }
    }
  }

  async add(name: string): Promise<Student> {
    await this.ready;
    const { students, student } = addStudent(this.students, name, this.now());
    await this.commit(students);
    return student;
  }

  async rename(id: string, name: string): Promise<void> {
    await this.ready;
    if (this.get(id)?.name === cleanName(name)) return;
    const students = renameStudent(this.students, id, name, this.now());
    if (students === this.students) return;
    await this.commit(students);
  }

  /** The new list is in memory and marked pending before the first await, so a running sync sees the change. */
  private async commit(students: Student[]): Promise<void> {
    this.students = students;
    this.changes++;
    this.pending = true;
    this.emit();
    try {
      await this.device.save(students);
      await this.device.setPending(true);
    } catch (e) {
      console.warn('Roster: could not save on this device', e);
    }
    if (this.deps.drive && this.deps.signedIn()) void this.sync();
  }

  touch(ids: string[]): void {
    const at = this.now();
    const used: Record<string, string> = {};
    for (const id of ids) used[id] = this.usedAt[id] = at;
    void this.ready.then(() => this.device.saveUsed(used)).catch((e) => console.warn('Roster: could not save used times', e));
  }

  /** One at a time. Resolves true when every write it tried went through; `isPending()` says whether all is on Drive. */
  sync(): Promise<boolean> {
    const run = this.chain.then(() => this.runSync());
    this.chain = run;
    return run;
  }

  private async runSync(): Promise<boolean> {
    await this.ready;
    const drive = this.deps.drive;
    if (!drive) return false;
    try {
      const startedAt = this.changes;
      const local = merge(await this.device.load(), this.students);
      const remote = await drive.load();
      let merged = merge(remote, local);
      const write = this.pending || !sameStudents(remote, merged);
      if (write) await drive.save(merged);
      let gaveUp = false;
      if (write) {
        // Another device may have written between our read and our write: read back and retry once.
        const check = await drive.load();
        if (!sameStudents(merge(check, merged), check)) {
          merged = merge(check, merged);
          await drive.save(merged);
          const again = await drive.load();
          gaveUp = !sameStudents(merge(again, merged), again);
        }
      }
      const before = this.students;
      const wasPending = this.pending;
      this.students = merge(merged, this.students);
      try {
        await this.device.save(this.students);
        // Another tab may have saved on the device since step 1: only clear when Drive has all of it.
        const covered = sameStudents(merge(merged, await this.device.load()), merged);
        // Read after the last await: an add during it must keep the roster pending.
        if (this.changes === startedAt && !gaveUp && covered) {
          this.pending = false;
          await this.device.setPending(false);
        }
      } finally {
        if (this.pending !== wasPending || !sameStudents(before, this.students)) this.emit();
      }
      return true;
    } catch (e) {
      console.warn('Roster: sync failed', e);
      return false;
    }
  }
}

export interface RosterConfig {
  seed: SeedStudent[];
  avatarFiles: string[];
  base: string;
  folderId?: string;
  clientId?: string;
}

const pages = new WeakMap<Document, { roster: Roster; config: RosterConfig } | null>();

/** The page's roster, built once from its `data-roster` attribute; null when the page has none. */
export function rosterFor(doc: Document = document): { roster: Roster; config: RosterConfig } | null {
  if (pages.has(doc)) return pages.get(doc)!;
  const raw = doc.querySelector<HTMLElement>('[data-roster]')?.dataset.roster;
  if (!raw) {
    pages.set(doc, null);
    return null;
  }
  let config: RosterConfig;
  try {
    config = JSON.parse(raw) as RosterConfig;
  } catch (e) {
    console.warn('Roster: unreadable data-roster attribute', e);
    pages.set(doc, null);
    return null;
  }
  const account = config.folderId && config.clientId ? googleAccount(config.clientId) : null;
  const drive =
    account &&
    new DriveRoster(
      {
        fetch: window.fetch.bind(window),
        token: (force) => account.token(force),
        waitForConnection: () =>
          navigator.onLine ? Promise.resolve() : new Promise((r) => addEventListener('online', () => r(), { once: true })),
      },
      config.folderId!,
    );
  const roster = new Roster({
    seed: config.seed,
    device: openDeviceRoster(),
    drive,
    signedIn: () => account?.hasToken() ?? false,
  });
  if (account) addEventListener('online', () => account.hasToken() && void roster.sync());
  const entry = { roster, config };
  pages.set(doc, entry);
  return entry;
}
