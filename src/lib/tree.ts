// Árbol grande de caminos: reparte los ámbitos en zonas de color y los pasos de cada camino en cadenas verticales.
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

export const PATH_W = 132, ZONE_PAD = 18, ZONE_MIN = 168, ZONE_GAP = 14;
export const ROOT_Y = 40, ZONE_TOP = 84, HUB_Y = 124, TITLE_Y = 214, FIRST_Y = 282, STEP = 68, NODE_R = 17, FINAL_R = 22;

export interface TreeNode { stepId: string; title: string; index: number; x: number; y: number; r: number; state: StepState; final: boolean }
export interface TreePath { goal: Goal; x: number; nodes: TreeNode[]; current: TreeNode | null }
export interface TreeZone { key: string; area: Area | null; hue: number | null; x: number; w: number; hubX: number; paths: TreePath[] }
export interface TreeLayout { width: number; height: number; rootX: number; zones: TreeZone[] }

export function layoutTree(areas: Area[], plan: Plan): TreeLayout {
  const goals = plan.goals.filter((g) => g.path && g.status !== 'descartada');
  const branches = treeBranches(areas, goals);
  let x = ZONE_GAP;
  let bottom = 0;
  const zones: TreeZone[] = branches.map(({ area, items }) => {
    const w = Math.max(ZONE_MIN, items.length * PATH_W + 2 * ZONE_PAD);
    const paths: TreePath[] = items.map((goal, k) => {
      const px = x + ZONE_PAD + PATH_W * k + PATH_W / 2;
      const states = pathState(plan, goal.id);
      const nodes: TreeNode[] = states.map(({ step, state }, i) => {
        const final = i === states.length - 1;
        return { stepId: step.id, title: step.title, index: i, x: px, y: FIRST_Y + i * STEP, r: final ? FINAL_R : NODE_R, state, final };
      });
      if (nodes.length) bottom = Math.max(bottom, nodes[nodes.length - 1].y + 84);
      return { goal, x: px, nodes, current: nodes.find((n) => n.state === 'actual') ?? null };
    });
    const zone: TreeZone = { key: area?.id ?? 'none', area, hue: areaHue(areas, area?.id ?? null), x, w, hubX: x + w / 2, paths };
    x += w + ZONE_GAP;
    return zone;
  });
  return { width: Math.max(x, 320), height: Math.max(bottom, 420), rootX: Math.max(x, 320) / 2, zones };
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
