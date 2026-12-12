import { afterEach, expect, it, vi } from 'vitest';
import { init, type SessionSource } from '../lib/audio/page';
import { startRecording } from '../lib/audio/recorder';
import { send } from '../lib/audio/upload';
import type { Footage } from '../lib/footage';

const { sync } = vi.hoisted(() => ({ sync: vi.fn(async () => true) }));

vi.mock(import('../lib/audio/google'), async (original) => ({
  ...await original(),
  googleAccount: () => ({ token: async () => 'token', hasToken: () => true }),
  loadGoogle: async () => {},
}));
vi.mock('../lib/audio/recorder', () => ({
  recordingFormat: () => 'audio/webm',
  startRecording: vi.fn(),
  TIMESLICE: 5000,
}));
vi.mock('../lib/audio/store', () => ({ openStore: async () => { throw new Error('No device store'); } }));
vi.mock(import('../lib/audio/upload'), async (original) => ({ ...await original(), send: vi.fn() }));
vi.mock('../lib/roster/sync', () => ({ rosterFor: () => ({ roster: { sync } }) }));

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function recorderPanel() {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-10-26T18:00:00Z'));
  vi.stubGlobal('window', { fetch: vi.fn(), setInterval });
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('navigator', { onLine: true });
  const elements = new Map<string, EventTarget & { files?: File[] }>();
  const root = Object.assign(new EventTarget(), {
    dataset: { state: 'ready', timeZone: 'UTC', texts: '{"cut":"{min}"}' },
    contains: () => true,
    hasAttribute: () => false,
    querySelector(selector: string) {
      // Embedded markup has no date or footage inputs of its own.
      if (/data-(date|footage)/.test(selector)) return null;
      if (!elements.has(selector)) elements.set(selector, Object.assign(new EventTarget(), { replaceChildren() {} }));
      return elements.get(selector);
    },
  });
  function click(action: string) {
    const event = new Event('click');
    Object.defineProperty(event, 'target', { value: { closest: () => ({ dataset: { action } }) } });
    root.dispatchEvent(event);
  }
  return { root, element: root as unknown as HTMLElement, click };
}

const first: Footage = { date: '2026-10-26', time: 'morning', surfers: ['ana'] };

it('uploads the last recording part with edits from its own review only', async () => {
  const { root, element, click } = recorderPanel();
  let review = Symbol();
  let cards = [first];
  const listeners = new Set<() => void>();
  const source: SessionSource = {
    reviewIdentity: () => review,
    read: () => cards,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  function edit(next: Footage[]) {
    cards = next;
    listeners.forEach((listener) => listener());
  }
  vi.mocked(startRecording).mockResolvedValue({ mime: 'audio/webm', finish: async () => {} });
  const uploads: { name: string; blob: Blob }[] = [];
  vi.mocked(send).mockImplementation(async (_deps, { file, blob }) => {
    uploads.push({ name: file.name, blob });
  });
  init(element, source);
  init(element, source);
  expect(listeners.size).toBe(1);

  click('record');
  await vi.waitFor(() => expect(root.dataset.state).toBe('recording'));
  const firstPart = vi.mocked(startRecording).mock.calls[0][1];
  firstPart.chunk(new Blob(['first']), 0);
  firstPart.cut();
  // An edit while cut is still part of review A.
  const edited = { ...first, surfers: ['ana', 'leo'] };
  edit([edited]);
  // Review B restores silently, then its coach changes the students on the same day.
  review = Symbol();
  cards = [{ ...first, surfers: ['eva'] }];
  edit([{ ...first, surfers: ['eva', 'sol'] }]);

  vi.setSystemTime(new Date('2026-10-26T18:05:00Z'));
  click('continue');
  await vi.waitFor(() => expect(root.dataset.state).toBe('recording'));
  vi.mocked(startRecording).mock.calls[1][1].chunk(new Blob(['second']), 0);
  edit([{ ...first, surfers: ['sol'] }]);
  click('finish');
  await vi.waitFor(() => expect(root.dataset.state).toBe('done'));
  const [meta, ...audio] = uploads;
  expect(meta.name).toBe('2026-10-26_1800.meta.json');
  expect(audio.map(({ name }) => name)).toEqual(['2026-10-26_1800.webm', '2026-10-26_1800_part2.webm']);
  expect(JSON.parse(await meta.blob.text())).toEqual({
    talkDate: first.date,
    footage: [edited],
    audio: {
      '2026-10-26_1800.webm': { start: '2026-10-26T18:00:00.000Z' },
      '2026-10-26_1800_part2.webm': { start: '2026-10-26T18:05:00.000Z' },
    },
  });
});

it('snapshots a picked file before roster sync and keeps its upload sessions on retry', async () => {
  const { root, element, click } = recorderPanel();
  const second: Footage = { ...first, date: '2026-10-27', time: 'afternoon', surfers: ['eva'] };
  let cards = [first, second];
  const identity = Symbol();
  init(element, { reviewIdentity: () => identity, read: () => cards, onChange: () => () => {} });
  const input = root.querySelector('[data-file]')!;
  const modified = '2026-10-25T14:15:00.000Z';
  input.files = [new File(['audio'], 'talk.m4a', { lastModified: Date.parse(modified) })];
  input.dispatchEvent(new Event('change'));
  const pendingSync = Promise.withResolvers<boolean>();
  sync.mockReturnValueOnce(pendingSync.promise);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const uploads: Parameters<typeof send>[1][] = [];
  vi.mocked(send).mockImplementation(async (_deps, upload) => {
    uploads.push(upload);
    if (uploads.length === 1 || uploads.length === 3) {
      upload.onSessionCreated?.(uploads.length === 1 ? 'meta-url' : 'audio-url');
      throw new Error('Interrupted upload');
    }
  });

  try {
    click('upload-file');
    cards = [{ ...first, date: '2026-10-30', surfers: ['leo'] }];
    vi.setSystemTime(new Date('2026-10-26T18:10:00Z'));
    pendingSync.resolve(true);
    await vi.waitFor(() => expect(root.dataset.state).toBe('error'));
    click('retry');
    await vi.waitFor(() => expect(uploads).toHaveLength(3));
    expect(root.dataset.state).toBe('error');
    click('retry');
    await vi.waitFor(() => expect(root.dataset.state).toBe('done'));

    const name = '2026-10-26_1800.m4a';
    expect(uploads.map(({ file, url }) => [file.name, url])).toEqual([
      ['2026-10-26_1800.meta.json', undefined],
      ['2026-10-26_1800.meta.json', 'meta-url'],
      [name, undefined],
      [name, 'audio-url'],
    ]);
    for (const upload of uploads.slice(0, 2)) {
      expect(JSON.parse(await upload.blob.text())).toEqual({
        talkDate: first.date, footage: [first, second], audio: { [name]: { modified } },
      });
    }
  } finally {
    log.mockRestore();
  }
});
