import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'astro/zod';
import { CORE_SCHEMA, dump, load } from 'js-yaml';
import { ACCENTS } from '../src/editor/lib/accents.ts';
import { mergeFootage, TIMES_OF_DAY } from '../src/editor/lib/footage.ts';
import { dayId, sessionDate, sessionDaySchema, surferSchema } from '../src/lib/session-day.ts';

export const footageInputSchema = z.object({
  footage: z.array(z.object({
    date: z.string().pipe(sessionDate),
    time: z.enum(TIMES_OF_DAY),
    spot: z.string().trim().optional(),
    surfers: z.array(surferSchema.shape.id),
  }).transform(({ spot, ...card }) => spot ? { ...card, spot } : card)),
});

/** @param {Pick<import('../src/editor/lib/footage.ts').Footage, 'date' | 'time' | 'spot'>} card */
function sessionKey({ date, time, spot }) {
  return JSON.stringify([date, time, spot?.trim() ?? '']);
}

/**
 * @param {unknown} footage
 * @param {import('../src/lib/session-day.ts').SessionDay[]} existingDays
 * @param {z.input<typeof surferSchema>[]} seeds
 * @param {z.input<typeof surferSchema>[]} rosterStudents
 */
export function mergeDays(footage, existingDays, seeds, rosterStudents) {
  const { footage: incomingCards } = footageInputSchema.parse({ footage });
  const touchedDates = new Set(incomingCards.map(({ date }) => date));
  const incomingBySession = new Map();
  for (const card of incomingCards) {
    const key = sessionKey(card);
    const ids = incomingBySession.get(key) ?? new Set();
    for (const id of card.surfers) ids.add(id);
    incomingBySession.set(key, ids);
  }

  const savedByDate = new Map();
  const savedBySession = new Map();
  const savedCards = [];
  for (const { date, sessions } of existingDays) {
    if (!touchedDates.has(date)) continue;
    const daySurfers = new Map();
    for (const { time, spot, surfers } of sessions) {
      const card = { date, time, spot, surfers: surfers.map(({ id }) => id) };
      const key = sessionKey(card);
      const sessionSurfers = savedBySession.get(key) ?? new Map();
      for (const surfer of surfers) {
        daySurfers.set(surfer.id, surfer);
        sessionSurfers.set(surfer.id, surfer);
      }
      savedBySession.set(key, sessionSurfers);
      savedCards.push(card);
    }
    savedByDate.set(date, daySurfers);
  }

  const rosterById = new Map(rosterStudents.map(person => [person.id, person]));
  const seedById = new Map(seeds.map(person => [person.id, person]));
  const cards = mergeFootage([savedCards, incomingCards].map(list =>
    list.map(card => ({ ...card, surfers: [...new Set(card.surfers)] }))
  ));
  /** @type {Map<string, import('../src/lib/session-day.ts').SessionDay>} */
  const days = new Map();
  /** @type {Set<string>} */
  const unknownIds = new Set();
  for (const { date, surfers: ids, ...session } of cards) {
    const key = sessionKey({ date, ...session });
    const incomingIds = incomingBySession.get(key);
    const sessionSurfers = savedBySession.get(key);
    const surfers = ids.sort().map(id => {
      const savedHere = sessionSurfers?.get(id);
      if (!incomingIds?.has(id)) return surferSchema.parse(savedHere);

      const roster = rosterById.get(id);
      const saved = savedHere ?? savedByDate.get(date)?.get(id);
      const seed = seedById.get(id);
      const fallback = { id, name: id, color: ACCENTS[0] };
      // A saved fallback still needs the roster on a retry.
      if (!roster && !seed && (!saved || (saved.name === id && saved.color === fallback.color))) {
        unknownIds.add(id);
      }
      return surferSchema.parse(roster ?? saved ?? seed ?? fallback);
    });
    const day = days.get(date) ?? { date, sessions: [] };
    day.sessions.push({ ...session, surfers });
    days.set(date, day);
  }
  return { days: [...days.values()], unknownIds: [...unknownIds].sort() };
}

/** @param {string} path @param {string} contents @param {'JSON' | 'YAML'} format */
function parseDocument(path, contents, format) {
  try {
    return format === 'JSON' ? JSON.parse(contents) : load(contents, { schema: CORE_SCHEMA });
  } catch {
    // Parser errors can include excerpts from private input.
    throw new Error(`${path}: invalid ${format}`);
  }
}

