import { describe, expect, it } from 'vitest';
import { clampXp, isPlanned, practiceFor, practiceId, timesPracticed, upsertPractice } from './practice';
import { EMPTY_PLAN } from './plan';
import type { Plan } from '../types';

const plan: Plan = { ...EMPTY_PLAN,
  goals: [{ id: 'g', title: 'Backflip', areaId: null, why: '', deadline: '', status: 'activa', createdAt: 1, path: true }],
  steps: [{ id: 's', goalId: 'g', title: 'Tuck jump', due: '', done: false, order: 0, drill: '3x8' }, { id: 't', goalId: 'g', title: 'Rollo', due: '', done: false, order: 1, xp: 30 }] };

describe('prácticas', () => {
  it('crea la práctica con el XP del paso o 15', () => {
    expect(practiceFor(plan, 's', '2026-12-12')).toEqual({ id: 's:2026-12-12', day: '2026-12-12', goalId: 'g', stepId: 's', pathTitle: 'Backflip', title: 'Tuck jump', drill: '3x8', xp: 15, doneAt: null });
    expect(practiceFor(plan, 't', '2026-12-12')!.xp).toBe(30);
    expect(practiceFor(plan, 'nada', '2026-12-12')).toBeNull();
  });
  it('no duplica y conserva lo hecho', () => {
    const p = practiceFor(plan, 's', '2026-12-12')!;
    let list = upsertPractice([], { ...p, doneAt: 5 });
    list = upsertPractice(list, p);
    expect(list).toHaveLength(1);
    expect(list[0].doneAt).toBe(5);
    expect(isPlanned(list, 's', '2026-12-12')).toBe(true);
    expect(timesPracticed(list, 's')).toBe(1);
    expect(practiceId('s', '2026-12-12')).toBe('s:2026-12-12');
  });
  it('el XP queda entre 10 y 50', () => {
    expect(clampXp(5)).toBe(10);
    expect(clampXp(80)).toBe(50);
    expect(clampXp('x')).toBe(15);
    expect(clampXp(22.4)).toBe(22);
  });
});
