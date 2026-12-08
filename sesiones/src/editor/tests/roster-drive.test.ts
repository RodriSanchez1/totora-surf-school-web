import { describe, expect, it, vi } from 'vitest';
import { FILES_URL, MEDIA_URL, PermissionError, type Dependencies } from '../lib/audio/upload';
import { DriveRoster } from '../lib/roster/drive';
import { RosterFormatError, type Student } from '../lib/roster/roster';

type Step = (url: string, init: RequestInit) => Response;

/** fake fetch that answers with the steps in order and records each call. */
function fakeFetch(steps: Step[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init: RequestInit = {}) => {
    const step = steps[calls.length];
    calls.push({ url: String(url), init });
    if (!step) throw new Error(`unexpected fetch #${calls.length}`);
    return step(String(url), init);
  }) as unknown as typeof fetch;
  return { fn, calls };
}

function deps(f: ReturnType<typeof fakeFetch>) {
  const d: Dependencies = {
    fetch: f.fn,
    token: vi.fn(async (force?: boolean) => (force ? 'new' : 'old')),
    wait: vi.fn(async () => {}),
    waitForConnection: async () => {},
  };
  return d;
}

const json = (body: unknown, status = 200): Step => () => new Response(JSON.stringify(body), { status });
const text = (body: string): Step => () => new Response(body, { status: 200 });

const student = (id: string, name: string): Student => ({
  id,
  name,
  color: 'red',
  added: '2026-01-01T00:00:00.000Z',
  updated: '2026-01-01T00:00:00.000Z',
});

describe('DriveRoster', () => {
  it('reads nothing when the folder has no students.json', async () => {
    const f = fakeFetch([json({ files: [] })]);
    expect(await new DriveRoster(deps(f), 'folder1').load()).toEqual([]);
    const q = new URL(f.calls[0].url).searchParams.get('q')!;
    expect(q).toContain("name = 'students.json'");
    expect(q).toContain("'folder1' in parents");
    expect(q).toContain('trashed = false');
    const params = new URL(f.calls[0].url).searchParams;
    expect(params.get('fields')).toBe('files(id)');
    expect(params.get('orderBy')).toBe('createdTime');
  });

  it('reads the file it finds', async () => {
    const students = [student('ana', 'Ana'), student('bea', 'Bea')];
    const f = fakeFetch([json({ files: [{ id: 'f1' }] }), text(JSON.stringify({ version: 1, students }))]);
    expect(await new DriveRoster(deps(f), 'folder1').load()).toEqual(students);
    expect(f.calls[1].url).toBe(`${FILES_URL}/f1?alt=media`);
  });

  it('creates the file on the first save', async () => {
    const f = fakeFetch([json({ files: [] }), json({ id: 'new' }), json({})]);
    const students = [student('ana', 'Ana')];
    await new DriveRoster(deps(f), 'folder1').save(students);
    expect(JSON.parse(String(f.calls[1].init.body)).parents).toEqual(['folder1']);
    expect(f.calls[2].url).toBe(`${MEDIA_URL}/new?uploadType=media`);
    expect(f.calls[2].init.method).toBe('PATCH');
    expect((f.calls[2].init.headers as Record<string, string>)['Content-Type']).toBe('application/json; charset=UTF-8');
    expect(JSON.parse(String(f.calls[2].init.body)).students).toEqual(students);
  });

  it('keeps unknown top-level fields on save', async () => {
    const f = fakeFetch([
      json({ files: [{ id: 'f1' }] }),
      text(JSON.stringify({ version: 2, extra: 1, students: [] })),
      json({}),
    ]);
    const roster = new DriveRoster(deps(f), 'folder1');
    await roster.load();
    await roster.save([student('ana', 'Ana')]);
    const body = JSON.parse(String(f.calls[2].init.body));
    expect(body.version).toBe(2);
    expect(body.extra).toBe(1);
  });

  it('throws PermissionError on 403', async () => {
    const f = fakeFetch([json({}, 403)]);
    await expect(new DriveRoster(deps(f), 'folder1').load()).rejects.toBeInstanceOf(PermissionError);
  });

  it('does not swallow a broken file', async () => {
    const f = fakeFetch([json({ files: [{ id: 'f1' }] }), text('{nope')]);
    await expect(new DriveRoster(deps(f), 'folder1').load()).rejects.toBeInstanceOf(RosterFormatError);
  });

  it('never writes over a file it could not read', async () => {
    const broken = [json({ files: [{ id: 'f1' }] }), text('{nope')];
    const f = fakeFetch([...broken, ...broken]);
    const roster = new DriveRoster(deps(f), 'folder1');
    await expect(roster.load()).rejects.toBeInstanceOf(RosterFormatError);
    await expect(roster.save([student('ana', 'Ana')])).rejects.toBeInstanceOf(RosterFormatError);
    expect(f.calls).toHaveLength(4);
    expect(f.calls.some((c) => c.init.method === 'PATCH' || c.init.method === 'POST')).toBe(false);
  });

  it('reads the file before a save without a load', async () => {
    const f = fakeFetch([
      json({ files: [{ id: 'f1' }] }),
      text(JSON.stringify({ version: 2, extra: 1, students: [] })),
      json({}),
    ]);
    await new DriveRoster(deps(f), 'folder1').save([student('ana', 'Ana')]);
    expect(f.calls).toHaveLength(3);
    expect(f.calls[2].url).toBe(`${MEDIA_URL}/f1?uploadType=media`);
    const body = JSON.parse(String(f.calls[2].init.body));
    expect(body.version).toBe(2);
    expect(body.extra).toBe(1);
  });
});
