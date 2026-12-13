import { z } from 'astro/zod';
import { ACCENTS } from '../src/editor/lib/accents.ts';
import { mergeFootage, TIMES_OF_DAY } from '../src/editor/lib/footage.ts';
import { sessionDate, surferSchema } from '../src/lib/session-day.ts';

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
