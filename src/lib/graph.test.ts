import { describe, expect, it } from 'vitest';
import { allTags, buildGraph, DEFAULT_GRAPH } from './graph';
import { newNote } from './notes';
import { noteHref } from './links';
import { EMPTY_PLAN } from './plan';
import type { Area } from '../types';

const areas: Area[] = [{ id: 'salud', name: 'Salud', parentId: null, order: 0 }, { id: 'sueno', name: 'Sueño', parentId: 'salud', order: 0 }];
const a = newNote('nota', 1, { id: 'a', title: 'A', tags: ['creencia'], areaIds: ['sueno'], html: `<a href="${noteHref('b')}">B</a>` });
const b = newNote('nota', 2, { id: 'b', title: 'B', tags: ['Creencia', 'x'], html: `<a href="${noteHref('a')}">A</a> <a href="${noteHref('c')}">C</a>` });
const c = newNote('idea', 3, { id: 'c', title: 'C', html: `<a href="${noteHref('d')}">D</a>` });
const d = newNote('diario', 4, { id: 'd', title: 'D', day: '2026-12-12' });
const notes = [a, b, c, d];

describe('grafo', () => {
  it('nodos = notas, aristas = enlaces sin repetir', () => {
    const g = buildGraph(notes, areas, EMPTY_PLAN, DEFAULT_GRAPH);
    expect(g.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(g.links).toHaveLength(3);
    expect(g.nodes.find((n) => n.id === 'b')!.degree).toBe(2);
  });
  it('filtrar por etiqueta deja solo su grafo', () => {
    const g = buildGraph(notes, areas, EMPTY_PLAN, { ...DEFAULT_GRAPH, tag: 'creencia' });
    expect(g.nodes.map((n) => n.id)).toEqual(['a', 'b']);
    expect(g.links).toHaveLength(1);
  });
  it('por tipo', () => {
    const g = buildGraph(notes, areas, EMPTY_PLAN, { ...DEFAULT_GRAPH, kinds: { nota: true, idea: false, diario: true } });
    expect(g.nodes.map((n) => n.id)).toEqual(['a', 'b', 'd']);
    expect(g.links).toHaveLength(1);
  });
  it('estructura: ámbitos con sus padres y caminos', () => {
    const plan = { ...EMPTY_PLAN, goals: [{ id: 'g', title: 'Dormir bien', areaId: 'sueno', why: '', deadline: '', status: 'activa' as const, createdAt: 1, path: true }] };
    const g = buildGraph(notes, areas, plan, { ...DEFAULT_GRAPH, structure: true });
    expect(g.nodes.filter((n) => n.kind === 'ambito').map((n) => n.label)).toEqual(['Salud', 'Sueño']);
    expect(g.nodes.some((n) => n.id === 'c:g')).toBe(true);
    expect(g.links.some((l) => l.source === 'a' && l.target === 'a:sueno')).toBe(true);
  });
  it('grafo local a 1 y 2 saltos', () => {
    expect(buildGraph(notes, areas, EMPTY_PLAN, { ...DEFAULT_GRAPH, focus: 'a', depth: 1 }).nodes.map((n) => n.id)).toEqual(['a', 'b']);
    expect(buildGraph(notes, areas, EMPTY_PLAN, { ...DEFAULT_GRAPH, focus: 'a', depth: 2 }).nodes.map((n) => n.id)).toEqual(['a', 'b', 'c']);
  });
  it('etiquetas por uso', () => {
    expect(allTags(notes)).toEqual([{ tag: 'creencia', count: 2 }, { tag: 'x', count: 1 }]);
  });
});
