/**
 * Runs a split: moves each planned clip into the archive (a folder per student, or the shared record), then files
 * the review's .analysis/ folder under Registro/<date>/analisis. Pure logic over directory handles.
 */
import { clipFingerprint, copyTree, dirAt, fileAt, placeFile, writeText, type Mover } from './archive-fs';
import { ANALYSIS_DIR } from './folder-store';
import { ANALISIS, CAPTURAS, REGISTRO, leftover, numbered, type SplitItem } from './split-plan';
import { markSplit, parseState, type FolderState, type SplitRecord } from './state';

type Dir = FileSystemDirectoryHandle;

export interface SplitRun {
  /** The day folder: holds .analysis/. */
  day: Dir;
  /** Clip file name → the subfolder that holds it (uniqueDirs). A clip missing here fails. */
  dirs: Map<string, Dir>;
  archive: Dir;
  items: SplitItem[];
  state: FolderState;
  /** 'YYYY-MM-DD' for Registro/<date>/analisis*. */
  reviewDay: string;
  /** Writes the state to the day folder's .analysis/review.json. Must reject when the write fails. */
  save(state: FolderState): Promise<void>;
  onProgress(done: number, total: number): void;
  now?: () => string;
}

export interface SplitResult {
  state: FolderState;
  done: string[];
  failed: string[];
  /** Of failed: names in two subfolders of the day folder (not in dirs); a rerun cannot fix them. */
  repeated: string[];
  /**
   * Where .analysis/ was archived, e.g. 'Registro/2026-12-07/analisis-2'; null when the copy did not complete
   * (it stayed in the day folder). Non-null together with analysisError means archived, but cleanup failed.
   */
  analysis: string | null;
  /**
   * The archive step threw (clips were all placed). With analysis null the review is still in the day folder;
   * with analysis set the copy is complete and removing .analysis/ or saving the leftover failed.
   */
  analysisError: unknown | null;
}

const isStudent = (target: string[]) => target[0] !== REGISTRO;

/**
 * Whether the archived review.json at path was written by this same split run, null when there is none. Only a
 * matching split id counts: a missing id (an unpinned run, an older file) or a damaged file is another review.
 */
async function sameReview(archive: Dir, path: string[], state: FolderState): Promise<boolean | null> {
  const file = await fileAt(archive, path);
  if (!file) return null;
  if (!state.splitId) return false;
  try {
    return parseState(await file.text()).splitId === state.splitId;
  } catch {
    return false;
  }
}

async function archiveAnalysis(run: SplitRun, state: FolderState, archived: (path: string) => void): Promise<void> {
  const base = [REGISTRO, run.reviewDay];
  let folder = ANALISIS;
  for (let n = 1; ; n++) {
    folder = numbered(ANALISIS, n);
    const same = await sameReview(run.archive, [...base, folder, 'review.json'], state);
    if (same !== false) break;
  }
  const target = (await dirAt(run.archive, [...base, folder], true))!;
  await writeText(target, 'review.json', JSON.stringify(state, null, 2));
  const source = (await dirAt(run.day, [ANALYSIS_DIR], false))!;
  await copyTree(source, target, ['review.json']);
  archived([...base, folder].join('/'));
  await run.day.removeEntry(ANALYSIS_DIR, { recursive: true });
  const rest = leftover(state);
  if (rest) await run.save(rest);
}

