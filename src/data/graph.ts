import { getCollection } from 'astro:content';
import type { CollectionEntry } from 'astro:content';

export type RelationKind =
  | 'derives_from'
  | 'feeds'
  | 'aggregates'
  | 'references'
  | 'complements';

export type GraphNode = {
  id: string;
  name: string;
  shortName?: string;
  publisher: string;
  publisherType: 'public' | 'private' | 'mixed';
  themes: string[];
  primaryTheme: string;
  primaryColor: string;
  formats: string[];
  degree: number;
  featured: boolean;
};

export type GraphLink = {
  source: string;
  target: string;
  kind: RelationKind;
};

export type GraphData = {
  nodes: GraphNode[];
  links: GraphLink[];
};

export async function buildGraph(): Promise<GraphData> {
  const sources = await getCollection('sources');
  const themes = await getCollection('themes');

  const themeColor = new Map(themes.map((t) => [t.id, t.data.color]));

  const degree = new Map<string, number>();
  const incrementDegree = (id: string) => degree.set(id, (degree.get(id) ?? 0) + 1);

  const linkSet = new Set<string>();
  const links: GraphLink[] = [];

  for (const src of sources) {
    for (const rel of src.data.relations) {
      const a = src.id;
      const b = rel.target.id;
      const key = [a, b].sort().join('::') + '::' + rel.kind;
      if (linkSet.has(key)) continue;
      linkSet.add(key);
      links.push({ source: a, target: b, kind: rel.kind });
      incrementDegree(a);
      incrementDegree(b);
    }
  }

  const nodes: GraphNode[] = sources.map((src: CollectionEntry<'sources'>) => {
    const themeIds = src.data.themes.map((t) => t.id);
    const primaryTheme = themeIds[0]!;
    return {
      id: src.id,
      name: src.data.name,
      shortName: src.data.shortName,
      publisher: src.data.publisher.name,
      publisherType: src.data.publisher.type,
      themes: themeIds,
      primaryTheme,
      primaryColor: themeColor.get(primaryTheme) ?? '#a1a1aa',
      formats: src.data.formats,
      degree: degree.get(src.id) ?? 0,
      featured: src.data.featured,
    };
  });

  return { nodes, links };
}
