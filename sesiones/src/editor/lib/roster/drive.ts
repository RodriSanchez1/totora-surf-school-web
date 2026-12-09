/**
 * The roster as students.json in the Drive folder.
 * The file id is not cached on the device: one search per load is cheaper than handling a stale id.
 */
import { FILES_URL, MEDIA_URL, authorized, quote, type Dependencies } from '../audio/upload';
import { parseRosterFile, toRosterFile, type RosterStore, type Student } from './roster';

export const ROSTER_FILE = 'students.json';
const JSON_HEADERS = { 'Content-Type': 'application/json; charset=UTF-8' };

export class DriveRoster implements RosterStore {
  private id: string | null = null;
  private top: Record<string, unknown> = {};
  /** True only after a load() that fully succeeded: a save never writes over a file it could not read. */
  private loaded = false;

  constructor(
    private deps: Dependencies,
    private folder: string,
  ) {}

  /** Id of the oldest students.json in the folder, or null. */
  private async find(): Promise<string | null> {
    const q = `name = ${quote(ROSTER_FILE)} and ${quote(this.folder)} in parents and trashed = false`;
    const res = await authorized(this.deps, `${FILES_URL}?${new URLSearchParams({ q, fields: 'files(id)', orderBy: 'createdTime' })}`);
    const { files = [] } = (await res.json()) as { files?: { id: string }[] };
    return (this.id = files[0]?.id ?? null);
  }

  async load(): Promise<Student[]> {
    this.loaded = false;
    this.top = {};
    const id = await this.find();
    if (!id) {
      this.loaded = true;
      return [];
    }
    const res = await authorized(this.deps, `${FILES_URL}/${id}?alt=media`);
    const { students, ...top } = parseRosterFile(await res.text());
    this.top = top;
    this.loaded = true;
    return students;
  }

  async save(students: Student[]): Promise<void> {
    if (!this.loaded) await this.load();
    if (!this.id) {
      const created = await authorized(this.deps, `${FILES_URL}?fields=id`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ name: ROSTER_FILE, parents: [this.folder], mimeType: 'application/json' }),
      });
      this.id = ((await created.json()) as { id: string }).id;
    }
    await authorized(this.deps, `${MEDIA_URL}/${this.id}?uploadType=media`, {
      method: 'PATCH',
      headers: JSON_HEADERS,
      body: toRosterFile(students, this.top),
    });
  }
}
