// Caminos estilo Duolingo: una habilidad partida en pasos encadenados (salto → tuck jump → … → backflip).
// Un camino es una meta con `path: true`; sus progresiones son los pasos, en orden y sin fecha.
// Solo se desbloquea el siguiente cuando superas el actual. La IA, si la usas, solo propone el JSON de pasos.
import type { Area, Goal, Plan, Step } from '../types';
import { childrenOf } from './areas';
import { uid } from './ids';
import { clampXp, MAX_XP, MIN_XP } from './practice';

export interface PathStepDraft { title: string; detail: string; check: string; drill: string; xp?: number; rank?: number }
export interface PathDraft { skill: string; steps: PathStepDraft[] }
export type StepState = 'hecho' | 'actual' | 'bloqueado';

export const MIN_STEPS = 3;
export const MAX_STEPS = 20;

/** Texto que se manda a la IA (o que copias en tu chat de IA). No lleva ningún dato tuyo salvo la habilidad y tu nivel. */
export function pathPrompt(skill: string, level: string): string {
  return [
    `Diseña una progresión para aprender esta habilidad: "${skill.trim()}".`,
    level.trim() ? `Nivel actual de la persona: ${level.trim()}.` : 'Asume que empieza desde cero.',
    `Divide el aprendizaje en entre 5 y 12 pasos encadenados, del más fácil al objetivo final. Cada paso debe ser un requisito real del siguiente y el último paso es la habilidad completa.`,
    'Para cada paso da: title (corto), detail (qué es y por qué va aquí, 1-2 frases), check (criterio observable para darlo por superado, p. ej. "5 repeticiones limpias seguidas"), drill (qué practicar en una sesión, concreto y con cantidades) y xp.',
    XP_RULE,
    'Prioriza la seguridad: incluye progresiones y ayudas antes de lo arriesgado.',
    'Responde SOLO con JSON válido, sin texto alrededor, en español, con esta forma exacta:',
    '{"skill":"...","steps":[{"title":"...","detail":"...","check":"...","drill":"...","xp":15}]}',
  ].join('\n');
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Regla de XP para la IA. 15 es lo normal (decisión de Nicolas); sube con el esfuerzo de UNA sesión de práctica. */
const XP_RULE = `xp: número entero entre ${MIN_XP} y ${MAX_XP} con el esfuerzo de UNA sesión de la práctica (no del paso entero): 10-15 sesión corta o fácil (15 es lo normal), 20-30 sesión exigente o larga, 35-${MAX_XP} solo para sesiones muy duras.`;

/** Texto para que la IA ponga XP a los pasos de un camino ya creado. Solo lleva la habilidad y los títulos y prácticas de los pasos. */
export function xpPrompt(skill: string, steps: { title: string; drill?: string }[]): string {
  return [
    `Estos son los pasos de una progresión para aprender "${skill.trim()}".`,
    XP_RULE,
    ...steps.map((s, i) => `${i + 1}. ${s.title}${s.drill ? ` (práctica: ${s.drill})` : ''}`),
    `Responde SOLO con JSON válido, sin texto alrededor: {"xp":[${steps.map(() => 15).join(',')}]} con exactamente ${steps.length} números, en el mismo orden.`,
  ].join('\n');
}

/** Lee la respuesta de xpPrompt. */
export function parseXp(text: string, n: number): number[] {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('La respuesta no contiene JSON.');
  let raw: unknown;
  try { raw = JSON.parse(text.slice(start, end + 1)); } catch { throw new Error('El JSON de la respuesta no es válido.'); }
  const xs = (raw as { xp?: unknown }).xp;
  if (!Array.isArray(xs) || xs.length !== n) throw new Error(`Hacían falta ${n} valores de XP.`);
  return xs.map(clampXp);
}

/** Pone el XP a los pasos de un camino, en su orden. */
export function setPathXp(p: Plan, goalId: string, xp: number[]): Plan {
  const ids = pathSteps(p, goalId).map((s) => s.id);
  return { ...p, steps: p.steps.map((s) => { const i = ids.indexOf(s.id); return i >= 0 && i < xp.length ? { ...s, xp: xp[i] } : s; }) };
}

/** Lee la respuesta de la IA (acepta ```json … ``` y texto alrededor). Lanza un Error con un mensaje claro si no sirve. */
export function parsePath(text: string): PathDraft {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('La respuesta no contiene JSON.');
  let raw: unknown;
  try { raw = JSON.parse(text.slice(start, end + 1)); } catch { throw new Error('El JSON de la respuesta no es válido.'); }
  const o = raw as { skill?: unknown; steps?: unknown };
  if (!Array.isArray(o.steps)) throw new Error('Falta la lista "steps".');
  const steps = o.steps
    .map((s) => { const x = (s ?? {}) as Record<string, unknown>; return { title: str(x.title), detail: str(x.detail), check: str(x.check), drill: str(x.drill), xp: x.xp === undefined ? undefined : clampXp(x.xp) }; })
    .filter((s) => s.title);
  if (steps.length < MIN_STEPS) throw new Error(`Hacen falta al menos ${MIN_STEPS} pasos con título.`);
  if (steps.length > MAX_STEPS) throw new Error(`Demasiados pasos (${steps.length}); máximo ${MAX_STEPS}.`);
  return { skill: str(o.skill), steps };
}

/** Camino a mano: un paso por línea. «Título: detalle» también vale. */
export function parseLines(text: string): PathStepDraft[] {
  return text.split('\n').map((l) => l.replace(/^\s*(\d+[.)-]|[-*•])\s*/, '').trim()).filter(Boolean).map((l) => {
    const i = l.indexOf(':');
    return i > 0 ? { title: l.slice(0, i).trim(), detail: l.slice(i + 1).trim(), check: '', drill: '' } : { title: l, detail: '', check: '', drill: '' };
  });
}

