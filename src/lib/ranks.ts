// Los 10 rangos y cuánto falta para el siguiente. El 7, Diamante, es la meta de cada ámbito.
import type { Area, Plan } from '../types';
import { rankedSteps, rankOf, TARGET } from './system';

export interface RankName { name: string; /** claro, medio, oscuro, sombra */ colors: readonly [string, string, string, string] }
export const RANKS: readonly RankName[] = [
  { name: 'Hierro', colors: ['#c3c8d0', '#7d8592', '#474d58', '#23272e'] },
  { name: 'Bronce', colors: ['#f3c79b', '#c07f45', '#7a4719', '#3b1f08'] },
  { name: 'Plata', colors: ['#ffffff', '#bfd0da', '#71899a', '#2c3c48'] },
  { name: 'Oro', colors: ['#fff0b3', '#fbb731', '#b86a08', '#552d02'] },
  { name: 'Platino', colors: ['#d8f6ff', '#4cc9f5', '#0b76ad', '#063652'] },
  { name: 'Esmeralda', colors: ['#d5ffe2', '#35e27a', '#08873f', '#033d1d'] },
  { name: 'Diamante', colors: ['#ffe3ff', '#ee6bff', '#8f25c9', '#3f0a63'] },
  { name: 'Maestro', colors: ['#ffe2cc', '#ff8a3d', '#c23f06', '#571a02'] },
  { name: 'Gran Maestro', colors: ['#ffd3d0', '#ff4a42', '#a90f16', '#4a0408'] },
  { name: 'Challenger', colors: ['#fff6cf', '#63d6ff', '#6a4df0', '#22106b'] },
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
