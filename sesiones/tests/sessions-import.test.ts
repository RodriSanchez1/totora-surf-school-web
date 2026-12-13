import { describe, expect, it } from 'vitest';
import { footageInputSchema, mergeDays } from '../scripts/sessions-import.mjs';
import type { SessionDay } from '../src/lib/session-day';

const firstDay = '2024-02-29';
const secondDay = '2024-03-01';
const renamed = { id: 'ada', name: 'Ada', color: 'pink' } as const;
const seeded = { id: 'sol', name: 'Sol', color: 'sky' } as const;
const unknown = { id: 'unknown', name: 'unknown', color: 'red' } as const;
const seeds = [{ ...renamed, name: 'Old Name', color: 'green' as const }, { ...seeded, name: 'Sol Example' }];
const roster = [{ ...renamed, name: 'Ada Example', email: 'ada@example.test', notes: 'Private notes' }];

describe('footage input', () => {
  it('projects only public footage fields and normalizes spots', () => {
    const card = { date: firstDay, time: 'morning', surfers: ['ada'] };
    expect(footageInputSchema.parse({
      talkDate: 'private',
      audio: { filename: 'private.mp4' },
      footage: [{ ...card, spot: '  North  ', notes: 'private' }, { ...card, spot: '   ' }],
    })).toStrictEqual({ footage: [{ ...card, spot: 'North' }, card] });
  });

  it('requires a footage array and rejects invalid cards', () => {
    expect(footageInputSchema.safeParse({ talkDate: firstDay }).success).toBe(false);
    const card = { date: firstDay, time: 'morning', surfers: ['ada'] };
    for (const invalid of [
      { ...card, date: '2023-02-29' },
      { ...card, date: new Date(firstDay) },
      { ...card, time: 'evening' },
      { ...card, surfers: ['bad id'] },
      { ...card, surfers: 'ada' },
      { ...card, spot: 123 },
      { date: firstDay, time: 'morning' },
    ]) {
      expect(footageInputSchema.safeParse({ footage: [invalid] }).success).toBe(false);
    }
  });
});

describe('mergeDays', () => {
  it('merges and sorts affected days while keeping distinct spots and only public fields', () => {
    const footage = [
      { date: secondDay, time: 'morning', spot: ' ', surfers: ['unknown'] },
      { date: firstDay, time: 'afternoon', surfers: [] },
      { date: firstDay, time: 'morning', spot: 'South', surfers: ['sol'] },
      { date: firstDay, time: 'morning', spot: ' North ', surfers: ['sol', 'ada', 'sol'] },
      { date: firstDay, time: 'morning', spot: 'North', surfers: ['unknown', 'ada'] },
    ];
    const savedOnly = { id: 'rio', name: 'Rio', color: 'yellow' } as const;
    const existingDays: SessionDay[] = [
      { date: firstDay, sessions: [{ time: 'morning', spot: 'North', surfers: [savedOnly] }] },
      { date: '2024-03-02', sessions: [{ time: 'morning', surfers: [seeded] }] },
    ];
    const result = mergeDays(footage, existingDays, seeds, roster);
    expect(result).toStrictEqual({
      days: [
        { date: firstDay, sessions: [
          { time: 'morning', spot: 'North', surfers: [renamed, savedOnly, seeded, unknown] },
          { time: 'morning', spot: 'South', surfers: [seeded] },
          { time: 'afternoon', surfers: [] },
        ] },
        { date: secondDay, sessions: [{ time: 'morning', surfers: [unknown] }] },
      ],
      unknownIds: ['unknown'],
    });
    expect(JSON.stringify(mergeDays(footage, result.days, seeds, roster))).toBe(JSON.stringify(result));
    expect(mergeDays([], existingDays, seeds, roster)).toStrictEqual({ days: [], unknownIds: [] });
  });

  it('keeps saved public details by date on a rosterless retry', () => {
    const footage = [firstDay, secondDay].map(date => ({ date, time: 'morning', surfers: ['ada'] }));
    const historical = { ...renamed, name: 'Ady', color: 'yellow' } as const;
    const firstImport = mergeDays(footage.slice(0, 1), [], seeds, roster);
    const saved: SessionDay[] = [
      ...firstImport.days,
      { date: secondDay, sessions: [{ time: 'morning', surfers: [historical] }] },
    ];
    expect(mergeDays(footage, saved, seeds, [])).toStrictEqual({ days: saved, unknownIds: [] });
  });

  it('enriches a saved unknown surfer when the roster becomes available', () => {
    const footage = [{ date: firstDay, time: 'morning', surfers: ['ada'] }];
    const firstImport = mergeDays(footage, [], [], []);
    expect(firstImport.unknownIds).toStrictEqual(['ada']);
    expect(mergeDays(footage, firstImport.days, seeds, roster)).toStrictEqual({
      days: [{ date: firstDay, sessions: [{ time: 'morning', surfers: [renamed] }] }],
      unknownIds: [],
    });
  });

  it('preserves the saved details on a card where the surfer was not imported', () => {
    const historical = { ...renamed, name: 'Ady', color: 'yellow' } as const;
    const saved: SessionDay[] = [{ date: firstDay, sessions: [
      { time: 'morning', spot: 'North', surfers: [historical] },
      { time: 'morning', spot: 'South', surfers: [seeded, historical] },
    ] }];
    const footage = [
      { date: firstDay, time: 'morning', spot: 'North', surfers: ['ada'] },
      { date: firstDay, time: 'morning', spot: 'South', surfers: [] },
    ];
    expect(mergeDays(footage, saved, seeds, roster)).toStrictEqual({
      days: [{ date: firstDay, sessions: [
        { time: 'morning', spot: 'North', surfers: [renamed] },
        { time: 'morning', spot: 'South', surfers: [historical, seeded] },
      ] }],
      unknownIds: [],
    });
  });
});
