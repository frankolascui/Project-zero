import { describe, expect, it } from 'vitest';
import { migrateToPaths } from './migrate';
import { EMPTY_PLAN } from './plan';
import type { Plan } from '../types';

const base = (patch: Partial<Plan>): Plan => ({ ...EMPTY_PLAN, ...patch });

describe('migrateToPaths', () => {
  it('no hace nada si ya se migró', () => {
    const p = base({ pathsMigrated: 1, goals: [{ id: 'g', title: 'X', areaId: null, why: '', deadline: '2027-01-01', status: 'activa', createdAt: 1 }] });
    expect(migrateToPaths(p)).toEqual({ plan: p, changed: false });
  });
  it('sin metas antiguas solo marca la migración', () => {
    const r = migrateToPaths(base({}));
    expect(r.changed).toBe(false);
    expect(r.plan.pathsMigrated).toBe(1);
  });
  it('convierte progresiones en pasos y acciones en práctica, sin borrar nada', () => {
    const p = base({
      goals: [{ id: 'g', title: 'Leer 20 libros', areaId: null, why: 'saber', deadline: '2027-12-31', status: 'activa', createdAt: 1, metric: { unit: 'libros', start: 0, target: 20 } }],
      steps: [
        { id: 's2', goalId: 'g', title: 'Q2: 10 libros', due: '2027-06-30', done: false, order: 0 },
        { id: 's1', goalId: 'g', title: 'Q1: 5 libros', due: '2027-03-31', done: true, order: 1 },
      ],
      actions: [
        { id: 'a1', goalId: 'g', stepId: null, title: 'Leer 30 min', repeat: 'semanal', weekdays: [0, 2], active: true, createdAt: 1 },
        { id: 'a2', goalId: 'g', stepId: 's1', title: 'Elegir libro', repeat: 'una', date: '2027-01-01', active: true, createdAt: 1 },
        { id: 'a3', goalId: 'g', stepId: null, title: 'Vieja', repeat: 'una', date: '2027-01-01', active: false, createdAt: 1 },
      ],
      picks: [{ actionId: 'a1', day: '2026-12-01' }],
      measures: [{ id: 'm', goalId: 'g', day: '2026-12-01', value: 3, note: '' }],
    });
    const { plan, changed } = migrateToPaths(p);
    expect(changed).toBe(true);
    expect(plan.goals[0].path).toBe(true);
    const steps = plan.steps.slice().sort((a, b) => a.order - b.order);
    expect(steps.map((s) => s.title)).toEqual(['Q1: 5 libros', 'Q2: 10 libros']);
    expect(steps.every((s) => s.due === '')).toBe(true);
    expect(steps[0].drill).toBe('Elegir libro');
    expect(steps[1].drill).toBe('Leer 30 min'); // al paso actual (el primero sin hacer)
    expect(plan.actions).toHaveLength(3);
    expect(plan.picks).toHaveLength(1);
    expect(plan.measures).toHaveLength(1);
    expect(plan.goals[0].metric).toBeDefined();
  });
  it('una meta sin progresiones recibe un paso con su título', () => {
    const p = base({ goals: [{ id: 'g', title: 'Correr 10 km', areaId: null, why: '', deadline: '2027-01-01', status: 'activa', createdAt: 1 }],
      actions: [{ id: 'a', goalId: 'g', stepId: null, title: 'Rodaje 5 km', repeat: 'semanal', weekdays: [1], active: true, createdAt: 1 }] });
    const { plan } = migrateToPaths(p);
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]).toMatchObject({ goalId: 'g', title: 'Correr 10 km', drill: 'Rodaje 5 km' });
  });
  it('los caminos ya existentes no cambian', () => {
    const p = base({ goals: [{ id: 'c', title: 'Backflip', areaId: null, why: '', deadline: '', status: 'activa', createdAt: 1, path: true }],
      steps: [{ id: 'x', goalId: 'c', title: 'Salto', due: '', done: false, order: 0, drill: 'd' }] });
    expect(migrateToPaths(p).plan.steps).toEqual(p.steps);
  });
});
