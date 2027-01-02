import type { Area, Data, Note, Plan, Practice } from '../types';

/** Dónde viven los datos. La interfaz no sabe si es el navegador o Supabase: cambiar de uno a otro no toca pantallas. */
export interface Store {
  kind: 'local' | 'cloud';
  load(): Promise<Data>;
  /** Guarda las notas. Devuelve las que en la nube ya eran más nuevas (no se guardaron): la app las carga y conserva tu versión como copia.
   *  Lanza PartialSave (lib/sync) si solo se pudo guardar una parte. */
  saveNotes(notes: Note[]): Promise<Note[]>;
  /** Cómo están ahora en la nube unas notas (para moverlas sin pisar lo escrito en otro dispositivo). */
  freshNotes?(ids: string[]): Promise<Note[]>;
  deleteNote(id: string): Promise<void>;
  saveAreas(areas: Area[]): Promise<void>;
  /** Lanza PlanConflict (lib/sync) si otra pestaña o dispositivo guardó antes. */
  savePlan(plan: Plan): Promise<void>;
  /** El plan de la nube si es más nuevo que el último que cargaste o guardaste; si no, null. */
  refreshPlan?(): Promise<Plan | null>;
  /** Prácticas del día (una sola fuente; con cuenta, compartida con Excelsior). Días YYYY-MM-DD, ambos incluidos. */
  listPractices(from: string, to: string): Promise<Practice[]>;
  putPractice(p: Practice): Promise<void>;
  deletePractice(id: string): Promise<void>;
  setPracticeDone(id: string, doneAt: number | null): Promise<void>;
}
