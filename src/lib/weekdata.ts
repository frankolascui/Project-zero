// Datos de una semana de Excelsior para la revisión y el informe: hábitos, Deep Work, misiones, Las 3, sueño,
// cierre del día, calendario y Academy. Solo lectura sobre la partida (public.saves) y las noches (health.nights):
// nada de esto se copia al plan ni se escribe en Excelsior.
import type { Area, Plan, Practice } from '../types';
import { addDays } from './plan';
import { dayKey } from './ids';
import { habitWeek, snapshotFrom } from './habits';

type Rec = Record<string, unknown>;
const arr = (v: unknown): Rec[] => (Array.isArray(v) ? (v as Rec[]) : []);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

export const hm = (min: number) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')} min`;

// ---------- Sueño (health.nights) ----------

const toMin = (t: unknown) => (typeof t === 'string' && /^\d\d:\d\d$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);
const span = (a: unknown, b: unknown) => { const x = toMin(a), y = toMin(b); return x === null || y === null ? null : (y - x + 1440) % 1440; };

export interface NightLite { day: string; sleepMin: number | null; weight: number | null; quality: number | null }

/** Normaliza una noche de Excelsior Health (el JSON de health.nights.data). Mismo cálculo de sueño real que Excelsior. */
export function nightLite(n: unknown): NightLite | null {
  if (!n || typeof n !== 'object') return null;
  const r = n as Rec, day = str(r.fecha);
  if (!day) return null;
  const reloj = (r.reloj ?? {}) as Rec, f = ((reloj.fases_min ?? {}) as Rec), q = (r.preguntas ?? {}) as Rec, body = (r.cuerpo ?? {}) as Rec;
  const phases = ['rem', 'ligero', 'profundo'];
  const asleep = phases.some((k) => num(f[k]) !== undefined) ? phases.reduce((s, k) => s + (num(f[k]) ?? 0), 0) : null;
  const win = span(reloj.dormido, reloj.despertar);
  const sleepMin = num(reloj.total_dormido_min) || asleep || (win === null ? null : Math.max(0, win - (num(f.despierto) ?? 0)));
  return { day, sleepMin: sleepMin || null, weight: num(body.peso_kg) ?? null, quality: num(q.calidad) ?? null };
}

const nightsOf = (raw: unknown[] | undefined) => (raw ?? []).map(nightLite).filter((n): n is NightLite => !!n);

// ---------- Calendario ----------

function occursOn(e: Rec, day: string): boolean {
  const start = str(e.day);
  if (!start) return false;
  const skip = Array.isArray(e.skip) ? (e.skip as string[]) : [];
  if (day === start) return !skip.includes(day);
  const until = str(e.until);
  if (!e.repeat || day < start || skip.includes(day) || (until && day > until)) return false;
  const wd = (d: string) => new Date(`${d}T12:00:00`).getDay();
  if (e.repeat === 'daily') return true;
  if (e.repeat === 'weekdays') return wd(day) >= 1 && wd(day) <= 5;
  if (e.repeat === 'custom') {
    const rule = (e.rule ?? {}) as Rec, every = Math.max(1, num(rule.every) ?? 1), unit = rule.unit;
    const at = (d: string) => new Date(`${d}T12:00:00`).getTime();
    const days = Math.round((at(day) - at(start)) / 86_400_000);
    if (unit === 'month') {
      const [y0, m0, d0] = start.split('-').map(Number), [y, m, d] = day.split('-').map(Number);
      return d === d0 && ((y - y0) * 12 + m - m0) % every === 0;
    }
    if (unit === 'week') {
      const mon = (d: string) => at(d) - ((wd(d) + 6) % 7) * 86_400_000;
      const weeks = Math.round((mon(day) - mon(start)) / (7 * 86_400_000));
      const list = Array.isArray(rule.days) ? (rule.days as number[]) : [wd(start)];
      return weeks % every === 0 && list.includes(wd(day));
    }
    return days % every === 0;
  }
  return wd(day) === wd(start);
}

// ---------- Datos de la semana ----------

export interface WeekData {
  habits: { name: string; done: number; target: number }[];
  deepWork: { minutes: number; sessions: number; focusPct: number | null };
  /** Metas medibles de Excelsior (peso, horas…): valor actual frente a su meta. */
  goals: { name: string; unit: string; start: number; current: number; target: number }[];
  quests: { closed: string[]; pending: string[] };
  top3: { day: string; items: { title: string; done: boolean }[] }[];
  sleep: { nights: number; avgMin: number | null; weightFrom: number | null; weightTo: number | null };
  close: { day: string; energy?: number; mood?: number; advanced?: string; improve?: string }[];
  events: { day: string; time?: string; kind: string; title: string }[];
  academy: { sessions: number; cards: number };
}

