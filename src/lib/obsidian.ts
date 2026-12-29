// Importar un vault de Obsidian: cada .md se convierte en una nota de SSS.
// - Carpeta = la ruta dentro del vault. Título = el nombre del archivo.
// - Etiquetas = las del frontmatter (tags:) y las #etiquetas del texto.
// - Un archivo llamado YYYY-MM-DD.md (notas diarias de Obsidian) entra como entrada de diario de ese día.
// - Los [[enlaces]] y ![[adjuntos]] se conservan como texto: no se pierden y se podrán convertir más adelante.
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { Note } from '../types';
import { newNote, journalTitle } from './notes';

// «[^1]: …» es una nota al pie de Obsidian, no la dirección de un enlace: se queda como texto.
marked.use({ tokenizer: { def: (src) => (/^ {0,3}\[\^/.test(src) ? undefined : false) } });

export interface VaultFile { path: string; text: string; lastModified: number }

/** Cabecera entre dos líneas «---» exactas (también vacía). Grupo 1 = lo de dentro. */
export const FRONTMATTER = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??---[ \t]*(?:\r?\n|$)/;

/** Separa el frontmatter YAML (entre ---) del cuerpo. Solo entiende lo que hace falta: claves simples y listas. */
export function splitFrontmatter(text: string): { meta: Record<string, string | string[]>; body: string } {
  const m = FRONTMATTER.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta: Record<string, string | string[]> = {};
  let listKey: string | null = null;
  for (const raw of (m[1] ?? '').split(/\r?\n/)) {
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
    meta[key] = inline ? (inline[1].match(/\s*(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^,]+)/g) ?? []).map(unquote).filter(Boolean) : unquote(value);
  }
  return { meta, body: text.slice(m[0].length) };
}

/** Quita las comillas de un valor YAML. Solo si lo rodean: «Dijo "hola"» se queda igual. */
function unquote(v: string): string {
  const s = v.trim();
  if (/^".*"$/.test(s)) { try { return String(JSON.parse(s)).trim(); } catch { return s.slice(1, -1).trim(); } }
  return /^'.+'$/.test(s) ? s.slice(1, -1).replace(/''/g, "'").trim() : s;
}

/** #etiquetas del texto (fuera de bloques de código y sin confundir títulos «# Título»). */
export function inlineTags(body: string): string[] {
  const noCode = body.replace(/```[\s\S]*?```/g, '').replace(/^~~~[\s\S]*?^~~~/gm, '').replace(/`[^`]*`/g, '');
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
    // En una lista numerada el editor no tiene casillas: se queda como texto.
    if (li.parentElement?.nodeName !== 'UL') { box.replaceWith((box as HTMLInputElement).hasAttribute('checked') ? '[x] ' : '[ ] '); li.normalize(); continue; }
    li.setAttribute('data-type', 'taskItem');
    li.setAttribute('data-checked', String((box as HTMLInputElement).hasAttribute('checked')));
    const next = box.nextSibling;
    if (next && next.nodeType === 3) next.textContent = (next.textContent ?? '').replace(/^\s+/, '');
    box.remove();
  }
  // El editor no mezcla tareas y puntos normales en una lista: cada tramo va en la suya (al guardar se vuelven a juntar).
  for (const ul of [...doc.querySelectorAll('ul')]) {
    const items = [...ul.children], task = (li?: Element) => li?.getAttribute('data-type') === 'taskItem';
    if (!items.some(task)) continue;
    let part = ul;
    items.forEach((li, i) => {
      if (i && task(li) !== task(items[i - 1])) { const next = doc.createElement('ul'); part.after(next); part = next; }
      if (task(li)) part.setAttribute('data-type', 'taskList');
      if (part !== ul) part.append(li);
    });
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
  const metaTags = [meta.tags ?? [], meta.tag ?? []].flatMap((v) => (Array.isArray(v) ? v : v.split(/[,\s]+/)));
  const tags = [...new Set([...metaTags, ...inlineTags(body)]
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
