/**
 * File System Access primitives for archiving a review: finding folders, moving or copying clips with a
 * checked size, and copying a folder tree. Nothing here is specific to a session layout.
 */
import { numbered } from './split-plan';

/** Whether the browser's native move works, shared across a run: null = not tried yet. */
export interface Mover {
  canMove: boolean | null;
  /** Why the run fell back to copy + remove (the error move() threw, or that it is missing), for the log. */
  fallback?: unknown;
}

type Dir = FileSystemDirectoryHandle;
type MovableFile = FileSystemFileHandle & { move?: (dest: Dir, name: string) => Promise<void> };
type ResolvingDir = Dir & { resolve?: (other: Dir) => Promise<string[] | null> };

/** Bytes compared from each end of two same-size files to tell whether they are the same clip. */
const EDGE = 64 * 1024;

const isError = (e: unknown, ...names: string[]) => e instanceof DOMException && names.includes(e.name);

/** Opens the folder picker for the archive, with read and write access. Throws an AbortError if cancelled. */
export function pickArchive(): Promise<Dir> {
  return window.showDirectoryPicker!({ id: 'video-editor-archive', mode: 'readwrite' });
}

/** The folder at path under root; null when a step is missing and create is false. */
export async function dirAt(root: Dir, path: string[], create: boolean): Promise<Dir | null> {
  let dir = root;
  for (const step of path) {
    try {
      dir = await dir.getDirectoryHandle(step, { create });
    } catch (e) {
      if (!create && isError(e, 'NotFoundError', 'TypeMismatchError')) return null;
      throw e;
    }
  }
  return dir;
}

/** The file at path under root (the last element is its name); null when it is not there. */
export async function fileAt(root: Dir, path: string[]): Promise<File | null> {
  const dir = await dirAt(root, path.slice(0, -1), false);
  if (!dir) return null;
  try {
    return await (await dir.getFileHandle(path[path.length - 1])).getFile();
  } catch (e) {
    if (isError(e, 'NotFoundError', 'TypeMismatchError')) return null;
    throw e;
  }
}

/** True when neither folder is the other or inside it. */
export async function apart(a: Dir, b: Dir): Promise<boolean> {
  const ra = a as ResolvingDir;
  const rb = b as ResolvingDir;
  if (ra.resolve && rb.resolve) {
    return (await ra.resolve(b)) === null && (await rb.resolve(a)) === null;
  }
  return !(await a.isSameEntry(b));
}

async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  const slices: [number, number][] = a.size <= 2 * EDGE ? [[0, a.size]] : [[0, EDGE], [a.size - EDGE, a.size]];
  for (const [from, to] of slices) {
    const x = new Uint8Array(await a.slice(from, to).arrayBuffer());
    const y = new Uint8Array(await b.slice(from, to).arrayBuffer());
    if (x.length !== y.length || x.some((v, i) => v !== y[i])) return false;
  }
  return true;
}

/** Size and a digest of the same edge bytes used to recognize an existing clip. */
export async function clipFingerprint(file: Blob): Promise<string> {
  const sample = file.size <= 2 * EDGE ? file : new Blob([file.slice(0, EDGE), file.slice(-EDGE)]);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await sample.arrayBuffer()));
  return file.size + ':' + Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function existing(dir: Dir, name: string): Promise<File | null> {
  try {
    return await (await dir.getFileHandle(name)).getFile();
  } catch (e) {
    if (isError(e, 'NotFoundError')) return null;
    throw e;
  }
}

async function removeQuietly(dir: Dir, name: string): Promise<void> {
  try {
    await dir.removeEntry(name);
  } catch (e) {
    if (!isError(e, 'NotFoundError')) throw e;
  }
}

/**
 * Writes the file's bytes to name in dir and checks the size. A failure removes the target only when this call
 * created it (absent or 0 bytes before); a non-empty file that was already there is never deleted.
 */
async function copyFile(file: File, dir: Dir, name: string): Promise<void> {
  const created = ((await existing(dir, name))?.size ?? 0) === 0;
  try {
    const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await writable.write(file);
    await writable.close();
    const written = await existing(dir, name);
    if (written?.size !== file.size) throw new Error(`Wrote ${written?.size ?? 0} of ${file.size} bytes to ${name}`);
  } catch (e) {
    if (created) await removeQuietly(dir, name);
    throw e;
  }
}

/**
 * Puts the clip `name` of `from` into `to` and returns the name it has there. A name already taken by a
 * different clip gets a number; the same clip (same size and edges) counts as placed; a 0-byte file (a cut
 * copy) is overwritten. In move mode the source goes away only once the target is checked.
 */
export async function placeFile(from: Dir, name: string, to: Dir, mode: 'copy' | 'move', mover: Mover, beforeMove?: (target: string) => Promise<void>): Promise<string> {
  const handle = (await from.getFileHandle(name)) as MovableFile;
  const file = await handle.getFile();
  const sourceSize = file.size;
  let target = name;
  for (let n = 1; ; n++) {
    target = numbered(name, n);
    const there = await existing(to, target);
    if (!there || there.size === 0) break;
    if (await sameBytes(file, there)) {
      if (mode === 'move') {
        if (beforeMove) {
          await beforeMove(target);
          const checked = await existing(to, target);
          if (!checked || !(await sameBytes(file, checked))) throw new Error(`Destination changed: ${target}`);
        }
        await from.removeEntry(name);
      }
      return target;
    }
  }

  if (mode === 'move' && beforeMove) {
    await beforeMove(target);
    if ((await existing(to, target))?.size) throw new Error(`Destination changed: ${target}`);
  }
  if (mode === 'move' && mover.canMove !== false && handle.move) {
    let moved = false;
    try {
      await handle.move(to, target);
      mover.canMove = true;
      moved = true;
    } catch (e) {
      if (e instanceof TypeError || isError(e, 'NotSupportedError')) {
        mover.canMove = false;
        mover.fallback = e;
      } else {
        const sourceThere = (await existing(from, name)) !== null;
        const targetFree = ((await existing(to, target))?.size ?? 0) === 0;
        if (!sourceThere || !targetFree) throw e;
        console.warn(`Split: move() failed for ${name}, copying it instead`, e);
      }
    }
    if (moved) {
      // After an atomic move the target is the only copy, so a size mismatch is reported but never removed.
      const size = (await existing(to, target))?.size ?? 0;
      if (size !== sourceSize) throw new Error(`Moved ${size} of ${sourceSize} bytes to ${target}`);
      return target;
    }
  } else if (mode === 'move') {
    if (mover.canMove !== false) mover.fallback = 'this browser has no FileSystemFileHandle.move()';
    mover.canMove = false;
  }

  await copyFile(file, to, target);
  if (mode === 'move') await from.removeEntry(name);
  return target;
}

/** Every file of `from`, recursively, into `to`, overwriting what is there. `skip` names are left out at the top level. */
export async function copyTree(from: Dir, to: Dir, skip: string[] = []): Promise<void> {
  for await (const entry of from.values()) {
    if (skip.includes(entry.name)) continue;
    if (entry.kind === 'directory') {
      await copyTree(entry as Dir, await to.getDirectoryHandle(entry.name, { create: true }));
    } else {
      await copyFile(await (entry as FileSystemFileHandle).getFile(), to, entry.name);
    }
  }
}

/** Writes text to name in dir and checks the size. */
export async function writeText(dir: Dir, name: string, text: string): Promise<void> {
  const blob = new Blob([text]);
  await copyFile(new File([blob], name), dir, name);
}
