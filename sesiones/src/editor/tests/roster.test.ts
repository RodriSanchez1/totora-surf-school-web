import { describe, expect, it } from 'vitest';
import {
  addStudent, fromSeed, makeId, merge, parseRosterFile, pickColor, renameStudent, RosterFormatError, sameStudents, SEED_TIME, suggest, toRosterFile,
  type Accent, type Student,
} from '../lib/roster/roster';

describe('roster', () => {
  const at = (s: string) => `2026-12-0${s}T10:00:00.000Z`;
  const st = (id: string, name: string, extra: Partial<Student> = {}): Student =>
    ({ id, name, color: 'sky', added: at('1'), updated: at('1'), ...extra });

  it('makes ids from names', () => {
    expect(makeId('Ana Pérez', [])).toBe('ana-perez');
    expect(makeId('  José  María ', [])).toBe('jose-maria');
    expect(makeId('Ana', ['ana', 'ana-2'])).toBe('ana-3');
    expect(makeId('Ana R.', ['ana'])).toBe('ana-r');
    expect(makeId('!!!', [])).toBe('student');
  });
  it('picks the least used color, ties in ACCENTS order', () => {
    expect(pickColor([])).toBe('red');
    expect(pickColor([st('a', 'A', { color: 'red' })])).toBe('sky');
    expect(pickColor(['red', 'sky', 'yellow', 'green', 'pink', 'red'].map((c, i) => st(`s${i}`, 'x', { color: c as Accent })))).toBe('sky');
  });
  it('adds a student with a fresh id, a color and both times', () => {
    const { students, student } = addStudent([st('ana', 'Ana')], ' Ana ', at('2'));
    expect(student).toEqual({ id: 'ana-2', name: 'Ana', color: 'red', added: at('2'), updated: at('2') });
    expect(students).toHaveLength(2);
    expect(() => addStudent([], '   ', at('2'))).toThrow();
  });
  it('renames keeping the id and stamping updated', () => {
    expect(renameStudent([st('ana', 'Ana')], 'ana', 'Ana María', at('3'))[0]).toMatchObject({ id: 'ana', name: 'Ana María', updated: at('3') });
  });
  it('merges by id: latest update wins, unknown fields survive, earliest added kept', () => {
    const seed = fromSeed([{ id: 'ana', name: 'Ana', color: 'sky' }]);
    const device = [st('ana', 'Ana María', { updated: at('3'), level: 'x' })];
    const drive = [st('ana', 'Anita', { updated: at('2'), note: 'y' }), st('leo', 'Leo')];
    const out = merge(seed, drive, device);
    expect(out.find((s) => s.id === 'ana')).toMatchObject({ name: 'Ana María', level: 'x', note: 'y', added: SEED_TIME });
    expect(out.map((s) => s.id)).toEqual(['ana', 'leo']);
  });
  it('a YAML name never overrides a name changed in the editor', () => {
    expect(merge([st('ana', 'Anita', { updated: at('2') })], fromSeed([{ id: 'ana', name: 'Ana', color: 'sky' }]))[0].name).toBe('Anita');
  });
  it('parseRosterFile: blank, broken, partial and newer files', () => {
    expect(parseRosterFile('')).toEqual({ version: 1, students: [] });
    expect(() => parseRosterFile('{nope')).toThrow(RosterFormatError);
    expect(() => parseRosterFile('{"students":3}')).toThrow(RosterFormatError);
    expect(() => parseRosterFile('null')).toThrow(RosterFormatError);
    const f = parseRosterFile(JSON.stringify({ version: 2, extra: 1, students: [{ id: 'ana', name: 'Ana', color: 'teal' }, { id: 'Bad Id', name: 'X' }, { id: 'x', name: '' }] }));
    expect(f.version).toBe(2);
    expect(f.extra).toBe(1);
    expect(f.students).toEqual([{ id: 'ana', name: 'Ana', color: 'red', added: SEED_TIME, updated: SEED_TIME }]);
  });
  it('toRosterFile keeps top-level fields and round-trips', () => {
    const text = toRosterFile([st('ana', 'Ana')], { version: 2, extra: 1 });
    expect(JSON.parse(text)).toMatchObject({ version: 2, extra: 1 });
    expect(parseRosterFile(text).students).toEqual([st('ana', 'Ana')]);
  });
  it('suggest with an empty query: selected, then priority, then recent, up to RECENT_LIMIT', () => {
    const many = Array.from({ length: 20 }, (_, i) => st(`s${i}`, `S${i}`, { added: new Date(Date.UTC(2026, 0, i + 1)).toISOString() }));
    const { shown, canAdd } = suggest(many, { query: '', selected: ['s0'], priority: ['s1'], used: { s2: at('9') } });
    expect(shown.map((s) => s.id)).toEqual(['s0', 's1', 's2', 's19', 's18', 's17', 's16', 's15']);
    expect(canAdd).toBe(false);
    expect(suggest(many, { query: '   ', selected: [] }).canAdd).toBe(false);
    const seeded = fromSeed([{ id: 'b', name: 'Bea', color: 'sky' }, { id: 'a', name: 'Ale', color: 'red' }]);
    expect(suggest(seeded, { query: '', selected: [] }).shown.map((s) => s.id)).toEqual(['a', 'b']);
  });
  it('sameStudents ignores key order', () => {
    expect(sameStudents([{ ...st('a', 'A'), x: 1 }], [{ x: 1, ...st('a', 'A') }])).toBe(true);
    expect(sameStudents([st('a', 'A')], [st('a', 'B')])).toBe(false);
  });
  it('suggest with a query: accent- and case-insensitive, close first, add unless an exact name exists', () => {
    const list = [st('marta', 'Marta'), st('ana', 'Ana'), st('mariana', 'Mariana')];
    expect(suggest(list, { query: 'ANA', selected: [] }).shown.map((s) => s.id)).toEqual(['ana', 'mariana']);
    expect(suggest(list, { query: 'ana', selected: [] }).canAdd).toBe(false);
    expect(suggest(list, { query: 'Aná', selected: [] })).toMatchObject({ canAdd: true, shown: [{ id: 'ana' }, { id: 'mariana' }] });
    expect(suggest(list, { query: 'Ana Pérez', selected: [] }).shown.map((s) => s.id)).toEqual(['ana']);
    expect(suggest(list, { query: 'zz', selected: [] })).toEqual({ shown: [], canAdd: true });
  });
});
