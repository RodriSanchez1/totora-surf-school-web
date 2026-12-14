/**
 * Reads back what a split archived: the reviews saved under Registro/<day>/analisis[-n]/ and the clips
 * they cover, wherever those landed in the student folders.
 */
import { dirAt, fileAt } from './archive-fs';
import { ANALISIS, REGISTRO } from './split-plan';
import { clipTags, parseState, type FolderState } from './state';

type Dir = FileSystemDirectoryHandle;

export interface ArchivedReview {
  day: string;
  /** 'analisis', 'analisis-2'... */
  folder: string;
  dir: Dir;
  state: FolderState;
  /** Clips the split archived. */
  clips: number;
  /** Distinct surfer ids of those clips, in order of first appearance. */
  students: string[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const FOLDER = new RegExp(`^${ANALISIS}(-\\d+)?$`);

/** analisis = 1, analisis-10 = 10. */
const order = (folder: string) => Number(folder.split('-')[1] ?? 1);

async function subdirs(dir: Dir): Promise<Dir[]> {
  const out: Dir[] = [];
  for await (const entry of dir.values()) if (entry.kind === 'directory') out.push(entry as Dir);
  return out;
}

/** The archived reviews, newest day first, then the higher analisis number first. */
export async function listArchived(archive: Dir): Promise<ArchivedReview[]> {
  const registro = await dirAt(archive, [REGISTRO], false);
  if (!registro) return [];
  const out: ArchivedReview[] = [];
  for (const day of await subdirs(registro)) {
    if (!DAY.test(day.name)) continue;
    for (const dir of await subdirs(day)) {
      if (!FOLDER.test(dir.name)) continue;
      try {
        const file = await fileAt(dir, ['review.json']);
        if (!file) continue;
        const state = parseState(await file.text());
        const clips = Object.keys(state.split ?? {});
        const students = [...new Set(clips.flatMap((c) => clipTags(state, c).surfers))];
        out.push({ day: day.name, folder: dir.name, dir, state, clips: clips.length, students });
      } catch {
        // A damaged review.json: skip it.
      }
    }
  }
  return out.sort((a, b) => (a.day === b.day ? order(b.folder) - order(a.folder) : a.day < b.day ? 1 : -1));
}

/** The archived clips of a review, each with its original name and time; `missing` counts those not found. */
export async function findClips(archive: Dir, state: FolderState): Promise<{ found: File[]; missing: number }> {
  const found: File[] = [];
  let missing = 0;
  for (const [clip, record] of Object.entries(state.split ?? {})) {
    let hit: File | null = null;
    for (const path of record.to) {
      hit = await fileAt(archive, path.split('/'));
      if (hit) break;
    }
    if (hit) found.push(new File([hit], clip, { type: hit.type, lastModified: record.modified }));
    else missing++;
  }
  return { found, missing };
}
