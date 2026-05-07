import { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D, {
  type ForceGraphMethods,
  type NodeObject,
  type LinkObject,
} from "react-force-graph-2d";
import { withBase } from "@/lib/path";

type RelationKind =
  | "derives_from"
  | "feeds"
  | "aggregates"
  | "references"
  | "complements";

type GraphNode = {
  id: string;
  name: string;
  shortName?: string;
  publisher: string;
  publisherType: "public" | "private" | "mixed";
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

type Theme = { id: string; name: string; color: string };

// Edge color is reserved as neutral — semantic carried by stroke pattern + arrow.
const EDGE_COLOR = "#a1a1aa";

// Dash patterns in screen pixels (we divide by globalScale at draw time).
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
  derives_from: "deriva de",
  feeds: "alimenta",
  aggregates: "agrega",
  references: "referencia",
  complements: "complementa",
};

const nodeRadius = (n: { degree: number }, weight = 0.55) =>
  1 + Math.sqrt(n.degree) * weight;

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="flex justify-between font-mono text-[10px] text-fg-muted">
        <span>{label}</span>
        <span className="text-fg-subtle">
          {value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-[var(--color-accent)]"
      />
    </label>
  );
}

function RelationTooltip({
  link,
  nodes,
  x,
  y,
}: {
  link: GraphLink;
  nodes: GraphNode[];
  x: number;
  y: number;
}) {
  const sId = typeof link.source === "string" ? link.source : link.source.id;
  const tId = typeof link.target === "string" ? link.target : link.target.id;
  const s = nodes.find((n) => n.id === sId);
  const t = nodes.find((n) => n.id === tId);
  if (!s || !t) return null;
  const label = RELATION_LABEL[link.kind];
  return (
    <div
      className="pointer-events-none absolute z-20 rounded-md border border-[var(--color-border-strong)] bg-[var(--color-bg-elevated)]/95 px-3 py-2 backdrop-blur-md"
      style={{
        left: x + 14,
        top: y + 14,
        maxWidth: 260,
      }}
    >
      <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--color-fg)]">
        <span className="truncate" style={{ color: s.primaryColor }}>
          {(s.shortName ?? s.name).toLowerCase()}
        </span>
        <RelationGlyph kind={link.kind} />
        <span className="truncate" style={{ color: t.primaryColor }}>
          {(t.shortName ?? t.name).toLowerCase()}
        </span>
      </div>
      <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
        {label}
      </div>
    </div>
  );
}

function RelationGlyph({ kind }: { kind: RelationKind }) {
  const dash = RELATION_DASH[kind];
  const arrow = RELATION_HAS_ARROW[kind];
  return (
    <svg
      width="40"
      height="10"
      viewBox="0 0 40 10"
      className="shrink-0"
      aria-hidden
    >
      <line
        x1="1"
        y1="5"
        x2={arrow ? 32 : 39}
        y2="5"
        stroke={EDGE_COLOR}
        strokeWidth={1.1}
        strokeLinecap={dash.length === 0 ? "butt" : "round"}
        strokeDasharray={dash.length === 0 ? undefined : dash.join(" ")}
        opacity={0.85}
      />
      {arrow && (
        <polygon points="39,5 32,2.5 32,7.5" fill={EDGE_COLOR} opacity={0.85} />
      )}
    </svg>
  );
}

interface Props {
  themes: Theme[];
}

