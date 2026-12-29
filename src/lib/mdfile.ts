// Una nota = un archivo .md en tu carpeta, como en Obsidian. Aquí se pasa de nota a archivo y de archivo a nota.
// Cabecera (frontmatter): id, tipo, día, etiquetas, ámbitos y fechas. Un archivo sin cabecera (creado en Obsidian)
// también vale: su id sale de su ruta y su tipo del nombre (YYYY-MM-DD.md = diario).
import { lexer } from 'marked';
import type { Note, NoteKind } from '../types';
import { journalTitle } from './notes';
import { FRONTMATTER, inlineTags, markdownToHtml, splitFrontmatter } from './obsidian';
import { htmlToMd, namesOf } from './markdown';
import { linkName, safeName } from './mdname';

const KINDS: NoteKind[] = ['nota', 'diario', 'idea'];

/** Carpetas que no son notas: las de Obsidian, las papeleras y las ocultas. */
export const isNotePath = (path: string) =>
  /\.md$/i.test(path) && !path.split('/').some((p) => p.startsWith('.'));

export const TRASH = '.papelera';

/** Ruta del archivo de la nota dentro de la carpeta (sin repetir otra ruta ya usada). */
export function notePath(n: Note, taken: (path: string) => boolean): string {
  const base = linkName(n) || 'Sin título';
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

/** Texto del archivo .md de una nota. `body`: el cuerpo ya escrito en Markdown. */
export function noteToFile(n: Note, notes: Note[] = [], path = '', body = `${htmlToMd(n.html, namesOf(notes))}\n`): string {
  return ['---', ...headOf(n, path, body).map(([, line]) => line), '---', ''].join('\n') + body;
}

/** Propiedades que escribe la app, por clave. */
function headOf(n: Note, path: string, body: string): [string, string][] {
  const out: [string, string][] = [['id', `id: ${n.id}`], ['tipo', `tipo: ${n.kind}`]];
  if (n.day) out.push(['dia', `dia: ${n.day}`]);
  const file = path.split('/').pop()?.replace(/\.md$/i, '');
  if (n.kind !== 'diario' && n.title && n.title !== (file || safeName(n.title))) out.push(['titulo', `titulo: ${JSON.stringify(n.title)}`]);
  // Las #etiquetas que ya están en el texto no se repiten arriba.
  const inText = new Set(inlineTags(body)), tags = n.tags.filter((t) => !inText.has(t));
  if (tags.length) out.push(['tags', `tags: ${list(tags)}`]);
  if (n.areaIds.length) out.push(['ambitos', `ambitos: ${list(n.areaIds)}`]);
  out.push(['creada', `creada: ${new Date(n.createdAt).toISOString()}`], ['editada', `editada: ${new Date(n.updatedAt).toISOString()}`]);
  return out;
}

const OWN = new Set(['id', 'tipo', 'dia', 'titulo', 'tags', 'tag', 'ambitos', 'creada', 'editada']);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v));
export function splitRaw(text: string): { head: string[]; body: string } {
  const m = FRONTMATTER.exec(text);
  return { head: m?.[1] ? m[1].split(/\r?\n/) : [], body: m ? text.slice(m[0].length) : text };
}

/** ¿Esta propiedad es tuya y no de la app, o dice ya lo mismo? Entonces se queda tal como la escribiste. */
function keepsOwn(key: string, meta: ReturnType<typeof splitFrontmatter>['meta'], n: Note, ours: string | undefined): boolean {
  const v = meta[key];
  if (key === 'tipo') return !KINDS.includes(v as NoteKind); // «tipo: libro»
  if (key === 'dia') return !isDate(v);
  if (key === 'creada' || key === 'editada') { const t = typeof v === 'string' ? Date.parse(v) : NaN; return !Number.isFinite(t) || (key === 'creada' && t === n.createdAt); }
  if (key === 'ambitos') return !!ours && list(arr(v)) === ours.slice(key.length + 2);
  if (key === 'tags' || key === 'tag') { const was = tagsOf(meta), need = ours ? arr(splitFrontmatter(`---\n${ours}\n---`).meta.tags) : []; return was.every((t) => n.tags.includes(t)) && need.every((t) => was.includes(t)); }
  return false;
}

/**
 * Reescribe un archivo que ya existía sin perder lo que la app no entiende: tus propiedades (aliases, cssclasses, un «tipo» propio…)
 * se quedan como estaban. `body` es el cuerpo ya escrito (ver mergeBody).
 */
