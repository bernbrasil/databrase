import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D, { type ForceGraphMethods, type NodeObject, type LinkObject } from 'react-force-graph-2d';
import { withBase } from '@/lib/path';

type RelationKind = 'derives_from' | 'feeds' | 'aggregates' | 'references' | 'complements';

type GraphNode = {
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

type GraphLink = {
  source: string | GraphNode;
  target: string | GraphNode;
  kind: RelationKind;
};

type GraphData = { nodes: GraphNode[]; links: GraphLink[] };

const EDGE_COLOR = '#a1a1aa';

const RELATION_DASH: Record<RelationKind, number[]> = {
  derives_from: [],
  feeds: [1.2, 3],
  aggregates: [9, 3.5],
  references: [1.2, 3, 6, 3],
  complements: [3, 3],
};

const RELATION_HAS_ARROW: Record<RelationKind, boolean> = {
  derives_from: true,
  feeds: true,
  aggregates: true,
  references: true,
  complements: false,
};

const RELATION_LABEL: Record<RelationKind, string> = {
  derives_from: 'deriva de',
  feeds: 'alimenta',
  aggregates: 'agrega',
  references: 'referencia',
  complements: 'complementa',
};

function RelationGlyph({ kind }: { kind: RelationKind }) {
  const dash = RELATION_DASH[kind];
  const arrow = RELATION_HAS_ARROW[kind];
  return (
    <svg width="34" height="8" viewBox="0 0 34 8" className="shrink-0" aria-hidden>
      <line
        x1="1"
        y1="4"
        x2={arrow ? 27 : 33}
        y2="4"
        stroke={EDGE_COLOR}
        strokeWidth={1}
        strokeLinecap={dash.length === 0 ? 'butt' : 'round'}
        strokeDasharray={dash.length === 0 ? undefined : dash.join(' ')}
        opacity={0.85}
      />
      {arrow && <polygon points="33,4 27,2 27,6" fill={EDGE_COLOR} opacity={0.85} />}
    </svg>
  );
}

interface Props {
  centerId: string;
  height?: number;
}

export default function LocalGraph({ centerId, height = 280 }: Props) {
  const [data, setData] = useState<GraphData | null>(null);
  const [width, setWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 600,
  );
  const [hoverLink, setHoverLink] = useState<GraphLink | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<ForceGraphMethods<GraphNode, GraphLink> | undefined>(undefined);

  // Trap pinch-zoom over the local graph (zoom is disabled here, so we just
  // swallow ctrl+wheel to prevent the page from zooming).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    fetch(withBase('/graph.json'))
      .then((r) => r.json())
      .then((d: GraphData) => setData(d))
      .catch((e) => console.error('graph load failed', e));
  }, []);

  useEffect(() => {
    const update = () => {
      if (!containerRef.current) return;
      setWidth(containerRef.current.getBoundingClientRect().width);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const subgraph = useMemo<GraphData>(() => {
    if (!data) return { nodes: [], links: [] };
    const linkMatchesCenter = (l: GraphLink) => {
      const s = typeof l.source === 'string' ? l.source : l.source.id;
      const t = typeof l.target === 'string' ? l.target : l.target.id;
      return s === centerId || t === centerId;
    };
    const localLinks = data.links.filter(linkMatchesCenter);
    const neighborIds = new Set<string>([centerId]);
    for (const l of localLinks) {
      neighborIds.add(typeof l.source === 'string' ? l.source : l.source.id);
      neighborIds.add(typeof l.target === 'string' ? l.target : l.target.id);
    }
    const nodes = data.nodes.filter((n) => neighborIds.has(n.id));
    return { nodes, links: localLinks };
  }, [data, centerId]);

  useEffect(() => {
    if (!fgRef.current || subgraph.nodes.length === 0) return;
    const t = setTimeout(() => fgRef.current?.zoomToFit(400, 30), 250);
    return () => clearTimeout(t);
  }, [subgraph]);

  const drawNode = (
    node: NodeObject<GraphNode>,
    ctx: CanvasRenderingContext2D,
    globalScale: number,
  ) => {
    const n = node as GraphNode & { x?: number; y?: number };
    if (n.x == null || n.y == null) return;
    const isCenter = n.id === centerId;
    const r = isCenter ? 4 : 2.5;

    // Concentric ring marks the center node — subtle "you are here"
    if (isCenter) {
      ctx.beginPath();
      ctx.arc(n.x, n.y, r + 5 / globalScale, 0, 2 * Math.PI);
      ctx.strokeStyle = '#3ecf8e';
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 0.8 / globalScale;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Filled dot
    ctx.beginPath();
    ctx.arc(n.x, n.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = isCenter ? '#3ecf8e' : n.primaryColor;
    ctx.fill();

    // Label — Plex Mono lowercase, smaller for periphery
    const label = (n.shortName ?? n.name).toLowerCase();
    const fontSize = (isCenter ? 10 : 9) / globalScale;
    ctx.font = `${isCenter ? 500 : 400} ${fontSize}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.globalAlpha = isCenter ? 1 : 0.72;
    ctx.fillStyle = isCenter ? '#3ecf8e' : '#ededed';
    ctx.fillText(label, n.x, n.y + r + 4 / globalScale);
    ctx.globalAlpha = 1;
  };

  const drawLink = (
    link: LinkObject<GraphNode, GraphLink>,
    ctx: CanvasRenderingContext2D,
    globalScale: number,
  ) => {
    const s = link.source as GraphNode & { x?: number; y?: number };
    const t = link.target as GraphNode & { x?: number; y?: number };
    if (s.x == null || s.y == null || t.x == null || t.y == null) return;
    const kind = (link as GraphLink).kind;
    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const ang = Math.atan2(dy, dx);
    const sR = s.id === centerId ? 4 : 2.5;
    const tR = t.id === centerId ? 4 : 2.5;
    const arrowLen = 4.5 / globalScale;
    const tipX = t.x - Math.cos(ang) * (tR + 0.3 / globalScale);
    const tipY = t.y - Math.sin(ang) * (tR + 0.3 / globalScale);
    const endX = RELATION_HAS_ARROW[kind] ? tipX - Math.cos(ang) * arrowLen : tipX;
    const endY = RELATION_HAS_ARROW[kind] ? tipY - Math.sin(ang) * arrowLen : tipY;
    const startX = s.x + Math.cos(ang) * sR;
    const startY = s.y + Math.sin(ang) * sR;

    const isHovered =
      hoverLink &&
      ((typeof hoverLink.source === 'string' ? hoverLink.source : hoverLink.source.id) === s.id) &&
      ((typeof hoverLink.target === 'string' ? hoverLink.target : hoverLink.target.id) === t.id) &&
      hoverLink.kind === kind;
    ctx.globalAlpha = isHovered ? 1 : 0.55;
    ctx.strokeStyle = EDGE_COLOR;
    ctx.lineWidth = (isHovered ? 1.2 : 0.7) / globalScale;
    ctx.lineCap = RELATION_DASH[kind].length === 0 ? 'butt' : 'round';
    ctx.setLineDash(RELATION_DASH[kind].map((d) => d / globalScale));
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (RELATION_HAS_ARROW[kind]) {
      const aw = 0.55;
      ctx.fillStyle = EDGE_COLOR;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - Math.cos(ang - aw) * arrowLen, tipY - Math.sin(ang - aw) * arrowLen);
      ctx.lineTo(tipX - Math.cos(ang + aw) * arrowLen, tipY - Math.sin(ang + aw) * arrowLen);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const handleNodeClick = (n: NodeObject<GraphNode>) => {
    const id = (n as GraphNode).id;
    if (id && id !== centerId) {
      window.location.href = withBase(`/sources/${id}`);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)]"
      style={{ height }}
      onMouseMove={(e) => {
        if (!containerRef.current) return;
        const r = containerRef.current.getBoundingClientRect();
        setCursor({ x: e.clientX - r.left, y: e.clientY - r.top });
      }}
      onMouseLeave={() => setCursor(null)}
    >
      {data && subgraph.nodes.length > 1 ? (
        <ForceGraph2D
          ref={fgRef as unknown as React.RefObject<ForceGraphMethods<GraphNode, GraphLink>>}
          width={width}
          height={height}
          graphData={subgraph}
          backgroundColor="transparent"
          cooldownTicks={100}
          nodeRelSize={2}
          d3VelocityDecay={0.35}
          enableZoomInteraction={false}
          enablePanInteraction={false}
          nodeCanvasObject={drawNode}
          nodeCanvasObjectMode={() => 'replace'}
          linkCanvasObject={drawLink}
          linkCanvasObjectMode={() => 'replace'}
          onLinkHover={(l) => setHoverLink(l as GraphLink | null)}
          onNodeClick={handleNodeClick}
        />
      ) : data && subgraph.nodes.length <= 1 ? (
        <div className="grid h-full place-items-center px-4 text-center font-mono text-xs text-[var(--color-fg-subtle)]">
          esta fonte ainda não tem relações mapeadas.
        </div>
      ) : (
        <div className="grid h-full place-items-center font-mono text-xs text-[var(--color-fg-subtle)]">
          carregando...
        </div>
      )}
      {hoverLink && cursor && data && (() => {
        const sId = typeof hoverLink.source === 'string' ? hoverLink.source : hoverLink.source.id;
        const tId = typeof hoverLink.target === 'string' ? hoverLink.target : hoverLink.target.id;
        const sn = data.nodes.find((n) => n.id === sId);
        const tn = data.nodes.find((n) => n.id === tId);
        if (!sn || !tn) return null;
        const w = containerRef.current?.getBoundingClientRect().width ?? 280;
        const left = Math.min(cursor.x + 12, w - 220);
        return (
          <div
            className="pointer-events-none absolute z-20 rounded-md border border-[var(--color-border-strong)] bg-[var(--color-bg)]/95 px-2.5 py-1.5 shadow-lg backdrop-blur-md"
            style={{ left, top: cursor.y + 12 }}
          >
            <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-[var(--color-fg)]">
              <span className="truncate" style={{ color: sn.id === centerId ? '#3ecf8e' : sn.primaryColor }}>
                {(sn.shortName ?? sn.name).toLowerCase()}
              </span>
              <RelationGlyph kind={hoverLink.kind} />
              <span className="truncate" style={{ color: tn.id === centerId ? '#3ecf8e' : tn.primaryColor }}>
                {(tn.shortName ?? tn.name).toLowerCase()}
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[9.5px] uppercase tracking-wider text-[var(--color-fg-subtle)]">
              {RELATION_LABEL[hoverLink.kind]}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
