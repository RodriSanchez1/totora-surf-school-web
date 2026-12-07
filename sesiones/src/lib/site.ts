import { getCollection } from 'astro:content';

function only<T>(entries: { data: T }[], file: string): T {
  if (entries.length !== 1) throw new Error(`${file} must have exactly one entry (it has ${entries.length})`);
  return entries[0].data;
}

/** The site data (src/data/site.yaml). */
export async function loadSite() {
  return only(await getCollection('site'), 'src/data/site.yaml');
}

/** The editor config (src/data/editor.yaml). */
export async function loadEditorConfig() {
  return only(await getCollection('editor'), 'src/data/editor.yaml');
}
