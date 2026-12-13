import { readFileSync } from 'node:fs';
import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { CORE_SCHEMA, load } from 'js-yaml';
import { editorConfigSchema } from './editor/config';
import { dayId, sessionDaySchema } from './lib/session-day';
import { THEME_IDS } from './styles/themes/registry';

const site = defineCollection({
  loader: file('src/data/site.yaml'),
  schema: z.object({
    name: z.string().min(1),
    /** The design system theme: an id in src/styles/themes/registry.ts. */
    theme: z.string().refine((id) => THEME_IDS.includes(id), { message: `theme must be one of: ${THEME_IDS.join(', ')}` }),
  }),
});

/** The video editor's config (see src/editor/config.ts). */
const editor = defineCollection({ loader: file('src/data/editor.yaml'), schema: editorConfigSchema });

const sessions = defineCollection({
  loader: glob({
    base: './src/data/sessions',
    pattern: '*.yaml',
    generateId({ entry, base, data }) {
      const id = dayId(entry, data?.date);
      // Astro can normalize an impossible YAML timestamp into a valid date.
      const source = readFileSync(new URL(`${id}.yaml`, base), 'utf8');
      const raw = load(source, { schema: CORE_SCHEMA }) as { date?: unknown } | null;
      return dayId(entry, raw?.date);
    },
  }),
  schema: sessionDaySchema,
});

export const collections = { site, editor, sessions };