const inWeek = (ts: unknown, monday: string) => { const t = num(ts); return t !== undefined && dayKey(t) >= monday && dayKey(t) <= addDays(monday, 6); };
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function weekData(state: unknown, monday: string, nights?: unknown[]): WeekData | null {
  if (!state || typeof state !== 'object') return null;
  const s = state as Rec;
  const end = addDays(monday, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  let habits: WeekData['habits'] = [];
  try {
    const snap = snapshotFrom(state, 'nube', Date.now());
    habits = snap.habits.map((h) => ({ h, w: habitWeek(snap, h, monday) })).filter((x) => x.w).map((x) => ({ name: x.h.name, done: x.w!.done, target: x.w!.target }));
  } catch { /* partida sin hábitos */ }
  const sessions = arr(s.sessions).filter((x) => inWeek(x.endedAt, monday));
  const minutes = Math.round(sessions.reduce((n, x) => n + (num(x.minutes) ?? 0), 0));
  const focusPct = minutes ? Math.round(sessions.reduce((n, x) => n + (num(x.focusPct) ?? 100) * (num(x.minutes) ?? 0), 0) / minutes) : null;
  const goals = arr(s.goals).filter((g) => typeof g.name === 'string' && num(g.current) !== undefined && num(g.target) !== undefined)
    .map((g) => ({ name: g.name as string, unit: typeof g.unit === 'string' ? g.unit : '', start: num(g.start) ?? 0, current: g.current as number, target: g.target as number }));

  const quests = arr(s.quests);
  const byId = new Map(quests.map((q) => [q.id, q]));
  const hasOpenChild = (q: Rec) => quests.some((c) => c.parentId === q.id && !c.completedAt);
  const closed = quests.filter((q) => inWeek(q.completedAt, monday)).map((q) => str(q.title) ?? '').filter(Boolean);
  const pending = quests.filter((q) => !q.completedAt && str(q.deadline) && str(q.deadline)! <= end && !hasOpenChild(q)).map((q) => `${q.deadline} · ${str(q.title) ?? ''}`).sort();
  const top3 = arr(s.priorities).filter((p) => days.includes(p.day as string)).map((p) => ({
    day: p.day as string,
    items: (Array.isArray(p.ids) ? (p.ids as unknown[]) : []).map((id) => byId.get(id)).filter((q): q is Rec => !!q).map((q) => ({ title: str(q.title) ?? '', done: !!num(q.completedAt) && dayKey(q.completedAt as number) <= (p.day as string) })),
  })).filter((p) => p.items.length).sort((a, b) => a.day.localeCompare(b.day));

  const ns = nightsOf(nights).filter((n) => n.day >= monday && n.day <= end).sort((a, b) => a.day.localeCompare(b.day));
  const kg = ns.map((n) => n.weight).filter((w): w is number => w !== null);
  const sleepAvg = avg(ns.map((n) => n.sleepMin).filter((m): m is number => m !== null));
  const close = arr(s.dayLogs).filter((l) => days.includes(l.day as string)).sort((a, b) => String(a.day).localeCompare(String(b.day)))
    .map((l) => ({ day: l.day as string, energy: num(l.energy), mood: num(l.mood), advanced: str(l.advanced), improve: str(l.improve) }))
    .filter((l) => l.energy || l.mood || l.advanced || l.improve);
  const events = days.flatMap((d) => arr(s.events).filter((e) => occursOn(e, d)).map((e) => ({ day: d, time: str(e.time), kind: str(e.kind) ?? 'evento', title: str(e.title) ?? '' })))
    .sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '99').localeCompare(b.time ?? '99'));
  const study = sessions.filter((x) => x.study);
  const academy = { sessions: study.length, cards: study.reduce((n, x) => n + (num((x.study as Rec).cards) ?? 0), 0) };

  return {
    habits, deepWork: { minutes, sessions: sessions.length, focusPct }, goals, quests: { closed, pending }, top3,
    sleep: { nights: ns.length, avgMin: sleepAvg === null ? null : Math.round(sleepAvg), weightFrom: kg[0] ?? null, weightTo: kg[kg.length - 1] ?? null },
    close, events, academy,
  };
}

// ---------- Metas: esta semana / base / objetivo / tendencia ----------

export interface MetaLine {
  name: string;
  group: 'meta' | 'hábito' | 'medida';
  unit: string;
  /** Valor de la semana, la línea base, el objetivo (null = sin objetivo fijado) y las 4 semanas anteriores (la más antigua primero). */
  week: number | null;
  base: number | null;
  target: number | null;
  trend: (number | null)[];
  /** 'base': el avance se mide desde la línea base (peso, nota…). 'zero': desde cero (veces, minutos…). */
  scale: 'base' | 'zero';
}

export const TREND_WEEKS = 4;

/** Avance hacia el objetivo (0 = en la base o peor, 1 = objetivo cumplido). Null si no hay objetivo o dato. */
export function metaProgress(m: MetaLine): number | null {
  if (m.week === null || m.target === null) return null;
  const from = m.scale === 'base' && m.base !== null ? m.base : 0;
  const span = m.target - from;
  if (!span) return m.week === m.target ? 1 : 0;
  return Math.max(0, Math.min(1, (m.week - from) / span));
}

export function trendArrow(m: MetaLine): '↑' | '↓' | '=' | '' {
  const last = [...m.trend].reverse().find((t) => t !== null);
  if (last === undefined || last === null || m.week === null) return '';
  return Math.abs(m.week - last) < 1e-9 ? '=' : m.week > last ? '↑' : '↓';
}

