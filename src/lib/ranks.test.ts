import { describe, expect, it } from 'vitest';
import { overall, rankView, RANKS } from './ranks';
import { applySystem } from './system';
import { completeStep, pathSteps } from './paths';
import { DEFAULT_AREAS as areas } from './areas';
import { EMPTY_PLAN } from './plan';

const st = (title: string, rango: number) => ({ title, rango });
const base = () => applySystem(EMPTY_PLAN, JSON.stringify({
  fecha: 'x', rangos: [{ area: 'salud', rango: 4 }, { area: 'mente', rango: 7 }, { area: 'fisica', rango: 2 }],
  paths: [{ skill: 'S', area: 'salud', steps: [st('a', 5), st('b', 5), st('c', 5), st('d', 7)] }],
}), areas, 10).plan;

describe('rangos', () => {
  it('división y avance hacia el siguiente, saltando rangos sin pasos', () => {
    let p = base();
    const ids = pathSteps(p, p.goals[0].id).map((s) => s.id);
    const see = () => { const v = rankView(p, areas, 'salud')!; return [v.name, v.division, v.next, v.done, v.total]; };
    expect(see()).toEqual(['Oro', 'III', 5, 0, 3]);
    p = completeStep(p, ids[0], 20); expect(see()).toEqual(['Oro', 'II', 5, 1, 3]);
    p = completeStep(p, ids[1], 20); expect(see()).toEqual(['Oro', 'I', 5, 2, 3]);
    p = completeStep(p, ids[2], 20); expect(see()).toEqual(['Platino', 'III', 7, 0, 1]);
    p = completeStep(p, ids[3], 20); expect(see()).toEqual(['Diamante', '', null, 0, 0]);
  });
  it('si el mentor vuelve a medir más bajo, los pasos de antes no llenan la barra', () => {
    let p = base();
    const ids = pathSteps(p, p.goals[0].id).map((s) => s.id);
    for (const id of ids.slice(0, 3)) p = completeStep(p, id, 20);
    p = applySystem(p, JSON.stringify({ fecha: 'y', rangos: [{ area: 'salud', rango: 4, fecha: 'y' }] }), areas, 30).plan;
    expect(rankView(p, areas, 'salud')).toMatchObject({ name: 'Oro', division: 'III', next: 7, done: 0, total: 1 });
    p = completeStep(p, ids[3], 40);
    expect(rankView(p, areas, 'salud')).toMatchObject({ name: 'Diamante' });
  });
  it('sin medir, en la meta y sin caminos', () => {
    const p = base();
    expect(rankView(p, areas, 'hobbies')).toBeNull();
    expect(rankView(p, areas, 'mente')).toMatchObject({ name: 'Diamante', pct: 1, next: null });
    expect(rankView(p, areas, 'fisica')).toMatchObject({ name: 'Bronce', division: '', next: null });
    expect(overall(EMPTY_PLAN, areas)).toBeNull();
    expect(overall(p, areas)).toMatchObject({ rank: 4, measured: 3, at7: 1, lowest: { rank: 2, area: { id: 'fisica' } } });
    expect(RANKS).toHaveLength(10);
  });
});
