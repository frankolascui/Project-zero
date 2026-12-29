// Exportar a Markdown: tus notas nunca quedan atrapadas en SSS.
import TurndownService from 'turndown';
import type { Note } from '../types';
import { linkName, safeName } from './mdname';

const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });

/** Nombre de archivo de una nota por su id: es a lo que enlaza Obsidian. */
export type NameOf = (id: string) => string | undefined;
export const namesOf = (notes: Note[]): NameOf => { const m = new Map(notes.map((n) => [n.id, linkName(n)])); return (id) => m.get(id); };
// Los enlaces entre notas salen como [[archivo]] (o [[archivo|texto]] si el texto es otro), como en Obsidian.
let nameOf: NameOf = () => undefined;
td.addRule('wikilink', {
  filter: (node) => node.nodeName === 'A' && (node.getAttribute('href') ?? '').startsWith('#nota/'),
  replacement: (content, node) => {
    const id = decodeURIComponent(((node as HTMLElement).getAttribute('href') ?? '').slice('#nota/'.length));
    const text = (node.textContent ?? '').trim(), name = nameOf(id) || safeName(text);
    if (!name) return content;
    const pipe = (node as HTMLElement).closest?.('td, th') ? '\\|' : '|';
    return text && text !== name ? `[[${name}${pipe}${text}]]` : `[[${name}]]`;
  },
});

// Una dirección suelta sigue suelta: sin esto saldría como [https://…](https://…).
td.addRule('url', {
  filter: (node) => node.nodeName === 'A' && /^https?:\/\/[^\s<>()*]+[\w/]$/.test(node.textContent ?? '') && node.textContent === node.getAttribute('href'),
  replacement: (_c, node) => node.textContent ?? '',
});

type El = HTMLElement;
const isTasks = (list: Element) => list.getAttribute('data-type') === 'taskList';
/** Dos listas seguidas del mismo tipo se unirían al leerlas: cada una usa un signo distinto (- y *, 1. y 1)). */
function second(list: Element): boolean {
  let odd = false;
  for (let p = list.previousElementSibling; p && p.nodeName === list.nodeName && isTasks(p) === isTasks(list); p = p.previousElementSibling) odd = !odd;
  return odd;
}
/** Puntos normales y tareas seguidos: en el archivo son una sola lista. */
const joins = (a: Element | null, b: Element | null) => !!a && !!b && a.nodeName === 'UL' && b.nodeName === 'UL' && isTasks(a) !== isTasks(b);
/** Lo de dentro de un punto, con su sangría. Sin líneas vacías si solo hay texto y listas. */
function inner(content: string, li: El, pad = '    '): string {
  const simple = !li.querySelector('pre, blockquote, table, hr, h1, h2, h3, h4, h5, h6')
    && [li, ...li.querySelectorAll('li')].every((x) => x.querySelectorAll(':scope > p, :scope > div > p').length < 2);
  const text = content.replace(/^\n+|\n+$/g, '');
  return (simple ? text.replace(/\n{2,}(?=[ \t]*(?:[-*]|\d+[.)]) )/g, '\n') : text).replace(/\n(?=.)/g, `\n${pad}`);
}
td.addRule('list', {
  filter: ['ul', 'ol'],
  replacement: (content, node) => {
    const list = node as El, li = list.parentElement?.nodeName === 'LI' && list.parentElement.lastElementChild === list;
    return `${li || joins(list.previousElementSibling, list) ? '\n' : '\n\n'}${content.replace(/\n+$/, '')}${li ? '' : joins(list, list.nextElementSibling) ? '\n' : '\n\n'}`;
  },
});