const ONE: Record<string, string> = { veces: 'vez', prácticas: 'práctica', acciones: 'acción', tarjetas: 'tarjeta', misiones: 'misión' };

export function fmtValue(v: number | null, unit: string): string {
  if (v === null) return '—';
  if (unit === 'min') return hm(v);
  const r = Math.round(v * 10) / 10;
  if (r === 1) unit = ONE[unit] ?? unit;
  return `${String(r).replace('.', ',')}${unit && unit !== '%' ? ` ${unit}` : unit === '%' ? ' %' : ''}`;
}

interface MetaInput { plan: Plan; areas?: Area[]; practices: Practice[]; excelsior: unknown; nights?: unknown[]; week: string }

/** Una línea por meta activa de Project Zero, por hábito y por medida de Excelsior (Deep Work, sueño, ánimo…). */
export function metaLines({ plan, practices, excelsior, nights, week }: MetaInput): MetaLine[] {
  const weeks = Array.from({ length: TREND_WEEKS }, (_, i) => addDays(week, -7 * (TREND_WEEKS - i)));
  const inRange = (day: string, mon: string) => day >= mon && day <= addDays(mon, 6);
  const out: MetaLine[] = [];
  const baseAvg = (xs: (number | null)[]) => avg(xs.filter((x): x is number => x !== null));

  for (const g of plan.goals.filter((x) => x.status === 'activa')) {
    if (g.metric) {
      const ms = plan.measures.filter((m) => m.goalId === g.id).sort((a, b) => a.day.localeCompare(b.day));
      const at = (mon: string) => ms.filter((m) => m.day <= addDays(mon, 6)).pop()?.value ?? null;
      out.push({ name: g.title, group: 'meta', unit: g.metric.unit, week: at(week), base: g.metric.start, target: g.metric.target, trend: weeks.map(at), scale: 'base' });
      continue;
    }
    let count: (mon: string) => number, planned: (mon: string) => number;
    if (g.path) {
      count = (mon) => practices.filter((p) => p.goalId === g.id && p.doneAt && inRange(p.day, mon)).length;
      planned = (mon) => practices.filter((p) => p.goalId === g.id && inRange(p.day, mon)).length;
    } else {
      const ids = new Set(plan.actions.filter((a) => a.goalId === g.id).map((a) => a.id));
      count = (mon) => plan.logs.filter((l) => ids.has(l.actionId) && inRange(l.day, mon)).length;
      planned = (mon) => plan.picks.filter((p) => ids.has(p.actionId) && inRange(p.day, mon)).length;
    }
    const tr = weeks.map((mon) => (planned(mon) || count(mon) ? count(mon) : null));
    out.push({ name: g.title, group: 'meta', unit: g.path ? 'prácticas' : 'acciones', week: count(week), base: baseAvg(tr), target: planned(week) || null, trend: tr, scale: 'zero' });
  }

  const ex = excelsior && typeof excelsior === 'object' ? excelsior : null;
  if (ex) {
    try {
      const snap = snapshotFrom(ex, 'nube', Date.now());
      for (const h of snap.habits) {
        const w = habitWeek(snap, h, week);
        if (!w) continue;
        const tr = weeks.map((mon) => habitWeek(snap, h, mon)?.done ?? null);
        out.push({ name: h.name, group: 'hábito', unit: 'veces', week: w.done, base: baseAvg(tr), target: w.target, trend: tr, scale: 'zero' });
      }
    } catch { /* sin hábitos */ }
    const wd = (mon: string) => weekData(ex, mon, nights);
    const series = (name: string, unit: string, pick: (d: WeekData) => number | null, target: number | null = null) => {
      const cur = pick(wd(week)!);
      const tr = weeks.map((mon) => pick(wd(mon)!));
      out.push({ name, group: 'medida', unit, week: cur, base: baseAvg(tr), target, trend: tr, scale: 'zero' });
    };
    series('Deep Work', 'min', (d) => d.deepWork.minutes || null);
    series('Repaso en Academy', 'tarjetas', (d) => d.academy.cards || null);
    series('Misiones cerradas', 'misiones', (d) => d.quests.closed.length || null);
    series('Las 3 cumplidas', '%', (d) => { const all = d.top3.flatMap((t) => t.items); return all.length ? Math.round((all.filter((i) => i.done).length / all.length) * 100) : null; }, 100);
    series('Sueño medio', 'min', (d) => d.sleep.avgMin);
    series('Energía media', '/5', (d) => { const v = d.close.map((c) => c.energy).filter((x): x is number => !!x); return v.length ? avg(v) : null; });
    series('Ánimo medio', '/5', (d) => { const v = d.close.map((c) => c.mood).filter((x): x is number => !!x); return v.length ? avg(v) : null; });
  }
  // Un camino sin nada planeado ni hecho en cinco semanas no es una medida: solo llenaría la tabla de rayas.
  return out.filter((m) => m.trend.some((t) => t !== null) || (m.scale === 'base' ? m.week !== null : !!m.week || (m.week === 0 && m.target !== null)));
}
