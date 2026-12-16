// Rutina de gym: tabla editable. Funciones puras (importar desde una hoja, exportar, agrupar por día).
import type { Plan, RoutineRow } from '../types';
import { uid } from './ids';

export const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const KINDS = ['Gym', 'Calistenia', 'Cardio', 'Potencia', 'Boxeo', 'Movilidad', 'Calentamiento', 'Armwrestling'];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** 0 = lunes … 6 = domingo; -1 si el texto no empieza por un día. */
export function dayIndex(day: string): number {
  const first = norm(day).split(/[\s(]/)[0];
  return DAY_NAMES.findIndex((d) => norm(d) === first);
}

export const emptyRow = (day = ''): RoutineRow => ({ id: uid(), day, exercise: '', sets: '', reps: '', rir: '', load: '', note: '', kind: 'Gym' });

export const routineOf = (p: Plan): RoutineRow[] => p.routine ?? [];
export const setRoutine = (p: Plan, routine: RoutineRow[]): Plan => ({ ...p, routine });
export const updateRow = (rows: RoutineRow[], id: string, patch: Partial<RoutineRow>): RoutineRow[] => rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
export const removeRow = (rows: RoutineRow[], id: string): RoutineRow[] => rows.filter((r) => r.id !== id);

/** Filas ordenadas por día de la semana (estable: dentro de un día se respeta el orden que ya tenían). */
export function sortedByDay(rows: RoutineRow[]): RoutineRow[] {
  const key = (r: RoutineRow) => { const i = dayIndex(r.day); return i < 0 ? 99 : i; };
  return rows.map((r, i) => ({ r, i })).sort((a, b) => key(a.r) - key(b.r) || a.i - b.i).map((x) => x.r);
}

export const rowsFor = (rows: RoutineRow[], weekdayIdx: number) => rows.filter((r) => dayIndex(r.day) === weekdayIdx);

// ---------- Texto delimitado (pegar desde la hoja = tabuladores; archivo .csv = comas o punto y coma) ----------

/** Parte un texto en filas y celdas. Respeta comillas, saltos de línea dentro de comillas y comillas dobles. */
export function parseDelimited(text: string): string[][] {
  const t = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const first = t.split('\n')[0] ?? '';
  const sep = first.includes('\t') ? '\t' : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const HEADERS: Record<string, keyof RoutineRow> = {
  dia: 'day', ejercicio: 'exercise', series: 'sets', reps: 'reps', repeticiones: 'reps', rir: 'rir',
  'carga inicial': 'load', carga: 'load', nota: 'note', notas: 'note', tipo: 'kind',
};

/** Convierte lo pegado o el CSV en filas de rutina. Lee la cabecera por nombre (Día, Ejercicio, Series…); la columna «Cambio» se ignora. */
export function parseRoutine(text: string): { rows: RoutineRow[]; error?: string } {
  const cells = parseDelimited(text);
  if (cells.length < 2) return { rows: [], error: 'No veo filas. Copia la tabla entera, con la fila de títulos.' };
  const map = cells[0].map((h) => HEADERS[norm(h)]);
  if (!map.includes('day') || !map.includes('exercise')) return { rows: [], error: 'Faltan las columnas «Día» y «Ejercicio» en la primera fila.' };
  const rows: RoutineRow[] = [];
  for (const line of cells.slice(1)) {
    const r = emptyRow();
    r.kind = '';
    map.forEach((k, i) => { if (k && k !== 'id') (r as unknown as Record<string, string>)[k] = (line[i] ?? '').replace(/^'/, '').trim(); });
    if (r.exercise) rows.push(r);
  }
  if (!rows.length) return { rows: [], error: 'No encuentro ejercicios debajo de los títulos.' };
  return { rows };
}

const esc = (s: string) => (/[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** CSV con las mismas columnas que la hoja, para volver a pegarlo allí. */
export function routineToCsv(rows: RoutineRow[]): string {
  const head = ['Día', 'Ejercicio', 'Series', 'Reps', 'RIR', 'Carga inicial', 'Nota', 'Tipo'];
  return [head, ...rows.map((r) => [r.day, r.exercise, r.sets, r.reps, r.rir, r.load, r.note, r.kind])].map((l) => l.map(esc).join(',')).join('\n');
}