export async function runSplit(run: SplitRun): Promise<SplitResult> {
  const now = run.now ?? (() => new Date().toISOString());
  const mover: Mover = { canMove: null };
  const pending = Object.entries(run.state.splitPending ?? {});
  const items = run.items.filter(({ clip }) => !run.state.splitPending?.[clip]);
  const total = pending.length + items.length + 1;
  let state = run.state;
  const done: string[] = [];
  const failed: string[] = [];
  const repeated: string[] = [];

  async function save(next: FolderState) {
    await run.save(next);
    state = next;
  }

  async function finish(clip: string, record: SplitRecord) {
    const { splitPending, ...rest } = state;
    const remaining = { ...splitPending };
    delete remaining[clip];
    const next = markSplit(rest, clip, record);
    if (Object.keys(remaining).length) next.splitPending = remaining;
    await save(next);
    done.push(clip);
  }

  // Earlier student copies have finished. Journal their actual paths and the collision-resolved last
  // target before placeFile can remove the source, including when the target already contains the clip.
  async function moveLast(from: Dir, source: string[], clip: string, folder: Dir, target: string[],
    fingerprint: string, record: SplitRecord) {
    await placeFile(from, clip, folder, 'move', mover, async (name) => {
      const to = [...record.to.slice(0, -1), [...target, name].join('/')];
      const intent = { source, fingerprint, record: { ...record, to } };
      await save({ ...state, splitPending: { ...state.splitPending, [clip]: intent } });
    });
    await finish(clip, state.splitPending![clip].record);
  }

  for (const [i, [clip, intent]] of pending.entries()) {
    try {
      const { source, fingerprint, record } = intent;
      const original = await fileAt(run.day, [...source, clip]);
      // With a source, placeFile can retry the final move. Without it, every recorded copy must match.
      for (const path of original ? record.to.slice(0, -1) : record.to) {
        const file = await fileAt(run.archive, path.split('/'));
        if (!file || await clipFingerprint(file) !== fingerprint) throw new Error(`Incomplete archived clip: ${path}`);
      }
      if (original) {
        if (await clipFingerprint(original) !== fingerprint) throw new Error(`Source clip changed: ${clip}`);
        const from = (await dirAt(run.day, source, false))!;
        const target = record.to[record.to.length - 1].split('/').slice(0, -1);
        const folder = (await dirAt(run.archive, target, true))!;
        await moveLast(from, source, clip, folder, target, fingerprint, record);
      } else {
        await finish(clip, record);
      }
    } catch (e) {
      console.error(`Split: could not finish moving ${clip}`, e);
      failed.push(clip);
    }
    run.onProgress(i + 1, total);
  }

  for (const [i, item] of items.entries()) {
    try {
      const from = run.dirs.get(item.clip);
      if (!from) {
        repeated.push(item.clip);
        throw new Error(`${item.clip} is not in a single folder`);
      }
      const file = await (await from.getFileHandle(item.clip)).getFile();
      const source = await run.day.resolve(from);
      if (!source) throw new Error(`Missing source folder for ${item.clip}`);
      const folders: Dir[] = [];
      for (const target of item.targets) folders.push((await dirAt(run.archive, target, true))!);
      // A capture listed but not on disk (its write failed) is only a bonus copy: it never holds the clip back.
      const pictures = item.captures.length ? await dirAt(run.day, [ANALYSIS_DIR, 'captures'], false) : null;
      const present: string[] = [];
      for (const name of item.captures) {
        if (pictures && await fileAt(pictures, [name])) present.push(name);
        else console.warn(`Split: capture ${name} of ${item.clip} is missing, moving the clip without it`);
      }
      if (present.length) {
        for (const [t, target] of item.targets.entries()) {
          if (!isStudent(target)) continue;
          const pics = (await dirAt(folders[t], [CAPTURAS], true))!;
          for (const name of present) await placeFile(pictures!, name, pics, 'copy', mover);
        }
      }
      const to: string[] = [];
      for (const [t, target] of item.targets.slice(0, -1).entries()) {
        const placed = await placeFile(from, item.clip, folders[t], 'copy', mover);
        to.push([...target, placed].join('/'));
      }
      const last = item.targets.length - 1;
      const target = item.targets[last];
      to.push([...target, item.clip].join('/'));
      await moveLast(from, source, item.clip, folders[last], target, await clipFingerprint(file),
        { at: now(), to, modified: file.lastModified });
    } catch (e) {
      console.error(`Split: could not move ${item.clip}`, e);
      failed.push(item.clip);
    }
    run.onProgress(pending.length + i + 1, total);
  }

  if (mover.canMove === true) console.info('Split: clips moved with move()');
  else if (mover.canMove === false) console.info('Split: move() not used, clips copied then removed:', mover.fallback);
  else console.info('Split: move() was not tried (no clip reached its final move)');

  let analysis: string | null = null;
  let analysisError: unknown | null = null;
  if (!failed.length) {
    try {
      await archiveAnalysis(run, state, (path) => (analysis = path));
    } catch (e) {
      analysisError = e;
    }
  }
  run.onProgress(total, total);
  return { state, done, failed, repeated, analysis, analysisError };
}
