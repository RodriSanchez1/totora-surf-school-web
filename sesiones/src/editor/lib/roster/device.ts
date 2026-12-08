/**
 * The roster on this device (IndexedDB): the students, whether some are still to reach Drive, and when each student
 * was last used. Saves merge with what is stored, so a second tab's students are never dropped.
 */
import { merge, type RosterStore, type Student } from './roster';

export interface DeviceStore extends RosterStore {
  pending(): Promise<boolean>;
  setPending(pending: boolean): Promise<void>;
  used(): Promise<Record<string, string>>;
  saveUsed(used: Record<string, string>): Promise<void>;
}

/** Everything in fields: for the catalog demo and for when IndexedDB fails. */
export class MemoryDevice implements DeviceStore {
  #students: Student[] = [];
  #pending = false;
  #used: Record<string, string> = {};

  async load(): Promise<Student[]> {
    return [...this.#students];
  }
  async save(students: Student[]): Promise<void> {
    this.#students = merge(this.#students, students);
  }
  async pending(): Promise<boolean> {
    return this.#pending;
  }
  async setPending(pending: boolean): Promise<void> {
    this.#pending = pending;
  }
  async used(): Promise<Record<string, string>> {
    return { ...this.#used };
  }
  async saveUsed(used: Record<string, string>): Promise<void> {
    this.#used = { ...this.#used, ...used };
  }
}

const DB = 'video-editor-roster';
const KV = 'kv';
const STUDENTS = 'students';
const PENDING = 'pending';
const USED = 'used';

function result<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function complete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

class IdbDevice implements DeviceStore {
  readonly #db: IDBDatabase;

  constructor(db: IDBDatabase) {
    this.#db = db;
  }

  async #get<T>(key: string): Promise<T | undefined> {
    return (await result(this.#db.transaction(KV).objectStore(KV).get(key))) as T | undefined;
  }

  /** Reads and writes a key in one transaction, so two tabs cannot interleave. */
  async #update<T>(key: string, next: (stored: T | undefined) => T): Promise<void> {
    const tx = this.#db.transaction(KV, 'readwrite');
    const store = tx.objectStore(KV);
    const done = complete(tx);
    // Handled even when the read fails and `done` is never awaited.
    done.catch(() => {});
    const stored = (await result(store.get(key))) as T | undefined;
    store.put(next(stored), key);
    await done;
  }

  async load(): Promise<Student[]> {
    return (await this.#get<Student[]>(STUDENTS)) ?? [];
  }
  save(students: Student[]): Promise<void> {
    return this.#update<Student[]>(STUDENTS, (stored) => merge(stored ?? [], students));
  }
  async pending(): Promise<boolean> {
    return (await this.#get<boolean>(PENDING)) ?? false;
  }
  setPending(pending: boolean): Promise<void> {
    return this.#update<boolean>(PENDING, () => pending);
  }
  async used(): Promise<Record<string, string>> {
    return (await this.#get<Record<string, string>>(USED)) ?? {};
  }
  saveUsed(used: Record<string, string>): Promise<void> {
    return this.#update<Record<string, string>>(USED, (stored) => ({ ...stored, ...used }));
  }
}

/** Opens (or creates) the database. Tests pass a fake-indexeddb IDBFactory. */
export async function openDeviceRoster(idb: IDBFactory = indexedDB): Promise<DeviceStore> {
  const req = idb.open(DB, 1);
  req.onupgradeneeded = () => {
    if (!req.result.objectStoreNames.contains(KV)) req.result.createObjectStore(KV);
  };
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    // Opened after giving up (the other tab closed): nobody uses it, so let it go.
    req.onsuccess = () => (blocked ? req.result.close() : resolve(req.result));
    req.onerror = () => reject(req.error);
    req.onblocked = () => {
      blocked = true;
      reject(new Error('roster store blocked by another tab'));
    };
  });
  // Let a newer version open without waiting for this tab.
  db.onversionchange = () => db.close();
  return new IdbDevice(db);
}
