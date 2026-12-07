import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';
import { editorConfigSchema } from './editor/config';

const site = defineCollection({
  loader: file('src/data/site.yaml'),
  schema: z.object({ name: z.string().min(1) }),
});

/** The video editor's config (see src/editor/config.ts). */
const editor = defineCollection({ loader: file('src/data/editor.yaml'), schema: editorConfigSchema });

export const collections = { site, editor };