export function createPath(p: Plan, d: { title: string; areaId: string | null; why: string; deadline: string; steps: PathStepDraft[]; paused?: boolean }, now: number): { plan: Plan; goal: Goal } {
  const goal: Goal = { id: uid(), title: d.title.trim(), areaId: d.areaId, why: d.why.trim(), deadline: d.deadline, status: d.paused ? 'pausada' : 'activa', createdAt: now, path: true };
  const steps: Step[] = d.steps.map((s, i) => ({ id: uid(), goalId: goal.id, title: s.title, due: '', done: false, order: i, detail: s.detail || undefined, check: s.check || undefined, drill: s.drill || undefined, xp: s.xp, ...(s.rank !== undefined ? { rank: s.rank } : {}) }));
  return { plan: { ...p, goals: [...p.goals, goal], steps: [...p.steps, ...steps] }, goal };
}

export const pathSteps = (p: Plan, goalId: string) => p.steps.filter((s) => s.goalId === goalId).sort((a, b) => a.order - b.order);

// ---------- Editar un camino ----------

export const updatePath = (p: Plan, goalId: string, patch: Partial<Pick<Goal, 'title' | 'why' | 'areaId' | 'pinned'>>): Plan =>
  ({ ...p, goals: p.goals.map((g) => (g.id === goalId ? { ...g, ...patch } : g)) });

const renumber = (p: Plan, goalId: string, ordered: Step[]): Plan => {
  const pos = new Map(ordered.map((s, i) => [s.id, i]));
  return { ...p, steps: p.steps.map((s) => (s.goalId === goalId && pos.has(s.id) ? { ...s, order: pos.get(s.id)! } : s)) };
};

/** Añade un paso al final (o detrás de `afterId`). El id es nuevo: no toca las prácticas de los demás. */
export function addPathStep(p: Plan, goalId: string, title: string, afterId?: string): Plan {
  if (!title.trim()) return p;
  const list = pathSteps(p, goalId);
  const step: Step = { id: uid(), goalId, title: title.trim(), due: '', done: false, order: list.length };
  const i = afterId ? list.findIndex((s) => s.id === afterId) + 1 : list.length;
  const ordered = [...list.slice(0, i), step, ...list.slice(i)];
  const goal = p.goals.find((g) => g.id === goalId);
  const plan = { ...p, steps: [...p.steps, step], goals: goal?.status === 'cumplida' ? p.goals.map((g) => (g.id === goalId ? { ...g, status: 'activa' as const } : g)) : p.goals };
  return renumber(plan, goalId, ordered);
}

/** Sube (-1) o baja (+1) un paso. Conserva su id, su práctica y su XP. */
export function movePathStep(p: Plan, stepId: string, dir: -1 | 1): Plan {
  const step = p.steps.find((s) => s.id === stepId);
  if (!step) return p;
  const list = pathSteps(p, step.goalId);
  const i = list.findIndex((s) => s.id === stepId), j = i + dir;
  if (j < 0 || j >= list.length) return p;
  const ordered = list.slice();
  [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
  return renumber(p, step.goalId, ordered);
}

/** Reescribe un paso (título, explicación, criterio, práctica, XP). Mismo id: sus prácticas siguen. */
export const editPathStep = (p: Plan, stepId: string, patch: Partial<Pick<Step, 'title' | 'detail' | 'check' | 'drill' | 'xp'>>): Plan =>
  ({ ...p, steps: p.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)) });

