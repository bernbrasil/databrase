# AGENTS.md

Guia para agentes de IA (Claude Code, Codex, Cursor, etc.) trabalhando no **dataBRase** — um diretório navegável de fontes de dados públicos brasileiros, com catálogo, grafo de relações e busca.

## Stack

- **Astro 5** (SSG) com `@astrojs/mdx`, `@astrojs/react`, `@astrojs/sitemap`
- **React 19** apenas para ilhas interativas (grafo)
- **Tailwind CSS 4** via `@tailwindcss/vite`
- **Pagefind 1.x** para busca client-side, indexado no hook `astro:build:done`
- **react-force-graph-2d** para visualização do grafo
- **TypeScript** estrito; Zod via `astro:content`
- Deploy: GitHub Pages em `https://bernbrasil.github.io/databrase` (`base: '/databrase'`)

## Roteamento (mapa do projeto)

```
src/
├── content.config.ts        # schemas Zod das collections (sources, themes) — fonte da verdade
├── content/
│   ├── sources/*.mdx        # cada arquivo = 1 fonte de dado pública (frontmatter + corpo MDX)
│   └── themes/*.yaml        # taxonomia de temas (economia, saúde, educação, …)
├── pages/
│   ├── index.astro          # landing
│   ├── catalog.astro        # listagem completa de sources
│   ├── graph.astro          # visualização global do grafo
│   ├── graph.json.ts        # endpoint que serializa nodes/edges para o grafo
│   ├── about.astro
│   ├── sources/[...slug]    # páginas dinâmicas por source
│   └── themes/[...slug]     # páginas dinâmicas por theme
├── components/
│   ├── catalog/SourceCard.astro
│   ├── graph/{GraphView,LocalGraph}.tsx   # ilhas React (client-side)
│   ├── hero/StarField.astro
│   ├── nav/{TopNav,Footer}.astro
│   └── ui/Badge.astro
├── layouts/BaseLayout.astro
├── data/graph.ts            # construção do grafo a partir das collections
├── lib/path.ts              # helpers de URL respeitando `base: '/databrase'`
└── styles/global.css        # Tailwind + tokens
```

### Onde mexer para cada tipo de mudança

| Mudança                              | Arquivo(s)                                                        |
| ------------------------------------ | ----------------------------------------------------------------- |
| Adicionar/editar uma fonte           | `src/content/sources/<slug>.mdx`                                  |
| Adicionar/editar um tema             | `src/content/themes/<slug>.yaml`                                  |
| Mudar campos do schema               | `src/content.config.ts` (atualizar consumidores depois)           |
| Lógica de nodes/edges do grafo       | `src/data/graph.ts` + `src/pages/graph.json.ts`                   |
| Visual do grafo                      | `src/components/graph/{GraphView,LocalGraph}.tsx`                 |
| Card de fonte no catálogo            | `src/components/catalog/SourceCard.astro`                         |
| Header/footer global                 | `src/components/nav/*.astro`                                      |
| Estilos globais / tokens             | `src/styles/global.css`                                           |
| URLs / `base` path                   | `src/lib/path.ts` (nunca hardcode `/databrase`)                   |
| Configuração de build / integrações  | `astro.config.mjs`                                                |

## Convenções

### Content collections

- Todo source deve passar no schema de `src/content.config.ts`. Antes de subir, rode `npm run check`.
- Slugs são derivados do nome do arquivo — use kebab-case, prefixo do publisher (`bcb-sgs`, `ibge-sidra`).
- `themes` em sources são `reference('themes')` — o slug deve existir em `src/content/themes/`.
- `relations[].target` também é `reference('sources')` — não criar arestas órfãs.
- Enums (`PUBLISHER_TYPE`, `FORMAT`, `LICENSE`, `FREQUENCY`, `GEO`, `STATUS`, `RELATION_KIND`, `ENDPOINT_KIND`) são exportados do `content.config.ts`. Importe deles em vez de literais soltos.

### Componentes

- Default: `.astro` server-rendered. Só vire `.tsx` (React) quando precisa de interatividade no cliente — hoje só o grafo.
- Em ilhas React, escolha a directive certa (`client:load`, `client:idle`, `client:visible`) — `client:load` é o último recurso.
- Tailwind 4: use classes utilitárias diretamente; tokens custom vão em `src/styles/global.css`.

### URLs e paths

- O site é servido em `/databrase`. **Nunca** escreva `href="/catalog"` — use o helper de `src/lib/path.ts` ou `import.meta.env.BASE_URL`.

### TypeScript

- `tsconfig.json` é estrito. Não usar `any`; quando precisar escapar, prefira `unknown` + narrowing.

## Comandos

```bash
npm run dev      # astro dev (porta 4321 por padrão)
npm run build    # build + indexação Pagefind no hook astro:build:done
npm run preview  # serve o build
npm run check    # astro check (TS + schemas Zod das collections)
```

Sempre rode `npm run check` antes de declarar uma mudança pronta. Para mudanças que afetam o grafo, a busca, ou layout, rode `npm run build` localmente — o Pagefind só roda no build, não no dev.

## Regras para agentes

1. **Atomic commits.** Um commit = uma mudança lógica auto-contida. Não misture "adicionar fonte X" com "refatorar SourceCard" no mesmo commit. Se uma mudança grande aparecer no caminho, faça-a num commit separado *antes* da feature, não junto.
2. **Mensagem de commit no imperativo, em inglês**, formato `tipo: assunto` (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `content:`). Use `content:` para adicionar/editar sources ou themes. Corpo opcional explica o *porquê*, não o *o quê*.
3. **Não commit sem rodar `npm run check`.** Schema quebrado = build quebrado no GitHub Pages.
4. **Não hardcode o `base` path.** Sempre via helper ou `BASE_URL`.
5. **Não introduza dependências sem necessidade clara.** O projeto é deliberadamente enxuto. Se adicionar pacote, justifique no corpo do commit.
6. **Edite arquivos existentes em vez de criar novos** quando a mudança couber. Não crie documentação (`*.md`, READMEs) sem pedido explícito.
7. **Não mexa em `dist/`, `node_modules/`, `.astro/`** — são gerados.
8. **Ao adicionar uma fonte**, verifique se `themes` referenciados existem e se `relations.target` apontam para slugs válidos. Rode `npm run check` para validar.
9. **Sem emojis** em código, commits, ou conteúdo, salvo pedido explícito.
10. **Não pushar nem abrir PR sem confirmação do usuário.**
11. **Limpe worktrees mergeadas.** Sessões do Claude Code criam worktrees em `.claude/worktrees/<slug>/` em branches `claude/<slug>`. Depois que o trabalho foi mergeado no `main`, remova com `git worktree remove .claude/worktrees/<slug>` e `git branch -d claude/<slug>` — não use `rm -rf`, porque o git mantém metadata em `.git/worktrees/` que precisa ser limpa junto. Use `git worktree list` para auditar o que ainda existe.
