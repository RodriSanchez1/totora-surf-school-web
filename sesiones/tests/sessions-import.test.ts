import { spawnSync } from 'node:child_process';
import { closeSync, openSync, readFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dump, load } from 'js-yaml';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { footageInputSchema, importFile, mergeDays } from '../scripts/sessions-import.mjs';
import type { SessionDay } from '../src/lib/session-day';

const firstDay = '2024-02-29';
const secondDay = '2024-03-01';
const renamed = { id: 'ada', name: 'Ada', color: 'pink' } as const;
const seeded = { id: 'sol', name: 'Sol', color: 'sky' } as const;
const unknown = { id: 'unknown', name: 'unknown', color: 'red' } as const;
const seeds = [{ ...renamed, name: 'Old Name', color: 'green' as const }, { ...seeded, name: 'Sol Example' }];
const roster = [{ ...renamed, name: 'Ada Example', email: 'ada@example.test', notes: 'Private notes' }];

describe('sessions importer', () => {
  let projectDir: string;
  let input: string;
  let rosterPath: string;
  let dayFile: string;
  let secondFile: string;
  const script = fileURLToPath(new URL('../scripts/sessions-import.mjs', import.meta.url));
  const card = { date: firstDay, time: 'morning', surfers: ['ada', 'unknown'] };

  beforeEach(async () => {
    projectDir = await mkdtemp(join(tmpdir(), 'sessions-import-'));
    const dataDir = join(projectDir, 'src/data');
    await mkdir(dataDir, { recursive: true });
    input = join(projectDir, 'meta.json');
    rosterPath = join(projectDir, 'students.json');
    dayFile = join(dataDir, 'sessions', `${firstDay}.yaml`);
    secondFile = join(dataDir, 'sessions', `${secondDay}.yaml`);
    await writeFile(join(dataDir, 'editor.yaml'), dump([{ students: seeds }]));
    await writeFile(input, JSON.stringify({ footage: [card] }));
  });

  afterEach(async () => {
    await rm(projectDir, { recursive: true, force: true });
  });

  function cli(...args: string[]) {
    const output = join(projectDir, 'cli-output.txt');
    const fd = openSync(output, 'w');
    try {
      const result = spawnSync(process.execPath, [script, ...args], { cwd: projectDir, stdio: ['ignore', fd, fd] });
      if (result.error) throw result.error;
      return { status: result.status, output: readFileSync(output, 'utf8') };
    } finally {
      closeSync(fd);
    }
  }

  it('writes public YAML, merges a roster update and leaves unrelated days and retries untouched', async () => {
    await importFile(input, undefined, projectDir);
    expect(load(await readFile(dayFile, 'utf8'))).toStrictEqual({
      date: firstDay, sessions: [{ time: 'morning', surfers: [{ ...seeds[0], name: 'Old' }, unknown] }],
    });
    const unrelated = 'intentionally invalid: [';
    await writeFile(secondFile, unrelated);
    await writeFile(rosterPath, JSON.stringify({ students: roster }));
    await writeFile(input, JSON.stringify({ footage: [{ ...card, surfers: ['ada', 'sol'] }] }));
    await importFile(input, rosterPath, projectDir);
    const merged = await readFile(dayFile, 'utf8');
    expect(load(merged)).toStrictEqual({
      date: firstDay, sessions: [{ time: 'morning', surfers: [renamed, seeded, unknown] }],
    });
    await importFile(input, undefined, projectDir);
    expect(await readFile(dayFile, 'utf8')).toBe(merged);
    expect(await readFile(secondFile, 'utf8')).toBe(unrelated);
  });

  it('preserves both same-day imports when a competing writer retries', async () => {
    const afternoon = join(projectDir, 'afternoon.json');
    await writeFile(afternoon, JSON.stringify({ footage: [{ ...card, time: 'afternoon' }] }));
    const inputs = [input, afternoon];
    const results = await Promise.allSettled(inputs.map(path => importFile(path, undefined, projectDir)));
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        expect(result.reason.message).toMatch(/import.*retry/i);
        await importFile(inputs[index], undefined, projectDir);
      }
    }
    const saved = load(await readFile(dayFile, 'utf8')) as SessionDay;
    expect(saved.sessions.map(session => session.time)).toEqual(['morning', 'afternoon']);
  });

  it('rejects an invalid affected day before changing any saved bytes', async () => {
    await importFile(input, undefined, projectDir);
    const original = await readFile(dayFile, 'utf8');
    await writeFile(secondFile, 'date: 2024-02-30\nsessions: []\n');
    await writeFile(input, JSON.stringify({ footage: [
      { ...card, surfers: ['sol'] }, { ...card, date: secondDay },
    ] }));
    await expect(importFile(input, undefined, projectDir)).rejects.toThrow(secondFile);
    expect(await readFile(dayFile, 'utf8')).toBe(original);
  });

  it('warns once per unknown id from the command line and prints usage for wrong arguments', async () => {
    await writeFile(input, JSON.stringify({ footage: [card, { ...card, date: secondDay }] }));
    const result = cli('meta.json');
    expect(result.status).toBe(0);
    expect(result.output.match(/unknown/g)).toHaveLength(1);
    for (const args of [[], ['meta.json', 'students.json', 'extra']]) {
      const invalid = cli(...args);
      expect(invalid.status).toBe(1);
      expect(invalid.output).toContain('Usage: npm run sessions:import --');
    }
  });

  it('identifies the roster file and student id without printing the email or writing a day', async () => {
    const email = 'private@example.test';
    await writeFile(rosterPath, JSON.stringify({ students: [{ ...renamed, name: email }] }));
    const result = cli(input, rosterPath);
    expect(result.status).toBe(1);
    expect(result.output).toContain(rosterPath);
    expect(result.output).toContain(`student ${renamed.id}`);
    expect(result.output).not.toContain(email);
    await expect(readFile(dayFile, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects missing input, malformed JSON and invalid cards without exposing input values', async () => {
    const missing = cli('missing.json');
    expect(missing.status).toBe(1);
    expect(missing.output).toContain('missing.json');
    for (const contents of ['private-metadata', JSON.stringify({ footage: [{ ...card, date: 'private-metadata' }] })]) {
      await writeFile(input, contents);
      const result = cli(input);
      expect(result.status).toBe(1);
      expect(result.output).toContain(input);
      expect(result.output).not.toContain('private-metadata');
    }
    await expect(readFile(dayFile, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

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
