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
