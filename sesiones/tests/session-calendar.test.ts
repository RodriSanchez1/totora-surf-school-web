import { describe, expect, it } from 'vitest';
import { todayIn } from '../src/editor/lib/calendar.ts';
import { calendarRange, monthCells, utcDay } from '../src/lib/session-calendar.ts';

describe('utcDay', () => {
  it('represents the civil date at UTC midnight', () => {
    expect(utcDay('2024-02-29').toISOString()).toBe('2024-02-29T00:00:00.000Z');
  });
});

describe('monthCells', () => {
  it('pads a leap-year February to Monday–Sunday weeks', () => {
    const cells = monthCells('2024-02');
    const days = Array.from({ length: 29 }, (_, i) => `2024-02-${String(i + 1).padStart(2, '0')}`);
    expect(cells).toEqual([null, null, null, ...days, null, null, null]);
  });

  it('uses exactly four weeks for a 28-day month starting on Monday', () => {
    const cells = monthCells('2021-02');
    expect(cells).toHaveLength(28);
    expect(cells[0]).toBe('2021-02-01');
    expect(cells.at(-1)).toBe('2021-02-28');
  });

  it('uses six weeks when a 31-day month starts on Sunday', () => {
    const cells = monthCells('2021-08');
    expect(cells).toHaveLength(42);
    expect(cells.slice(0, 7)).toEqual([null, null, null, null, null, null, '2021-08-01']);
    expect(cells.slice(-7)).toEqual(['2021-08-30', '2021-08-31', null, null, null, null, null]);
  });
});

describe('calendarRange', () => {
  it('uses the latest session for home and includes empty months through the build month', () => {
    const dates = ['2024-02-03', '2023-12-31'];
    expect(calendarRange(dates, '2024-03-15')).toEqual({
      homeMonth: '2024-02',
      months: ['2023-12', '2024-01', '2024-02', '2024-03'],
    });
    expect(dates).toEqual(['2024-02-03', '2023-12-31']);
  });

  it('uses only the build month when there are no sessions', () => {
    expect(calendarRange([], '2024-03-15')).toEqual({ homeMonth: '2024-03', months: ['2024-03'] });
  });

  it('uses the school date when UTC has already rolled into the next month', () => {
    const today = todayIn('America/Lima', new Date('2024-03-01T02:00:00Z'));
    expect(today).toBe('2024-02-29');
    expect(calendarRange(['2024-01-01'], today)).toEqual({
      homeMonth: '2024-01',
      months: ['2024-01', '2024-02'],
    });
  });

  it('stops at the last month representable by a four-digit year', () => {
    expect(calendarRange([], '9999-12-31')).toEqual({ homeMonth: '9999-12', months: ['9999-12'] });
  });
});
