import { z } from 'astro/zod';
import { ACCENTS } from '../editor/lib/accents.ts';
import { TIMES_OF_DAY } from '../editor/lib/footage.ts';

export const sessionDate = z.preprocess((value) => {
  if (value instanceof Date && Number.isFinite(value.valueOf())) {
    return value.toISOString().replace(/T00:00:00\.000Z$/, '');
  }
  return value;
}, z.iso.date());

export const surferSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(1).transform((name) => name.split(/\s+/u)[0])
    .refine((first) => !first.includes('@'), 'Expected a first name without an email address'),
  color: z.enum(ACCENTS),
});

export const sessionDaySchema = z.object({
  date: sessionDate,
  sessions: z.array(z.object({
    time: z.enum(TIMES_OF_DAY),
    spot: z.string().trim().min(1).optional(),
    surfers: z.array(surferSchema),
  })).min(1),
});

export type SessionDay = z.infer<typeof sessionDaySchema>;
export type Session = SessionDay['sessions'][number];

export function dayId(entry: string, value: unknown): string {
  const date = sessionDate.safeParse(value);
  if (!date.success || entry !== `${date.data}.yaml`) {
    throw new Error(`${entry}: expected a valid date matching the filename`);
  }
  return date.data;
}
