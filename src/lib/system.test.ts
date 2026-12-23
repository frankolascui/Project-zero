import { describe, expect, it } from 'vitest';
import { applySystem, isSystem, rankOf, systemHash, systemState } from './system';
import { completeStep, createPath, pathSteps, setPathPaused, undoStep } from './paths';
import { DEFAULT_AREAS as areas } from './areas';
import { EMPTY_PLAN } from './plan';

const step = (title: string, rango?: number) => ({ title, detail: 'd', check: 'c', drill: 'p', xp: 15, rango });
const file = (over: object = {}) => JSON.stringify({
  fecha: '2026-12-23',
  rangos: [{ area: 'salud', rango: 4, siete: 'Duermo 8 h 6 de 7 noches', porque: 'hechos', falta: 'constancia' }, { area: 'mente', rango: 7, siete: 'x' }],
  paths: [
    { skill: 'Sueño', area: 'salud', why: 'w', steps: [step('A', 5), step('B', 6), step('C', 7)] },
    { skill: 'Comida', area: 'salud', why: 'w', activo: false, steps: [step('D'), step('E', 5), step('F', 7)] },
  ], ...over,
});
const finish = (plan: ReturnType<typeof applySystem>['plan'], title: string, n: number, at: number) => {
  const g = plan.goals.find((x) => x.title === title)!;
  return pathSteps(plan, g.id).slice(0, n).reduce((p, s) => completeStep(p, s.id, at), plan);
};

