// Editor de una nota, estilo documento: título, cuerpo con formato, etiquetas y ámbitos. Guarda solo mientras escribes.
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { EditorContent, Extension, InputRule, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extension-placeholder';
import { TaskList } from '@tiptap/extension-task-list';
import { TaskItem } from '@tiptap/extension-task-item';
import type { Area, Note } from '../types';
import { KIND_LABEL, cleanFolder, folderTree, parseTags } from '../lib/notes';
import { areaPath, flatten } from '../lib/areas';
import { fileName, noteToMarkdown } from '../lib/markdown';
import { download } from './download';
import { backlinks, CLOSED_WIKI, NOTE_HREF, noteHref, suggestNotes, titleIndex, wikiQuery } from '../lib/links';
import { useNoteLinks } from './NoteLinks';

interface Props {
  note: Note;
  areas: Area[];
  onChange: (n: Note) => void;
  onDelete: (n: Note) => void;
}

export function Editor({ note, areas, onChange, onDelete }: Props) {
  // Lo último de la nota y del callback: el editor se crea una vez por nota y los lee al escribir.
  const latest = useRef(note);
  latest.current = note;
  const emit = useRef(onChange);
  emit.current = onChange;
  const [metaOpen, setMetaOpen] = useState(() => typeof matchMedia !== 'function' || !matchMedia('(max-width: 700px)').matches);
  const [tagText, setTagText] = useState(note.tags.join(', '));
  useEffect(() => setTagText(note.tags.join(', ')), [note.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const links = useNoteLinks();
  const linksRef = useRef(links);
  linksRef.current = links;
  // «[[»: qué se está buscando, dónde empieza y qué opción está marcada.
  type Wiki = { query: string; from: number; to: number; left: number; top: number; sel: number };
  const [wiki, setWiki] = useState<Wiki | null>(null);
  const wikiRef = useRef<Wiki | null>(null);
  wikiRef.current = wiki;
  const options = () => {
    const w = wikiRef.current, l = linksRef.current;
    if (!w || !l) return [] as { id: string | null; title: string }[];
    const found = suggestNotes(l.notes, w.query, latest.current.id).map((n) => ({ id: n.id as string | null, title: n.title }));
    const q = w.query.trim();
    const exact = l.notes.some((n) => n.title.trim().toLowerCase() === q.toLowerCase());
    return q && !exact ? [...found, { id: null, title: q }] : found;
  };

  // Al cerrar «]]» a mano se crea el enlace; si no existe una nota con ese título, se crea (como al elegirla).
  const closeWiki = useRef(Extension.create({
    name: 'closeWiki',
    addInputRules() {
      return [new InputRule({
        find: CLOSED_WIKI,
        handler: ({ state, range, match }) => {
          const l = linksRef.current;
          const title = match[1].trim();
          if (!l || !title) return null;
          const id = titleIndex(l.notes).get(title.toLowerCase()) ?? l.create(title);
          const link = state.schema.marks.link.create({ href: noteHref(id) });
          state.tr.replaceWith(range.from, range.to, state.schema.text((match[2] ?? title).trim(), [link])).removeStoredMark(state.schema.marks.link);
        },
      })];
    },
  })).current;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
      closeWiki,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: note.kind === 'diario' ? '¿Qué ha pasado hoy? ¿Qué piensas, qué sientes, qué has aprendido?' : 'Escribe…' }),
    ],
    content: note.html,
    onUpdate: ({ editor: e }) => { emit.current({ ...latest.current, html: e.getHTML(), updatedAt: Date.now() }); checkWiki(e); },
    onSelectionUpdate: ({ editor: e }) => checkWiki(e),
    editorProps: {
      handleKeyDown: (_view, ev) => {
        const w = wikiRef.current;
        if (!w) return false;
        const n = options().length;
        if (ev.key === 'ArrowDown') { setWiki({ ...w, sel: (w.sel + 1) % Math.max(1, n) }); return true; }
        if (ev.key === 'ArrowUp') { setWiki({ ...w, sel: (w.sel - 1 + n) % Math.max(1, n) }); return true; }
        if (ev.key === 'Escape') { setWiki(null); return true; }
        if ((ev.key === 'Enter' || ev.key === 'Tab') && n) { pickRef.current(options()[w.sel] ?? options()[0]); return true; }
        return false;
      },
    },
  }, [note.id]);

  function checkWiki(e: NonNullable<typeof editor>) {
    if (!linksRef.current) return;
    const { $from, empty } = e.state.selection;
    if (!empty) { setWiki(null); return; }
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
    const q = wikiQuery(before);
    if (q === null) { if (wikiRef.current) setWiki(null); return; }
    const pos = $from.pos;
    const c = e.view.coordsAtPos(pos);
    const box = (e.view.dom.closest('.doc') as HTMLElement | null)?.getBoundingClientRect();
    setWiki({ query: q, from: pos - q.length - 2, to: pos, left: c.left - (box?.left ?? 0), top: c.bottom - (box?.top ?? 0) + 4, sel: wikiRef.current?.query === q ? wikiRef.current.sel : 0 });
  }

  const pickRef = useRef<(o: { id: string | null; title: string }) => void>(() => {});
  pickRef.current = (o) => {
    const w = wikiRef.current, l = linksRef.current;
    if (!w || !l || !editor) return;
    const id = o.id ?? l.create(o.title);
    editor.chain().focus().deleteRange({ from: w.from, to: w.to })
      .insertContent([{ type: 'text', text: o.title, marks: [{ type: 'link', attrs: { href: noteHref(id) } }] }, { type: 'text', text: ' ' }])
      .unsetMark('link').run();
    setWiki(null);
  };

  const onDocClick = (ev: MouseEvent) => {
    const a = (ev.target as HTMLElement).closest('a');
    const href = a?.getAttribute('href') ?? '';
    if (!href.startsWith(NOTE_HREF) || !links) return;
    ev.preventDefault();
    links.open(decodeURIComponent(href.slice(NOTE_HREF.length)));
  };
  const incoming = links ? backlinks(links.notes, note.id) : [];

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => e ? {
      bold: e.isActive('bold'), italic: e.isActive('italic'), h1: e.isActive('heading', { level: 1 }), h2: e.isActive('heading', { level: 2 }),
      bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), task: e.isActive('taskList'), quote: e.isActive('blockquote'), link: e.isActive('link'),
    } : null,
  });

  const patch = (p: Partial<Note>) => onChange({ ...note, ...p, updatedAt: Date.now() });
  const toggleArea = (id: string) => patch({ areaIds: note.areaIds.includes(id) ? note.areaIds.filter((a) => a !== id) : [...note.areaIds, id] });
  const setLink = () => {
    if (!editor) return;
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('Enlace (vacío para quitarlo). Para enlazar otra nota escribe [[ en el texto.', prev ?? 'https://');
    if (url === null) return;
    if (url.trim() === '') editor.chain().focus().unsetLink().run();
    else editor.chain().focus().setLink({ href: url.trim() }).run();
  };

  const btn = (label: string, active: boolean | undefined, run: () => void, title: string) => (
    <button type="button" className={`tool${active ? ' on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={run} title={title}>{label}</button>
  );
  const ch = () => editor!.chain().focus();

  return (
    <article className="doc">
      <div className="doc-meta">
        <span className="kind">{KIND_LABEL[note.kind]}</span>
        <datalist id="folder-list">{folderTree(links?.notes ?? []).map((f) => <option key={f.path} value={f.path} />)}</datalist>
        <label className="folder-field muted">Carpeta <input value={note.folder} list="folder-list" placeholder="raíz" onChange={(e) => patch({ folder: e.target.value.replace(/^\/+/, '') })} onBlur={(e) => { const c = cleanFolder(e.target.value); if (c !== note.folder) patch({ folder: c }); }} /></label>
        <span className="muted">Editada {new Date(note.updatedAt).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}</span>
        <span className="spacer" />
        <button type="button" className="ghost" onClick={() => download(fileName(note), noteToMarkdown(note, links?.notes ?? []), 'text/markdown')}>Exportar .md</button>
        <button type="button" className="ghost danger" onClick={() => onDelete(note)}>Borrar</button>
      </div>
      <input className="doc-title" value={note.title} placeholder="Título" onChange={(e) => patch({ title: e.target.value })} />
      {editor && (
        <div className="toolbar">
          {btn('B', s?.bold, () => ch().toggleBold().run(), 'Negrita (Ctrl+B)')}
          {btn('I', s?.italic, () => ch().toggleItalic().run(), 'Cursiva (Ctrl+I)')}
          {btn('H1', s?.h1, () => ch().toggleHeading({ level: 1 }).run(), 'Título')}
          {btn('H2', s?.h2, () => ch().toggleHeading({ level: 2 }).run(), 'Subtítulo')}
          {btn('•', s?.bullet, () => ch().toggleBulletList().run(), 'Lista')}
          {btn('1.', s?.ordered, () => ch().toggleOrderedList().run(), 'Lista numerada')}
          {btn('☐', s?.task, () => ch().toggleTaskList().run(), 'Tareas')}
          {btn('❝', s?.quote, () => ch().toggleBlockquote().run(), 'Cita')}
          {btn('↗', s?.link, setLink, 'Enlace')}
        </div>
      )}
      <div className="doc-body-wrap" onClick={onDocClick}>
        <EditorContent editor={editor} className="doc-body" />
      </div>
      {wiki && options().length > 0 && (
        <ul className="wiki-pop" style={{ left: wiki.left, top: wiki.top }} role="listbox">
          {options().map((o, i) => (
            <li key={o.id ?? 'nueva'} role="option" aria-selected={i === wiki.sel}>
              <button type="button" className={i === wiki.sel ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); pickRef.current(o); }}>
                {o.id ? o.title : <>Crear nota «{o.title}»</>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {links && (
        <div className="backlinks">
          <div className="row">
            <p className="label">Enlazan aquí · {incoming.length}</p>
            <span className="spacer" />
            <button type="button" className="ghost small" onClick={() => links.graph(note.id)}>Ver grafo local</button>
          </div>
          {incoming.length > 0 && (
            <div className="chips">
              {incoming.map((n) => <button type="button" key={n.id} className="chip" onClick={() => links.open(n.id)}>{n.title || 'Sin título'}</button>)}
            </div>
          )}
        </div>
      )}
      <details className="doc-fold" open={metaOpen} onToggle={(e) => setMetaOpen(e.currentTarget.open)}>
      <summary>Ámbitos y etiquetas</summary>
      <footer className="doc-foot">
        <label className="field">
          <span>Etiquetas</span>
          <input value={tagText} placeholder="salud, ideas, foco" onChange={(e) => setTagText(e.target.value)} onBlur={() => patch({ tags: parseTags(tagText) })} />
        </label>
        <div className="field">
          <span>Ámbitos</span>
          <div className="chips">
            {flatten(areas).map((a) => (
              <button type="button" key={a.id} className={`chip${note.areaIds.includes(a.id) ? ' on' : ''}`} onClick={() => toggleArea(a.id)}>
                {a.parentId ? areaPath(areas, a.id) : a.name}
              </button>
            ))}
          </div>
        </div>
      </footer>
      </details>
    </article>
  );
}
