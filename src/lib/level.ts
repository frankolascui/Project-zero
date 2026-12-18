// Nivel de Caminos: la suma del XP de los pasos superados (cada paso vale su XP, 15 por defecto).
// El nivel N empieza en 60·(N−1)² XP: 60, 240, 540, 960…
import type { Plan } from '../types';

export const STEP_XP = 15;

export const pathsXp = (plan: Plan): number =>
  plan.steps.filter((s) => s.done && plan.goals.some((g) => g.id === s.goalId && g.path)).reduce((t, s) => t + (s.xp ?? STEP_XP), 0);

export function levelOf(xp: number): { level: number; into: number; need: number; pct: number } {
  const level = 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 60));
  const start = 60 * (level - 1) ** 2, next = 60 * level ** 2;
  return { level, into: xp - start, need: next - start, pct: (xp - start) / (next - start) };
}
