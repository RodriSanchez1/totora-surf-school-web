/**
 * Where each tagged clip goes when a review is archived: a folder per student, or the shared record. Pure.
 */
import { allCaptures, clipTags, type FolderState } from './state';

export const ALUMNOS = 'Alumnos', REGISTRO = 'Registro', EXTRAS = 'extras', PAISAJE = 'paisaje', ANALISIS = 'analisis', CAPTURAS = 'capturas';

/** A name that is safe as a Windows folder name. */
export function safeName(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim().replace(/[. ]+$/, '');
  return clean || '-';
}

/**
 * Folder name by student id: every roster student in roster order (a name equal to an earlier one, ignoring case,
 * gets its id appended), then the ids in `extra` that are not in the roster.
 */
export function studentFolders(students: { id: string; name: string }[], extra: string[]): Map<string, string> {
  const folders = new Map<string, string>();
  const taken = new Set<string>();
  for (const s of students) {
    let folder = safeName(s.name);
    if (taken.has(folder.toLocaleLowerCase())) folder = `${folder} (${s.id})`;
    taken.add(folder.toLocaleLowerCase());
    folders.set(s.id, folder);
  }
  for (const id of extra) if (!folders.has(id)) folders.set(id, safeName(id));
  return folders;
}

/** What stays in the day folder after the archive: only the clips marked delete, or null when there are none. */
export function leftover(state: FolderState): FolderState | null {
  const marked = Object.entries(state.clips).filter(([, t]) => t.kinds.includes('delete'));
  if (!marked.length) return null;
  const clips = Object.fromEntries(marked);
  const last = state.uploads.at(-1);
  return {
    version: 1,
    clips,
    draft: null,
    uploads: last ? [{ ...last, captures: [], clips: { ...clips } }] : [],
  };
}

/** The name of the nth clip with the same name: the first keeps it, the others get -n before the extension. */
export function numbered(name: string, n: number): string {
  if (n <= 1) return name;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)}-${n}${name.slice(dot)}` : `${name}-${n}`;
}

export interface SplitItem {
  clip: string;
  day: string;
  /** Folder paths (no file name) relative to the archive. */
  targets: string[][];
  /** Capture file names to copy into each student target's `capturas/`. */
  captures: string[];
}

/** One item per clip that moves, in the order of `clips`: skips deleted, already split and untagged clips. */
export function planSplit(clips: { name: string; day: string }[], state: FolderState, folders: Map<string, string>): SplitItem[] {
  const captures = allCaptures(state);
  const items: SplitItem[] = [];
  for (const { name, day } of clips) {
    if (state.split?.[name]) continue;
    const tags = clipTags(state, name);
    if (tags.kinds.includes('delete')) continue;
    if (tags.surfers.length) {
      items.push({
        clip: name,
        day,
        targets: tags.surfers.map((id) => [ALUMNOS, folders.get(id) ?? safeName(id), day]),
        captures: captures.filter((e) => e.clip === name).map((e) => e.file),
      });
    } else if (tags.kinds.includes('extras')) {
      items.push({ clip: name, day, targets: [[REGISTRO, day, EXTRAS]], captures: [] });
    } else if (tags.kinds.includes('landscape')) {
      items.push({ clip: name, day, targets: [[REGISTRO, day, PAISAJE]], captures: [] });
    }
  }
  return items;
}

export interface SplitSummary {
  clips: number;
  students: number;
  record: number;
}

export function summarize(items: SplitItem[]): SplitSummary {
  const students = new Set<string>();
  let clips = 0;
  let record = 0;
  for (const item of items) {
    if (item.targets[0]?.[0] === REGISTRO) record++;
    else {
      clips++;
      for (const t of item.targets) students.add(t[1]);
    }
  }
  return { clips, students: students.size, record };
}

/** The day the review is about: the last upload's talk date, else the draft's, else the fallback. */
export function reviewDay(state: FolderState, fallback: string): string {
  return state.uploads.at(-1)?.talkDate ?? state.draft?.log.talkDate ?? fallback;
}
