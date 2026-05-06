import type { APIRoute } from 'astro';
import { buildGraph } from '@/data/graph';

export const GET: APIRoute = async () => {
  const data = await buildGraph();
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json' },
  });
};
