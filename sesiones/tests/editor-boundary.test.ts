/**
 * The editor (src/editor/) must be movable to its own app later: it imports nothing from the rest of this project
 * and names no school. The host passes everything in through src/editor/config.ts.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve('src/editor');
/** Names that belong to the host, not to the editor. */
const HOST_NAMES = /totora|huanchaco|pedrera|surftrip/i;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const path = join(dir, f);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const sources = files(ROOT).filter((f) => /\.(ts|astro)$/.test(f));

describe('src/editor', () => {
  it('imports only from inside itself', () => {
    const outside = sources.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)]
        .map((m) => m[1])
        .filter((spec) => !resolve(dirname(file), spec).startsWith(ROOT + sep))
        .map((spec) => `${file} → ${spec}`),
    );
    expect(outside).toEqual([]);
  });

  it('names no school or trip', () => {
    const named = sources.filter((file) => HOST_NAMES.test(readFileSync(file, 'utf8')));
    expect(named).toEqual([]);
  });
});
