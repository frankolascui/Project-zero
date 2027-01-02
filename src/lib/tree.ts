// Árbol grande de caminos, radial: reparte los ámbitos en sectores de color y los pasos de cada camino en ramas.
// Solo calcula posiciones; el dibujo está en ui/BigTree.tsx.
import type { Area, Goal, Plan, Practice } from '../types';
import { treeBranches, pathState, type StepState } from './paths';
import { addDays } from './plan';

/** Tono (0–360) de cada ámbito por defecto; los ámbitos nuevos reciben uno repartido por su posición. */
const HUES: Record<string, number> = { salud: 150, mente: 270, inteligencia: 215, proposito: 38, relaciones: 330, fisica: 8, hobbies: 188 };

/** Color base de un ámbito (tono HSL), o null para «Sin ámbito». */
export function areaHue(areas: Area[], areaId: string | null): number | null {
  if (!areaId) return null;
  const root = (() => { let a = areas.find((x) => x.id === areaId); while (a?.parentId) a = areas.find((x) => x.id === a!.parentId); return a; })();
  if (!root) return null;
  if (HUES[root.id] !== undefined) return HUES[root.id];
  const i = areas.filter((a) => a.parentId === null).sort((a, b) => a.order - b.order).findIndex((a) => a.id === root.id);
  return (60 + i * 47) % 360;
}

/** Árbol radial: la raíz en el centro, un ámbito por sector del círculo y cada camino como una rama hacia fuera. */
export const NODE_R = 17, FINAL_R = 21, HUB_R = 26, STEP = 48, FIRST_GAP = 54, MIN_GAP = 56;

export interface TreeNode { stepId: string; title: string; index: number; x: number; y: number; r: number; state: StepState; final: boolean }
export interface TreePath { goal: Goal; angle: number; nodes: TreeNode[]; current: TreeNode | null; tip: { x: number; y: number; anchor: 'start' | 'middle' | 'end' } }
export interface TreeZone {
  key: string; area: Area | null; hue: number | null; angle: number; sector: number;
  hub: { x: number; y: number }; extent: number; label: { x: number; y: number; anchor: 'start' | 'middle' | 'end' }; paths: TreePath[];
}
/** Coordenadas con la raíz en (cx, cy) dentro de un lienzo de width × height. */
export interface TreeLayout { width: number; height: number; cx: number; cy: number; outer: number; hubRadius: number; zones: TreeZone[] }

const anchorOf = (angle: number): 'start' | 'middle' | 'end' => { const c = Math.cos(angle); return c > 0.35 ? 'start' : c < -0.35 ? 'end' : 'middle'; };

/** Con `only` (clave del ámbito) dibuja solo ese ámbito, como un abanico hacia arriba; sin él, todos en círculo. */
export function layoutTree(areas: Area[], plan: Plan, only?: string): TreeLayout {
  const goals = plan.goals.filter((g) => g.path && g.status !== 'descartada');
  const every = treeBranches(areas, goals);
  const picked = only ? every.filter((b) => (b.area?.id ?? 'none') === only) : [];
  const branches = picked.length ? picked : every;
  const single = picked.length > 0;
  const n = Math.max(branches.length, 1);
  const sector = single ? Math.PI * 0.9 : (2 * Math.PI) / n;
  const most = Math.max(1, ...branches.map((b) => b.items.length));
  const hubRadius = Math.max(150, (most * MIN_GAP) / (sector * 0.9) - FIRST_GAP);
  const pt = (angle: number, r: number, wobble = 0) => ({ x: Math.cos(angle) * r - Math.sin(angle) * wobble, y: Math.sin(angle) * r + Math.cos(angle) * wobble });
  let outer = hubRadius + 120;

  const zones: TreeZone[] = branches.map(({ area, items }, k) => {
    const angle = single ? -Math.PI / 2 : -Math.PI / 2 + (k + 0.5) * sector;
    const m = items.length;
    const spread = Math.min((sector * 0.8) / Math.max(m, 1), 0.34);
    let extent = hubRadius + 90;
    const paths: TreePath[] = items.map((goal, j) => {
      const a = angle + (j - (m - 1) / 2) * spread;
      const states = pathState(plan, goal.id);
      const nodes: TreeNode[] = states.map(({ step, state }, i) => {
        const final = i === states.length - 1;
        const d = hubRadius + FIRST_GAP + i * STEP;
        const p = pt(a, d, (i % 2 ? 1 : -1) * 5);
        return { stepId: step.id, title: step.title, index: i, x: p.x, y: p.y, r: final ? FINAL_R : NODE_R, state, final };
      });
      const last = hubRadius + FIRST_GAP + Math.max(nodes.length - 1, 0) * STEP;
      extent = Math.max(extent, last + 40);
      const tip = pt(a, last + 34);
      return { goal, angle: a, nodes, current: nodes.find((x) => x.state === 'actual') ?? null, tip: { ...tip, anchor: anchorOf(a) } };
    });
    outer = Math.max(outer, extent + 90);
    return { key: area?.id ?? 'none', area, hue: areaHue(areas, area?.id ?? null), angle, sector: single ? Math.min(sector, m * spread + 0.5) : sector, hub: pt(angle, hubRadius), extent, label: { ...pt(angle, extent + 62), anchor: anchorOf(angle) }, paths };
  });

  // Los nombres de los ámbitos laterales son anchos: más margen a los lados que arriba y abajo.
  const mx = outer + 200, my = outer + 90;
  if (single) return { width: mx * 2, height: my + 150, cx: mx, cy: my, outer, hubRadius, zones };
  return { width: mx * 2, height: my * 2, cx: mx, cy: my, outer, hubRadius, zones };
}

