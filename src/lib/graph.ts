// Grafo de notas estilo Obsidian: nodos = notas, ideas, días del diario (+ ámbitos y caminos si quieres);
// aristas = enlaces [[ ]] y ámbitos de cada nota. Funciones puras: la pantalla solo dibuja.
import type { Area, Note, NoteKind, Plan } from '../types';
import { linkTargets } from './links';

export type NodeKind = NoteKind | 'ambito' | 'camino';
export interface GNode { id: string; label: string; kind: NodeKind; noteId?: string; degree: number }
export interface GLink { source: string; target: string; kind: 'enlace' | 'ambito' }
export interface Graph { nodes: GNode[]; links: GLink[] }

export interface GraphOptions {
  /** Solo notas con esta etiqueta (sin mayúsculas). Vacío = todas. */
  tag: string;
  kinds: Record<NoteKind, boolean>;
  /** Ámbitos y caminos como nodos que agrupan sus notas. */
  structure: boolean;
  /** Grafo local: solo lo que está a `depth` saltos de esta nota. */
  focus: string | null;
  depth: number;
}

export const DEFAULT_GRAPH: GraphOptions = { tag: '', kinds: { nota: true, idea: true, diario: true }, structure: false, focus: null, depth: 2 };

/** Etiquetas de todas las notas, de la más usada a la menos. */
export function allTags(notes: Note[]): { tag: string; count: number }[] {
  const m = new Map<string, number>();
  for (const n of notes) for (const t of n.tags) { const k = t.toLowerCase(); m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function buildGraph(notes: Note[], areas: Area[], plan: Plan, o: GraphOptions): Graph {
  const tag = o.tag.trim().toLowerCase();
  const shown = notes.filter((n) => o.kinds[n.kind] && (!tag || n.tags.some((t) => t.toLowerCase() === tag)));
  const ids = new Set(shown.map((n) => n.id));
  const nodes: GNode[] = shown.map((n) => ({ id: n.id, noteId: n.id, label: n.title || 'Sin título', kind: n.kind, degree: 0 }));
  const links: GLink[] = [];
  const seen = new Set<string>();
  const add = (a: string, b: string, kind: GLink['kind']) => {
    if (a === b) return;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(k)) return;
    seen.add(k);
    links.push({ source: a, target: b, kind });
  };
  for (const n of shown) for (const t of linkTargets(n.html)) if (ids.has(t)) add(n.id, t, 'enlace');

  if (o.structure) {
    const used = new Set(shown.flatMap((n) => n.areaIds));
    const paths = plan.goals.filter((g) => g.path && g.status !== 'descartada' && g.areaId);
    for (const g of paths) used.add(g.areaId!);
    // un ámbito usado arrastra a sus padres, para que el árbol se vea entero
    const byId = new Map(areas.map((a) => [a.id, a]));
    for (const id of [...used]) { let p = byId.get(id)?.parentId; while (p) { used.add(p); p = byId.get(p)?.parentId ?? null; } }
    for (const a of areas.filter((x) => used.has(x.id))) {
      nodes.push({ id: `a:${a.id}`, label: a.name, kind: 'ambito', degree: 0 });
      if (a.parentId && used.has(a.parentId)) add(`a:${a.id}`, `a:${a.parentId}`, 'ambito');
    }
    for (const g of paths) { nodes.push({ id: `c:${g.id}`, label: g.title, kind: 'camino', degree: 0 }); add(`c:${g.id}`, `a:${g.areaId}`, 'ambito'); }
    for (const n of shown) for (const a of n.areaIds) if (used.has(a)) add(n.id, `a:${a}`, 'ambito');
    // notas escritas en la lección de un paso: cuelgan de su camino
    const pathIds = new Set(paths.map((g) => g.id));
    for (const st of plan.steps) if (pathIds.has(st.goalId)) for (const id of st.notes ?? []) if (ids.has(id)) add(id, `c:${st.goalId}`, 'ambito');
  }

  let graph: Graph = { nodes, links };
  if (o.focus && nodes.some((n) => n.id === o.focus)) graph = neighborhood(graph, o.focus, o.depth);
  const deg = new Map<string, number>();
  for (const l of graph.links) { deg.set(l.source, (deg.get(l.source) ?? 0) + 1); deg.set(l.target, (deg.get(l.target) ?? 0) + 1); }
  return { nodes: graph.nodes.map((n) => ({ ...n, degree: deg.get(n.id) ?? 0 })), links: graph.links };
}

/** Lo que está a `depth` saltos o menos de `id`. */
export function neighborhood(g: Graph, id: string, depth: number): Graph {
  const adj = new Map<string, string[]>();
  for (const l of g.links) {
    adj.set(l.source, [...(adj.get(l.source) ?? []), l.target]);
    adj.set(l.target, [...(adj.get(l.target) ?? []), l.source]);
  }
  const keep = new Set([id]);
  let frontier = [id];
  for (let d = 0; d < depth; d++) {
    const next: string[] = [];
    for (const x of frontier) for (const y of adj.get(x) ?? []) if (!keep.has(y)) { keep.add(y); next.push(y); }
    frontier = next;
  }
  return { nodes: g.nodes.filter((n) => keep.has(n.id)), links: g.links.filter((l) => keep.has(l.source) && keep.has(l.target)) };
}
