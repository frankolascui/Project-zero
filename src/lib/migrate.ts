// Una sola vez (2026-12-12): toda meta pasa a ser un camino de pasos.
// Las progresiones pasan a pasos en orden; las acciones pasan al campo «qué practicar» de su paso.
// No se borra nada: actions, picks, logs y measures siguen en el plan, sin usarse.
import type { Plan, Step } from '../types';
import { uid } from './ids';

export function migrateToPaths(p: Plan): { plan: Plan; changed: boolean } {
  if (p.pathsMigrated) return { plan: p, changed: false };
  const old = p.goals.filter((g) => !g.path);
  if (!old.length) return { plan: { ...p, pathsMigrated: 1 }, changed: false };

  let steps: Step[] = p.steps.slice();
  for (const g of old) {
    let mine = steps.filter((s) => s.goalId === g.id).sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || a.order - b.order);
    if (!mine.length) {
      const only: Step = { id: uid(), goalId: g.id, title: g.title, due: '', done: g.status === 'cumplida', order: 0 };
      steps = [...steps, only];
      mine = [only];
    }
    const current = mine.find((s) => !s.done) ?? mine[mine.length - 1];
    const drills = new Map<string, string[]>();
    for (const a of p.actions.filter((x) => x.goalId === g.id && x.active)) {
      const target = mine.some((s) => s.id === a.stepId) ? a.stepId! : current.id;
      drills.set(target, [...(drills.get(target) ?? []), a.title]);
    }
    const order = new Map(mine.map((s, i) => [s.id, i]));
    steps = steps.map((s) => {
      if (s.goalId !== g.id) return s;
      const extra = drills.get(s.id) ?? [];
      const drill = [s.drill, ...extra].filter(Boolean).join(' · ');
      return { ...s, order: order.get(s.id) ?? s.order, due: '', drill: drill || undefined };
    });
  }
  return {
    plan: { ...p, steps, goals: p.goals.map((g) => (g.path ? g : { ...g, path: true })), pathsMigrated: 1 },
    changed: true,
  };
}
