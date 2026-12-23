// Sistema Straight Seven: un rango del 1 al 10 por ámbito, con el 7 como meta, y caminos cuyos pasos dicen qué rango dan.
// Lo escribe tu mentor (Claude) en «Sistema/straight-seven.json» de tu carpeta de notas; la app lo aplica una vez por versión
// y deja en «Sistema/estado.json» cómo vas, para que el mentor lo lea. Sin carpeta: Ajustes → Importar caminos.
import type { Area, Plan, Practice, RankInfo, Step } from '../types';
import { importPaths, pathSteps } from './paths';
import { idFromPath } from './mdfile';
import { dayKey } from './ids';

export const TARGET = 7;
export const MAX_RANK = 10;

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter((x): x is Rec => !!x && typeof x === 'object') : []);
const toRank = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_RANK ? v : null);

const rootOf = (areas: Area[], id: string | null): string | null => {
  let a = id ? areas.find((x) => x.id === id) : undefined;
  while (a?.parentId) a = areas.find((x) => x.id === a!.parentId);
  return a?.id ?? null;
};

/** Pasos con rango de todos los caminos de un ámbito (y sus subámbitos). */
function rankedSteps(plan: Plan, areas: Area[], areaId: string): Step[] {
  const ids = new Set(plan.goals.filter((g) => g.path && g.status !== 'descartada' && rootOf(areas, g.areaId) === areaId).map((g) => g.id));
  return plan.steps.filter((s) => ids.has(s.goalId) && s.rank !== undefined);
}

/**
 * Rango de un ámbito. Parte del que puso el mentor y sube solo: llegas a N cuando están hechos todos los pasos
 * del ámbito marcados con N o menos. Los caminos llevan como mucho al 7. null = aún sin entrevista.
 */
export function rankOf(plan: Plan, areas: Area[], areaId: string): { rank: number; info: RankInfo; byPaths: boolean } | null {
  const info = plan.ranks?.[areaId];
  if (!info) return null;
  const steps = rankedSteps(plan, areas, areaId);
  for (let n = TARGET; n > info.rank; n--) {
    const mine = steps.filter((s) => s.rank === n);
    // Solo cuentan pasos superados después de que el mentor pusiera el rango: si lo bajó, manda él.
    if (mine.length && mine.some((s) => (s.doneAt ?? 0) > info.at) && steps.every((s) => s.rank! > n || s.done)) return { rank: n, info, byPaths: true };
  }
  return { rank: info.rank, info, byPaths: false };
}

/** ¿El texto es un archivo del sistema (con rangos) y no solo una lista de caminos? */
export function isSystem(text: string): boolean {
  try { return Array.isArray((JSON.parse(text) as Rec | null)?.rangos); } catch { return false; }
}

export const systemHash = (text: string) => idFromPath(text);

export interface SystemResult { plan: Plan; ranked: string[]; added: string[]; skipped: string[]; warnings: string[] }

