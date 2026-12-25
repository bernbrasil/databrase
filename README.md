# dataBRase

Diretório navegável de fontes de dados públicos brasileiros — catálogo, grafo de relações e busca.

## Stack

- [Astro 5](https://astro.build/) (SSG) com MDX, React e sitemap
- [React 19](https://react.dev/) apenas para ilhas interativas (grafo)
- [Tailwind CSS 4](https://tailwindcss.com/) via `@tailwindcss/vite`
- [Pagefind](https://pagefind.app/) para busca client-side
- [react-force-graph-2d](https://github.com/vasturiano/react-force-graph) para o grafo
- TypeScript estrito; schemas Zod via `astro:content`

## Estrutura

```
src/
├── content.config.ts    # schemas Zod das collections — fonte da verdade
├── content/
│   ├── sources/*.mdx    # cada arquivo = 1 fonte de dado pública
│   └── themes/*.yaml    # taxonomia de temas
├── pages/               # rotas (catalog, graph, sources/[slug], themes/[slug])
├── components/          # .astro por padrão; .tsx só para o grafo
├── data/graph.ts        # nodes/edges derivados das collections
├── lib/path.ts          # helpers de URL respeitando base: '/databrase'
└── styles/global.css    # Tailwind + tokens
```

## Comandos

```bash
npm install
npm run dev      # astro dev (porta 4321)
npm run build    # build + indexação Pagefind
npm run preview  # serve o build
npm run check    # astro check (TS + schemas Zod)
```

Pagefind só roda no build — para testar busca, use `npm run build && npm run preview`.

## Adicionar uma fonte

1. Crie `src/content/sources/<slug>.mdx` (kebab-case, prefixo do publisher: `bcb-sgs`, `ibge-sidra`).
2. Preencha o frontmatter conforme `src/content.config.ts`.
3. Garanta que `themes` referenciados existem em `src/content/themes/` e que `relations[].target` apontam para slugs válidos.
4. Rode `npm run check`.

## Contribuindo

Convenções, regras para agentes de IA e onde mexer para cada tipo de mudança estão em [AGENTS.md](AGENTS.md).

## Deploy

O site não está publicado. O workflow de deploy para o GitHub Pages está desativado no repositório.

O `base` do Astro é `/databrase`. Nunca hardcode o base path — use o helper de `src/lib/path.ts` ou `import.meta.env.BASE_URL`.