/** Quita un paso y renumera los demás. Si quedan todos hechos, el camino queda cumplido. */
export function removePathStep(p: Plan, stepId: string): Plan {
  const step = p.steps.find((s) => s.id === stepId);
  if (!step) return p;
  const rest = pathSteps(p, step.goalId).filter((s) => s.id !== stepId);
  const plan = renumber({ ...p, steps: p.steps.filter((s) => s.id !== stepId) }, step.goalId, rest);
  const allDone = rest.length > 0 && rest.every((s) => s.done);
  return allDone ? { ...plan, goals: plan.goals.map((g) => (g.id === step.goalId ? { ...g, status: 'cumplida' as const } : g)) } : plan;
}

/** Pone en marcha o en pausa un camino. En pausa no sale en Hoy ni en las revisiones. */
export const setPathPaused = (p: Plan, goalId: string, paused: boolean): Plan =>
  ({ ...p, goals: p.goals.map((g) => (g.id === goalId && (g.status === 'activa' || g.status === 'pausada') ? { ...g, status: paused ? 'pausada' as const : 'activa' as const } : g)) });

/** Estado de cada paso: hechos, el primero sin hacer es el actual, el resto bloqueados. */
export function pathState(p: Plan, goalId: string): { step: Step; state: StepState }[] {
  let found = false;
  return pathSteps(p, goalId).map((step) => {
    if (step.done) return { step, state: 'hecho' as const };
    if (!found) { found = true; return { step, state: 'actual' as const }; }
    return { step, state: 'bloqueado' as const };
  });
}

export function pathProgress(p: Plan, goalId: string): { done: number; total: number; current: Step | null } {
  const st = pathState(p, goalId);
  return { done: st.filter((x) => x.state === 'hecho').length, total: st.length, current: st.find((x) => x.state === 'actual')?.step ?? null };
}

/** Superar el paso actual. Solo vale el actual; si era el último, la meta queda cumplida. */
export function completeStep(p: Plan, stepId: string, now: number): Plan {
  const step = p.steps.find((s) => s.id === stepId);
  if (!step) return p;
  const cur = pathState(p, step.goalId).find((x) => x.state === 'actual');
  if (cur?.step.id !== stepId) return p;
  const steps = p.steps.map((s) => (s.id === stepId ? { ...s, done: true, doneAt: now } : s));
  const last = pathSteps({ ...p, steps }, step.goalId).every((s) => s.done);
  return { ...p, steps, goals: last ? p.goals.map((g) => (g.id === step.goalId ? { ...g, status: 'cumplida' as const } : g)) : p.goals };
}

/** Deshacer: vuelve a bloquear este paso y todos los posteriores. */
export function undoStep(p: Plan, stepId: string): Plan {
  const step = p.steps.find((s) => s.id === stepId);
  if (!step) return p;
  const steps = p.steps.map((s) => (s.goalId === step.goalId && s.order >= step.order ? { ...s, done: false, doneAt: undefined } : s));
  return { ...p, steps, goals: p.goals.map((g) => (g.id === step.goalId && g.status === 'cumplida' ? { ...g, status: 'activa' as const } : g)) };
}

// ---------- IA opcional (Gemini, con tu propia clave guardada solo en este navegador) ----------

const KEY = 'sss:ai';
export interface AiConfig { key: string; model: string }
export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export function loadAi(): AiConfig {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { key: str(v.key), model: str(v.model) || DEFAULT_MODEL }; } catch { return { key: '', model: DEFAULT_MODEL }; }
}
export const saveAi = (c: AiConfig) => localStorage.setItem(KEY, JSON.stringify(c));

export async function generatePath(cfg: AiConfig, prompt: string): Promise<PathDraft> {
  return parsePath(await askGemini(cfg, prompt));
}

export async function generateXp(cfg: AiConfig, prompt: string, n: number): Promise<number[]> {
  return parseXp(await askGemini(cfg, prompt), n);
}

