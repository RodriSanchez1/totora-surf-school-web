/**
 * The student roster as pure functions: names, ids, colors, merging and the picker's suggestions.
 * Stores (device, Drive) and the UI live elsewhere; this file does no I/O.
 */
import { ACCENTS } from '../accents';

export type Accent = (typeof ACCENTS)[number];

/** A student as the host's data file gives it. */
export interface SeedStudent {
  id: string;
  name: string;
  color: Accent;
}

/** A student in the roster. Unknown fields are kept on rewrite. */
export interface Student extends SeedStudent {
  added: string;
  updated: string;
  [field: string]: unknown;
}

export interface RosterStore {
  load(): Promise<Student[]>;
  save(students: Student[]): Promise<void>;
}

/** The students.json file. Unknown top-level fields are kept on rewrite. */
export interface RosterFile {
  version: number;
  students: Student[];
  [field: string]: unknown;
}

/** Time given to students that come from the host's data file, so any edit is newer. */
export const SEED_TIME = '1970-01-01T00:00:00.000Z';
export const RECENT_LIMIT = 8;
export const MATCH_LIMIT = 30;
export const NAME_MAX = 60;

/** Lower case, no accents, single spaces: what names are compared by. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

/** A name ready to store, or null when nothing is left. */
export function cleanName(name: string): string | null {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX).trim();
  return clean || null;
}

/** A `[a-z0-9-]+` id from a name, unique among `taken`. */
export function makeId(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'student';
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** The accent used by the fewest students; ties go in `ACCENTS` order. */
export function pickColor(students: Student[]): Accent {
  const count = new Map<Accent, number>(ACCENTS.map((c) => [c, 0]));
  for (const s of students) if (count.has(s.color)) count.set(s.color, count.get(s.color)! + 1);
  return ACCENTS.reduce((best, c) => (count.get(c)! < count.get(best)! ? c : best));
}

export function fromSeed(seed: SeedStudent[]): Student[] {
  return seed.map((s) => ({ ...s, added: SEED_TIME, updated: SEED_TIME }));
}

export function addStudent(students: Student[], name: string, now: string): { students: Student[]; student: Student } {
  const clean = cleanName(name);
  if (!clean) throw new Error('A student needs a name');
  const student: Student = { id: makeId(clean, students.map((s) => s.id)), name: clean, color: pickColor(students), added: now, updated: now };
  return { students: [...students, student], student };
}

export function renameStudent(students: Student[], id: string, name: string, now: string): Student[] {
  const clean = cleanName(name);
  if (!clean || !students.some((s) => s.id === id)) return students;
  return students.map((s) => (s.id === id ? { ...s, name: clean, updated: now } : s));
}

const time = (iso: string) => Date.parse(iso) || 0;

/**
 * Union by id. The copy with the later `updated` wins (a tie goes to the later list); unknown fields of both survive
 * and `added` is the earliest. Ordered by `added`, then `id`.
 */
export function merge(...lists: Student[][]): Student[] {
  const byId = new Map<string, Student>();
  for (const list of lists) {
    for (const s of list) {
      const prev = byId.get(s.id);
      if (!prev) {
        byId.set(s.id, s);
        continue;
      }
      const [loser, winner] = time(s.updated) >= time(prev.updated) ? [prev, s] : [s, prev];
      const added = time(prev.added) <= time(s.added) ? prev.added : s.added;
      byId.set(s.id, { ...loser, ...winner, added });
    }
  }
  return [...byId.values()].sort((a, b) => time(a.added) - time(b.added) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function sortedKeys(s: Student): [string, unknown][] {
  return Object.entries(s).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Same students, whatever the order of the list or of each student's keys. */
export function sameStudents(a: Student[], b: Student[]): boolean {
  if (a.length !== b.length) return false;
  const norm = (list: Student[]) => JSON.stringify([...list].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)).map(sortedKeys));
  return norm(a) === norm(b);
}

export class RosterFormatError extends Error {}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads students.json. Throws RosterFormatError when it cannot be trusted; drops bad entries; keeps unknown fields. */
export function parseRosterFile(text: string): RosterFile {
  if (!text.trim()) return { version: 1, students: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new RosterFormatError('students.json is not valid JSON');
  }
  if (!isObject(raw)) throw new RosterFormatError('students.json must be an object');
  if (!Array.isArray(raw.students)) throw new RosterFormatError('students.json needs a students list');
  const students: Student[] = [];
  for (const e of raw.students) {
    if (!isObject(e) || typeof e.id !== 'string' || !/^[a-z0-9-]+$/.test(e.id)) continue;
    if (typeof e.name !== 'string' || !e.name.trim()) continue;
    const color = ACCENTS.includes(e.color as Accent) ? (e.color as Accent) : pickColor(students);
    students.push({
      ...e,
      id: e.id,
      name: e.name,
      color,
      added: typeof e.added === 'string' ? e.added : SEED_TIME,
      updated: typeof e.updated === 'string' ? e.updated : SEED_TIME,
    });
  }
  return { ...raw, version: typeof raw.version === 'number' ? raw.version : 1, students };
}

export function toRosterFile(students: Student[], top: Record<string, unknown> = {}): string {
  return JSON.stringify({ ...top, version: top.version ?? 1, students }, null, 2) + '\n';
}

const byName = (a: Student, b: Student) => a.name.localeCompare(b.name, 'es');

/** What the picker lists for a query, and whether it offers to add the typed name. */
export function suggest(
  students: Student[],
  o: { query: string; selected: string[]; priority?: string[]; used?: Record<string, string> },
): { shown: Student[]; canAdd: boolean } {
  const q = fold(o.query);
  const isSelected = (s: Student) => o.selected.includes(s.id);

  if (!q) {
    const byId = new Map(students.map((s) => [s.id, s]));
    const shown = o.selected.map((id) => byId.get(id)).filter((s): s is Student => !!s);
    const seen = new Set(shown.map((s) => s.id));
    for (const id of o.priority ?? []) {
      const s = byId.get(id);
      if (s && !seen.has(id) && shown.length < RECENT_LIMIT) {
        shown.push(s);
        seen.add(id);
      }
    }
    const recency = (s: Student) => Math.max(time(s.added), o.used?.[s.id] ? time(o.used[s.id]) : 0);
    const rest = students.filter((s) => !seen.has(s.id)).sort((a, b) => recency(b) - recency(a) || byName(a, b));
    for (const s of rest) {
      if (shown.length >= RECENT_LIMIT) break;
      shown.push(s);
    }
    return { shown, canAdd: false };
  }

  const order = (a: Student, b: Student) => Number(isSelected(b)) - Number(isSelected(a)) || byName(a, b);
  const close: Student[] = [];
  const loose: Student[] = [];
  for (const s of students) {
    const f = fold(s.name);
    if (f === q || f.startsWith(q) || q.startsWith(f)) close.push(s);
    else if (f.includes(q)) loose.push(s);
  }
  const shown = [...close.sort(order), ...loose.sort(order)].slice(0, MATCH_LIMIT);
  const typed = o.query.trim().toLocaleLowerCase('es');
  return { shown, canAdd: !students.some((s) => s.name.toLocaleLowerCase('es') === typed) };
}
