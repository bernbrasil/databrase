import { defineCollection, z, reference } from 'astro:content';
import { glob } from 'astro/loaders';

export const PUBLISHER_TYPE = ['public', 'private', 'mixed'] as const;
export const FORMAT = ['api', 'dump', 'report', 'dashboard', 'web', 'feed'] as const;
export const LICENSE = ['open', 'restricted', 'paid', 'unknown'] as const;
export const FREQUENCY = [
  'realtime',
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
  'irregular',
] as const;
export const GEO = ['national', 'regional', 'state', 'municipal', 'global'] as const;
export const STATUS = ['active', 'deprecated', 'offline'] as const;
export const RELATION_KIND = [
  'derives_from',
  'feeds',
  'aggregates',
  'references',
  'complements',
] as const;
export const ENDPOINT_KIND = ['api', 'dump', 'web', 'report', 'feed', 'dashboard'] as const;

const sources = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/sources' }),
  schema: z.object({
    name: z.string(),
    shortName: z.string().optional(),
    description: z.string(),
    publisher: z.object({
      name: z.string(),
      type: z.enum(PUBLISHER_TYPE),
      url: z.string().url().optional(),
    }),
    themes: z.array(reference('themes')).min(1),
    formats: z.array(z.enum(FORMAT)).min(1),
    license: z.enum(LICENSE).default('unknown'),
    updateFrequency: z.enum(FREQUENCY).default('irregular'),
    coverage: z
      .object({
        geographic: z.enum(GEO).default('national'),
        temporal: z
          .object({
            from: z.union([z.number(), z.string()]).optional(),
            to: z.union([z.number(), z.string()]).optional(),
          })
          .optional(),
      })
      .default({ geographic: 'national' }),
    endpoints: z
      .array(
        z.object({
          kind: z.enum(ENDPOINT_KIND),
          url: z.string().url(),
          label: z.string().optional(),
          auth: z.enum(['none', 'apiKey', 'oauth', 'login']).default('none'),
        }),
      )
      .default([]),
    relations: z
      .array(
        z.object({
          target: reference('sources'),
          kind: z.enum(RELATION_KIND),
          note: z.string().optional(),
        }),
      )
      .default([]),
    status: z.enum(STATUS).default('active'),
    featured: z.boolean().default(false),
    tags: z.array(z.string()).default([]),
  }),
});

const themes = defineCollection({
  loader: glob({ pattern: '**/*.yaml', base: './src/content/themes' }),
  schema: z.object({
    name: z.string(),
    description: z.string(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    icon: z.string().optional(),
    order: z.number().default(99),
  }),
});

export const collections = { sources, themes };
