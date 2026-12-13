import { describe, expect, it } from 'vitest';
import { EMPTY_PLAN } from './plan';
import { completeStep, createPath, parseLines, parsePath, pathProgress, pathState, undoStep } from './paths';

const draft = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Paso ${i + 1}`, detail: '', check: '', drill: i === 0 ? '3x10 saltos' : '' }));
const make = () => createPath(EMPTY_PLAN, { title: 'Backflip', areaId: 'fisica', why: '', deadline: '2027-03-01', steps: draft(3) }, 1);

describe('caminos', () => {
  it('lee JSON de la IA con texto y ``` alrededor', () => {
    const d = parsePath('Aquí tienes:\n```json\n{"skill":"Backflip","steps":[{"title":"Salto"},{"title":"Tuck jump","check":"5 seguidos"},{"title":"Backflip"}]}\n```');
    expect(d.steps.map((s) => s.title)).toEqual(['Salto', 'Tuck jump', 'Backflip']);
    expect(d.steps[1].check).toBe('5 seguidos');
  });

  it('rechaza respuestas sin pasos suficientes', () => {
    expect(() => parsePath('nada')).toThrow();
    expect(() => parsePath('{"steps":[{"title":"a"}]}')).toThrow(/al menos/);
  });

  it('crea pasos a mano, uno por línea', () => {
    expect(parseLines('1. Salto\n- Tuck jump: rodillas al pecho\n\nBackflip').map((s) => s.title)).toEqual(['Salto', 'Tuck jump', 'Backflip']);
  });

  it('solo desbloquea el siguiente al superar el actual', () => {
    const { plan, goal } = make();
    expect(pathState(plan, goal.id).map((x) => x.state)).toEqual(['actual', 'bloqueado', 'bloqueado']);
    const [a, b, c] = pathState(plan, goal.id).map((x) => x.step.id);
    expect(completeStep(plan, b, 2)).toBe(plan); // bloqueado: no cambia
    let p = completeStep(plan, a, 2);
    expect(pathState(p, goal.id).map((x) => x.state)).toEqual(['hecho', 'actual', 'bloqueado']);
    p = completeStep(completeStep(p, b, 3), c, 4);
    expect(pathProgress(p, goal.id)).toMatchObject({ done: 3, total: 3, current: null });
    expect(p.goals[0].status).toBe('cumplida');
    p = undoStep(p, b);
    expect(pathState(p, goal.id).map((x) => x.state)).toEqual(['hecho', 'actual', 'bloqueado']);
    expect(p.goals[0].status).toBe('activa');
  });

});

describe('XP de los pasos', () => {
  it('lee el xp de la IA y lo deja entre 10 y 50', async () => {
    const { parsePath } = await import('./paths');
    const d = parsePath('{"skill":"x","steps":[{"title":"a","xp":5},{"title":"b","xp":25},{"title":"c"}]}');
    expect(d.steps.map((s) => s.xp)).toEqual([10, 25, undefined]);
  });
  it('xpPrompt solo lleva habilidad y pasos; parseXp exige uno por paso', async () => {
    const { xpPrompt, parseXp } = await import('./paths');
    const t = xpPrompt('Backflip', [{ title: 'Salto', drill: '3x10' }, { title: 'Tuck' }]);
    expect(t).toContain('1. Salto (práctica: 3x10)');
    expect(t).toContain('2. Tuck');
    expect(parseXp('```json\n{"xp":[12,40]}\n```', 2)).toEqual([12, 40]);
    expect(() => parseXp('{"xp":[12]}', 2)).toThrow();
  });
  it('setPathXp pone el xp en orden y createPath lo guarda', async () => {
    const { createPath, setPathXp, pathSteps } = await import('./paths');
    const { EMPTY_PLAN } = await import('./plan');
    const { plan, goal } = createPath(EMPTY_PLAN, { title: 'B', areaId: null, why: '', deadline: '', steps: [{ title: 'a', detail: '', check: '', drill: '', xp: 30 }, { title: 'b', detail: '', check: '', drill: '' }] }, 1);
    expect(pathSteps(plan, goal.id).map((s) => s.xp)).toEqual([30, undefined]);
    expect(pathSteps(setPathXp(plan, goal.id, [11, 22]), goal.id).map((s) => s.xp)).toEqual([11, 22]);
  });
});

