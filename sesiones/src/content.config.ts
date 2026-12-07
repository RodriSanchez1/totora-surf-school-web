import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';
import { editorConfigSchema } from './editor/config';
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

export const collections = { site, editor };
