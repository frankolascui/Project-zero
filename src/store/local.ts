// Modo local: todo en IndexedDB de este navegador (aguanta un vault entero; localStorage se queda en ~5 MB).
import type { Area, Data, Note, Plan, Practice } from '../types';
import { EMPTY_PLAN } from '../lib/plan';
import { DEFAULT_AREAS } from '../lib/areas';
import type { Store } from './types';

const DB = 'sss', OS = 'kv';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function get<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((res, rej) => {
    const r = db.transaction(OS).objectStore(OS).get(key);
    r.onsuccess = () => res(r.result as T | undefined);
    r.onerror = () => rej(r.error);
  });
}

async function put(key: string, value: unknown): Promise<void> {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(OS, 'readwrite');
    tx.objectStore(OS).put(value, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

/** `withNotes: false` = las notas viven en otro sitio (modo carpeta). */
export function localStore(withNotes = true): Store {
  let notes: Note[] = [];
  return {
    kind: 'local',
    async load(): Promise<Data> {
      notes = withNotes ? (await get<Note[]>('notes')) ?? [] : [];
      const areas = (await get<Area[]>('areas')) ?? DEFAULT_AREAS;
      const plan = { ...EMPTY_PLAN, ...((await get<Plan>('plan')) ?? {}) };
      return { notes, areas, plan };
    },
    async saveNotes(changed) {
      if (!withNotes) return []; // nunca pisar las notas guardadas aquí con una lista parcial
      const byId = new Map(notes.map((n) => [n.id, n]));
      for (const n of changed) byId.set(n.id, n);
      notes = [...byId.values()];
      await put('notes', notes);
      return [];
    },
    async deleteNote(id) {
      if (!withNotes) return;
      notes = notes.filter((n) => n.id !== id);
      await put('notes', notes);
    },
    async saveAreas(areas) {
      await put('areas', areas);
    },
    async savePlan(plan) {
      await put('plan', plan);
    },
    async listPractices(from, to) {
      return ((await get<Practice[]>('practices')) ?? []).filter((p) => p.day >= from && p.day <= to);
    },
    async putPractice(p) {
      const all = (await get<Practice[]>('practices')) ?? [];
      const old = all.find((x) => x.id === p.id);
      await put('practices', [...all.filter((x) => x.id !== p.id), { ...p, doneAt: old?.doneAt ?? p.doneAt }]);
    },
    async deletePractice(id) {
      await put('practices', ((await get<Practice[]>('practices')) ?? []).filter((x) => x.id !== id));
    },
    async setPracticeDone(id, doneAt) {
      await put('practices', ((await get<Practice[]>('practices')) ?? []).map((x) => (x.id === id ? { ...x, doneAt } : x)));
    },
  };
}
