// Importar un vault de Obsidian: cada .md se convierte en una nota de SSS.
// - Carpeta = la ruta dentro del vault. Título = el nombre del archivo.
// - Etiquetas = las del frontmatter (tags:) y las #etiquetas del texto.
// - Un archivo llamado YYYY-MM-DD.md (notas diarias de Obsidian) entra como entrada de diario de ese día.
// - Los [[enlaces]] y ![[adjuntos]] se conservan como texto: no se pierden y se podrán convertir más adelante.
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { Note } from '../types';
import { newNote, journalTitle } from './notes';

export interface VaultFile { path: string; text: string; lastModified: number }

/** Separa el frontmatter YAML (entre ---) del cuerpo. Solo entiende lo que hace falta: claves simples y listas. */
export function splitFrontmatter(text: string): { meta: Record<string, string | string[]>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta: Record<string, string | string[]> = {};
  let listKey: string | null = null;
  for (const raw of m[1].split(/\r?\n/)) {
    const item = /^\s*-\s+(.*)$/.exec(raw);
    if (item && listKey) {
      const cur = meta[listKey];
      meta[listKey] = [...(Array.isArray(cur) ? cur : []), unquote(item[1])];
      continue;
    }
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(raw);
    if (!kv) continue;
    const [, key, value] = kv;
    if (value === '') { listKey = key; meta[key] = []; continue; }
    listKey = null;
    const inline = /^\[(.*)\]$/.exec(value);
    meta[key] = inline ? inline[1].split(',').map((s) => unquote(s.trim())).filter(Boolean) : unquote(value);
  }
  return { meta, body: text.slice(m[0].length) };
}

const unquote = (s: string) => s.replace(/^["']|["']$/g, '').trim();

/** #etiquetas del texto (fuera de bloques de código y sin confundir títulos «# Título»). */
export function inlineTags(body: string): string[] {
  const noCode = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const out = new Set<string>();
  for (const m of noCode.matchAll(/(^|\s)#([\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*)/gu)) out.add(m[2]);
  return [...out];
}

/** «- [ ] tarea» de Markdown → lista de tareas del editor (TipTap). */
function taskLists(html: string): string {
  if (!html.includes('type="checkbox"')) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const box of [...doc.querySelectorAll('li > input[type="checkbox"]:first-child, li > p:first-child > input[type="checkbox"]:first-child')]) {
    const li = box.closest('li')!;
    li.setAttribute('data-type', 'taskItem');
    li.setAttribute('data-checked', String((box as HTMLInputElement).hasAttribute('checked')));
    box.parentElement?.closest('ul')?.setAttribute('data-type', 'taskList');
    const next = box.nextSibling;
    if (next && next.nodeType === 3) next.textContent = (next.textContent ?? '').replace(/^\s+/, '');
    box.remove();
  }
  return doc.body.innerHTML;
}

export function markdownToHtml(md: string): string {
  const html = marked.parse(md, { async: false, gfm: true, breaks: true }) as string;
  return taskLists(DOMPurify.sanitize(html));
}

export function fileToNote(f: VaultFile): Note {
  const parts = f.path.replace(/\\/g, '/').split('/').filter(Boolean);
  const file = parts.pop() ?? 'Sin título.md';
  // Si el usuario eligió la carpeta del vault, la primera parte es el nombre del vault: no es una carpeta interna.
  const folder = parts.slice(1).join('/');
  const name = file.replace(/\.md$/i, '');
  const { meta, body } = splitFrontmatter(f.text);
  const metaTags = meta.tags ?? meta.tag ?? [];
  const tags = [...new Set([...(Array.isArray(metaTags) ? metaTags : String(metaTags).split(/[,\s]+/)), ...inlineTags(body)]
    .map((t) => t.replace(/^#/, '').trim()).filter(Boolean))];
  const ts = f.lastModified || Date.now();
  const isDay = /^\d{4}-\d{2}-\d{2}$/.test(name);
  return newNote(isDay ? 'diario' : 'nota', ts, {
    title: isDay ? journalTitle(name) : name,
    day: isDay ? name : undefined,
    html: markdownToHtml(body),
    tags,
    folder,
  });
}

/** Ignora lo que no es una nota: la carpeta .obsidian, la papelera y archivos que no son .md. */
export const isNoteFile = (path: string) => /\.md$/i.test(path) && !/(^|\/)\.(obsidian|trash)\//.test(path.replace(/\\/g, '/'));

export function importVault(files: VaultFile[]): Note[] {
  return files.filter((f) => isNoteFile(f.path)).map(fileToNote);
}

/** Para no duplicar al importar dos veces: descarta las que ya existen (misma carpeta, título y tipo). */
export function onlyNew(existing: Note[], incoming: Note[]): Note[] {
  const key = (n: Note) => `${n.kind}|${n.folder}|${n.title}`.toLowerCase();
  const seen = new Set(existing.map(key));
  return incoming.filter((n) => !seen.has(key(n)));
}
