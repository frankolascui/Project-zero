// Base: los hábitos viven en Excelsior; SSS los lee, los agrupa por ámbito y mide si cada ámbito está estable.
// SSS solo PROPONE «estable» cuando se cumple el criterio; la fase la confirmas tú.
import type { Area, ExcelsiorHabit, ExcelsiorSnapshot, Phase, Plan } from '../types';
import { addDays, mondayOf } from './plan';
import { dayKey } from './ids';

/** Lee un GameState de Excelsior (de la nube o de su copia JSON) y se queda solo con hábitos y marcas. */
export function snapshotFrom(state: unknown, source: ExcelsiorSnapshot['source'], now: number): ExcelsiorSnapshot {
  const st = state as { habits?: unknown[]; retiredHabits?: unknown[]; habitCompletions?: unknown[] } | null;
  if (!st || !Array.isArray(st.habits)) throw new Error('No encuentro hábitos de Excelsior en esos datos.');
  // Los retirados también: sus semanas pasadas siguen contando para la base del ámbito.
  const all = [...st.habits, ...(Array.isArray(st.retiredHabits) ? st.retiredHabits : [])];
  const habits: ExcelsiorHabit[] = (all as Record<string, unknown>[])
    .filter((h) => typeof h.id === 'string' && typeof h.name === 'string')
    .map((h) => ({
      id: h.id as string, name: h.name as string, frequency: h.frequency === 'weekly' ? 'weekly' : 'daily',
      perWeek: typeof h.perWeek === 'number' ? h.perWeek : undefined, perDay: typeof h.perDay === 'number' ? h.perDay : undefined,
      createdAt: typeof h.createdAt === 'number' ? h.createdAt : now,
    }));
  const completions = ((st.habitCompletions ?? []) as Record<string, unknown>[])
    .filter((c) => typeof c.habitId === 'string' && typeof c.day === 'string')
    .map((c) => ({ habitId: c.habitId as string, day: c.day as string }));
  return { habits, completions, readAt: now, source };
}

/** Copia de seguridad de Excelsior: { app: 'excelsior', state }. */
export function snapshotFromBackup(text: string, now: number): ExcelsiorSnapshot {
  let data: { app?: string; state?: unknown };
  try { data = JSON.parse(text); } catch { throw new Error('El archivo no es un JSON válido.'); }
  if (data?.app !== 'excelsior') throw new Error('No es una copia de Excelsior.');
  return snapshotFrom(data.state, 'archivo', now);
}

/** Objetivo semanal: diario = 7 días (× veces al día); semanal = las veces por semana que pusiste. */
export const weeklyTarget = (h: ExcelsiorHabit) => (h.frequency === 'daily' ? 7 * (h.perDay ?? 1) : h.perWeek ?? 1);

/** Marcas en la semana que empieza en `monday`, sin pasar del objetivo. Null si el hábito aún no existía. */
export function habitWeek(snap: ExcelsiorSnapshot, h: ExcelsiorHabit, monday: string): { done: number; target: number } | null {
  if (dayKey(h.createdAt) > monday) return null; // semana incompleta desde que lo creaste: no cuenta
  const end = addDays(monday, 6);
  const n = snap.completions.filter((c) => c.habitId === h.id && c.day >= monday && c.day <= end).length;
  const target = weeklyTarget(h);
  return { done: Math.min(n, target), target };
}

/** Ámbito y todos sus subámbitos. */
export function subtree(areas: Area[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const a of areas) if (a.parentId && out.has(a.parentId) && !out.has(a.id)) { out.add(a.id); grew = true; }
  }
  return out;
}

/** Hábitos asignados a un ámbito (incluye los de sus subámbitos). */
export function habitsOf(plan: Plan, areas: Area[], areaId: string): ExcelsiorHabit[] {
  const ids = subtree(areas, areaId);
  return (plan.excelsior?.habits ?? []).filter((h) => ids.has(plan.habitAreas[h.id]));
}

/** Cumplimiento de un ámbito en una semana: marcas / objetivo de sus hábitos. Null si no hay nada que medir. */
export function areaWeek(plan: Plan, areas: Area[], areaId: string, monday: string): number | null {
  if (!plan.excelsior) return null;
  let done = 0, target = 0;
  for (const h of habitsOf(plan, areas, areaId)) {
    const w = habitWeek(plan.excelsior, h, monday);
    if (w) { done += w.done; target += w.target; }
  }
  return target ? done / target : null;
}

export interface AreaBase {
  habits: number;
  /** Últimas N semanas completas (la más antigua primero), sin contar la actual. */
  weeks: { monday: string; rate: number | null }[];
  thisWeek: number | null;
  /** Semanas completas seguidas (hasta la última) que cumplen el criterio. */
  streak: number;
  meets: boolean;
  phase: Phase;
}

export function areaBase(plan: Plan, areas: Area[], areaId: string, today: string): AreaBase {
  const { rate, weeks: n } = plan.stability;
  const thisMonday = mondayOf(today);
  const weeks = Array.from({ length: n }, (_, i) => addDays(thisMonday, -7 * (n - i)))
    .map((monday) => ({ monday, rate: areaWeek(plan, areas, areaId, monday) }));
  let streak = 0;
  for (let w = addDays(thisMonday, -7), i = 0; i < 104; i++, w = addDays(w, -7)) {
    const r = areaWeek(plan, areas, areaId, w);
    if (r === null || r < rate) break;
    streak++;
  }
  return {
    habits: habitsOf(plan, areas, areaId).length, weeks, thisWeek: areaWeek(plan, areas, areaId, thisMonday),
    streak, meets: streak >= n, phase: plan.phases[areaId]?.phase ?? 'base',
  };
}

export function setPhase(plan: Plan, areaId: string, phase: Phase, today: string): Plan {
  return { ...plan, phases: { ...plan.phases, [areaId]: { phase, since: today } } };
}

export const linkHabit = (plan: Plan, habitId: string, areaId: string): Plan => {
  const habitAreas = { ...plan.habitAreas };
  if (areaId) habitAreas[habitId] = areaId; else delete habitAreas[habitId];
  return { ...plan, habitAreas };
};