const students = z.array(z.unknown());
const seedDocument = z.tuple([z.object({ students: students.default([]) })]);
const rosterDocument = z.object({ students });

/** @param {string} path @param {unknown[]} entries */
function publicStudents(path, entries) {
  return entries.map((entry, index) => {
    const person = surferSchema.safeParse(entry);
    if (person.success) return person.data;

    const id = z.object({ id: surferSchema.shape.id }).safeParse(entry);
    const label = id.success ? `student ${id.data.id}` : `student #${index + 1}`;
    throw new Error(`${path}: invalid public fields for ${label} (expected an id, name and colour)`);
  });
}

/** @param {string} inputPath @param {string | undefined} rosterPath @param {string} projectDir */
export async function importFile(inputPath, rosterPath, projectDir) {
  const lock = join(projectDir, 'src/data/.sessions-import.lock');
  try {
    await mkdir(lock);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      throw new Error(`Session import is locked. Retry after the active import finishes. Lock: ${lock}`);
    }
    throw error;
  }
  try {
    return await importLocked(inputPath, rosterPath, projectDir);
  } finally {
    await rmdir(lock);
  }
}

/** @param {string} inputPath @param {string | undefined} rosterPath @param {string} projectDir */
async function importLocked(inputPath, rosterPath, projectDir) {
  const sourcePath = resolve(projectDir, inputPath);
  const input = footageInputSchema.safeParse(parseDocument(sourcePath, await readFile(sourcePath, 'utf8'), 'JSON'));
  if (!input.success) {
    const field = input.error.issues[0].path.join('.') || 'footage';
    throw new Error(`${sourcePath}: invalid footage input (${field})`);
  }
  const { footage } = input.data;

  const seedPath = join(projectDir, 'src/data/editor.yaml');
  const seed = seedDocument.safeParse(parseDocument(seedPath, await readFile(seedPath, 'utf8'), 'YAML'));
  if (!seed.success) throw new Error(`${seedPath}: expected one editor configuration with optional students`);
  const seeds = publicStudents(seedPath, seed.data[0].students);

  let rosterStudents = [];
  if (rosterPath !== undefined) {
    const path = resolve(projectDir, rosterPath);
    const roster = rosterDocument.safeParse(parseDocument(path, await readFile(path, 'utf8'), 'JSON'));
    if (!roster.success) throw new Error(`${path}: expected a students array`);
    rosterStudents = publicStudents(path, roster.data.students);
  }

  const sessionsDir = join(projectDir, 'src/data/sessions');
  const existingDays = [];
  const existingContents = new Map();
  for (const date of new Set(footage.map(card => card.date))) {
    const filename = `${date}.yaml`;
    const path = join(sessionsDir, filename);
    let contents;
    try {
      contents = await readFile(path, 'utf8');
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue;
      throw error;
    }
    const day = sessionDaySchema.safeParse(parseDocument(path, contents, 'YAML'));
    if (!day.success) throw new Error(`${path}: invalid session day`);
    dayId(filename, day.data.date);
    existingDays.push(day.data);
    existingContents.set(date, contents);
  }

  const result = mergeDays(footage, existingDays, seeds, rosterStudents);
  const changes = result.days.map(day => ({
    date: day.date,
    contents: dump(sessionDaySchema.parse(day)),
  })).filter(({ date, contents }) => contents !== existingContents.get(date));

  if (changes.length) await mkdir(sessionsDir, { recursive: true });
  for (const { date, contents } of changes) {
    const path = join(sessionsDir, `${date}.yaml`);
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, contents, { flag: 'wx' });
      await rename(temporary, path);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }
  return result;
}

if (import.meta.main) {
  const usage = 'Usage: npm run sessions:import -- <file.json> [students.json]';
  const args = process.argv.slice(2);
  try {
    if (args.length < 1 || args.length > 2 || args.some(arg => !arg || arg.startsWith('-'))) {
      throw new Error(usage);
    }
    const { unknownIds } = await importFile(args[0], args[1], process.cwd());
    for (const id of unknownIds) console.warn(`Missing student ID: ${id}. Rerun with students.json to resolve it.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Session import failed');
    process.exitCode = 1;
  }
}
