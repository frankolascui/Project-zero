// Modo cuenta: el mismo proyecto de Supabase que Excelsior (misma cuenta), con tablas propias de SSS.
// Las tablas se crean una vez con supabase/schema.sql.
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { Area, Data, Note, Plan } from '../types';
import { EMPTY_PLAN } from '../lib/plan';
import { DEFAULT_AREAS } from '../lib/areas';
import { fitsKeepalive, PlanConflict } from '../lib/sync';
import type { Store } from './types';
import { deletePractice, listPractices, putPractice, setPracticeDone } from './today';

// Valores públicos (los mismos que usa Excelsior): la seguridad la dan las reglas por fila de cada tabla.
const URL: string = import.meta.env.VITE_SUPABASE_URL ?? 'https://hvymuwscxxhsaymfkaup.supabase.co';
const KEY: string = import.meta.env.VITE_SUPABASE_ANON_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh2eW11d3NjeHhoc2F5bWZrYXVwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTEyODk1ODQsImV4cCI6MjEwNjg2NTU4NH0.dqOBdJz2R4yTb7OszJxdq7bwmwpDX7FZsGpM7KxZ4nw';

// keepalive: un guardado lanzado al ocultar o cerrar la pestaña termina aunque la página se vaya.
// El navegador solo lo admite en cuerpos de menos de 64 KB; los grandes van sin él.
const keepaliveFetch: typeof fetch = (input, init) =>
  fetch(input, init && fitsKeepalive(init.body) ? { ...init, keepalive: true } : init);

let client: SupabaseClient | null = null;
export const sb = () => (client ??= createClient(URL, KEY, { auth: { storageKey: 'sss-auth' }, global: { fetch: keepaliveFetch } }));

export async function currentSession(): Promise<Session | null> {
  const { data } = await sb().auth.getSession();
  return data.session;
}

// Acceso igual que Excelsior: email → código de un solo uso escrito en la app (sin contraseña ni enlace).
function friendly(err: { message: string; code?: string }, step: 'send' | 'verify'): string {
  const m = `${err.code ?? ''} ${err.message}`;
  if (/rate|too many|seconds/i.test(m)) return 'Has pedido demasiados códigos. Espera un poco y vuelve a intentarlo.';
  if (step === 'verify' && /expired|invalid|token|otp/i.test(m)) return 'Código incorrecto o caducado. Pide uno nuevo.';
  if (/fetch|network|load failed/i.test(m)) return 'No se pudo conectar con el servidor. Revisa tu conexión.';
  return `Algo falló al conectar con el servidor. (${err.message})`;
}

export async function sendCode(email: string): Promise<string | null> {
  const { error } = await sb().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  return error ? friendly(error, 'send') : null;
}

export async function verifyCode(email: string, code: string): Promise<string | null> {
  const { error } = await sb().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  return error ? friendly(error, 'verify') : null;
}

// Solo este navegador: sin scope, Supabase cierra la sesión en todas partes (también en Excelsior y otros dispositivos).
export const signOut = () => sb().auth.signOut({ scope: 'local' });

const BATCH = 200;

// Faltan las funciones o la columna de versión (aún no se ejecutó el SQL del 2026-12-12): se guarda como antes.
const missingFunction = (e: { message: string; code?: string }) => e.code === 'PGRST202' || e.code === '42883' || /Could not find the function/i.test(e.message);
const missingColumn = (e: { message: string; code?: string }) => e.code === '42703' || /column .*rev.* does not exist/i.test(e.message);

const missingTable = (e: { message: string; code?: string }) => e.code === '42P01' || e.code === 'PGRST205' || /relation .* does not exist|Could not find the table/i.test(e.message);

function explain(error: { message: string; code?: string } | null): never | void {
  if (!error) return;
  if (missingTable(error)) {
    throw new Error('Faltan las tablas de SSS en Supabase: ejecuta supabase/schema.sql en el SQL Editor.');
  }
  throw new Error(error.message);
}

