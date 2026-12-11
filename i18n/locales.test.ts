import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { es } from './locales/es.ts';
import { enUS } from './locales/en-US.ts';
import { fr } from './locales/fr.ts';
import { ptBR } from './locales/pt-BR.ts';

const root = new URL('..', import.meta.url);

const DOTTED = '[A-Za-z0-9_-]+(?:\\.[A-Za-z0-9_-]+)+';

// Check 1, by name: fixed message ids written as id="a.b", id: 'a.b',
// titleId: "a.b", price1Id: 'a.b', formatMessage({ id: 'a.b' }). Only dotted
// strings, so HTML ids (id="reserva") are left out. This is the only check
// that catches a typo in the namespace itself (e.g. 'nvav.about').
const ID = new RegExp(`\\b(?:id|[a-z][A-Za-z0-9]*Id)\\s*[=:]\\s*(["'])(${DOTTED})\\1`, 'g');

// Check 2, by namespace: any single- or double-quoted dotted string whose
// first segment is a namespace of the es keys (nav, casaPage, ...), wherever
// it appears: alt('casaPage.photo.x'), arrays, props, helper calls.
const QUOTED = new RegExp(`(["'])(${DOTTED})\\1`, 'g');

// Neither check reads backtick template literals or variables: ids built at
// run time (`casaPage.booking.${option}`) are skipped.

export function fixedIds(source: string): string[] {
  return [...source.matchAll(ID)].map((match) => match[2]);
}

export function namespacedStrings(source: string, namespaces: Set<string>): string[] {
  return [...source.matchAll(QUOTED)]
    .map((match) => match[2])
    .filter((text) => namespaces.has(text.split('.')[0]));
}

// The landing folders are listed one by one so that `sesiones/`,
// `node_modules`, `dist` and `.claude/worktrees/` copies stay out.
// constants.ts holds the nav ids (NAVIGATION_LINKS, ACCOMMODATION_SUBLINKS).
const landingFiles = [
  ...globSync(['*.tsx', 'components/**/*.tsx', 'pages/**/*.tsx', 'i18n/**/*.tsx'], { cwd: root }),
  'constants.ts',
];

const known = new Set(Object.keys(es));
const namespaces = new Set([...known].map((key) => key.split('.')[0]));

test('fixedIds reads the literal forms and skips HTML ids and run-time ids', () => {
  const fixture = [
    '<a id="nav.about" />',
    "formatMessage({ id: 'whatsapp.tooltip' })",
    'const x = { titleId: "services.hostel.title" };',
    'const p = { price1Id: "hostelPage.rooms.price1", price2Id: \'hostelPage.rooms.price2\' };',
    '<section id="reserva" />',
    "{ id: 'beginner' }",
    '<p id={`casaPage.booking.${option}`} />',
    '<h2 id={titleId} />',
  ].join('\n');
  assert.deepEqual(fixedIds(fixture), [
    'nav.about',
    'whatsapp.tooltip',
    'services.hostel.title',
    'hostelPage.rooms.price1',
    'hostelPage.rooms.price2',
  ]);
});

test('namespacedStrings reads quoted dotted strings of known namespaces only', () => {
  const fixture = [
    "alt('casaPage.photo.x')",
    "const facts = ['casaPage.facts.a', \"casaPage.facts.b\"];",
    "const other = 'other.thing';",
    'const file = "index.html";',
    'const t = `casaPage.booking.${x}`;',
  ].join('\n');
  assert.deepEqual(namespacedStrings(fixture, new Set(['casaPage'])), [
    'casaPage.photo.x',
    'casaPage.facts.a',
    'casaPage.facts.b',
  ]);
});

test('the four locales have the same keys', () => {
  const base = Object.keys(es);
  const differences: Record<string, { missing: string[]; extra: string[] }> = {};
  for (const [name, locale] of Object.entries({ 'en-US': enUS, fr, 'pt-BR': ptBR })) {
    const keys = Object.keys(locale);
    const missing = base.filter((key) => !keys.includes(key));
    const extra = keys.filter((key) => !base.includes(key));
    if (missing.length || extra.length) differences[name] = { missing, extra };
  }
  assert.deepEqual(differences, {}, 'keys missing (present in es) or extra (absent from es), per locale');
});

test('every fixed id in the landing exists in the locales', () => {
  const found = landingFiles.flatMap((file) =>
    fixedIds(readFileSync(new URL(file, root), 'utf8')).map((id) => ({ file, id })),
  );
  // Only stops a broken pattern from passing on zero ids.
  assert.ok(found.length >= 100, `only ${found.length} fixed ids found`);
  assert.deepEqual(found.filter(({ id }) => !known.has(id)), []);
});

test('every quoted string in a known namespace exists in the locales', () => {
  const found = landingFiles.flatMap((file) =>
    namespacedStrings(readFileSync(new URL(file, root), 'utf8'), namespaces).map((id) => ({ file, id })),
  );
  assert.ok(found.length >= 100, `only ${found.length} namespaced strings found`);
  assert.deepEqual(found.filter(({ id }) => !known.has(id)), []);
});
