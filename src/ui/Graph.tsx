// Vista Grafo: tus notas como nodos y sus enlaces como líneas, estilo Obsidian. Canvas + d3-force.
// Arrastra el fondo para moverte, rueda o dos dedos para hacer zoom, arrastra un nodo para colocarlo, clic para abrir.
import { useEffect, useMemo, useRef, useState } from 'react';
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import type { Area, Note, NoteKind, Plan } from '../types';
import { allTags, buildGraph, type GNode, type GraphOptions, type NodeKind } from '../lib/graph';

interface Props {
  notes: Note[]; areas: Area[]; plan: Plan;
  options: GraphOptions; onOptions: (o: GraphOptions) => void;
  onOpen: (noteId: string) => void;
  onBack: () => void;
}

type SNode = GNode & SimulationNodeDatum;
type SLink = SimulationLinkDatum<SNode> & { kind: 'enlace' | 'ambito' };

const COLOR: Record<NodeKind, string> = { nota: '#cbd5e1', idea: '#facc15', diario: '#60a5fa', ambito: '#2dd4bf', camino: '#f472b6' };
const KIND_NAME: Record<NoteKind, string> = { nota: 'Notas', idea: 'Ideas', diario: 'Diario' };
const radius = (n: GNode) => (n.kind === 'ambito' || n.kind === 'camino' ? 7 : 3.5) + Math.min(8, Math.sqrt(n.degree) * 1.6);