/** `withNotes: false` = las notas viven en otro sitio (modo carpeta): no se descargan al entrar. */
export function cloudStore(userId: string, withNotes = true): Store {
  let planTable = true;
  /** Versión del plan que tienes cargada; null = la columna aún no existe (SQL viejo). */
  let rev: number | null = 0;
  let safeSave = true; // false = faltan las funciones de guardado seguro: se guarda como antes

  async function readPlan(): Promise<Plan> {
    let row: { plan: unknown; rev?: number } | null = null;
    const first = await sb().from('sss_plan').select('plan, rev').eq('user_id', userId).maybeSingle();
    if (first.error && missingColumn(first.error)) {
      rev = null;
      const old = await sb().from('sss_plan').select('plan').eq('user_id', userId).maybeSingle();
      if (old.error && missingTable(old.error)) planTable = false;
      else explain(old.error);
      row = old.data;
    } else if (first.error && missingTable(first.error)) {
      planTable = false;
    } else {
      explain(first.error);
      row = first.data;
      rev = Number(first.data?.rev ?? 0);
    }
    return { ...EMPTY_PLAN, ...((row?.plan as Plan | undefined) ?? {}) };
  }

  async function plainUpsertNotes(changed: Note[]) {
    for (let i = 0; i < changed.length; i += BATCH) {
      const rows = changed.slice(i, i + BATCH).map((n) => ({ user_id: userId, id: n.id, data: n, updated_at: new Date(n.updatedAt).toISOString() }));
      const { error } = await sb().from('sss_notes').upsert(rows);
      explain(error);
    }
  }

  return {
    kind: 'cloud',
    async load(): Promise<Data> {
      const notes: Note[] = [];
      for (let from = 0; withNotes; from += 1000) {
        const { data, error } = await sb().from('sss_notes').select('data').eq('user_id', userId).range(from, from + 999);
        explain(error);
        notes.push(...(data ?? []).map((r) => r.data as Note));
        if (!data || data.length < 1000) break;
      }
      const { data: tree, error } = await sb().from('sss_tree').select('areas').eq('user_id', userId).maybeSingle();
      explain(error);
      // La tabla del plan llegó después: si aún no existe, el resto de la app sigue funcionando.
      const plan = await readPlan();
      return { notes, areas: (tree?.areas as Area[] | undefined) ?? DEFAULT_AREAS, plan };
    },
    async saveNotes(changed) {
      if (!safeSave) { await plainUpsertNotes(changed); return []; }
      const stale: string[] = [];
      for (let i = 0; i < changed.length; i += BATCH) {
        const rows = changed.slice(i, i + BATCH).map((n) => ({ id: n.id, data: n, updated_at: new Date(n.updatedAt).toISOString() }));
        const { data, error } = await sb().rpc('sss_save_notes', { p_rows: rows });
        if (error && missingFunction(error)) { safeSave = false; await plainUpsertNotes(changed.slice(i)); return []; }
        explain(error);
        stale.push(...((data as string[] | null) ?? []));
      }
      if (!stale.length) return [];
      const { data, error } = await sb().from('sss_notes').select('data').eq('user_id', userId).in('id', stale);
      explain(error);
      return (data ?? []).map((r) => r.data as Note);
    },
    async freshNotes(ids) {
      const out: Note[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await sb().from('sss_notes').select('data').eq('user_id', userId).in('id', ids.slice(i, i + 100));
        explain(error);
        out.push(...(data ?? []).map((r) => r.data as Note));
      }
      return out;
    },
    async deleteNote(id) {
      const { error } = await sb().from('sss_notes').delete().eq('user_id', userId).eq('id', id);
      explain(error);
    },
    async saveAreas(areas) {
      const { error } = await sb().from('sss_tree').upsert({ user_id: userId, areas, updated_at: new Date().toISOString() });
      explain(error);
    },
    async savePlan(plan) {
      if (!planTable) throw new Error('Falta la tabla sss_plan: ejecuta de nuevo supabase/schema.sql en Supabase.');
      if (safeSave && rev !== null) {
        const { data, error } = await sb().rpc('sss_save_plan', { p_plan: plan, p_rev: rev });
        if (!error) {
          if (data === null || data === undefined) throw new PlanConflict(await readPlan());
          rev = Number(data);
          return;
        }
        if (!missingFunction(error)) explain(error);
        safeSave = false;
      }
      const { error } = await sb().from('sss_plan').upsert({ user_id: userId, plan, updated_at: new Date().toISOString() });
      explain(error);
    },
    listPractices: (from, to) => listPractices(userId, from, to),
    putPractice: (p) => putPractice(userId, p),
    deletePractice: (id) => deletePractice(userId, id),
    setPracticeDone: (id, doneAt) => setPracticeDone(userId, id, doneAt),
    async refreshPlan() {
      if (!planTable || rev === null) return null;
      const { data, error } = await sb().from('sss_plan').select('rev').eq('user_id', userId).maybeSingle();
      if (error) return null; // sin red: ya se comprobará al guardar
      if (Number(data?.rev ?? 0) <= rev) return null;
      return readPlan();
    },
  };
}

/** Lee (solo lectura) la partida de Excelsior de la misma cuenta. SSS nunca escribe en ella. */
export async function readExcelsiorState(userId: string): Promise<unknown | null> {
  const { data, error } = await sb().from('saves').select('state').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.state ?? null;
}

/** Lee (solo lectura) las noches de Excelsior Health (esquema health) de la misma cuenta. Sin acceso, devuelve []. */
export async function readExcelsiorNights(userId: string): Promise<unknown[]> {
  try {
    const { data, error } = await sb().schema('health').from('nights').select('data,deleted').eq('user_id', userId).order('fecha', { ascending: false }).limit(120);
    if (error || !data) return [];
    return (data as { data: unknown; deleted?: boolean }[]).filter((r) => !r.deleted).map((r) => r.data);
  } catch { return []; }
}