// «- uno», no «-   uno» (lo que trae el conversor): así lo escribe Obsidian.
td.addRule('item', {
  filter: (node) => node.nodeName === 'LI' && (node as HTMLElement).getAttribute('data-type') !== 'taskItem',
  replacement: (content, node, options) => {
    const list = node.parentNode as HTMLElement | null, ordered = list?.nodeName === 'OL';
    const alt = !!list && second(list);
    const mark = ordered ? `${Number(list!.getAttribute('start') ?? 1) + Array.prototype.indexOf.call(list!.children, node)}${alt ? ')' : '.'} ` : `${alt ? '*' : options.bulletListMarker} `;
    // Si el punto empieza con código, la sangría es la justa: la de más se metería dentro del código.
    const text = inner(content, node as El, (node as El).firstElementChild?.nodeName === 'PRE' ? ' '.repeat(mark.length) : undefined);
    return `${mark}${ordered ? text.replace(/^\\\[([ xX])\\\](?= )/, '[$1]') : text}${node.nextSibling ? '\n' : ''}`;
  },
});

// Listas de tareas del editor (TipTap) ↔ «- [ ]» / «- [x]» de Markdown.
td.addRule('taskItem', {
  filter: (node) => node.nodeName === 'LI' && (node as HTMLElement).getAttribute('data-type') === 'taskItem',
  replacement: (content, node) => {
    const done = (node as HTMLElement).getAttribute('data-checked') === 'true';
    const list = node.parentNode as El | null;
    return `${list && second(list) ? '*' : '-'} [${done ? 'x' : ' '}] ${inner(content, node as El)}\n`;
  },
});
td.addRule('taskCheckbox', { filter: (node) => node.nodeName === 'LABEL' && !!(node as HTMLElement).closest?.('li[data-type="taskItem"]'), replacement: () => '' });

// Tablas de Markdown (el conversor no las trae): sin esto, una tabla acaba en párrafos sueltos.
td.addRule('cell', { filter: ['th', 'td'], replacement: (c) => ` ${c.trim().replace(/\s*\n\s*/g, '<br>').replace(/(?<!\\)\|/g, '\\|')} |` });
td.addRule('tr', {
  filter: 'tr',
  replacement: (c, node) => {
    const row = node as HTMLTableRowElement, first = row.closest('table')?.querySelector('tr') === row;
    return `\n|${c}${first ? `\n|${' --- |'.repeat(row.children.length)}` : ''}`;
  },
});
td.addRule('tableParts', { filter: ['thead', 'tbody', 'tfoot'], replacement: (c) => c });
td.addRule('table', { filter: 'table', replacement: (c) => `\n\n${c.replace(/^\n+/, '')}\n\n` });

// Lo que Obsidian entiende y el conversor escaparía: [[enlaces]], ![[adjuntos]], > [!avisos], ==resaltado== y $fórmulas$.
const plain = td.escape.bind(td), raw = (s: string) => s.replace(/\\([\\`*_[\]#+\-.!~=>|])/g, '$1');
td.escape = (text) => plain(text)
  .replace(/!?\\\[\\\[.+?\\\]\\\]/g, raw)
  .replace(/^(\s*)\\\[(![\w-]+)\\\]/, '$1[$2]')
  .replace(/(^|\s)#[\p{L}\p{N}\\_/-]+/gu, raw)
  .replace(/\\\[(\^[^\]\s]+)\\\]/g, '[$1]')
  .replace(/^\\==/, '==')
  .replace(/\$(?=\S)[^$\n]*\S\$/g, raw);

/** HTML del editor → Markdown. */
export function htmlToMd(html: string, names: NameOf = () => undefined): string {
  nameOf = names;
  return td.turndown(html || '');
}

/** `notes`: todas las notas, para escribir los enlaces internos con el nombre actual de su nota. */
export function noteToMarkdown(n: Note, notes: Note[] = []): string {
  const fm = ['---', `tipo: ${n.kind}`];
  if (n.day) fm.push(`dia: ${n.day}`);
  if (n.tags.length) fm.push(`tags: [${n.tags.join(', ')}]`);
  if (n.areaIds.length) fm.push(`ambitos: [${n.areaIds.join(', ')}]`);
  fm.push(`creada: ${new Date(n.createdAt).toISOString()}`, '---', '');
  return `${fm.join('\n')}${htmlToMd(n.html, namesOf(notes))}\n`;
}

/** Nombre del archivo al descargar o exportar. */
export function fileName(n: Note): string {
  return `${linkName(n) || 'Sin título'}.md`;
}
