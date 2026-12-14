// Reglas puras sobre las notas: crear, editar, buscar y agrupar. Sin pantalla ni almacenamiento.
import type { Note, NoteKind } from '../types';
import { dayKey, uid } from './ids';

export const KIND_LABEL: Record<NoteKind, string> = { nota: 'Nota', diario: 'Diario', idea: 'Idea' };

export function newNote(kind: NoteKind, now: number, patch: Partial<Note> = {}): Note {
  return { id: uid(), kind, title: '', html: '', tags: [], folder: '', areaIds: [], createdAt: now, updatedAt: now, ...patch };
}

/** Título de una entrada de diario: «miércoles, 9 de diciembre de 2026». */
export function journalTitle(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** La entrada de diario de hoy: la existente o una nueva (que aún no se ha guardado). */
/** Guía corta del diario (salud mental): tres preguntas. Solo se guarda si escribes algo; puedes borrarla. */
export const DIARY_TEMPLATE = '<h3>Cómo estoy</h3><p></p><h3>Qué pensamiento se repite</h3><p></p><h3>Qué hago con él</h3><p></p>';

/** Plantilla del banco de creencias: una creencia por nota, con etiqueta #creencia, en «Mente y creencias». */
export const BELIEF_TEMPLATE = '<h3>Creencia</h3><p></p><h3>De dónde viene</h3><p></p><h3>Pruebas en contra</h3><p></p><h3>Creencia nueva</h3><p></p><h3>Acción</h3><p></p>';
export const BELIEF_TAG = 'creencia';

export function journalFor(notes: Note[], now: number): { note: Note; isNew: boolean } {
  const day = dayKey(now);
  const found = notes.find((n) => n.kind === 'diario' && n.day === day);
  if (found) return { note: found, isNew: false };
  return { note: newNote('diario', now, { day, title: journalTitle(day), html: DIARY_TEMPLATE }), isNew: true };
}

export function upsertNote(notes: Note[], note: Note): Note[] {
  const i = notes.findIndex((n) => n.id === note.id);
  if (i < 0) return [note, ...notes];
  const next = notes.slice();
  next[i] = note;
  return next;
}

/** Texto plano del HTML, para buscar y para los extractos de la lista. */
export function plainText(html: string): string {
  return html.replace(/<(br|\/p|\/h\d|\/li|\/blockquote)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

export function excerpt(note: Note, max = 140): string {
  const t = plainText(note.html).replace(/\n/g, ' ');
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Búsqueda por palabras (todas deben aparecer) en título, etiquetas, carpeta y texto; sin tildes ni mayúsculas. */
export function searchNotes(notes: Note[], query: string): Note[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return notes;
  return notes.filter((n) => {
    const hay = fold(`${n.title} ${n.tags.join(' ')} ${n.folder} ${plainText(n.html)}`);
    return words.every((w) => hay.includes(w));
  });
}

/** Orden de la lista: diario por día (reciente primero); el resto por última edición. */
export function sortNotes(notes: Note[]): Note[] {
  return notes.slice().sort((a, b) => (a.kind === 'diario' && b.kind === 'diario' && a.day && b.day ? b.day.localeCompare(a.day) : b.updatedAt - a.updatedAt));
}

/** Carpetas distintas presentes, ordenadas. */
export function folders(notes: Note[]): string[] {
  return [...new Set(notes.map((n) => n.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
}

/** Ruta de carpeta limpia: sin barras repetidas ni a los lados, sin espacios sobrantes («a // b/» → «a/b»). */
export function cleanFolder(input: string): string {
  return input.split('/').map((p) => p.trim()).filter(Boolean).join('/');
}

/** ¿La nota está en esa carpeta o en una de sus subcarpetas? Carpeta vacía = todas. */
export function inFolder(n: Note, folder: string): boolean {
  return !folder || n.folder === folder || n.folder.startsWith(`${folder}/`);
}

export interface FolderNode { path: string; name: string; depth: number; count: number }

/** Árbol plano de carpetas (con sus carpetas padre aunque no tengan notas propias). `count` incluye las subcarpetas. */
export function folderTree(notes: Note[]): FolderNode[] {
  const paths = new Set<string>();
  for (const n of notes) {
    const parts = cleanFolder(n.folder).split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) paths.add(parts.slice(0, i).join('/'));
  }
  const byParts = (a: string, b: string) => {
    const x = a.split('/'), y = b.split('/');
    for (let k = 0; k < Math.min(x.length, y.length); k++) { const c = x[k].localeCompare(y[k], 'es'); if (c) return c; }
    return x.length - y.length;
  };
  const sorted = [...paths].sort(byParts);
  return sorted.map((path) => {
    const parts = path.split('/');
    return { path, name: parts[parts.length - 1], depth: parts.length - 1, count: notes.filter((n) => inFolder(n, path)).length };
  });
}

/** Renombra o mueve una carpeta (y todo lo que cuelga de ella). Devuelve solo las notas cambiadas; vacío si no procede. */
export function renameFolder(notes: Note[], from: string, to: string, now: number): Note[] {
  const dest = cleanFolder(to);
  if (!from || dest === from || dest.startsWith(`${from}/`)) return [];
  return notes.filter((n) => inFolder(n, from)).map((n) => ({ ...n, folder: dest + n.folder.slice(from.length), updatedAt: now }))
    .map((n) => ({ ...n, folder: n.folder.replace(/^\//, '') }));
}

/** Etiquetas a partir de lo que escribe el usuario: «salud, #ideas  foco» → [salud, ideas, foco]. */
export function parseTags(input: string): string[] {
  return [...new Set(input.split(/[,\s]+/).map((t) => t.replace(/^#/, '').trim()).filter(Boolean))];
}
