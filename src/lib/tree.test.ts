import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import { EMPTY_PLAN } from './plan';
import { activePaths, areaHue, layoutTree, PATH_W } from './tree';
import type { Goal, Plan, Practice, Step } from '../types';

const goal = (id: string, areaId: string | null, extra: Partial<Goal> = {}): Goal => ({ id, title: id, areaId, why: '', deadline: '', status: 'activa', createdAt: 1, path: true, ...extra });
const steps = (goalId: string, n: number, done = 0): Step[] => Array.from({ length: n }, (_, i) => ({ id: `${goalId}${i}`, goalId, title: `p${i}`, due: '', done: i < done, order: i }));
const plan = (goals: Goal[], st: Step[]): Plan => ({ ...EMPTY_PLAN, goals, steps: st });
const pr = (goalId: string, day: string): Practice => ({ id: goalId + day, day, goalId, stepId: goalId + '0', pathTitle: '', title: '', drill: '', xp: 15, doneAt: null });

describe('árbol grande', () => {
  it('una zona por ámbito y un nodo por paso', () => {
    const p = plan([goal('a', 'salud'), goal('b', 'salud'), goal('c', 'fisica')], [...steps('a', 4, 1), ...steps('b', 3), ...steps('c', 5)]);
    const l = layoutTree(DEFAULT_AREAS, p);
    expect(l.zones).toHaveLength(7);
    const salud = l.zones.find((z) => z.key === 'salud')!;
    expect(salud.paths).toHaveLength(2);
    expect(salud.w).toBeGreaterThanOrEqual(2 * PATH_W);
    expect(salud.paths[0].nodes.map((n) => n.state)).toEqual(['hecho', 'actual', 'bloqueado', 'bloqueado']);
    expect(salud.paths[0].nodes[3].final).toBe(true);
    expect(salud.paths[0].current?.index).toBe(1);
  });
  it('las zonas no se solapan y los caminos sin ámbito van aparte', () => {
    const l = layoutTree(DEFAULT_AREAS, plan([goal('a', null)], steps('a', 3)));
    const last = l.zones[l.zones.length - 1];
    expect(last.area).toBeNull();
    for (let i = 1; i < l.zones.length; i++) expect(l.zones[i].x).toBeGreaterThanOrEqual(l.zones[i - 1].x + l.zones[i - 1].w);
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
