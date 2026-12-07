import { describe, expect, it } from 'vitest';
import { dayMonth, todayIn } from '../lib/calendar';

describe('dayMonth', () => {
  it('formats day/month', () => {
    expect(dayMonth('2026-11-01')).toBe('01/11');
  });
});

describe('todayIn', () => {
  it('uses the requested time zone, not UTC', () => {
    // 02:00 UTC on 27/10 is still 26/10 in Lima (UTC-5).
    const now = new Date('2026-10-27T02:00:00Z');
    expect(todayIn('America/Lima', now)).toBe('2026-10-26');
    expect(todayIn('UTC', now)).toBe('2026-10-27');
  });
});
