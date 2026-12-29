// Enlaces entre notas estilo Obsidian. En el HTML, un enlace interno es <a href="#nota/ID">texto</a>:
// apunta al id, así que renombrar una nota no lo rompe. Los [[Título]] importados se convierten aquí.
import type { Note } from '../types';
import { linkName } from './mdname';

export const NOTE_HREF = '#nota/';
export const noteHref = (id: string) => `${NOTE_HREF}${encodeURIComponent(id)}`;

const HREF_RE = /href="#nota\/([^"]+)"/g;

/** Ids de las notas a las que enlaza este HTML (sin repetir). */
export function linkTargets(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(HREF_RE)) out.add(decodeURIComponent(m[1]));
  return [...out];
}

/** Notas que enlazan a `id`, de la más reciente a la más antigua. */
export const backlinks = (notes: Note[], id: string): Note[] =>
  notes.filter((n) => n.id !== id && linkTargets(n.html).includes(id)).sort((a, b) => b.updatedAt - a.updatedAt);

/** Lo que va tras «[[» antes del cursor, si estás escribiendo un enlace. */
export function wikiQuery(textBefore: string): string | null {
  const m = /\[\[([^[\]\n]{0,80})$/.exec(textBefore);
  return m ? m[1] : null;
}

/** Un [[Título]], [[Título|alias]] o [[Título#sección]] recién cerrado al final de lo escrito. */
export const CLOSED_WIKI = /(?<![![])\[\[([^[\]|#\n]+)(?:#[^[\]|\n]*)?(?:\|([^[\]\n]+))?\]\]$/;

/** Notas que encajan con lo escrito tras «[[»: primero las que empiezan así, luego las que lo contienen. */
export function suggestNotes(notes: Note[], query: string, exclude: string | null, max = 6): Note[] {
  const q = query.trim().toLowerCase();
  const named = notes.filter((n) => n.id !== exclude && n.title.trim());
  if (!q) return named.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, max);
  const starts = named.filter((n) => n.title.toLowerCase().startsWith(q));
  const has = named.filter((n) => !n.title.toLowerCase().startsWith(q) && n.title.toLowerCase().includes(q));
  return [...starts, ...has].slice(0, max);
}

const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
/** Cómo se busca el destino de un [[enlace]]: sin mayúsculas ni «.md». */
export const linkKey = (s: string) => s.trim().replace(/\.md$/i, '').toLowerCase();
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Convierte [[Título]], [[Título|alias]] y [[Título#sección]] en enlaces internos si existe una nota con ese título
 * (sin distinguir mayúsculas). Solo en texto: no toca etiquetas, enlaces ni código. Los que no encuentran nota se quedan.
 */
export function resolveWikiLinks(html: string, byTitle: Map<string, string>): string {
  if (!html.includes('[[')) return html;
  let skip = 0; // dentro de <a>, <code> o <pre>
  return html.split(/(<[^>]+>)/).map((part) => {
    if (part.startsWith('<')) {
      const m = /^<(\/?)(a|code|pre)\b/i.exec(part);
      if (m) skip += m[1] ? -1 : 1;
      return part;
    }
    if (skip > 0) return part;
    return part.replace(/(!?)\[\[([^[\]|#\n]+)(?:#[^[\]|\n]*)?(?:\|([^[\]\n]+))?\]\]/g, (all, bang: string, target: string, alias?: string) => {
      if (bang) return all; // ![[adjunto]]: se queda como texto
      const id = byTitle.get(linkKey(unesc(target)));
      return id ? `<a href="${noteHref(id)}">${esc((alias ?? target).trim())}</a>` : all;
    });
  }).join('');
}

/**
 * Nombre → id de nota. Vale lo mismo que en Obsidian: la ruta («Libros/Meditaciones»), el nombre del archivo (en el diario,
 * la fecha) y, además, el título. `pathOf`: ruta real del archivo, si la hay.
 */
export const titleIndex = (notes: Note[], pathOf: (id: string) => string | undefined = () => undefined) => {
  const m = new Map<string, string>();
  const add = (name: string, id: string) => { const k = linkKey(name); if (k && !m.has(k)) m.set(k, id); };
  const list = notes.slice().sort((a, b) => a.createdAt - b.createdAt)
    .map((n) => { const path = pathOf(n.id)?.replace(/\.md$/i, ''); return { n, path, base: path?.split('/').pop() ?? linkName(n) }; });
  for (const { n, path, base } of list) add(path ?? (n.folder ? `${n.folder}/${base}` : base), n.id);
  for (const { n, base } of list) add(base, n.id);
  for (const { n } of list) add(n.title, n.id);
  return m;
};

/** Cambia el destino de los [[enlaces]] de un texto Markdown y deja lo demás letra por letra (no toca el código). */
export function retarget(md: string, to: (target: string) => string | null): string {
  const code = '^[ \\t>]*(`{3,}|~{3,})[^\\n]*\\n[\\s\\S]*?(?:^[ \\t>]*\\1|(?![\\s\\S]))|```[\\s\\S]*?```|`[^`\\n]*`';
  const link = '\\[\\[([^[\\]|#\\n\\\\]+)(?=(?:#[^[\\]|\\n]*)?(?:\\\\?\\|[^[\\]\\n]*)?\\]\\])';
  return md.replace(new RegExp(`${code}|${link}`, 'gm'), (all, _fence, target?: string) => {
    const next = target === undefined ? null : to(target);
    return next === null ? all : `[[${next}`;
  });
}

/** Convierte los [[ ]] de todas las notas. Devuelve solo las que cambiaron. */
export function resolveAll(notes: Note[], now: number): Note[] {
  const idx = titleIndex(notes);
  const out: Note[] = [];
  for (const n of notes) {
    const html = resolveWikiLinks(n.html, idx);
    if (html !== n.html) out.push({ ...n, html, updatedAt: now });
  }
  return out;
}