describe('sistema Straight Seven', () => {
  it('pone rangos, añade caminos (activos o en pausa) y no avisa si todo llega al 7', () => {
    const r = applySystem(EMPTY_PLAN, file(), areas, 100);
    expect(r.warnings).toEqual([]);
    expect(r.added).toEqual(['Sueño', 'Comida']);
    expect(r.plan.goals.map((g) => g.status)).toEqual(['activa', 'pausada']);
    expect(rankOf(r.plan, areas, 'salud')).toMatchObject({ rank: 4, byPaths: false });
    expect(rankOf(r.plan, areas, 'fisica')).toBeNull();
    expect(r.plan.systemSeen).toBe(systemHash(file()));
  });

  it('el rango sube con los pasos de TODOS los caminos del ámbito y completarlos da el 7', () => {
    let p = applySystem(EMPTY_PLAN, file(), areas, 100).plan;
    p = finish(p, 'Sueño', 1, 200);
    expect(rankOf(p, areas, 'salud')!.rank).toBe(4); // falta el 5 de Comida
    p = finish(p, 'Comida', 2, 300);
    expect(rankOf(p, areas, 'salud')).toMatchObject({ rank: 5, byPaths: true });
    p = finish(p, 'Sueño', 3, 400);
    expect(rankOf(p, areas, 'salud')!.rank).toBe(6);
    p = finish(p, 'Comida', 3, 500);
    expect(rankOf(p, areas, 'salud')!.rank).toBe(7);
    p = undoStep(p, pathSteps(p, p.goals[1].id)[2].id);
    expect(rankOf(p, areas, 'salud')!.rank).toBe(6);
  });

  it('volver a aplicar el archivo no duplica ni quita lo ganado; una medición nueva manda', () => {
    let p = applySystem(EMPTY_PLAN, file(), areas, 100).plan;
    p = finish(finish(p, 'Sueño', 3, 200), 'Comida', 3, 200);
    const again = applySystem(p, file(), areas, 900);
    expect(again.added).toEqual([]);
    expect(again.plan.goals).toHaveLength(2);
    expect(rankOf(again.plan, areas, 'salud')!.rank).toBe(7);
    const lower = applySystem(p, file({ rangos: [{ area: 'salud', rango: 5, fecha: '2027-03-01' }] }), areas, 900).plan;
    expect(rankOf(lower, areas, 'salud')).toMatchObject({ rank: 5, byPaths: false });
    expect(lower.ranks!.salud).toMatchObject({ start: 4, seven: 'Duermo 8 h 6 de 7 noches' });
    expect(lower.ranks!.mente.rank).toBe(7);
  });

  it('un camino que ya tenías conserva sus pasos y solo recibe el rango', () => {
    const { plan } = createPath(EMPTY_PLAN, { title: 'Sueño', areaId: 'salud', why: 'mío', deadline: '', steps: ['A', 'B', 'C'].map((title) => ({ title, detail: '', check: '', drill: 'mi práctica' })) }, 1);
    const r = applySystem(plan, file(), areas, 100);
    expect(r.added).toEqual(['Comida']);
    expect(r.warnings).toEqual([]);
    expect(pathSteps(r.plan, plan.goals[0].id).map((s) => [s.id, s.drill, s.rank])).toEqual(plan.steps.map((s, i) => [s.id, 'mi práctica', 5 + i]));
  });

  it('un camino borrado no vuelve y uno renombrado no se duplica al cambiar el archivo', () => {
    let p = applySystem(EMPTY_PLAN, file(), areas, 100).plan;
    const [a, b] = p.goals;
    p = { ...p, goals: [{ ...b, title: 'Comer bien' }], steps: p.steps.filter((s) => s.goalId !== a.id) };
    const r = applySystem(p, file({ nota: 'otra versión' }), areas, 900);
    expect(r.added).toEqual([]);
    expect(r.plan.goals.map((g) => g.title)).toEqual(['Comer bien']);
  });

  it('en un camino que ya entró: activa si cambia el archivo, respeta tu pausa y añade los pasos nuevos', () => {
    let p = applySystem(EMPTY_PLAN, file(), areas, 100).plan;
    p = setPathPaused(finish(p, 'Sueño', 3, 200), p.goals[0].id, true);
    const paths = [
      { skill: 'Sueño', area: 'salud', steps: [step('A', 5), step('Nuevo', 7), step('B', 6), step('C', 7)] },
      { skill: 'Comida', area: 'salud', activo: true, steps: [step('D'), step('E', 5), step('F', 7)] },
    ];
    const r = applySystem(p, file({ paths, fecha: '2027-01-01' }), areas, 900);
    expect(r.plan.goals.map((g) => g.status)).toEqual(['activa', 'activa']); // Sueño estaba cumplido y gana un paso
    expect(pathSteps(r.plan, p.goals[0].id).map((s) => [s.title, s.done, s.rank])).toEqual([['A', true, 5], ['B', true, 6], ['C', true, 7], ['Nuevo', false, 7]]);
    // Tu pausa se respeta si el archivo no cambia «activo»
    const mine = setPathPaused(r.plan, r.plan.goals[1].id, true);
    expect(applySystem(mine, file({ paths, x: 1 }), areas, 950).plan.goals[1].status).toBe('pausada');
  });

  it('una fecha general nueva no borra lo ganado; un camino tuyo sin ámbito lo recibe', () => {
    let p = applySystem(EMPTY_PLAN, file(), areas, 100).plan;
    p = finish(finish(p, 'Sueño', 2, 200), 'Comida', 2, 200);
    expect(rankOf(applySystem(p, file({ fecha: '2027-02-02' }), areas, 900).plan, areas, 'salud')!.rank).toBe(6);
    const own = createPath(EMPTY_PLAN, { title: 'Sueño', areaId: null, why: '', deadline: '', steps: ['A', 'B', 'C'].map((title) => ({ title, detail: '', check: '', drill: '' })) }, 1).plan;
    expect(applySystem(own, file(), areas, 100).plan.goals[0].areaId).toBe('salud');
  });

  it('avisa de lo que está mal sin tumbar lo demás', () => {
    const r = applySystem(EMPTY_PLAN, file({ rangos: [{ area: 'salud', rango: 3 }, { area: 'dinero', rango: 2 }, { area: 'fisica', rango: 4.5 }], paths: [{ skill: 'Corto', area: 'salud', steps: [step('x', 7)] }, { skill: 'Baja', area: 'salud', steps: [step('a', 6), step('b', 5), step('c', 5)] }] }), areas, 1);
    expect(r.ranked).toEqual(['Salud y biología']);
    expect(r.warnings.join('\n')).toMatch(/dinero[\s\S]*Capacidad física[\s\S]*Corto[\s\S]*ningún paso llega al 7[\s\S]*baja a mitad/);
    expect(() => applySystem(EMPTY_PLAN, '{', areas, 1)).toThrow('JSON');
    expect([isSystem(file()), isSystem('{"paths":[]}'), isSystem('null'), isSystem('x')]).toEqual([true, false, false, false]);
  });

  it('el estado para el mentor lleva rangos, pasos y prácticas; pausar y activar funciona', () => {
    let p = applySystem(EMPTY_PLAN, file(), areas, 100).plan;
    p = setPathPaused(p, p.goals[1].id, false);
    expect(p.goals[1].status).toBe('activa');
    const g = p.goals[0];
    const pr = (day: string, doneAt: number | null) => ({ id: day, day, goalId: g.id, stepId: 's', pathTitle: '', title: '', drill: '', xp: 15, doneAt });
    const s = JSON.parse(systemState(p, areas, [pr('2026-12-23', 1), pr('2026-12-22', null), pr('2026-11-01', 1)], '2026-12-23'));
    expect(s.rangos).toHaveLength(7);
    expect(s.rangos[0]).toMatchObject({ area: 'salud', rango: 4, inicio: 4 });
    expect(s.caminos[0]).toMatchObject({ skill: 'Sueño', practicas28dias: 1 });
    expect(s.caminos[0].pasos[2]).toEqual({ title: 'C', hecho: false, rango: 7 });
  });
});
