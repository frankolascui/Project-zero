import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import { EMPTY_PLAN } from './plan';
import { activePaths, areaHue, layoutTree, mainPaths, makeMain } from './tree';
import type { Goal, Plan, Practice, Step } from '../types';

const goal = (id: string, areaId: string | null, extra: Partial<Goal> = {}): Goal => ({ id, title: id, areaId, why: '', deadline: '', status: 'activa', createdAt: 1, path: true, ...extra });
const steps = (goalId: string, n: number, done = 0): Step[] => Array.from({ length: n }, (_, i) => ({ id: `${goalId}${i}`, goalId, title: `p${i}`, due: '', done: i < done, order: i }));
const plan = (goals: Goal[], st: Step[]): Plan => ({ ...EMPTY_PLAN, goals, steps: st });
const pr = (goalId: string, day: string): Practice => ({ id: goalId + day, day, goalId, stepId: goalId + '0', pathTitle: '', title: '', drill: '', xp: 15, doneAt: null });

describe('árbol grande (radial)', () => {
  it('un sector por ámbito y un nodo por paso', () => {
    const p = plan([goal('a', 'salud'), goal('b', 'salud'), goal('c', 'fisica')], [...steps('a', 4, 1), ...steps('b', 3), ...steps('c', 5)]);
    const l = layoutTree(DEFAULT_AREAS, p);
    expect(l.zones).toHaveLength(7);
    expect(new Set(l.zones.map((z) => z.angle.toFixed(3))).size).toBe(7);
    const salud = l.zones.find((z) => z.key === 'salud')!;
    expect(salud.paths).toHaveLength(2);
    expect(salud.paths[0].nodes.map((n) => n.state)).toEqual(['hecho', 'actual', 'bloqueado', 'bloqueado']);
    expect(salud.paths[0].nodes[3].final).toBe(true);
    expect(salud.paths[0].current?.index).toBe(1);
    const d = salud.paths[0].nodes.map((n) => Math.hypot(n.x, n.y));
    expect(d).toEqual([...d].sort((x, y) => x - y)); // las ramas crecen hacia fuera
  });
  it('los nodos de ramas distintas no se tocan, ni con muchos caminos en un ámbito', () => {
    const goals = Array.from({ length: 5 }, (_, i) => goal(`g${i}`, 'salud')).concat([goal('x', 'mente'), goal('y', 'mente')]);
    const l = layoutTree(DEFAULT_AREAS, plan(goals, goals.flatMap((g) => steps(g.id, 6))));
    const all = l.zones.flatMap((z) => z.paths.flatMap((p) => p.nodes));
    let min = Infinity;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) min = Math.min(min, Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y));
    expect(min).toBeGreaterThan(32);
  });
  it('los caminos sin ámbito van en un sector aparte', () => {
    const l = layoutTree(DEFAULT_AREAS, plan([goal('a', null)], steps('a', 3)));
    expect(l.zones).toHaveLength(8);
    expect(l.zones[7].area).toBeNull();
  });
  it('colores: fijos por ámbito por defecto, subámbitos heredan, sin ámbito = null', () => {
    const areas = [...DEFAULT_AREAS, { id: 'x', name: 'Sub', parentId: 'salud', order: 0 }];
    expect(areaHue(areas, 'x')).toBe(areaHue(areas, 'salud'));
    expect(areaHue(areas, null)).toBeNull();
    expect(new Set(DEFAULT_AREAS.map((a) => areaHue(DEFAULT_AREAS, a.id))).size).toBe(7);
  });
  it('en curso: fijados y practicados hace poco; no los completados ni los antiguos', () => {
    const p = plan([goal('a', 'salud', { pinned: true }), goal('b', 'salud'), goal('c', 'salud'), goal('d', 'salud', { pinned: true })],
      [...steps('a', 3), ...steps('b', 3), ...steps('c', 3), ...steps('d', 2, 2)]);
    const list = activePaths(p, [pr('b', '2026-12-10'), pr('c', '2026-11-01')], '2026-12-17');
    expect(list.map((x) => x.goal.id)).toEqual(['a', 'b']);
  });
});

describe('caminos principales', () => {
  const ids = (g: Goal[]) => g.map((x) => x.id);
  const gs = [goal('a', 'hobbies'), goal('b', 'salud'), goal('c', 'fisica', { pinned: true }), goal('d', 'mente'), goal('e', 'salud', { status: 'pausada' }), goal('f', 'salud', { status: 'cumplida' }), goal('g', 'salud', { status: 'descartada' })];
  const p = plan(gs, gs.flatMap((g) => steps(g.id, 3, g.status === 'cumplida' ? 3 : 1)));
  it('enseña tres: fijados, practicados y luego por prioridad del ámbito', () => {
    const r = mainPaths(DEFAULT_AREAS, p, [pr('a', '2026-12-20')], '2026-12-20');
    expect(ids(r.main)).toEqual(['c', 'a', 'b']);
    expect(ids(r.rest)).toEqual(['d', 'e', 'f']);
  });
  it('hacer principal uno en pausa lo activa y cede el sitio el último', () => {
    const r = mainPaths(DEFAULT_AREAS, p, [], '2026-12-20');
    const next = makeMain(p, 'e', r.main);
    expect(next.goals.find((g) => g.id === 'e')!.status).toBe('activa');
    const ids2 = ids(mainPaths(DEFAULT_AREAS, next, [], '2026-12-20').main);
    expect(ids2).toHaveLength(3);
    expect(ids2).toContain('e');
    expect(ids2).toEqual(expect.arrayContaining(ids(r.main).slice(0, 2)));
  });
});