export function rewriteFile(old: string, n: Note, path: string, body: string): string {
  const { head } = splitRaw(old), { meta } = splitFrontmatter(old);
  const ours = new Map(headOf(n, path, body)), mine = new Map(ours), rest: string[] = [];
  let skip = false;
  for (const line of head) {
    const key = /^([^\s:#-][^:]*):/.exec(line)?.[1].trim();
    if (key) {
      skip = OWN.has(key);
      const as = key === 'tag' ? 'tags' : key;
      if (skip && keepsOwn(key, meta, n, ours.get(as))) { mine.delete(as); skip = false; }
    }
    if (!skip || /^\s*(#|$)/.test(line)) rest.push(line); // tus comentarios se quedan siempre
  }
  return ['---', ...mine.values(), ...rest, '---', ''].join('\n') + body;
}

// ---------- Cuerpo: solo se reescribe lo que cambia ----------

/** Para comparar: sin líneas vacías ni espacios al final. Dentro de un bloque de código sí cuentan, y se marcan. */
function norm(md: string): string {
  let fence = '';
  const out: string[] = [];
  for (const line of md.split('\n')) {
    const m = /^(?:[\s>]|[-*+] |\d+[.)] )*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence && !(m && m[1].startsWith(fence) && !m[2].trim())) { out.push(`${line}\u0001`); continue; }
    fence = fence ? '' : m?.[1] ?? '';
    if (line.trim()) out.push(line.replace(/[ \t]+$/, ''));
  }
  return out.join('\n').trim();
}
interface Block { raw: string; gap: string; /** el bloque tal como lo escribiría la app */ canon: string }

/** Parte un Markdown en bloques (párrafo, lista, tabla…). Al unir `raw` + `gap` sale el texto original. */
function blocks(md: string, canon: (md: string) => string): { lead: string; list: Block[] } {
  let lead = '';
  const out: Block[] = [];
  for (const t of lexer(md, { gfm: true, breaks: true })) {
    const raw = t.raw.replace(/\n+$/, ''), gap = t.raw.slice(raw.length), last = out[out.length - 1];
    if (raw.trim()) out.push({ raw, gap, canon: norm(canon(raw)) });
    else if (last) last.gap += t.raw;
    else lead += t.raw;
  }
  return { lead, list: out };
}

/**
 * El cuerpo nuevo de una nota a partir del que tiene el archivo: los bloques que no tocaste quedan letra por letra
 * (tablas, avisos, comentarios, notas al pie…) y solo se escriben de nuevo los que cambiaste.
 * `canon`: cómo escribiría la app un trozo de Markdown. `lossy`: se reescribe algo que la app no sabe escribir igual.
 */
export function mergeBody(old: string, next: string, canon: (md: string) => string): { body: string; lossy: boolean } {
  const crlf = /\r\n/.test(old), src = old.replace(/\r\n/g, '\n');
  const eol = (s: string) => (crlf ? s.replace(/\n/g, '\r\n') : s);
  const a = blocks(src, canon), b = blocks(next, canon).list, A = a.list;
  const flat = (s: string) => norm(s).replace(/^[ \t]+/gm, '').replace(/^[*+] /gm, '- ').replace(/^(\d+)\) /gm, '$1. ');
  const strange = (x: Block) => flat(x.raw) !== flat(x.canon);
  const whole = { body: eol(`${next.replace(/\n+$/, '')}\n`), lossy: A.some(strange) };
  // Si el texto no se puede partir y volver a unir igual, o es enorme, no se arriesga.
  if (a.lead + A.map((x) => x.raw + x.gap).join('') !== src || A.length * b.length > 4e6) return whole;

  // Lo común más largo entre los bloques de antes y los de ahora.
  const w = b.length + 1, len = new Uint32Array((A.length + 1) * w);
  for (let i = A.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    len[i * w + j] = A[i].canon === b[j].canon ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
  }
  const out: { raw: string; at: number }[] = [];
  let lossy = false;
  for (let i = 0, j = 0; i < A.length || j < b.length;) {
    if (i < A.length && j < b.length && A[i].canon === b[j].canon) { out.push({ raw: A[i].raw, at: i }); i++; j++; }
    else if (i < A.length && !A[i].canon) { out.push({ raw: A[i].raw, at: i }); i++; } // no se ve en la app (un comentario): se queda
    else if (j < b.length && (i >= A.length || len[i * w + j + 1] >= len[(i + 1) * w + j])) { if (b[j].raw) out.push({ raw: b[j].raw, at: -1 }); j++; }
    else { lossy ||= strange(A[i]); i++; }
  }
  let body = a.lead;
  out.forEach((x, k) => {
    const y = out[k + 1], gap = x.at >= 0 ? A[x.at].gap : '';
    body += x.raw + (!y ? (x.at === A.length - 1 && x.at >= 0 ? gap : '\n') : x.at >= 0 && y.at === x.at + 1 ? gap : '\n\n');
  });
  // Última comprobación: leído otra vez, dice lo mismo que has escrito. Si no, se escribe entero.
  return norm(canon(body)) === norm(canon(next)) ? { body: eol(body), lossy } : whole;
}

/** Las etiquetas de la cabecera: Obsidian admite `tags:` y también `tag:`. */
const tagsOf = (meta: ReturnType<typeof splitFrontmatter>['meta']) => [...arr(meta.tags), ...arr(meta.tag)];
const arr = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : v.split(/[,\s]+/)).map((t) => t.replace(/^#/, '').trim()).filter(Boolean);
const time = (v: unknown, fallback: number) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : fallback; };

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
  const day = (isDate(one('dia')) ? one('dia') : undefined) ?? (kind === 'diario' && isDay ? name : undefined);
  const titulo = one('titulo');
  const title = kind === 'diario' && day ? journalTitle(day) : titulo || name;
  const tags = [...new Set([...tagsOf(meta), ...inlineTags(body)])];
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
