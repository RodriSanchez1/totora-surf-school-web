import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';

const site = defineCollection({
  loader: file('src/data/site.yaml'),
  schema: z.object({ name: z.string().min(1) }),
});

export const collections = { site };
