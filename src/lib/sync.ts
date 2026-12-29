// Reglas puras para guardar sin pisar datos entre pestañas y dispositivos.
import type { Note, Plan } from '../types';
import { uid } from './ids';

/** Otra pestaña o dispositivo guardó el plan antes: `plan` es la versión de la nube, que manda. */
export class PlanConflict extends Error {
  constructor(public plan: Plan) {
    super('El plan cambió en otro dispositivo.');
    this.name = 'PlanConflict';
  }
}

/** Se guardó una parte: `failed` = las notas que no se pudieron escribir; `newer` = las que ya habían cambiado fuera. */
export class PartialSave extends Error {
  constructor(message: string, public failed: string[], public newer: Note[]) {
    super(message);
    this.name = 'PartialSave';
  }
}

const stamp = (now: number) =>
  new Date(now).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * Tu versión de una nota que en la nube ya era más nueva. No se tira: se guarda como copia aparte.
 * Una copia del diario pasa a nota para no dejar dos entradas el mismo día.
 * Si las dos versiones dicen lo mismo, no hace falta copia.
 */
export function conflictCopy(mine: Note, theirs: Note, now: number): Note | null {
  if (mine.html === theirs.html && mine.title === theirs.title) return null;
  const { day: _day, ...rest } = mine;
  return {
    ...rest,
    id: uid(),
    kind: mine.kind === 'diario' ? 'nota' : mine.kind,
    title: `${mine.title || 'Sin título'} (copia en conflicto ${stamp(now)})`,
    tags: mine.tags.includes('conflicto') ? mine.tags : [...mine.tags, 'conflicto'],
    createdAt: now,
    updatedAt: now,
  };
}

/** Cabe en una petición keepalive (el navegador corta las de más de 64 KB). */
export const fitsKeepalive = (body: unknown) => typeof body === 'string' && body.length < 60_000;
