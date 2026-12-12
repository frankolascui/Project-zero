// Lo que SSS lee de Excelsior para su Hoy, su diario y su revisión. Solo lectura: Excelsior es el dueño de estos datos.
// Se lee la partida entera (tabla saves) al entrar y al volver a la pestaña; no se guarda en el plan de SSS.

type Rec = Record<string, unknown>;
const arr = (v: unknown): Rec[] => (Array.isArray(v) ? (v as Rec[]) : []);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

const localDay = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export interface ExcelsiorDay {
  /** Hábitos diarios hechos hoy / total de hábitos diarios. */
  habitsDone: number;
  habitsTotal: number;
  /** «Las 3 de hoy» de Excelsior, con su estado. */
  top3: { title: string; done: boolean }[];
  /** Minutos de foco (Deep Work) del día. */
  deepWorkMin: number;
  /** Cierre del día de Excelsior (energía y ánimo 1–5, qué avancé, qué mejoraría). */
  close: { energy?: number; mood?: number; advanced?: string; improve?: string; note?: string } | null;
}

export function excelsiorDay(state: unknown, day: string): ExcelsiorDay | null {
  if (!state || typeof state !== 'object') return null;
  const s = state as Rec;
  const habits = arr(s.habits).filter((h) => h.frequency !== 'weekly');
  const doneIds = new Set(arr(s.habitCompletions).filter((c) => c.day === day).map((c) => c.habitId));
  const quests = new Map(arr(s.quests).map((q) => [q.id, q]));
  const ids = (arr(s.priorities).find((p) => p.day === day)?.ids as unknown[] | undefined) ?? [];
  const top3 = ids.map((id) => quests.get(id)).filter((q): q is Rec => !!q)
    .map((q) => ({ title: str(q.title) ?? '', done: !!q.completedAt }));
  const deepWorkMin = arr(s.sessions).filter((x) => num(x.endedAt) !== undefined && localDay(x.endedAt as number) === day)
    .reduce((n, x) => n + (num(x.minutes) ?? 0), 0);
  const log = arr(s.dayLogs).find((l) => l.day === day);
  const close = log ? { energy: num(log.energy), mood: num(log.mood), advanced: str(log.advanced), improve: str(log.improve), note: str(log.note) } : null;
  return { habitsDone: habits.filter((h) => doneIds.has(h.id)).length, habitsTotal: habits.length, top3, deepWorkMin: Math.round(deepWorkMin), close };
}

export interface ExcelsiorReview { week: string; worked?: string; failed?: string; change?: string; focus?: string; prevVerdict?: 'si' | 'medias' | 'no' }

/** La revisión semanal de Excelsior de la semana que empieza ese lunes. */
export function excelsiorReview(state: unknown, monday: string): ExcelsiorReview | null {
  if (!state || typeof state !== 'object') return null;
  const r = arr((state as Rec).weeklyReviews).find((x) => x.week === monday);
  if (!r) return null;
  const v = r.prevVerdict;
  return { week: monday, worked: str(r.worked), failed: str(r.failed), change: str(r.change), focus: str(r.focus),
    prevVerdict: v === 'si' || v === 'medias' || v === 'no' ? v : undefined };
}

/** Todas las semanas que Excelsior tiene revisadas (lunes), de la más nueva a la más vieja. */
export const excelsiorReviewWeeks = (state: unknown): string[] =>
  !state || typeof state !== 'object' ? [] : arr((state as Rec).weeklyReviews).map((r) => str(r.week)).filter((w): w is string => !!w).sort().reverse();
