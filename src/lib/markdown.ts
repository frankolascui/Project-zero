// Exportar a Markdown: tus notas nunca quedan atrapadas en SSS.
import TurndownService from 'turndown';
import type { Note } from '../types';

const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });

// Los enlaces entre notas salen como [[Título]] (o [[Título|texto]]), como en Obsidian.
let titleOf: (id: string) => string | undefined = () => undefined;
td.addRule('wikilink', {
  filter: (node) => node.nodeName === 'A' && (node.getAttribute('href') ?? '').startsWith('#nota/'),
  replacement: (content, node) => {
    const id = decodeURIComponent(((node as HTMLElement).getAttribute('href') ?? '').slice('#nota/'.length));
    const title = titleOf(id) ?? content;
    return content && content !== title ? `[[${title}|${content}]]` : `[[${title}]]`;
  },
});

// Listas de tareas del editor (TipTap) ↔ «- [ ]» / «- [x]» de Markdown.
td.addRule('taskItem', {
  filter: (node) => node.nodeName === 'LI' && (node as HTMLElement).getAttribute('data-type') === 'taskItem',
  replacement: (content, node) => {
    const done = (node as HTMLElement).getAttribute('data-checked') === 'true';
    const text = content.replace(/^\n+|\n+$/g, '').replace(/\n/gm, '\n    ');
    return `- [${done ? 'x' : ' '}] ${text}\n`;
  },
});
td.addRule('taskCheckbox', { filter: (node) => node.nodeName === 'LABEL' && !!(node as HTMLElement).closest?.('li[data-type="taskItem"]'), replacement: () => '' });

/** Cuerpo en Markdown de una nota (sin cabecera). */
export function noteBody(n: Note, notes: Note[] = []): string {
  const byId = new Map(notes.map((x) => [x.id, x.title]));
  titleOf = (id) => byId.get(id) || undefined;
  return `${td.turndown(n.html || '')}\n`;
}

/** `notes`: todas las notas, para escribir los enlaces internos con el título actual de su nota. */
export function noteToMarkdown(n: Note, notes: Note[] = []): string {
  const byId = new Map(notes.map((x) => [x.id, x.title]));
  titleOf = (id) => byId.get(id) || undefined;
  const fm = ['---', `tipo: ${n.kind}`];
  if (n.day) fm.push(`dia: ${n.day}`);
  if (n.tags.length) fm.push(`tags: [${n.tags.join(', ')}]`);
  if (n.areaIds.length) fm.push(`ambitos: [${n.areaIds.join(', ')}]`);
  fm.push(`creada: ${new Date(n.createdAt).toISOString()}`, '---', '');
  return `${fm.join('\n')}${td.turndown(n.html || '')}\n`;
}

/** Nombre de archivo seguro para Windows y Mac. */
export function fileName(n: Note): string {
  const base = (n.kind === 'diario' && n.day ? n.day : n.title || 'Sin título').replace(/[\\/:*?"<>|]/g, '-').trim();
  return `${base || 'Sin título'}.md`;
}
