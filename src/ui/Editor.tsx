// Editor de una nota, estilo documento: título, cuerpo con formato, etiquetas y ámbitos. Guarda solo mientras escribes.
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { EditorContent, Extension, InputRule, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extension-placeholder';
import { TaskList } from '@tiptap/extension-task-list';
import { TaskItem } from '@tiptap/extension-task-item';
import type { Area, Note } from '../types';
import { parseTags } from '../lib/notes';
import { placeOf } from '../lib/folders';
import { TableKit } from '@tiptap/extension-table';
import { Image } from '@tiptap/extension-image';
import { Icon } from './Icon';
import { Menu, under, type MenuAt } from './Menu';
import { areaPath, flatten } from '../lib/areas';
import { fileName, noteToMarkdown } from '../lib/markdown';
import { download } from './download';
import { backlinks, CLOSED_WIKI, NOTE_HREF, noteHref, suggestNotes, titleIndex, wikiQuery } from '../lib/links';
import { slashItems, slashQuery, type SlashId } from '../lib/slash';
import { useNoteLinks } from './NoteLinks';

interface Props {
  note: Note;
  areas: Area[];
  onChange: (n: Note) => void;
  onDelete?: (n: Note) => void;
  /** Elegir otra carpeta para la nota. */
  onMove?: () => void;
  /** Ver las notas con esa etiqueta. */
  onTag?: (tag: string) => void;
  /** Solo el texto (diario de Hoy): sin título, propiedades ni enlaces. */
  bare?: boolean;
  fav?: boolean;
  onFav?: () => void;
}

/** Con ratón, los botones de formato salen al seleccionar texto; en el móvil están siempre. */
const MOUSE = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (min-width: 861px)').matches;

export function Editor({ note, areas, onChange, onDelete, onMove, onTag, bare = false, fav, onFav }: Props) {
  // Lo último de la nota y del callback: el editor se crea una vez por nota y los lee al escribir.
  const latest = useRef(note);
  latest.current = note;
  const emit = useRef(onChange);
  emit.current = onChange;
  const [tagText, setTagText] = useState('');
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const title = useRef<HTMLTextAreaElement>(null);
  // El título crece con el texto: en el móvil no se corta.
  useLayoutEffect(() => { const t = title.current; if (t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; } }, [note.title, note.id]);
  useEffect(() => { if (!note.title && note.kind !== 'diario') title.current?.focus(); }, [note.id]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // «/»: el menú de formato. `closed` recuerda dónde se cerró con Esc, para no volver a abrirlo ahí.
  type Slash = { query: string; from: number; to: number; left: number; top: number; sel: number };
  const [slash, setSlash] = useState<Slash | null>(null);
  const slashRef = useRef<Slash | null>(null);
  slashRef.current = slash;
  const closed = useRef(-1);
  const slashOptions = () => (slashRef.current ? slashItems(slashRef.current.query, !!linksRef.current) : []);
  // Botones de formato sobre el texto seleccionado (con ratón).
  const [float, setFloat] = useState<{ left: number; top: number } | null>(null);
  const pressing = useRef(false);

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

  // El texto que muestra el editor, y lo que ha escrito él: cualquier otro texto viene de fuera (Obsidian, otro dispositivo).
  const shown = useRef(note.html), own = useRef(new Set<string>());
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
      closeWiki,
      TaskList,
      // Sin botones propios, pero hay que conocerlas: lo que el editor no conoce lo borraría al escribir.
      TableKit.configure({ table: { resizable: false } }),
      Image.configure({ inline: true, allowBase64: true }),
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: note.kind === 'diario' ? '¿Qué ha pasado hoy? ¿Qué piensas, qué sientes, qué has aprendido?' : ({ editor: e }) => (e.isEmpty ? 'Escribe, o pulsa / para títulos, listas y tareas' : 'Pulsa / para dar formato') }),
    ],
    content: note.html,
    onUpdate: ({ editor: e }) => { const html = e.getHTML(); shown.current = html; own.current.add(html); emit.current({ ...latest.current, html, updatedAt: Date.now() }); checkWiki(e); checkSlash(e); },
    onSelectionUpdate: ({ editor: e }) => { checkWiki(e); checkSlash(e); checkFloat(e); },
    onFocus: ({ editor: e }) => checkFloat(e),
    onBlur: () => { setSlash(null); setFloat(null); },
    editorProps: {
      handleKeyDown: (_view, ev) => {
        const sl = slashRef.current, opts = slashOptions();
        if (sl && opts.length) {
          if (ev.key === 'ArrowDown') { setSlash({ ...sl, sel: (sl.sel + 1) % opts.length }); return true; }
          if (ev.key === 'ArrowUp') { setSlash({ ...sl, sel: (sl.sel - 1 + opts.length) % opts.length }); return true; }
          if (ev.key === 'Escape') { ev.stopPropagation(); closed.current = sl.from; setSlash(null); return true; }
          if (ev.key === 'Enter' || ev.key === 'Tab') { runSlash.current((opts[sl.sel] ?? opts[0]).id); return true; }
        }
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

  useEffect(() => {
    if (!editor || note.html === shown.current) { own.current.clear(); return; }
    if (own.current.has(note.html)) return;
    shown.current = note.html;
    editor.commands.setContent(note.html, { emitUpdate: false });
  }, [editor, note.html]);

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

  function checkSlash(e: NonNullable<typeof editor>) {
    const { $from, empty } = e.state.selection;
    const q = empty && !e.isActive('code') && !$from.parent.type.spec.code ? slashQuery($from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')) : null;
    const from = q === null ? -1 : $from.pos - q.length - 1;
    if (from !== closed.current) closed.current = -1;
    if (q === null || closed.current >= 0) { if (slashRef.current) setSlash(null); return; }
    const c = e.view.coordsAtPos(from), box = (e.view.dom.closest('.doc') as HTMLElement | null)?.getBoundingClientRect();
    // Sin sitio debajo, se abre hacia arriba.
    const height = slashItems(q, !!linksRef.current).length * 34 + 10, up = c.bottom + height > window.innerHeight - 70 && c.top > height;
    setSlash({ query: q, from, to: $from.pos, left: Math.max(0, Math.min(c.left - (box?.left ?? 0), (box?.width ?? 999) - 236)), top: (up ? c.top - height - 4 : c.bottom + 4) - (box?.top ?? 0), sel: slashRef.current?.query === q ? slashRef.current.sel : 0 });
  }
  const runSlash = useRef<(id: SlashId) => void>(() => {});
  runSlash.current = (id) => {
    const sl = slashRef.current;
    if (!sl || !editor) return;
    setSlash(null);
    const c = editor.chain().focus().deleteRange({ from: sl.from, to: sl.to });
    if (id === 'titulo') c.setHeading({ level: 1 }).run();
    else if (id === 'subtitulo') c.setHeading({ level: 2 }).run();
    else if (id === 'lista') c.toggleBulletList().run();
    else if (id === 'numeros') c.toggleOrderedList().run();
    else if (id === 'tareas') c.toggleTaskList().run();
    else if (id === 'cita') (editor.isActive('listItem') || editor.isActive('taskItem') ? c.clearNodes() : c).toggleBlockquote().run();
    else if (id === 'codigo') c.setCodeBlock().run();
    else if (id === 'separador') c.setHorizontalRule().run();
    else c.insertContent('[[').run();
  };

  function checkFloat(e: NonNullable<typeof editor>) {
    if (!MOUSE || pressing.current) return;
    const { from, to, empty } = e.state.selection;
    if (empty || !e.isFocused || !e.state.doc.textBetween(from, to).trim()) { setFloat(null); return; }
    const a = e.view.coordsAtPos(from), box = (e.view.dom.closest('.doc') as HTMLElement | null)?.getBoundingClientRect();
    if (!box) return;
    // Encima de la selección; si su principio no se ve, debajo del final, y siempre dentro de la pantalla.
    const y = a.top >= 54 ? a.top - 46 : e.view.coordsAtPos(to).bottom + 6;
    setFloat({ left: Math.max(0, Math.min(a.left - box.left, box.width - 340)), top: Math.max(8, Math.min(y, window.innerHeight - 56)) - box.top });
  }
  // Mientras arrastras para seleccionar, los botones esperan a que sueltes.
  useEffect(() => {
    if (!MOUSE || !editor) return;
    const up = () => { if (!pressing.current) return; pressing.current = false; setTimeout(() => { if (!editor.isDestroyed) checkFloat(editor); }); };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const btn = (label: ReactNode, active: boolean | undefined, run: () => void, title: string) => (
    <button type="button" className={`tool${active ? ' on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={run} title={title} aria-label={title} aria-pressed={!!active}>{label}</button>
  );
  const ch = () => editor!.chain().focus();

  const addTags = () => { const t = parseTags(tagText).filter((x) => !note.tags.includes(x)); if (t.length) patch({ tags: [...note.tags, ...t] }); setTagText(''); };
  const place = placeOf(note);
  const chosen = flatten(areas).filter((a) => note.areaIds.includes(a.id));
  const actions: MenuAt['items'] = [
    ...(onMove ? [{ label: 'Mover a…', icon: 'carpeta', run: onMove }] : []),
    ...(links ? [{ label: 'Ver en el grafo', icon: 'grafo', run: () => links.graph(note.id) }] : []),
    { label: 'Descargar .md', icon: 'datos', run: () => download(fileName(note), noteToMarkdown(note, links?.notes ?? []), 'text/markdown') },
    ...(onDelete ? [null, { label: 'Borrar', icon: 'papelera', danger: true, run: () => onDelete(note) }] : []),
  ];

  return (
    <article className={`doc${bare ? ' bare' : ''}`}>
      {!bare && (
        <>
          <div className="doc-meta">
            <button type="button" className="crumb" onClick={onMove} disabled={!onMove} title="Mover a otra carpeta"><Icon name="carpeta" /><span>{place ? place.split('/').join(' / ') : 'Sin carpeta'}</span></button>
            <span className="spacer" />
            <span className="muted small doc-date">{new Date(note.updatedAt).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            {onFav && <button type="button" className={`icon fav${fav ? ' on' : ''}`} aria-pressed={!!fav} aria-label="Favorita" title={fav ? 'Quitar de favoritos' : 'Añadir a favoritos'} onClick={onFav}><Icon name="star" /></button>}
            <button type="button" className="icon" aria-label="Acciones de la nota" onClick={(e) => setMenu({ ...under(e.currentTarget), items: actions })}><Icon name="puntos" /></button>
          </div>
          <textarea ref={title} rows={1} className="doc-title" value={note.title} placeholder="Título" aria-label="Título" onChange={(e) => patch({ title: e.target.value.replace(/\n/g, ' ') })}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); editor?.commands.focus('start'); } }} />
          <div className="doc-tags">
            {note.tags.map((t) => (
              <span key={t} className="tag"><button type="button" onClick={() => onTag?.(t)} title={`Ver notas con #${t}`}>#{t}</button><button type="button" aria-label={`Quitar #${t}`} onClick={() => patch({ tags: note.tags.filter((x) => x !== t) })}>×</button></span>
            ))}
            <input value={tagText} placeholder="+ etiqueta" aria-label="Añadir etiqueta" onChange={(e) => setTagText(e.target.value)} onBlur={addTags}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTags(); } }} />
          </div>
        </>
      )}
      {editor && (!MOUSE || float) && (
        <div className={`toolbar${MOUSE ? ' float' : ''}`} style={MOUSE ? float! : undefined} role="toolbar" aria-label="Formato">
          {btn('B', s?.bold, () => ch().toggleBold().run(), 'Negrita (Ctrl+B)')}
          {btn('I', s?.italic, () => ch().toggleItalic().run(), 'Cursiva (Ctrl+I)')}
          {btn('H1', s?.h1, () => ch().toggleHeading({ level: 1 }).run(), 'Título')}
          {btn('H2', s?.h2, () => ch().toggleHeading({ level: 2 }).run(), 'Subtítulo')}
          {btn(<Icon name="vinetas" />, s?.bullet, () => ch().toggleBulletList().run(), 'Lista')}
          {btn(<Icon name="numeros" />, s?.ordered, () => ch().toggleOrderedList().run(), 'Lista numerada')}
          {btn(<Icon name="tarea" />, s?.task, () => ch().toggleTaskList().run(), 'Tareas')}
          {btn(<Icon name="cita" />, s?.quote, () => ch().toggleBlockquote().run(), 'Cita')}
          {btn(<Icon name="enlace" />, s?.link, setLink, 'Enlace')}
        </div>
      )}
      <div className="doc-body-wrap" onClick={onDocClick} onPointerDown={() => { pressing.current = true; setFloat(null); }}>
        <EditorContent editor={editor} className="doc-body" />
      </div>
      {slash && slashOptions().length > 0 && (
        <ul className="wiki-pop slash-pop" style={{ left: slash.left, top: slash.top }} role="listbox" aria-label="Dar formato">
          {slashOptions().map((o, i) => (
            <li key={o.id} role="option" aria-selected={i === slash.sel}>
              <button type="button" className={i === slash.sel ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); runSlash.current(o.id); }}><Icon name={o.icon} />{o.label}</button>
            </li>
          ))}
        </ul>
      )}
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
      {!bare && (
        <footer className="doc-foot">
          {incoming.length > 0 && (
            <div className="field">
              <span>Enlazan aquí</span>
              <div className="chips">{incoming.map((n) => <button type="button" key={n.id} className="chip" onClick={() => links!.open(n.id)}>{n.title || 'Sin título'}</button>)}</div>
            </div>
          )}
          <details className="doc-fold">
            <summary>Ámbitos{chosen.length ? `: ${chosen.map((a) => a.name).join(', ')}` : ''}</summary>
            <div className="chips">
              {flatten(areas).map((a) => (
                <button type="button" key={a.id} className={`chip${note.areaIds.includes(a.id) ? ' on' : ''}`} aria-pressed={note.areaIds.includes(a.id)} onClick={() => toggleArea(a.id)}>
                  {a.parentId ? areaPath(areas, a.id) : a.name}
                </button>
              ))}
            </div>
          </details>
        </footer>
      )}
      {menu && <Menu at={menu} onClose={() => setMenu(null)} />}
    </article>
  );
}
