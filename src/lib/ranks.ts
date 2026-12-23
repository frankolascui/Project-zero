// Los 10 rangos y cuánto falta para el siguiente. El 7, Diamante, es la meta de cada ámbito.
import type { Area, Plan } from '../types';
import { rankedSteps, rankOf, TARGET } from './system';

export interface RankName { name: string; /** borde arriba y abajo, centro arriba y abajo, canto */ colors: readonly [string, string, string, string, string] }
export const RANKS: readonly RankName[] = [
  { name: 'Hierro', colors: ['#c9ced6', '#9aa2ad', '#8b949f', '#5d6671', '#2a3038'] },
  { name: 'Bronce', colors: ['#ecc9a0', '#c08a5a', '#cd9552', '#94530f', '#472404'] },
  { name: 'Plata', colors: ['#f2f7f9', '#bccfd8', '#cddae0', '#84a4b4', '#2b414c'] },
  { name: 'Oro', colors: ['#fff1c4', '#fbb95c', '#fbd77f', '#f29009', '#5e3402'] },
  { name: 'Platino', colors: ['#d9f1ff', '#66d3f8', '#a0dcfa', '#10b2ee', '#06365e'] },
  { name: 'Esmeralda', colors: ['#d3fbe0', '#64ee92', '#9bf5bb', '#12d957', '#04492a'] },
  { name: 'Diamante', colors: ['#ffdcff', '#f584fa', '#fbacfb', '#e935f0', '#560a5e'] },
  { name: 'Maestro', colors: ['#ffc4ad', '#ffa262', '#ff8b62', '#fb6a10', '#5c2203'] },
  { name: 'Gran Maestro', colors: ['#ff9d92', '#ff8078', '#ff4a35', '#e2202c', '#5a0508'] },
  { name: 'Challenger', colors: ['#f6dcff', '#f3e3a0', '#a783f7', '#5fdcd2', '#2c0d58'] },
];
export const rankName = (rank: number) => RANKS[rank - 1]?.name ?? 'Sin rango';

export interface RankView { rank: number; name: string; /** III, II o I: el tercio en que estás. Vacío en la meta o sin caminos. */ division: string; /** 0–1 hacia el siguiente */ pct: number; next: number | null; done: number; total: number }

/** Rango de un ámbito con su división y lo que falta para el siguiente, según los pasos de sus caminos. */
export function rankView(plan: Plan, areas: Area[], areaId: string): RankView | null {
  const r = rankOf(plan, areas, areaId);
  if (!r) return null;
  const base = { rank: r.rank, name: rankName(r.rank), division: '', pct: 0, next: null, done: 0, total: 0 };
  if (r.rank >= TARGET) return { ...base, pct: 1 };
  // Igual que en rankOf: lo superado antes de que el mentor midiera ya está en su rango y no cuenta para subir.
  const steps = rankedSteps(plan, areas, areaId).filter((s) => !s.done || (s.doneAt ?? 0) > r.info.at);
  const next = Math.min(...steps.map((s) => s.rank!).filter((x) => x > r.rank && x <= TARGET));
  if (!Number.isFinite(next)) return base;
  // Los pasos de rangos anteriores solo cuentan si siguen sin hacer: también hay que superarlos.
  const mine = steps.filter((s) => s.rank! <= next && (s.rank! > r.rank || !s.done));
  const done = mine.filter((s) => s.done).length, pct = done / mine.length;
  return { ...base, next, done, total: mine.length, pct, division: ['III', 'II', 'I'][Math.min(2, Math.floor(pct * 3))] };
}

/** Tu rango de conjunto: la media de los ámbitos medidos, hacia abajo, y el ámbito más bajo. */
export function overall(plan: Plan, areas: Area[]): { rank: number; measured: number; at7: number; lowest: { area: Area; rank: number } } | null {
  const list = areas.filter((a) => a.parentId === null).sort((a, b) => a.order - b.order)
    .flatMap((area) => { const r = rankOf(plan, areas, area.id); return r ? [{ area, rank: r.rank }] : []; });
  if (!list.length) return null;
  return {
    rank: Math.floor(list.reduce((t, x) => t + x.rank, 0) / list.length), measured: list.length,
    at7: list.filter((x) => x.rank >= TARGET).length, lowest: list.reduce((m, x) => (x.rank < m.rank ? x : m)),
  };
}