async function askGemini(cfg: AiConfig, prompt: string): Promise<string> {
  if (!cfg.key) throw new Error('Falta la clave de la API.');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }),
  });
  const body = await res.json().catch(() => null) as { error?: { message?: string }; candidates?: { content?: { parts?: { text?: string }[] } }[] } | null;
  if (!res.ok) throw new Error(`La API respondió ${res.status}: ${body?.error?.message ?? 'error desconocido'}`);
  return body?.candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('') ?? '';
}

/** Ramas del skill tree: los ámbitos de primer nivel por prioridad y, colgando, los caminos de ese ámbito o sus subámbitos. */
export function treeBranches(areas: Area[], paths: Goal[]): { area: Area | null; items: Goal[] }[] {
  const rootOf = (id: string | null): string | null => {
    let a = id ? areas.find((x) => x.id === id) : undefined;
    while (a && a.parentId) a = areas.find((x) => x.id === a!.parentId);
    return a?.id ?? null;
  };
  const byRoot = new Map<string | null, Goal[]>();
  for (const g of [...paths].sort((a, b) => a.createdAt - b.createdAt)) {
    const r = rootOf(g.areaId ?? null);
    byRoot.set(r, [...(byRoot.get(r) ?? []), g]);
  }
  const out: { area: Area | null; items: Goal[] }[] = childrenOf(areas, null).map((a) => ({ area: a, items: byRoot.get(a.id) ?? [] }));
  if (byRoot.get(null)?.length) out.push({ area: null, items: byRoot.get(null)! });
  return out;
}


/** Liga una nota a un paso (sin duplicar). */
export function addStepNote(plan: Plan, stepId: string, noteId: string): Plan {
  return { ...plan, steps: plan.steps.map((s) => (s.id === stepId && !(s.notes ?? []).includes(noteId) ? { ...s, notes: [...(s.notes ?? []), noteId] } : s)) };
}

/** Quita la nota del paso (la nota no se borra). */
export function removeStepNote(plan: Plan, stepId: string, noteId: string): Plan {
  return { ...plan, steps: plan.steps.map((s) => (s.id === stepId ? { ...s, notes: (s.notes ?? []).filter((x) => x !== noteId) } : s)) };
}

/**
 * Importa varios caminos de un JSON: {"paths":[{"skill","area","why","steps":[{title,detail,check,drill,xp,done}]}]}
 * (o un solo camino {"skill","steps"}). «area» es el id o el nombre de un ámbito. Los pasos con done=true del principio
 * quedan superados. Con activo=false el camino entra en pausa; «rango» en un paso = rango del ámbito que da. Se salta un camino si ya tienes otro con el mismo nombre.
 */
export function importPaths(p: Plan, text: string, areas: Area[], now: number): { plan: Plan; added: string[]; skipped: string[] } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('El archivo no es un JSON válido.'); }
  const o = raw as { paths?: unknown; steps?: unknown };
  const list = Array.isArray(o.paths) ? o.paths : Array.isArray(o.steps) ? [o] : null;
  if (!list) throw new Error('Falta la lista "paths".');
  const findArea = (v: string) => areas.find((a) => a.id === v || a.name.toLowerCase() === v.toLowerCase())?.id ?? null;
  let plan = p;
  const added: string[] = [], skipped: string[] = [];
  for (const item of list) {
    const x = (item ?? {}) as Record<string, unknown>;
    const title = str(x.skill) || str(x.title);
    const steps = Array.isArray(x.steps) ? x.steps.map((s) => (s ?? {}) as Record<string, unknown>).filter((s) => str(s.title)) : [];
    if (!title || steps.length < MIN_STEPS || steps.length > MAX_STEPS) { skipped.push(title || 'Sin nombre'); continue; }
    if (plan.goals.some((g) => g.path && g.status !== 'descartada' && g.title.trim().toLowerCase() === title.toLowerCase())) { skipped.push(title); continue; }
    const made = createPath(plan, {
      title, areaId: findArea(str(x.area)), why: str(x.why), deadline: '', paused: x.activo === false,
      steps: steps.map((s) => ({ title: str(s.title), detail: str(s.detail), check: str(s.check), drill: str(s.drill), xp: s.xp === undefined ? undefined : clampXp(s.xp), rank: typeof s.rango === 'number' && Number.isInteger(s.rango) && s.rango >= 1 && s.rango <= 10 ? s.rango : undefined })),
    }, now);
    plan = made.plan;
    for (const [i, s] of steps.entries()) {
      if (s.done !== true) break;
      const st = pathSteps(plan, made.goal.id)[i];
      plan = completeStep(plan, st.id, now);
    }
    added.push(title);
  }
  return { plan, added, skipped };
}
