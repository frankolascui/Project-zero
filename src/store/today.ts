// Prácticas del día con cuenta: tabla public.sss_today (ver supabase/schema.sql), compartida con Excelsior.
// SSS crea y borra las filas. Excelsior las muestra en Hoy y escribe `done_at`. SSS también puede marcarlas.
import type { Practice } from '../types';
import { sb } from './cloud';

interface Row { id: string; day: string; goal_id: string; step_id: string; path_title: string; title: string; drill: string; xp: number; done_at: string | null }

const toPractice = (r: Row): Practice => ({
  id: r.id, day: r.day, goalId: r.goal_id, stepId: r.step_id, pathTitle: r.path_title, title: r.title,
  drill: r.drill, xp: r.xp, doneAt: r.done_at ? Date.parse(r.done_at) : null,
});

const missing = (m: string) => /sss_today|Could not find the table|does not exist/i.test(m);
const fail = (m: string): never => {
  throw new Error(missing(m) ? 'Falta la tabla sss_today: ejecuta supabase/schema.sql en Supabase.' : m);
};

export async function listPractices(userId: string, from: string, to: string): Promise<Practice[]> {
  const { data, error } = await sb().from('sss_today').select('id, day, goal_id, step_id, path_title, title, drill, xp, done_at')
    .eq('user_id', userId).gte('day', from).lte('day', to);
  if (error) fail(error.message);
  return ((data ?? []) as Row[]).map(toPractice);
}

/** Crea o actualiza la práctica sin tocar `done_at` (si Excelsior ya la marcó, sigue hecha). */
export async function putPractice(userId: string, p: Practice): Promise<void> {
  const { error } = await sb().from('sss_today').upsert({
    user_id: userId, id: p.id, day: p.day, goal_id: p.goalId, step_id: p.stepId, path_title: p.pathTitle,
    title: p.title, drill: p.drill, xp: p.xp, updated_at: new Date().toISOString(),
  });
  if (error) fail(error.message);
}

export async function deletePractice(userId: string, id: string): Promise<void> {
  const { error } = await sb().from('sss_today').delete().eq('user_id', userId).eq('id', id);
  if (error) fail(error.message);
}

export async function setPracticeDone(userId: string, id: string, doneAt: number | null): Promise<void> {
  const { error } = await sb().from('sss_today')
    .update({ done_at: doneAt ? new Date(doneAt).toISOString() : null, updated_at: new Date().toISOString() })
    .eq('user_id', userId).eq('id', id);
  if (error) fail(error.message);
}
