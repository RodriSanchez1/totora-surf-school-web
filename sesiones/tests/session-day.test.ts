import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { dayId, sessionDate, sessionDaySchema, surferSchema } from '../src/lib/session-day.ts';

function loadFixture(filename: string): unknown {
  return load(readFileSync(new URL(`./fixtures/sessions/${filename}`, import.meta.url), 'utf8'));
}

describe('session dates', () => {
  it.each(['2024-02-29', '2024-03-01'])('validates the %s fixture and its filename', (date) => {
    const filename = `${date}.yaml`;
    const day = sessionDaySchema.parse(loadFixture(filename));
    expect(day.date).toBe(date);
    expect(dayId(filename, day.date)).toBe(date);
  });

  it('accepts a midnight UTC Date as the fixture date', () => {
    const filename = '2024-02-29.yaml';
    const day = sessionDaySchema.parse(loadFixture(filename));
    const date = new Date('2024-02-29T00:00:00Z');
    expect(sessionDaySchema.parse({ ...day, date })).toEqual(day);
    expect(dayId(filename, date)).toBe(day.date);
  });

  it('names the file when its date does not match', () => {
    expect(() => dayId('2024-02-28.yaml', '2024-02-29')).toThrow(/2024-02-28\.yaml/);
  });

  it.each(['2023-02-29', new Date('2024-02-29T12:00:00Z'), new Date(NaN)])(
    'rejects invalid day values (%s)',
    (date) => {
      expect(sessionDate.safeParse(date).success).toBe(false);
    },
  );
});

describe('public session days', () => {
  const date = '2024-02-29';
  const surfer = { id: 'wave', name: 'Luz', color: 'sky' };

  it('requires at least one session', () => {
    expect(sessionDaySchema.safeParse({ date }).success).toBe(false);
    expect(sessionDaySchema.safeParse({ date, sessions: [] }).success).toBe(false);
  });

  it('rejects an invalid time', () => {
    const sessions = [{ time: 'night', surfers: [surfer] }];
    expect(sessionDaySchema.safeParse({ date, sessions }).success).toBe(false);
  });

  it('keeps only the public surfer fields and first name', () => {
    const sessions = [{
      time: 'morning',
      surfers: [{ ...surfer, name: '  Luz Wave  ', email: 'wave@example.test' }],
    }];
    const day = sessionDaySchema.parse({ date, sessions });
    expect(day.sessions[0].surfers).toEqual([surfer]);
  });

  it.each([
    { id: 'Wave!' },
    { color: 'purple' },
    { name: '   ' },
    { name: 'wave@example.test' },
    { name: 'wave@example.test Wave' },
  ])('rejects invalid public surfer fields (%j)', (fields) => {
    expect(surferSchema.safeParse({ ...surfer, ...fields }).success).toBe(false);
  });
});
