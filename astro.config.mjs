// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { execSync } from 'node:child_process';

export default defineConfig({
  site: 'https://bernbrasil.github.io',
  base: '/databrase',
  integrations: [
    mdx(),
    react(),
    sitemap(),
    {
      name: 'pagefind',
      hooks: {
        'astro:build:done': ({ dir, logger }) => {
          const target = new URL('./pagefind', dir).pathname;
          const site = dir.pathname;
          try {
            execSync(`npx -y pagefind --site "${site}" --output-path "${target}"`, {
              stdio: 'inherit',
            });
          } catch (e) {
            logger.warn('pagefind index failed: ' + (e instanceof Error ? e.message : String(e)));
          }
        },
      },
    },
  ],
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      dedupe: ['react', 'react-dom'],
    },
    ssr: {
      noExternal: ['react-force-graph-2d', 'react-force-graph'],
    },
  },
});
