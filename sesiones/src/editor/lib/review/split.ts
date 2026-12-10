/**
 * Runs a split: moves each planned clip into the archive (a folder per student, or the shared record), then files
 * the review's .analysis/ folder under Registro/<date>/analisis. Pure logic over directory handles.
 */
import { copyTree, dirAt, fileAt, placeFile, writeText, type Mover } from './archive-fs';
import { ANALYSIS_DIR } from './folder-store';
import { ANALISIS, CAPTURAS, REGISTRO, leftover, numbered, type SplitItem } from './split-plan';
import { markSplit, parseState, reviewId, type FolderState } from './state';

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

/** Whether the archived review.json at path is the same review as `state` (a damaged one counts as another). */
async function sameReview(archive: Dir, path: string[], state: FolderState): Promise<boolean | null> {
  const file = await fileAt(archive, path);
  if (!file) return null;
  try {
    return reviewId(parseState(await file.text())) === reviewId(state);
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
  const total = run.items.length + 1;
  let state = run.state;
  const done: string[] = [];
  const failed: string[] = [];
  const repeated: string[] = [];

  for (const [i, item] of run.items.entries()) {
    try {
      const from = run.dirs.get(item.clip);
      if (!from) {
        repeated.push(item.clip);
        throw new Error(`${item.clip} is not in a single folder`);
      }
      const modified = (await (await from.getFileHandle(item.clip)).getFile()).lastModified;
      const folders: Dir[] = [];
      for (const target of item.targets) folders.push((await dirAt(run.archive, target, true))!);
      if (item.captures.length) {
        const source = await dirAt(run.day, [ANALYSIS_DIR, 'captures'], false);
        for (const [t, target] of item.targets.entries()) {
          if (!isStudent(target)) continue;
          const pics = (await dirAt(folders[t], [CAPTURAS], true))!;
          for (const name of item.captures) await placeFile(source!, name, pics, 'copy', mover);
        }
      }
      const to: string[] = [];
      for (const [t, target] of item.targets.entries()) {
        const last = t === item.targets.length - 1;
        const placed = await placeFile(from, item.clip, folders[t], last ? 'move' : 'copy', mover);
        to.push([...target, placed].join('/'));
      }
      state = markSplit(state, item.clip, { at: now(), to, modified });
      await run.save(state);
      done.push(item.clip);
    } catch {
      failed.push(item.clip);
    }
    run.onProgress(i + 1, total);
  }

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
