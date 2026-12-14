// Datos de una semana de Excelsior para la revisión y el informe: hábitos, Deep Work y cosas medibles.
// Solo lectura sobre la partida de Excelsior; nada de esto se copia al plan de SSS.
import { addDays } from './plan';
import { dayKey } from './ids';
import { habitWeek, snapshotFrom } from './habits';

type Rec = Record<string, unknown>;
const arr = (v: unknown): Rec[] => (Array.isArray(v) ? (v as Rec[]) : []);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export interface WeekData {
  habits: { name: string; done: number; target: number }[];
  deepWork: { minutes: number; sessions: number; focusPct: number | null };
  /** Metas medibles de Excelsior (peso, horas…): valor actual frente a su meta. */
  goals: { name: string; unit: string; start: number; current: number; target: number }[];
}

export function weekData(state: unknown, monday: string): WeekData | null {
  if (!state || typeof state !== 'object') return null;
  const s = state as Rec;
  let habits: WeekData['habits'] = [];
  try {
    const snap = snapshotFrom(state, 'nube', Date.now());
    habits = snap.habits.map((h) => ({ h, w: habitWeek(snap, h, monday) })).filter((x) => x.w).map((x) => ({ name: x.h.name, done: x.w!.done, target: x.w!.target }));
  } catch { /* partida sin hábitos */ }
  const end = addDays(monday, 6);
  const sessions = arr(s.sessions).filter((x) => num(x.endedAt) !== undefined && dayKey(x.endedAt as number) >= monday && dayKey(x.endedAt as number) <= end);
  const minutes = Math.round(sessions.reduce((n, x) => n + (num(x.minutes) ?? 0), 0));
  const focusPct = minutes ? Math.round(sessions.reduce((n, x) => n + (num(x.focusPct) ?? 100) * (num(x.minutes) ?? 0), 0) / minutes) : null;
  const goals = arr(s.goals).filter((g) => typeof g.name === 'string' && num(g.current) !== undefined && num(g.target) !== undefined)
    .map((g) => ({ name: g.name as string, unit: typeof g.unit === 'string' ? g.unit : '', start: num(g.start) ?? 0, current: g.current as number, target: g.target as number }));
  return { habits, deepWork: { minutes, sessions: sessions.length, focusPct }, goals };
}

export const hm = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
