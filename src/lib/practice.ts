// Prácticas del día: qué paso de qué camino practicas cada día. La lista vive en una sola fuente
// (tabla sss_today con cuenta, IndexedDB sin cuenta) y Excelsior la lee para su Hoy.
import type { Plan, Practice } from '../types';

/** XP por defecto de una práctica (decisión de Nicolas, 2026-12-12). */
export const DEFAULT_PRACTICE_XP = 15;
export const MIN_XP = 10;
export const MAX_XP = 50;
export const clampXp = (n: unknown) => {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : DEFAULT_PRACTICE_XP;
  return Math.min(MAX_XP, Math.max(MIN_XP, v));
};

/** El id es estable por paso y día: pulsar dos veces no duplica. */
export const practiceId = (stepId: string, day: string) => `${stepId}:${day}`;

/** La práctica de un paso para un día, lista para guardar. Null si el paso no existe. */
export function practiceFor(plan: Plan, stepId: string, day: string): Practice | null {
  const step = plan.steps.find((s) => s.id === stepId);
  const goal = step && plan.goals.find((g) => g.id === step.goalId);
  if (!step || !goal) return null;
  return {
    id: practiceId(stepId, day), day, goalId: goal.id, stepId, pathTitle: goal.title,
    title: step.title, drill: step.drill ?? '', xp: step.xp ?? DEFAULT_PRACTICE_XP, doneAt: null,
  };
}

export const practicesOn = (list: Practice[], day: string) => list.filter((p) => p.day === day);
export const isPlanned = (list: Practice[], stepId: string, day: string) => list.some((p) => p.id === practiceId(stepId, day));

/** Veces que has practicado un paso (marcadas hechas). */
export const timesPracticed = (list: Practice[], stepId: string) => list.filter((p) => p.stepId === stepId && p.doneAt).length;

export function upsertPractice(list: Practice[], p: Practice): Practice[] {
  const i = list.findIndex((x) => x.id === p.id);
  if (i < 0) return [...list, p];
  const next = list.slice();
  next[i] = { ...p, doneAt: list[i].doneAt ?? p.doneAt };
  return next;
}