/** Caminos «en curso»: los que fijaste a mano y los que has practicado en los últimos 14 días o tienes en Hoy/mañana. */
export function activePaths(plan: Plan, practices: Practice[], today: string): { goal: Goal; pinned: boolean; last: string }[] {
  const from = addDays(today, -14), to = addDays(today, 1);
  const out: { goal: Goal; pinned: boolean; last: string }[] = [];
  for (const goal of plan.goals) {
    if (!goal.path || goal.status !== 'activa') continue;
    if (!pathState(plan, goal.id).some((s) => s.state === 'actual')) continue;
    const days = practices.filter((p) => p.goalId === goal.id && p.day >= from && p.day <= to).map((p) => p.day).sort();
    const pinned = !!goal.pinned;
    if (pinned || days.length) out.push({ goal, pinned, last: days[days.length - 1] ?? '' });
  }
  return out.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.last.localeCompare(a.last) || a.goal.createdAt - b.goal.createdAt);
}

/** Cuántos caminos salen en la pantalla principal. El resto espera en «Más caminos» y en el mapa. */
export const MAIN_MAX = 3;

/** Los caminos principales: fijados, luego los que practicas y después los demás activos, por prioridad del ámbito. */
export function mainPaths(areas: Area[], plan: Plan, practices: Practice[], today: string): { main: Goal[]; rest: Goal[] } {
  const going = activePaths(plan, practices, today).map((x) => x.goal);
  const rootOrder = (id: string | null) => { let a = areas.find((x) => x.id === id); while (a?.parentId) a = areas.find((x) => x.id === a!.parentId); return a?.order ?? 99; };
  const all = plan.goals.filter((g) => g.path && g.status !== 'descartada');
  const open = all.filter((g) => g.status === 'activa' && !going.includes(g) && pathState(plan, g.id).some((s) => s.state === 'actual'))
    .sort((a, b) => rootOrder(a.areaId) - rootOrder(b.areaId) || a.createdAt - b.createdAt);
  const main = [...going, ...open].slice(0, MAIN_MAX);
  const rank = (g: Goal) => (g.status === 'cumplida' ? 2 : g.status === 'pausada' ? 1 : 0);
  return { main, rest: all.filter((g) => !main.includes(g)).sort((a, b) => rank(a) - rank(b) || rootOrder(a.areaId) - rootOrder(b.areaId) || a.createdAt - b.createdAt) };
}

/** Pone un camino entre los principales (y lo activa si estaba en pausa). Si ya no cabe, el último deja su sitio. */
export function makeMain(plan: Plan, goalId: string, main: Goal[]): Plan {
  const keep = new Set([...main.filter((g) => g.id !== goalId).slice(0, MAIN_MAX - 1).map((g) => g.id), goalId]);
  return { ...plan, goals: plan.goals.map((g) => (!g.path ? g : {
    ...g, pinned: keep.has(g.id), ...(g.id === goalId && g.status === 'pausada' ? { status: 'activa' as const } : {}),
  })) };
}
