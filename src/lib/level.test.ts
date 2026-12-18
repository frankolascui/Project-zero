import { describe, expect, it } from 'vitest';
import { EMPTY_PLAN } from './plan';
import { levelOf, pathsXp } from './level';
import type { Plan } from '../types';

describe('nivel de caminos', () => {
  it('sube con el XP y arranca en 1', () => {
    expect(levelOf(0)).toMatchObject({ level: 1, into: 0, need: 60 });
    expect(levelOf(59).level).toBe(1);
    expect(levelOf(60)).toMatchObject({ level: 2, into: 0, need: 180 });
    expect(levelOf(240).level).toBe(3);
    expect(levelOf(300).pct).toBeCloseTo(60 / 300);
  });
  it('suma solo pasos superados de caminos', () => {
    const plan: Plan = { ...EMPTY_PLAN,
      goals: [{ id: 'g', title: 'g', areaId: null, why: '', deadline: '', status: 'activa', createdAt: 1, path: true }, { id: 'm', title: 'm', areaId: null, why: '', deadline: '', status: 'activa', createdAt: 1 }],
      steps: [{ id: 'a', goalId: 'g', title: 'a', due: '', done: true, order: 0 }, { id: 'b', goalId: 'g', title: 'b', due: '', done: true, order: 1, xp: 30 }, { id: 'c', goalId: 'g', title: 'c', due: '', done: false, order: 2 }, { id: 'd', goalId: 'm', title: 'd', due: '2026-01-01', done: true, order: 0 }] };
    expect(pathsXp(plan)).toBe(45);
  });
});