/** Aplica el archivo: pone rangos, añade los caminos nuevos y marca el rango en los pasos de los que ya tienes. No borra nada. */
export function applySystem(p: Plan, text: string, areas: Area[], now: number): SystemResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('straight-seven.json no es un JSON válido.'); }
  const o = (raw ?? {}) as Rec;
  if (!Array.isArray(o.rangos)) throw new Error('A straight-seven.json le falta la lista "rangos".');
  const roots = areas.filter((a) => a.parentId === null);
  const findRoot = (v: string) => roots.find((a) => a.id === v || a.name.toLowerCase() === v.toLowerCase());
  const warnings: string[] = [], ranked: string[] = [];

  const ranks: Record<string, RankInfo> = { ...p.ranks };
  for (const r of recs(o.rangos)) {
    const area = findRoot(str(r.area)), rank = toRank(r.rango);
    if (!area) { warnings.push(`Ámbito desconocido: «${str(r.area)}».`); continue; }
    if (rank === null) { warnings.push(`${area.name}: el rango debe ser un número entero del 1 al ${MAX_RANK}.`); continue; }
    const old = ranks[area.id], date = str(r.fecha) || str(o.fecha);
    // Mismo rango y misma fecha = el mentor no lo ha vuelto a medir: se conserva lo ganado con los caminos.
    const same = old && old.rank === rank && old.date === date;
    ranks[area.id] = {
      rank, date, start: old?.start ?? rank, at: same ? old.at : now,
      seven: str(r.siete) || old?.seven || '', why: str(r.porque), missing: str(r.falta),
    };
    ranked.push(area.name);
  }

  const list = recs(o.paths);
  const made = list.length ? importPaths(p, JSON.stringify({ paths: list }), areas, now) : { plan: p, added: [], skipped: [] };
  let plan: Plan = { ...made.plan, ranks, systemSeen: systemHash(text) };

  // Caminos que ya tenías con el mismo nombre: no se tocan, solo se apunta qué rango da cada paso (por título).
  const skipped: string[] = [];
  for (const name of made.skipped) {
    const src = list.find((x) => (str(x.skill) || str(x.title) || 'Sin nombre') === name);
    const goal = plan.goals.find((g) => g.path && g.status !== 'descartada' && g.title.trim().toLowerCase() === name.toLowerCase());
    if (!src || !goal) { skipped.push(name); warnings.push(`«${name}» no se añadió: necesita nombre y entre 3 y 20 pasos con título.`); continue; }
    const tags = new Map(recs(src.steps).map((s) => [str(s.title).toLowerCase(), toRank(s.rango)]));
    plan = { ...plan, steps: plan.steps.map((s) => { const t = s.goalId === goal.id ? tags.get(s.title.trim().toLowerCase()) : null; return t ? { ...s, rank: t } : s; }) };
  }
  for (const x of list) if (str(x.area) && !areas.some((a) => a.id === str(x.area) || a.name.toLowerCase() === str(x.area).toLowerCase())) warnings.push(`«${str(x.skill)}»: ámbito desconocido «${str(x.area)}».`);

  return { plan, ranked, added: made.added, skipped, warnings: [...warnings, ...checkSystem(plan, areas)] };
}

/** Comprueba que completar los caminos de cada ámbito lleva de verdad al 7. */
export function checkSystem(plan: Plan, areas: Area[]): string[] {
  const out: string[] = [];
  for (const a of areas.filter((x) => x.parentId === null)) {
    const r = plan.ranks?.[a.id];
    if (!r) continue;
    const steps = rankedSteps(plan, areas, a.id);
    if (r.rank < TARGET && !steps.some((s) => s.rank === TARGET)) out.push(`${a.name}: ningún paso llega al ${TARGET}.`);
    for (const gid of new Set(steps.map((s) => s.goalId))) {
      const rs = pathSteps(plan, gid).filter((s) => s.rank !== undefined).map((s) => s.rank!);
      if (rs.some((x, i) => i > 0 && x < rs[i - 1])) out.push(`«${plan.goals.find((g) => g.id === gid)?.title}»: el rango de los pasos baja a mitad de camino.`);
    }
  }
  return out;
}

/** Lo que lee el mentor: rangos de hoy, caminos con sus pasos y prácticas hechas en 28 días. Nada de notas ni de Excelsior. */
export function systemState(plan: Plan, areas: Area[], practices: Practice[], today: string, warnings: string[] = []): string {
  const from = new Date(`${today}T12:00:00`);
  from.setDate(from.getDate() - 27);
  const since = dayKey(from.getTime());
  return JSON.stringify({
    dia: today,
    rangos: areas.filter((a) => a.parentId === null).sort((a, b) => a.order - b.order).map((a) => {
      const r = rankOf(plan, areas, a.id);
      return { area: a.id, nombre: a.name, rango: r?.rank ?? null, ...(r ? { inicio: r.info.start, medido: r.info.rank, fecha: r.info.date, porCaminos: r.byPaths, siete: r.info.seven, falta: r.info.missing } : {}) };
    }),
    caminos: plan.goals.filter((g) => g.path && g.status !== 'descartada').map((g) => ({
      skill: g.title, area: rootOf(areas, g.areaId), estado: g.status,
      practicas28dias: practices.filter((p) => p.goalId === g.id && p.doneAt && p.day >= since && p.day <= today).length,
      pasos: pathSteps(plan, g.id).map((s) => ({ title: s.title, hecho: s.done, ...(s.doneAt ? { dia: dayKey(s.doneAt) } : {}), ...(s.rank !== undefined ? { rango: s.rank } : {}) })),
    })),
    avisos: warnings,
  }, null, 1);
}
