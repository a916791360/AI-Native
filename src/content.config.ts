import { defineCollection } from 'astro/content/config';
import { glob } from 'astro/loaders';

import { termSchema } from './lib/content/schema';

const terms = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/terms' }),
  schema: termSchema,
});

export const collections = { terms };
