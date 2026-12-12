import { dirAt, fileAt } from './archive-fs';
import { canRead } from './folder';
import { REGISTRO } from './split-plan';
import type { FolderState } from './state';

type Dir = FileSystemDirectoryHandle;
const prefix = '.archive-';
const marker = /^\.archive-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function resumingSplit(state: FolderState): boolean {
  return !!state.splitArchive || Object.keys(state.split ?? {}).length > 0;
}

/** A missing handle (another device, or cleared browser storage) needs an explicit original-folder pick. */
export async function splitDestination(
  state: FolderState,
  preferred: Dir | null,
  lookup: (id: string) => Promise<Dir | undefined>,
): Promise<Dir | null> {
  if (!state.splitArchive) return resumingSplit(state) ? null : preferred;
  try {
    const remembered = await lookup(state.splitArchive);
    if (remembered && await canRead(remembered, true) && await matchesSplitArchive(state, remembered)) return remembered;
  } catch {
    // A stale directory handle can throw while requesting access or reading its marker.
  }
  return null;
}

export async function matchesSplitArchive(state: FolderState, archive: Dir): Promise<boolean> {
  if (state.splitArchive) {
    const name = prefix + state.splitArchive;
    return marker.test(name) && !!(await fileAt(archive, [REGISTRO, name]));
  }
  // Old reviews have only relative paths. Check the original folder picked by the reviewer before resuming.
  for (const record of Object.values(state.split ?? {})) {
    if (!record.to.length) return false;
    for (const path of record.to) {
      if (!(await fileAt(archive, path.split('/')))) return false;
    }
  }
  return true;
}

/** One empty marker per archive, shared by its reviews and recognizable on another device. */
async function identifyArchive(archive: Dir): Promise<string> {
  const registro = (await dirAt(archive, [REGISTRO], true))!;
  for await (const entry of registro.values()) {
    if (entry.kind === 'file' && marker.test(entry.name)) return entry.name.slice(prefix.length);
  }
  const id = crypto.randomUUID();
  await registro.getFileHandle(prefix + id, { create: true });
  return id;
}

type Pinned = FolderState & { splitArchive: string; splitId: string };

/**
 * Commit the archive identity and this run's id in the day folder before allowing the first copy or move.
 * A split interrupted before run ids existed gets a fresh one: at worst its review is archived a second time
 * in a new analisis folder, never over another review's.
 */
export async function pinSplitArchive(state: FolderState, archive: Dir, save: (state: FolderState) => Promise<void>): Promise<Pinned> {
  if (state.splitArchive && state.splitId) return { ...state, splitArchive: state.splitArchive, splitId: state.splitId };
  const pinned = {
    ...state,
    splitArchive: state.splitArchive ?? await identifyArchive(archive),
    splitId: state.splitId ?? crypto.randomUUID(),
  };
  await save(pinned);
  return pinned;
}
