// Generates public/avatars/<id>.svg for every student in src/data/editor.yaml that has no avatar yet.
// Usage: npm run avatars   (to regenerate one, delete its file and run it again)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createAvatar } from '@dicebear/core';
import { adventurer } from '@dicebear/collection';
import { load } from 'js-yaml';

const [config] = load(readFileSync('src/data/editor.yaml', 'utf8'));
mkdirSync('public/avatars', { recursive: true });

for (const { id, name } of config.students ?? []) {
  const out = `public/avatars/${id}.svg`;
  if (existsSync(out)) {
    console.log(`= ${out} (already exists)`);
    continue;
  }
  // Background colors from src/styles/tokens.css (--c-yellow, --c-sky, --c-page).
  const svg = createAvatar(adventurer, { seed: name, backgroundColor: ['fecb46', '4aa0d8', 'e3f0f9'] }).toString();
  writeFileSync(out, svg);
  console.log(`+ ${out}`);
}
