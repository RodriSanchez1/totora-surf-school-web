// Generates public/avatars/<id>.svg for every student in src/data/editor.yaml that has no avatar yet.
// Usage: npm run avatars   (to regenerate one, delete its file and run it again)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { load } from 'js-yaml';
import { avatarSvg } from '../src/editor/lib/roster/avatar.ts';

const [config] = load(readFileSync('src/data/editor.yaml', 'utf8'));
mkdirSync('public/avatars', { recursive: true });

for (const { id, name } of config.students ?? []) {
  const out = `public/avatars/${id}.svg`;
  if (existsSync(out)) {
    console.log(`= ${out} (already exists)`);
    continue;
  }
  writeFileSync(out, avatarSvg(name));
  console.log(`+ ${out}`);
}