describe('editar caminos', () => {
  const setup = async () => {
    const m = await import('./paths');
    const { plan, goal } = m.createPath(EMPTY_PLAN, { title: 'B', areaId: null, why: '', deadline: '', steps: ['a', 'b', 'c'].map((t) => ({ title: t, detail: '', check: '', drill: '', xp: t === 'b' ? 30 : undefined })) }, 1);
    return { m, plan, goal };
  };
  it('añade, mueve, reescribe y quita conservando ids y XP', async () => {
    const { m, plan, goal } = await setup();
    const [a, b] = m.pathSteps(plan, goal.id);
    let p = m.addPathStep(plan, goal.id, 'a2', a.id);
    expect(m.pathSteps(p, goal.id).map((s) => s.title)).toEqual(['a', 'a2', 'b', 'c']);
    p = m.movePathStep(p, b.id, -1);
    expect(m.pathSteps(p, goal.id).map((s) => s.title)).toEqual(['a', 'b', 'a2', 'c']);
    p = m.editPathStep(p, b.id, { title: 'B!', drill: '3x' });
    const b2 = m.pathSteps(p, goal.id)[1];
    expect(b2).toMatchObject({ id: b.id, title: 'B!', drill: '3x', xp: 30 });
    p = m.removePathStep(p, a.id);
    expect(m.pathSteps(p, goal.id).map((s) => [s.title, s.order])).toEqual([['B!', 0], ['a2', 1], ['c', 2]]);
    expect(m.movePathStep(p, b.id, -1)).toBe(p); // ya es el primero
  });
  it('quitar el único paso pendiente cierra el camino; añadir uno lo reabre', async () => {
    const { m, plan, goal } = await setup();
    const [a, b, c] = m.pathSteps(plan, goal.id);
    let p = m.completeStep(m.completeStep(plan, a.id, 2), b.id, 3);
    p = m.removePathStep(p, c.id);
    expect(p.goals[0].status).toBe('cumplida');
    p = m.addPathStep(p, goal.id, 'd');
    expect(p.goals[0].status).toBe('activa');
    expect(m.updatePath(p, goal.id, { title: 'Nuevo', why: 'porque' }).goals[0]).toMatchObject({ title: 'Nuevo', why: 'porque' });
  });
});

describe('ramas del skill tree', () => {
  it('cuelga cada camino de su ámbito raíz, en orden de prioridad, y deja aparte los que no tienen ámbito', async () => {
    const { treeBranches } = await import('./paths');
    const areas = [
      { id: 'salud', name: 'Salud', parentId: null, order: 0 },
      { id: 'fisica', name: 'Física', parentId: null, order: 1 },
      { id: 'acro', name: 'Acrobacias', parentId: 'fisica', order: 0 },
    ];
    const g = (id: string, areaId: string | null, createdAt: number) => ({ id, areaId, createdAt, title: id, path: true } as unknown as import('../types').Goal);
    const b = treeBranches(areas, [g('backflip', 'acro', 2), g('sueno', 'salud', 1), g('suelta', null, 3), g('pino', 'fisica', 1)]);
    expect(b.map((x) => [x.area?.id ?? null, x.items.map((i) => i.id)])).toEqual([
      ['salud', ['sueno']], ['fisica', ['pino', 'backflip']], [null, ['suelta']],
    ]);
  });
});

describe('notas del paso', () => {
  it('liga y quita notas sin duplicar', async () => {
    const { addStepNote, removeStepNote, createPath } = await import('./paths');
    const { plan } = createPath(EMPTY_PLAN, { title: 'Backflip', areaId: null, why: '', deadline: '', steps: [{ title: 'Salto' }] } as never, 1);
    const st = plan.steps[0].id;
    let p = addStepNote(plan, st, 'n1');
    p = addStepNote(p, st, 'n1');
    expect(p.steps[0].notes).toEqual(['n1']);
    expect(removeStepNote(p, st, 'n1').steps[0].notes).toEqual([]);
  });
});

describe('importar caminos', () => {
  it('crea varios, marca los superados, mapea el ámbito y salta duplicados', async () => {
    const { importPaths, pathProgress } = await import('./paths');
    const areas = [{ id: 'fisica', name: 'Capacidad física', parentId: null, order: 0 }];
    const json = JSON.stringify({ paths: [
      { skill: 'HSPU', area: 'fisica', steps: [{ title: 'a', done: true }, { title: 'b', done: true }, { title: 'c' }] },
      { skill: 'Dragon', area: 'Capacidad física', steps: [{ title: 'a' }, { title: 'b' }, { title: 'c' }] },
      { skill: 'Corto', steps: [{ title: 'a' }] },
    ] });
    const r = importPaths(EMPTY_PLAN, json, areas, 1);
    expect(r.added).toEqual(['HSPU', 'Dragon']);
    expect(r.skipped).toEqual(['Corto']);
    const h = r.plan.goals.find((g) => g.title === 'HSPU')!;
    expect(h.areaId).toBe('fisica');
    expect(pathProgress(r.plan, h.id).done).toBe(2);
    expect(r.plan.goals.find((g) => g.title === 'Dragon')!.areaId).toBe('fisica');
    expect(importPaths(r.plan, json, areas, 2).skipped).toContain('HSPU');
  });
});
