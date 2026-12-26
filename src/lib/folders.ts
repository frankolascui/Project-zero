// Carpetas: una sola manera de ordenar las notas, como en Obsidian. Funciones puras, sin pantalla ni almacenamiento.
// Una carpeta es una ruta («Libros/Filosofía»). Existe si tiene notas o si está en la lista de carpetas creadas.
import type { Area, Note } from '../types';
import { cleanFolder } from './notes';

/** Lo que capturas sin pensar dónde va. Se ordena después. */
export const INBOX = 'Bandeja';
/** Las entradas de diario sin carpeta se muestran aquí. */
export const DIARY = 'Diario';
/** Las notas borradas pasan a colgar de aquí hasta que vacías la papelera (sin carpeta de PC conectada). */
export const TRASH = '.papelera';

/** Bandeja y Diario las usa la app: no se renombran, mueven ni borran. */
export const isSystem = (path: string) => path === INBOX || path === DIARY;

export const inTrash = (n: Note) => n.folder === TRASH || n.folder.startsWith(`${TRASH}/`);
export const trashed = (n: Note, now: number): Note => ({ ...n, folder: n.folder ? `${TRASH}/${n.folder}` : TRASH, updatedAt: now });
export const restored = (n: Note, now: number): Note => ({ ...n, folder: n.folder.slice(TRASH.length + 1), updatedAt: now });

/** Carpeta en la que se ve la nota. */
export const placeOf = (n: Note) => n.folder || (n.kind === 'diario' ? DIARY : '');

export const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const joinPath = (parent: string, name: string) => (parent ? `${parent}/${name}` : name);
export const within = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Nombre de una carpeta válido también en Windows. Vacío si no queda nada. */
export const folderName = (s: string) => s.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 80);

/** Todas las carpetas que existen: las creadas, las de las notas y sus carpetas padre. */
export function allFolders(notes: Note[], made: string[]): string[] {
  const out = new Set<string>();
  for (const raw of [...made, ...notes.map(placeOf)]) {
    const parts = cleanFolder(raw).split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) out.add(parts.slice(0, i).join('/'));
  }
  return [...out];
}

export type SortBy = 'nombre' | 'reciente';
export interface TreeFolder { path: string; name: string; depth: number; folders: TreeFolder[]; notes: Note[]; /** notas aquí y en sus subcarpetas */ count: number }

const byName = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });

/** El árbol completo. La raíz tiene ruta vacía. Bandeja y Diario van primero. */
export function buildTree(notes: Note[], made: string[], sort: SortBy = 'nombre'): TreeFolder {
  const root: TreeFolder = { path: '', name: '', depth: -1, folders: [], notes: [], count: 0 };
  const at = new Map<string, TreeFolder>([['', root]]);
  for (const path of allFolders(notes, made).sort((a, b) => a.split('/').length - b.split('/').length)) {
    const parent = at.get(parentOf(path))!;
    const f: TreeFolder = { path, name: nameOf(path), depth: parent.depth + 1, folders: [], notes: [], count: 0 };
    parent.folders.push(f);
    at.set(path, f);
  }
  for (const n of notes) at.get(cleanFolder(placeOf(n)))!.notes.push(n);
  const rank = (f: TreeFolder) => (f.path === INBOX ? 0 : f.path === DIARY ? 1 : 2);
  const finish = (f: TreeFolder): number => {
    f.folders.sort((a, b) => rank(a) - rank(b) || byName(a.name, b.name));
    f.notes.sort((a, b) => (a.kind === 'diario' && b.kind === 'diario' && a.day && b.day ? b.day.localeCompare(a.day)
      : sort === 'reciente' || f.path === INBOX ? b.updatedAt - a.updatedAt : byName(a.title || 'Sin título', b.title || 'Sin título')));
    f.count = f.notes.length + f.folders.reduce((t, x) => t + finish(x), 0);
    return f.count;
  };
  finish(root);
  return root;
}

/** Ámbito de una carpeta: el del nombre de ámbito más profundo de su ruta («Áreas/Salud y biología/Sueño» → salud). */
export function areaOfFolder(areas: Area[], folder: string): string | null {
  for (const part of folder.split('/').reverse()) {
    const a = areas.find((x) => same(x.name, part));
    if (a) return a.id;
  }
  return null;
}

/** Pasa una nota a otra carpeta. Si la carpeta es de un ámbito, lo añade. Una idea ordenada pasa a ser nota. */
export function moveNote(n: Note, to: string, areas: Area[], now: number): Note {
  const folder = cleanFolder(to), area = areaOfFolder(areas, folder);
  return {
    ...n, folder, updatedAt: now,
    kind: n.kind === 'idea' && folder !== INBOX ? 'nota' : n.kind,
    areaIds: area && !n.areaIds.includes(area) ? [...n.areaIds, area] : n.areaIds,
  };
}

/** Si otro dispositivo cambió la nota después de cargarla aquí, al moverla manda su texto: de aquí solo sale el sitio. */
export const rebased = (mine: Note, theirs: Note, loadedAt: number): Note =>
  (theirs.updatedAt > loadedAt ? { ...theirs, folder: mine.folder, kind: mine.kind, areaIds: mine.areaIds, updatedAt: Math.max(mine.updatedAt, theirs.updatedAt + 1) } : mine);

/** «Deshacer» un cambio de sitio: vuelve la carpeta, no el texto escrito mientras tanto. */
export const putBackNote = (before: Note, current: Note | undefined, now: number): Note =>
  ({ ...(current ?? before), folder: before.folder, kind: before.kind, areaIds: before.areaIds, updatedAt: now });

export type FolderChange = { notes: Note[]; folders: string[]; path: string } | { error: string };

/**
 * Cambia la ruta de una carpeta (renombrar o mover) con todo lo que cuelga de ella.
 * `folders` = la lista completa de carpetas después del cambio: ninguna desaparece por quedarse vacía.
 */
export function relocateFolder(notes: Note[], made: string[], from: string, to: string, now: number): FolderChange {
  const all = allFolders(notes, made), dest = cleanFolder(to);
  if (isSystem(from)) return { error: `«${from}» la usa la app y no se puede cambiar.` };
  if (!dest || dest === from) return { notes: [], folders: all, path: from };
  if (within(dest, from)) return { error: 'Una carpeta no puede ir dentro de sí misma.' };
  if (all.some((p) => same(p, dest) && p !== from)) return { error: `Ya hay una carpeta «${nameOf(dest)}» ahí.` };
  const swap = (p: string) => (within(p, from) ? dest + p.slice(from.length) : p);
  return {
    notes: notes.filter((n) => within(n.folder, from)).map((n) => ({ ...n, folder: swap(n.folder), updatedAt: now })),
    folders: all.map(swap), path: dest,
  };
}

/** Carpetas de partida: qué va en cada una se decide con una pregunta, no con etiquetas ni tipos. */
export function starterFolders(areas: Area[]): string[] {
  const top = areas.filter((a) => a.parentId === null).sort((a, b) => a.order - b.order).map((a) => folderName(a.name)).filter(Boolean);
  return [INBOX, DIARY, 'Proyectos', 'Áreas', ...top.map((a) => `Áreas/${a}`), 'Recursos', 'Archivo'];
}
