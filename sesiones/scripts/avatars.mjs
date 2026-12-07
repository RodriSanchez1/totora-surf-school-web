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
  // PROVISIONAL background colors, like the values in src/styles/tokens.css.
  const svg = createAvatar(adventurer, { seed: name, backgroundColor: ['fecb46', '4aa0d8', 'f9f9f7'] }).toString();
  writeFileSync(out, svg);
  console.log(`+ ${out}`);
}
