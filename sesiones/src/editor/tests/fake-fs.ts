/**
 * An in-memory folder with the File System Access calls the review uses. Like the real one, a writable stream
 * replaces the file only when it is closed.
 */
export class FakeDir {
  readonly kind = 'directory';
  readonly entries = new Map<string, FakeDir | Blob>();

  /** Names whose writes fail on close(), leaving the file as it was. */
  static failWrites = new Set<string>();

  /** Names whose native move leaves a truncated (empty) target. */
  static truncateMoves = new Set<string>();

  constructor(
    readonly name: string,
    readonly options: { move?: boolean } = {},
  ) {}

  get handle(): FileSystemDirectoryHandle {
    return this as unknown as FileSystemDirectoryHandle;
  }

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FakeDir> {
    const entry = this.entries.get(name);
    if (entry instanceof FakeDir) return entry;
    if (entry) throw new DOMException(name, 'TypeMismatchError');
    if (!options?.create) throw new DOMException(name, 'NotFoundError');
    const dir = new FakeDir(name, this.options);
    this.entries.set(name, dir);
    return dir;
  }

  async getFileHandle(name: string, options?: { create?: boolean }) {
    const entry = this.entries.get(name);
    if (entry instanceof FakeDir) throw new DOMException(name, 'TypeMismatchError');
    if (!entry) {
      if (!options?.create) throw new DOMException(name, 'NotFoundError');
      this.entries.set(name, new Blob([]));
    }
    const dir = this;
    const handle = {
      kind: 'file' as const,
      name,
      getFile: async () => fileOf(dir.entries.get(name) as Blob, name),
      createWritable: async () => {
        const parts: BlobPart[] = [];
        return {
          write: async (data: BlobPart) => void parts.push(data),
          close: async () => {
            if (FakeDir.failWrites.has(name)) throw new DOMException(name, 'NotAllowedError');
            dir.entries.set(name, new File(parts, name, { lastModified: Date.now() }));
          },
        };
      },
      ...(this.options.move
        ? {
            move: async (dest: FakeDir, newName: string) => {
              const entry = dir.entries.get(name);
              if (!entry) throw new DOMException(name, 'NotFoundError');
              dest.entries.set(newName, FakeDir.truncateMoves.has(name) ? new Blob([]) : entry);
              dir.entries.delete(name);
            },
          }
        : {}),
    };
    return handle;
  }

  async removeEntry(name: string, options?: { recursive?: boolean }): Promise<void> {
    const entry = this.entries.get(name);
    if (!entry) throw new DOMException(name, 'NotFoundError');
    if (entry instanceof FakeDir && entry.entries.size > 0 && !options?.recursive) {
      throw new DOMException(name, 'InvalidModificationError');
    }
    this.entries.delete(name);
  }

  /** The path from this folder to other: [] for itself, null when it is not inside. */
  async resolve(other: FakeDir): Promise<string[] | null> {
    if (other === this) return [];
    for (const [name, entry] of this.entries) {
      if (!(entry instanceof FakeDir)) continue;
      const sub = await entry.resolve(other);
      if (sub) return [name, ...sub];
    }
    return null;
  }

  async isSameEntry(other: FakeDir): Promise<boolean> {
    return other === this;
  }

  async *values() {
    for (const [name, entry] of this.entries) {
      yield entry instanceof FakeDir ? entry : { kind: 'file' as const, name, getFile: async () => fileOf(entry, name) };
    }
  }
}

/** The stored entry as a File, keeping its lastModified when it has one. */
function fileOf(entry: Blob, name: string): File {
  return new File([entry], name, { lastModified: (entry as File).lastModified ?? Date.now() });
}
