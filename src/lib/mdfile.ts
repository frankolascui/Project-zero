// Una nota = un archivo .md en tu carpeta, como en Obsidian. Aquí se pasa de nota a archivo y de archivo a nota.
// Cabecera (frontmatter): id, tipo, día, etiquetas, ámbitos y fechas. Un archivo sin cabecera (creado en Obsidian)
// también vale: su id sale de su ruta y su tipo del nombre (YYYY-MM-DD.md = diario).
import type { Note, NoteKind } from '../types';
import { journalTitle } from './notes';
import { inlineTags, markdownToHtml, splitFrontmatter } from './obsidian';
import { noteBody } from './markdown';

const KINDS: NoteKind[] = ['nota', 'diario', 'idea'];

/** Carpetas que no son notas: las de Obsidian, las papeleras y las ocultas. */
export const isNotePath = (path: string) =>
  /\.md$/i.test(path) && !path.split('/').some((p) => p.startsWith('.'));

export const TRASH = '.papelera';

/** Nombre de archivo seguro en Windows y Mac (sin extensión). */
export function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|#^[\]]/g, '-').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 120);
}

/** Ruta del archivo de la nota dentro de la carpeta (sin repetir otra ruta ya usada). */
export function notePath(n: Note, taken: (path: string) => boolean): string {
  const base = safeName(n.kind === 'diario' && n.day ? n.day : n.title) || 'Sin título';
  const dir = n.folder ? `${n.folder}/` : '';
  let path = `${dir}${base}.md`;
  for (let i = 2; taken(path); i++) path = `${dir}${base} (${i}).md`;
  return path;
}

/** Id estable para un archivo que aún no lo tiene (creado fuera): sale de su ruta. */
export function idFromPath(path: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < path.length; i++) {
    const c = path.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `f${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

const list = (xs: string[]) => `[${xs.map((x) => (/[,[\]#:]/.test(x) ? JSON.stringify(x) : x)).join(', ')}]`;

/** Texto del archivo .md de una nota. `notes` sirve para escribir los enlaces con el título actual. */
export function noteToFile(n: Note, notes: Note[] = [], path = ''): string {
  const fm = ['---', `id: ${n.id}`, `tipo: ${n.kind}`];
  if (n.day) fm.push(`dia: ${n.day}`);
  const file = path.split('/').pop()?.replace(/\.md$/i, '');
  if (n.kind !== 'diario' && n.title && n.title !== (file ?? safeName(n.title))) fm.push(`titulo: ${JSON.stringify(n.title)}`);
  if (n.tags.length) fm.push(`tags: ${list(n.tags)}`);
  if (n.areaIds.length) fm.push(`ambitos: ${list(n.areaIds)}`);
  fm.push(`creada: ${new Date(n.createdAt).toISOString()}`, `editada: ${new Date(n.updatedAt).toISOString()}`, '---', '');
  return `${fm.join('\n')}${noteBody(n, notes)}`;
}

const OWN = new Set(['id', 'tipo', 'dia', 'titulo', 'tags', 'tag', 'ambitos', 'creada', 'editada']);
const splitRaw = (text: string) => { const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text); return { head: m ? m[1].split(/\r?\n/) : [], body: m ? text.slice(m[0].length) : text }; };

/**
 * Reescribe un archivo que ya existía sin perder lo que la app no entiende: las propiedades de Obsidian (aliases, cssclasses…)
 * siempre se quedan, y con `keepBody` (el texto no cambió: solo carpeta, título o etiquetas) el cuerpo queda letra por letra.
 */
export function rewriteFile(old: string, n: Note, notes: Note[], path: string, keepBody: boolean): string {
  const { head, body } = splitRaw(old), extra: string[] = [];
  let mine = false;
  for (const line of head) {
    const key = /^([^\s:#-][^:]*):/.exec(line)?.[1].trim();
    if (key) mine = OWN.has(key);
    if (!mine) extra.push(line);
  }
  const next = splitRaw(noteToFile(n, notes, path));
  return ['---', ...next.head, ...extra, '---', ''].join('\n') + (keepBody ? body : next.body);
}

const norm = (md: string) => md.replace(/\r/g, '').replace(/^(\s*)[*+] /gm, '$1- ').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').trim();
/** ¿La app sabe volver a escribir este archivo igual? Si no, al editarlo se guarda antes el original. */
export const isLossless = (old: string, html: string, n: Note, notes: Note[]) => norm(splitRaw(old).body) === norm(noteBody({ ...n, html }, notes));

const arr = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : v.split(/[,\s]+/)).map((t) => t.replace(/^#/, '').trim()).filter(Boolean);
const time = (v: unknown, fallback: number) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : fallback; };
const unjson = (v: string) => { try { return v.startsWith('"') ? String(JSON.parse(v)) : v; } catch { return v; } };

/** Nota a partir de un archivo. Los [[enlaces]] quedan como texto: se convierten después con todas las notas (links.ts). */
export function fileToNote(path: string, text: string, lastModified: number): Note {
  const parts = path.split('/');
  const name = (parts.pop() ?? '').replace(/\.md$/i, '');
  const folder = parts.join('/');
  const { meta, body } = splitFrontmatter(text);
  const one = (k: string) => { const v = meta[k]; return typeof v === 'string' ? v : undefined; };
  const isDay = /^\d{4}-\d{2}-\d{2}$/.test(name);
  const tipo = one('tipo') as NoteKind | undefined;
  const kind: NoteKind = tipo && KINDS.includes(tipo) ? tipo : isDay ? 'diario' : 'nota';
  const day = one('dia') ?? (kind === 'diario' && isDay ? name : undefined);
  const titulo = one('titulo');
  const title = kind === 'diario' && day ? journalTitle(day) : titulo ? unjson(titulo) : name;
  const tags = [...new Set([...arr(meta.tags ?? meta.tag), ...inlineTags(body)])];
  const updatedAt = time(one('editada'), lastModified);
  return {
    id: one('id') || idFromPath(path),
    kind, title, day,
    html: markdownToHtml(body),
    tags,
    folder,
    areaIds: arr(meta.ambitos),
    createdAt: time(one('creada'), updatedAt),
    // Si lo editaste fuera (Obsidian), cuenta la fecha del archivo.
    updatedAt: Math.max(updatedAt, lastModified),
  };
}
