import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { es } from './locales/es.ts';
import { enUS } from './locales/en-US.ts';
import { fr } from './locales/fr.ts';
import { ptBR } from './locales/pt-BR.ts';

const root = new URL('..', import.meta.url);

// Fixed message ids in a source file: id="a.b", id: 'a.b', titleId: "a.b",
// formatMessage({ id: 'a.b' }). Only dotted strings, so HTML ids
// (id="reserva") are left out. Ids built at run time (template literals,
// variables) can't be read this way and are skipped.
const ID = /\b(?:id|[a-z][A-Za-z]*Id)\s*[=:]\s*(["'])([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+)\1/g;

export function fixedIds(source: string): string[] {
  return [...source.matchAll(ID)].map((match) => match[2]);
}

// The landing folders are listed one by one so that `sesiones/`,
// `node_modules`, `dist` and `.claude/worktrees/` copies stay out.
const landingFiles = globSync(
  ['*.tsx', 'components/**/*.tsx', 'pages/**/*.tsx', 'i18n/**/*.tsx'],
  { cwd: root },
);

test('fixedIds reads the literal forms and skips HTML ids and run-time ids', () => {
  const fixture = [
    '<a id="nav.about" />',
    "formatMessage({ id: 'whatsapp.tooltip' })",
    'const x = { titleId: "services.hostel.title" };',
    '<section id="reserva" />',
    "{ id: 'beginner' }",
    '<p id={`casaPage.booking.${option}`} />',
    '<h2 id={titleId} />',
  ].join('\n');
  assert.deepEqual(fixedIds(fixture), [
    'nav.about',
    'whatsapp.tooltip',
    'services.hostel.title',
  ]);
});

test('the four locales have the same keys', () => {
  const base = Object.keys(es);
  for (const [name, locale] of Object.entries({ 'en-US': enUS, fr, 'pt-BR': ptBR })) {
    const keys = Object.keys(locale);
    assert.deepEqual(
      base.filter((key) => !keys.includes(key)),
      [],
      `${name}: keys missing (present in es)`,
    );
    assert.deepEqual(
      keys.filter((key) => !base.includes(key)),
      [],
      `${name}: extra keys (absent from es)`,
    );
  }
});

test('every fixed id in the landing exists in the locales', () => {
  const found = landingFiles.flatMap((file) =>
    fixedIds(readFileSync(new URL(file, root), 'utf8')).map((id) => ({ file, id })),
  );
  assert.ok(found.length >= 300, `only ${found.length} fixed ids found`);
  const known = new Set(Object.keys(es));
  assert.deepEqual(found.filter(({ id }) => !known.has(id)), []);
});