export function GraphView({ notes, areas, plan, options, onOptions, onOpen, onBack }: Props) {
  const graph = useMemo(() => buildGraph(notes, areas, plan, options), [notes, areas, plan, options]);
  const tags = useMemo(() => allTags(notes), [notes]);
  const focusTitle = options.focus ? notes.find((n) => n.id === options.focus)?.title || 'Sin título' : null;
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const hoverRef = useRef<string | null>(null);
  hoverRef.current = hover;
  const view = useRef({ x: 0, y: 0, k: typeof window !== 'undefined' && window.innerWidth < 700 ? 0.6 : 1 });
  const sim = useRef<Simulation<SNode, SLink> | null>(null);
  const nodesRef = useRef<SNode[]>([]);
  const linksRef = useRef<SLink[]>([]);
  const draw = useRef<() => void>(() => {});
  const openRef = useRef(onOpen);
  openRef.current = onOpen;

  // Simulación: se rehace al cambiar el grafo y conserva la posición de los nodos que siguen.
  useEffect(() => {
    const old = new Map(nodesRef.current.map((n) => [n.id, n]));
    const nodes: SNode[] = graph.nodes.map((n) => { const o = old.get(n.id); return { ...n, x: o?.x, y: o?.y, vx: o?.vx, vy: o?.vy }; });
    const links: SLink[] = graph.links.map((l) => ({ source: l.source, target: l.target, kind: l.kind }));
    nodesRef.current = nodes; linksRef.current = links;
    sim.current?.stop();
    const s = forceSimulation<SNode, SLink>(nodes)
      .force('link', forceLink<SNode, SLink>(links).id((d) => d.id).distance((l) => (l.kind === 'ambito' ? 60 : 45)).strength(0.6))
      .force('charge', forceManyBody<SNode>().strength(-90).distanceMax(400))
      .force('center', forceCenter(0, 0))
      .force('x', forceX<SNode>(0).strength(0.04)).force('y', forceY<SNode>(0).strength(0.04))
      .force('collide', forceCollide<SNode>().radius((d) => radius(d) + 2))
      .alpha(old.size ? 0.4 : 1).on('tick', () => draw.current());
    sim.current = s;
    return () => { s.stop(); };
  }, [graph]);

  // Dibujo
  draw.current = () => {
    const c = canvas.current, w = wrap.current;
    if (!c || !w) return;
    const dpr = window.devicePixelRatio || 1;
    const W = w.clientWidth, H = w.clientHeight;
    if (c.width !== W * dpr || c.height !== H * dpr) { c.width = W * dpr; c.height = H * dpr; c.style.width = `${W}px`; c.style.height = `${H}px`; }
    const ctx = c.getContext('2d')!;
    const { x, y, k } = view.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.translate(W / 2 + x, H / 2 + y);
    ctx.scale(k, k);
    const hv = hoverRef.current;
    const near = new Set<string>();
    if (hv) { near.add(hv); for (const l of linksRef.current) { const s = (l.source as SNode).id, t = (l.target as SNode).id; if (s === hv) near.add(t); if (t === hv) near.add(s); } }
    for (const l of linksRef.current) {
      const s = l.source as SNode, t = l.target as SNode;
      const lit = hv && (s.id === hv || t.id === hv);
      ctx.strokeStyle = lit ? 'rgba(45,212,191,.8)' : l.kind === 'ambito' ? 'rgba(45,212,191,.18)' : 'rgba(255,255,255,.16)';
      ctx.lineWidth = (lit ? 1.6 : 1) / k;
      ctx.beginPath(); ctx.moveTo(s.x!, s.y!); ctx.lineTo(t.x!, t.y!); ctx.stroke();
    }
    for (const n of nodesRef.current) {
      const dim = hv && !near.has(n.id);
      ctx.globalAlpha = dim ? 0.25 : 1;
      ctx.fillStyle = n.id === options.focus ? '#ffffff' : COLOR[n.kind];
      ctx.beginPath(); ctx.arc(n.x!, n.y!, radius(n), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Nombres: con zoom suficiente, los nodos grandes, el señalado y sus vecinos.
    ctx.font = `${12 / k}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    for (const n of nodesRef.current) {
      const many = nodesRef.current.length;
      const show = near.has(n.id) || many <= 40 || k > 1.8 || (k > 1 && n.degree >= 5) || ((n.kind === 'ambito' || n.kind === 'camino') && k > 0.5);
      if (!show || (hv && !near.has(n.id))) continue;
      ctx.fillStyle = n.id === hv ? '#ffffff' : 'rgba(229,231,235,.8)';
      const label = n.label.length > 32 ? `${n.label.slice(0, 31)}…` : n.label;
      ctx.fillText(label, n.x!, n.y! + radius(n) + 12 / k);
    }
  };

  // Pantalla → mundo
  const toWorld = (cx: number, cy: number) => {
    const r = canvas.current!.getBoundingClientRect();
    const { x, y, k } = view.current;
    return { x: (cx - r.left - r.width / 2 - x) / k, y: (cy - r.top - r.height / 2 - y) / k };
  };
  const hit = (cx: number, cy: number) => {
    const p = toWorld(cx, cy);
    let best: SNode | null = null, bd = Infinity;
    for (const n of nodesRef.current) { const d = Math.hypot(n.x! - p.x, n.y! - p.y); if (d < radius(n) + 6 / view.current.k && d < bd) { best = n; bd = d; } }
    return best;
  };

  // Ratón, dedos y rueda
  useEffect(() => {
    const c = canvas.current!;
    const pointers = new Map<number, { x: number; y: number }>();
    let drag: { node: SNode | null; moved: boolean; sx: number; sy: number } | null = null;
    let pinch: { d: number; k: number } | null = null;
    const down = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.current.k };
        drag = null; return;
      }
      const node = hit(e.clientX, e.clientY);
      drag = { node, moved: false, sx: e.clientX, sy: e.clientY };
      if (node) { node.fx = node.x; node.fy = node.y; sim.current?.alphaTarget(0.25).restart(); }
    };
    const move = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (prev) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        view.current.k = Math.min(4, Math.max(0.2, pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
        draw.current(); return;
      }
      if (drag && prev) {
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
        if (drag.node) { const p = toWorld(e.clientX, e.clientY); drag.node.fx = p.x; drag.node.fy = p.y; }
        else { view.current.x += e.clientX - prev.x; view.current.y += e.clientY - prev.y; draw.current(); }
        return;
      }
      if (e.pointerType === 'mouse') {
        const n = hit(e.clientX, e.clientY);
        if ((n?.id ?? null) !== hoverRef.current) { setHover(n?.id ?? null); hoverRef.current = n?.id ?? null; draw.current(); }
        c.style.cursor = n ? 'pointer' : 'grab';
      }
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!drag) return;
      const d = drag; drag = null;
      if (d.node) { d.node.fx = null; d.node.fy = null; sim.current?.alphaTarget(0); }
      if (!d.moved && d.node?.noteId) openRef.current(d.node.noteId);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const before = toWorld(e.clientX, e.clientY);
      view.current.k = Math.min(4, Math.max(0.2, view.current.k * Math.exp(-e.deltaY * 0.0015)));
      const after = toWorld(e.clientX, e.clientY);
      view.current.x += (after.x - before.x) * view.current.k;
      view.current.y += (after.y - before.y) * view.current.k;
      draw.current();
    };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', wheel, { passive: false });
    const ro = new ResizeObserver(() => draw.current());
    ro.observe(wrap.current!);
    return () => {
      c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up);
      c.removeEventListener('wheel', wheel); ro.disconnect();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (p: Partial<GraphOptions>) => onOptions({ ...options, ...p });
  return (
    <section className="graph-page">
      <header className="graph-bar">
        <button type="button" className="ghost small" onClick={onBack}>← Notas</button>
        <h1>Grafo</h1>
        <select value={options.tag} onChange={(e) => set({ tag: e.target.value })} aria-label="Etiqueta">
          <option value="">Todas las etiquetas</option>
          {tags.map((t) => <option key={t.tag} value={t.tag}>#{t.tag} ({t.count})</option>)}
        </select>
        <div className="chips">
          {(Object.keys(KIND_NAME) as NoteKind[]).map((k) => (
            <button type="button" key={k} className={`chip${options.kinds[k] ? ' on' : ''}`} onClick={() => set({ kinds: { ...options.kinds, [k]: !options.kinds[k] } })}>
              <span className="dot-k" style={{ background: COLOR[k] }} />{KIND_NAME[k]}
            </button>
          ))}
          <button type="button" className={`chip${options.structure ? ' on' : ''}`} onClick={() => set({ structure: !options.structure })}>
            <span className="dot-k" style={{ background: COLOR.ambito }} />Ámbitos y caminos
          </button>
        </div>
        {focusTitle && (
          <div className="chips">
            <span className="muted small">Local: «{focusTitle}»</span>
            {[1, 2, 3].map((d) => <button type="button" key={d} className={`chip${options.depth === d ? ' on' : ''}`} onClick={() => set({ depth: d })}>{d} {d === 1 ? 'salto' : 'saltos'}</button>)}
            <button type="button" className="link" onClick={() => set({ focus: null })}>Ver todo</button>
          </div>
        )}
        <span className="muted small">{graph.nodes.length} nodos · {graph.links.length} enlaces</span>
      </header>
      <div className="graph-wrap" ref={wrap}>
        <canvas ref={canvas} aria-label="Grafo de notas" />
        {!graph.nodes.length && <p className="graph-empty muted">No hay notas con estos filtros.</p>}
      </div>
    </section>
  );
}