export default function GraphView({ themes }: Props) {
  const [data, setData] = useState<GraphData | null>(null);
  const [activeTheme, setActiveTheme] = useState<string>("");
  const [activeKinds, setActiveKinds] = useState<Set<RelationKind>>(new Set());
  const [hoverNode, setHoverNode] = useState<GraphNode | null>(null);
  const [hoverLink, setHoverLink] = useState<GraphLink | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>(() => {
    if (typeof window === "undefined") return { w: 800, h: 600 };
    return { w: window.innerWidth, h: window.innerHeight - 56 };
  });
  const [filtersCollapsed, setFiltersCollapsed] = useState(
    typeof window !== "undefined" ? window.innerWidth < 640 : false,
  );
  const [simCollapsed, setSimCollapsed] = useState(true);
  const [nodeSize, setNodeSize] = useState(0.55);
  const [repulsion, setRepulsion] = useState(30);
  const [linkDistance, setLinkDistance] = useState(30);
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<ForceGraphMethods<GraphNode, GraphLink> | undefined>(
    undefined,
  );

  // Trap pinch-to-zoom (ctrl+wheel) so the page never zooms while interacting
  // with the graph. d3-zoom on the canvas already handles its own zoom.
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    fetch(withBase("/graph.json"))
      .then((r) => r.json())
      .then((d: GraphData) => setData(d))
      .catch((e) => console.error("graph load failed", e));
  }, []);

  useEffect(() => {
    const update = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      setSize({ w: rect.width, h: rect.height });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const filtered = useMemo<GraphData>(() => {
    if (!data) return { nodes: [], links: [] };
    const nodes = activeTheme
      ? data.nodes.filter((n) => n.themes.includes(activeTheme))
      : data.nodes;
    const nodeIds = new Set(nodes.map((n) => n.id));
    const links = data.links.filter(
      (l) =>
        nodeIds.has(typeof l.source === "string" ? l.source : l.source.id) &&
        nodeIds.has(typeof l.target === "string" ? l.target : l.target.id) &&
        (activeKinds.size === 0 || activeKinds.has(l.kind)),
    );
    return { nodes, links };
  }, [data, activeTheme, activeKinds]);

  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const charge = fg.d3Force("charge") as
      | { strength: (v: number) => unknown }
      | undefined;
    const link = fg.d3Force("link") as
      | { distance: (v: number) => unknown }
      | undefined;
    charge?.strength(-repulsion);
    link?.distance(linkDistance);
    fg.d3ReheatSimulation();
  }, [repulsion, linkDistance, filtered]);

  const isConnected = (a: string, b: string) =>
    !!data?.links.some((l) => {
      const s = typeof l.source === "string" ? l.source : l.source.id;
      const t = typeof l.target === "string" ? l.target : l.target.id;
      return (s === a && t === b) || (s === b && t === a);
    });

  const drawNode = (
    node: NodeObject<GraphNode>,
    ctx: CanvasRenderingContext2D,
    globalScale: number,
  ) => {
    const n = node as GraphNode & { x?: number; y?: number };
    if (n.x == null || n.y == null) return;
    const r = nodeRadius(n, nodeSize);
    const dim = selected
      ? selected.id === n.id || isConnected(selected.id, n.id)
        ? 1
        : 0.18
      : 1;
    const isHovered = hoverNode?.id === n.id;

    // Outer halo for featured/selected/hovered nodes — soft, never thick
    if (n.featured || selected?.id === n.id || isHovered) {
      ctx.beginPath();
      ctx.arc(n.x, n.y, r + 4 / globalScale, 0, 2 * Math.PI);
      ctx.strokeStyle = n.primaryColor;
      ctx.globalAlpha = (isHovered || selected?.id === n.id ? 0.5 : 0.22) * dim;
      ctx.lineWidth = 0.6 / globalScale;
      ctx.stroke();
    }

    // Filled dot
    ctx.beginPath();
    ctx.arc(n.x, n.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = n.primaryColor;
    ctx.globalAlpha = dim;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Label — Plex Mono, lowercase, muted; only when zoomed in or relevant
    const showLabel =
      globalScale > 2.2 || n.featured || selected?.id === n.id || isHovered;
    if (showLabel) {
      const label = (n.shortName ?? n.name).toLowerCase();
      const fontSize = 9.5 / globalScale;
      ctx.font = `500 ${fontSize}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.globalAlpha = (selected?.id === n.id || isHovered ? 0.95 : 0.7) * dim;
      ctx.fillStyle = "#ededed";
      ctx.fillText(label, n.x, n.y + r + 3 / globalScale);
      ctx.globalAlpha = 1;
    }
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
    const touchesSelected =
      selected && (selected.id === s.id || selected.id === t.id);
    const touchesHover =
      hoverNode && (hoverNode.id === s.id || hoverNode.id === t.id);
    const isHoveredLink =
      hoverLink &&
      (typeof hoverLink.source === "string"
        ? hoverLink.source
        : hoverLink.source.id) === s.id &&
      (typeof hoverLink.target === "string"
        ? hoverLink.target
        : hoverLink.target.id) === t.id &&
      hoverLink.kind === kind;
    const alpha = isHoveredLink
      ? 1
      : selected
        ? touchesSelected
          ? 0.85
          : 0.05
        : touchesHover
          ? 0.75
          : 0.4;
    const lw =
      (isHoveredLink ? 1.4 : touchesSelected || touchesHover ? 0.9 : 0.6) /
      globalScale;

    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const ang = Math.atan2(dy, dx);
    const sR = nodeRadius(s, nodeSize) + 0.3 / globalScale;
    const arrowLen = 5 / globalScale;
    const tR = nodeRadius(t, nodeSize) + 0.3 / globalScale;
    const tipX = t.x - Math.cos(ang) * tR;
    const tipY = t.y - Math.sin(ang) * tR;
    const endX = RELATION_HAS_ARROW[kind]
      ? tipX - Math.cos(ang) * arrowLen
      : tipX;
    const endY = RELATION_HAS_ARROW[kind]
      ? tipY - Math.sin(ang) * arrowLen
      : tipY;
    const startX = s.x + Math.cos(ang) * sR;
    const startY = s.y + Math.sin(ang) * sR;

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = EDGE_COLOR;
    ctx.lineWidth = lw;
    ctx.lineCap = RELATION_DASH[kind].length === 0 ? "butt" : "round";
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
      ctx.lineTo(
        tipX - Math.cos(ang - aw) * arrowLen,
        tipY - Math.sin(ang - aw) * arrowLen,
      );
      ctx.lineTo(
        tipX - Math.cos(ang + aw) * arrowLen,
        tipY - Math.sin(ang + aw) * arrowLen,
      );
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const toggleKind = (k: RelationKind) => {
    setActiveKinds((prev) => {
      const next = new Set(prev);
      next.has(k) ? next.delete(k) : next.add(k);
      return next;
    });
  };

  return (
    <div
      ref={wrapperRef}
      className="relative h-[calc(100dvh-3.5rem)] w-full overflow-hidden overscroll-contain bg-[var(--color-bg)]"
      style={{ touchAction: "none" }}
      onMouseMove={(e) => {
        if (!containerRef.current) return;
        const r = containerRef.current.getBoundingClientRect();
        setCursor({ x: e.clientX - r.left, y: e.clientY - r.top });
      }}
      onMouseLeave={() => setCursor(null)}
    >
      <div ref={containerRef} className="absolute inset-0">
        {data ? (
          <ForceGraph2D
            ref={
              fgRef as unknown as React.RefObject<
                ForceGraphMethods<GraphNode, GraphLink>
              >
            }
            width={size.w}
            height={size.h}
            graphData={filtered}
            backgroundColor="#0a0a0a"
            cooldownTicks={160}
            nodeRelSize={1 + nodeSize * 2.5}
            d3VelocityDecay={0.32}
            minZoom={0.4}
            maxZoom={3}
            linkDirectionalParticles={0}
            nodeCanvasObject={drawNode}
            nodeCanvasObjectMode={() => "replace"}
            linkCanvasObject={drawLink}
            linkCanvasObjectMode={() => "replace"}
            onNodeHover={(n) => setHoverNode(n as GraphNode | null)}
            onLinkHover={(l) => setHoverLink(l as GraphLink | null)}
            onNodeClick={(n) => setSelected(n as GraphNode)}
            onBackgroundClick={() => setSelected(null)}
          />
        ) : (
          <div className="grid h-full place-items-center font-mono text-sm text-fg-muted">
            carregando grafo...
          </div>
        )}
      </div>

      {/* Panels — bottom bar on mobile, top-left vertical stack on desktop */}
      <div className="absolute inset-x-3 bottom-3 flex flex-row items-end gap-2 sm:inset-x-auto sm:bottom-auto sm:left-4 sm:top-4 sm:flex-col sm:items-start sm:gap-3">
        {/* Filters panel */}
        <div
          className={`rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)]/95 backdrop-blur-md transition-[width] ${
            filtersCollapsed
              ? "w-auto p-2"
              : "w-[min(16rem,calc(100vw-1.5rem))] p-3 sm:p-4"
          }`}
        >
          <div
            className={`flex items-center justify-between ${filtersCollapsed ? "" : "mb-3"}`}
          >
            <div className="eyebrow">
              {filtersCollapsed ? "filtros" : "filtrar por tema"}
            </div>
            <button
              onClick={() => setFiltersCollapsed((v) => !v)}
              aria-label={
                filtersCollapsed ? "expandir filtros" : "colapsar filtros"
              }
              aria-expanded={!filtersCollapsed}
              className="ml-2 inline-flex items-center justify-center rounded-md border border-[var(--color-border)] p-1 text-fg-muted transition-colors hover:border-[var(--color-border-strong)] hover:text-[var(--color-fg)]"
            >
              {filtersCollapsed ? (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="M12 5v14" />
                </svg>
              ) : (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                </svg>
              )}
            </button>
          </div>

          {!filtersCollapsed && (
            <>
              <div className="mb-4 flex flex-wrap gap-1">
                <button
                  onClick={() => setActiveTheme("")}
                  data-active={activeTheme === ""}
                  className="rounded-md border border-[var(--color-border)] px-2 py-0.5 font-mono text-[10.5px] text-fg-muted transition-colors hover:border-[var(--color-border-strong)] data-[active=true]:border-[var(--color-accent)] data-[active=true]:text-[var(--color-accent)]"
                >
                  todos
                </button>
                {themes.map((t) => (
                  <button
                    key={t.id}
                    onClick={() =>
                      setActiveTheme(t.id === activeTheme ? "" : t.id)
                    }
                    data-active={activeTheme === t.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border)] px-2 py-0.5 font-mono text-[10.5px] text-fg-muted transition-colors hover:border-[var(--color-border-strong)] data-[active=true]:border-[var(--color-accent)] data-[active=true]:text-[var(--color-accent)]"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ background: t.color }}
                    />
                    {t.name}
                  </button>
                ))}
              </div>

              <div className="eyebrow mb-3">tipo de relação</div>
              <ul className="space-y-1.5">
                {(Object.keys(RELATION_DASH) as RelationKind[]).map((k) => {
                  const active = activeKinds.has(k);
                  const visible = activeKinds.size === 0 || active;
                  return (
                    <li key={k}>
                      <button
                        onClick={() => toggleKind(k)}
                        className="flex w-full items-center gap-2.5 rounded-md px-1 py-0.5 text-left text-xs text-fg-muted hover:text-[var(--color-fg)]"
                        style={{ opacity: visible ? 1 : 0.4 }}
                      >
                        <RelationGlyph kind={k} />
                        <span>{RELATION_LABEL[k]}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 font-mono text-[10px] text-fg-subtle">
                {filtered.nodes.length} nós · {filtered.links.length} arestas
              </p>
            </>
          )}
        </div>

        {/* Simulation panel */}
        <div
          className={`rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)]/95 backdrop-blur-md transition-[width] ${
            simCollapsed
              ? "w-auto p-2"
              : "w-[min(16rem,calc(100vw-1.5rem))] p-3 sm:p-4"
          }`}
        >
          <div
            className={`flex items-center justify-between ${simCollapsed ? "" : "mb-3"}`}
          >
            <div className="eyebrow">simulação</div>
            <button
              onClick={() => setSimCollapsed((v) => !v)}
              aria-label={
                simCollapsed ? "expandir simulação" : "colapsar simulação"
              }
              aria-expanded={!simCollapsed}
              className="ml-2 inline-flex items-center justify-center rounded-md border border-[var(--color-border)] p-1 text-fg-muted transition-colors hover:border-[var(--color-border-strong)] hover:text-[var(--color-fg)]"
            >
              {simCollapsed ? (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="M12 5v14" />
                </svg>
              ) : (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                </svg>
              )}
            </button>
          </div>

          {!simCollapsed && (
            <div className="space-y-3">
              <Slider
                label="tamanho por conexão"
                value={nodeSize}
                min={0}
                max={2.5}
                step={0.05}
                onChange={setNodeSize}
              />
              <Slider
                label="repulsão"
                value={repulsion}
                min={0}
                max={300}
                step={5}
                onChange={setRepulsion}
              />
              <Slider
                label="distância dos links"
                value={linkDistance}
                min={5}
                max={200}
                step={5}
                onChange={setLinkDistance}
              />
            </div>
          )}
        </div>
      </div>

      {/* Hover tooltip — hidden on touch/small screens */}
      {hoverNode && !selected && (
        <div className="pointer-events-none absolute right-4 top-4 hidden max-w-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)]/95 p-3 backdrop-blur-md sm:block">
          <div className="eyebrow mb-1">{hoverNode.publisher}</div>
          <div className="font-serif text-base">{hoverNode.name}</div>
          <div className="mt-1.5 font-mono text-[10px] text-fg-subtle">
            grau {hoverNode.degree} · {hoverNode.publisherType}
          </div>
        </div>
      )}

      {/* Selected node detail — bottom sheet on mobile, top-right on desktop */}
      {selected && (
        <div className="absolute inset-x-3 bottom-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-elevated)]/95 p-4 backdrop-blur-md sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-4 sm:w-80">
          <button
            onClick={() => setSelected(null)}
            aria-label="Fechar"
            className="absolute right-3 top-3 inline-flex items-center justify-center text-fg-muted hover:text-[var(--color-fg)]"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <div className="eyebrow mb-1">{selected.publisher}</div>
          <h3 className="font-serif text-xl tracking-tight">{selected.name}</h3>
          <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
            <span className="rounded-md border border-[var(--color-border)] bg-[var(--color-bg-subtle)] px-1.5 py-0.5 text-fg-muted">
              {selected.publisherType}
            </span>
            {selected.formats.map((f) => (
              <span
                key={f}
                className="rounded-md border border-[var(--color-border)] bg-[var(--color-bg-subtle)] px-1.5 py-0.5 text-fg-muted"
              >
                {f}
              </span>
            ))}
          </div>
          <a
            href={withBase(`/sources/${selected.id}`)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-xs font-medium text-black hover:bg-[var(--color-accent-hover)]"
          >
            ver detalhe
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </a>
        </div>
      )}

      {/* Hint (bottom right) — desktop only */}
      <div className="absolute bottom-4 right-4 hidden items-center gap-3 font-mono text-[10px] text-fg-subtle sm:flex">
        <span className="inline-flex items-center gap-1">
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2" />
            <path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2" />
            <path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8" />
            <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
          </svg>
          arrastar
        </span>
        <span className="inline-flex items-center gap-1">
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
            <path d="M11 8v6" />
            <path d="M8 11h6" />
          </svg>
          zoom
        </span>
        <span className="inline-flex items-center gap-1">
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 9 5 21l4-3 8 3-2-7L21 9z" />
            <path d="M7.2 2.2 8 5.1" />
            <path d="m5.1 8-2.9-.8" />
            <path d="M14 4.1 12 6" />
            <path d="m6 12-1.9 2" />
          </svg>
          clicar
        </span>
      </div>

      {/* Edge tooltip */}
      {hoverLink && cursor && data && (
        <RelationTooltip
          link={hoverLink}
          nodes={data.nodes}
          x={cursor.x}
          y={cursor.y}
        />
      )}
    </div>
  );
}
