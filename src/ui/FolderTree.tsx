// Árbol de carpetas y notas, como en Obsidian: desplegar, arrastrar, renombrar en el sitio y menú con clic derecho o «⋯».
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Note } from '../types';
import { DIARY, INBOX, isSystem, joinPath, nameOf, parentOf, placeOf, within, type TreeFolder } from '../lib/folders';
import { Icon } from './Icon';
import { Menu, under, type MenuAt, type MenuItem } from './Menu';

export interface FolderOps {
  /** Crea una carpeta con un nombre libre dentro de otra y devuelve su ruta. */
  create: (parent: string) => string;
  /** Devuelve la ruta final (la misma si no se pudo). */
  rename: (path: string, name: string) => string;
  move: (path: string, parent: string) => string;
  remove: (path: string) => void;
  moveNote: (id: string, folder: string) => void;
  removeNote: (n: Note) => void;
  renameNote: (n: Note, title: string) => void;
  /** Abre el buscador de carpetas para elegir destino. */
  pickFor: (what: { note: string } | { folder: string }) => void;
  newNote: (folder: string) => void;
  favs: string[];
  toggleFav: (id: string) => void;
}

type Drag = { kind: 'note' | 'folder'; id: string };
type Row = { kind: 'folder'; f: TreeFolder } | { kind: 'note'; n: Note; depth: number } | { kind: 'more'; path: string; depth: number; left: number };
const OPEN = 'pz:open-folders', DIARY_SHOWN = 14;
const readOpen = (): Set<string> => { try { const v = JSON.parse(localStorage.getItem(OPEN) ?? '[]'); return new Set(Array.isArray(v) ? v : []); } catch { return new Set(); } };
const shortDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: day.slice(0, 4) === String(new Date().getFullYear()) ? undefined : 'numeric' }).replace(/[.,]/g, '');
export const noteLabel = (n: Note) => (n.kind === 'diario' && n.day ? shortDay(n.day) : n.title || 'Sin título');

export function FolderTree({ tree, selected, onSelect, ops, fold, editing, setEditing }: {
  tree: TreeFolder; selected: Note | null; onSelect: (n: Note) => void; ops: FolderOps;
  /** Cada vez que sube, se pliegan todas. */
  fold: number;
  editing: string | null; setEditing: (key: string | null) => void;
}) {
  const [open, setOpen] = useState(readOpen);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [allDays, setAllDays] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const hover = useRef<{ path: string; t: ReturnType<typeof setTimeout> } | null>(null);

  const change = (f: (s: Set<string>) => void) => setOpen((cur) => {
    const next = new Set(cur); f(next);
    try { localStorage.setItem(OPEN, JSON.stringify([...next])); } catch { /* sin espacio */ }
    return next;
  });
  const reveal = (path: string) => change((s) => { for (let p = path; p; p = parentOf(p)) s.add(p); });
  const toggle = (path: string) => change((s) => { if (!s.delete(path)) s.add(path); });

  useEffect(() => { if (fold) change((s) => s.clear()); }, [fold]); // eslint-disable-line react-hooks/exhaustive-deps
  // La nota abierta siempre se ve en el árbol (también si llegas desde un enlace o el buscador).
  const place = selected ? placeOf(selected) : '';
  useEffect(() => { if (selected && place) reveal(place); }, [selected?.id, place]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (editing?.startsWith('c:')) reveal(parentOf(editing.slice(2))); }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const out: Row[] = [];
    const add = (f: TreeFolder) => {
      for (const sub of f.folders) { out.push({ kind: 'folder', f: sub }); if (open.has(sub.path)) add(sub); }
      const days = f.path === DIARY && !allDays ? Math.max(DIARY_SHOWN, f.notes.findIndex((n) => n.id === selected?.id) + 1) : Infinity;
      for (const n of f.notes.slice(0, days)) out.push({ kind: 'note', n, depth: f.depth + 1 });
      if (f.notes.length > days) out.push({ kind: 'more', path: f.path, depth: f.depth + 1, left: f.notes.length - days });
    };
    add(tree);
    return out;
  }, [tree, open, allDays, selected?.id]);

  const noteMenu = (n: Note): MenuAt['items'] => [
    { label: ops.favs.includes(n.id) ? 'Quitar de favoritos' : 'Añadir a favoritos', icon: 'star', run: () => ops.toggleFav(n.id) },
    { label: 'Mover a…', icon: 'carpeta', run: () => ops.pickFor({ note: n.id }) },
    ...(n.kind === 'diario' ? [] : [{ label: 'Renombrar', icon: 'lapiz', hint: 'F2', run: () => setEditing(`n:${n.id}`) } as MenuItem]),
    null,
    { label: 'Borrar', icon: 'papelera', danger: true, hint: 'Supr', run: () => ops.removeNote(n) },
  ];
  const folderMenu = (path: string): MenuAt['items'] => [
    { label: 'Nota nueva aquí', icon: 'nueva', run: () => { reveal(path); ops.newNote(path); } },
    { label: 'Subcarpeta', icon: 'carpetaNueva', run: () => setEditing(`c:${ops.create(path)}`) },
    ...(isSystem(path) ? [] : [
      null,
      { label: 'Renombrar', icon: 'lapiz', hint: 'F2', run: () => setEditing(`c:${path}`) },
      { label: 'Mover a…', icon: 'carpeta', run: () => ops.pickFor({ folder: path }) },
      null,
      { label: 'Borrar carpeta', icon: 'papelera', danger: true, hint: 'Supr', run: () => ops.remove(path) },
    ] as (MenuItem | null)[]),
  ];

  // ---------- Arrastrar ----------
  const canDrop = (to: string) => !!drag && (drag.kind === 'folder' ? !within(to, drag.id) && parentOf(drag.id) !== to : true);
  const stopHover = () => { if (hover.current) clearTimeout(hover.current.t); hover.current = null; };
  const dropProps = (to: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canDrop(to)) return;
      e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move';
      if (over !== to) setOver(to);
      if (to && !open.has(to) && hover.current?.path !== to) { stopHover(); hover.current = { path: to, t: setTimeout(() => reveal(to), 600) }; }
    },
    onDrop: (e: React.DragEvent) => {
      if (!drag || !canDrop(to)) return;
      e.preventDefault(); e.stopPropagation(); stopHover(); setOver(null); setDrag(null);
      if (drag.kind === 'note') ops.moveNote(drag.id, to); else { const p = ops.move(drag.id, to); if (open.has(drag.id)) reveal(p); }
      if (to) reveal(to);
    },
  });
  const dragProps = (d: Drag, can = true) => (can ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', d.id); setDrag(d); },
    onDragEnd: () => { stopHover(); setDrag(null); setOver(null); },
  } : {});

  // ---------- Teclado ----------
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT' || e.ctrlKey || e.metaKey) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
    if (!el) return;
    const i = Number(el.dataset.row), r = rows[i];
    const focus = (k: number) => box.current?.querySelector<HTMLElement>(`[data-row="${k}"] .tr-main`)?.focus();
    const stop = () => e.preventDefault();
    if (e.key === 'ArrowDown') { stop(); focus(i + 1); }
    else if (e.key === 'ArrowUp') { stop(); focus(i - 1); }
    else if (r?.kind === 'folder' && ((e.key === 'ArrowRight' && !open.has(r.f.path)) || (e.key === 'ArrowLeft' && open.has(r.f.path)))) { stop(); toggle(r.f.path); }
    else if (e.key === 'ArrowLeft' && r && r.kind !== 'more') { stop(); const up = r.kind === 'folder' ? parentOf(r.f.path) : placeOf(r.n); focus(rows.findIndex((x) => x.kind === 'folder' && x.f.path === up)); }
    else if (e.key === 'F2' && r?.kind === 'folder' && !isSystem(r.f.path)) { stop(); setEditing(`c:${r.f.path}`); }
    else if (e.key === 'F2' && r?.kind === 'note' && r.n.kind !== 'diario') { stop(); setEditing(`n:${r.n.id}`); }
    else if (e.key === 'Delete' && r?.kind === 'folder' && !isSystem(r.f.path)) { stop(); ops.remove(r.f.path); }
    else if (e.key === 'Delete' && r?.kind === 'note') { stop(); ops.removeNote(r.n); }
  };

  const openMenu = (e: React.MouseEvent, title: string, items: MenuAt['items'], from?: Element) => {
    e.preventDefault(); e.stopPropagation();
    setMenu({ title, items, ...(from ? under(from) : { x: e.clientX, y: e.clientY }) });
  };

  return (
    <div ref={box} className={`tree-view${over === '' && drag ? ' drop' : ''}`} role="tree" aria-label="Carpetas y notas" onKeyDown={onKeyDown} {...dropProps('')}>
      {rows.map((r, i) => {
        if (r.kind === 'more') return <button key={`more-${r.path}`} type="button" className="tr-more" style={{ '--d': r.depth } as React.CSSProperties} onClick={() => setAllDays(true)}>Ver {r.left} días más</button>;
        const folder = r.kind === 'folder', path = folder ? r.f.path : placeOf(r.n), depth = folder ? r.f.depth : r.depth;
        const key = folder ? `c:${path}` : `n:${r.n.id}`, label = folder ? r.f.name : noteLabel(r.n);
        const isOpen = folder && open.has(path), on = !folder && selected?.id === r.n.id;
        const items = () => (folder ? folderMenu(path) : noteMenu(r.n));
        const moving = drag && (drag.kind === 'folder' ? folder && drag.id === path : !folder && drag.id === r.n.id);
        return (
          <div key={key} data-row={i} role="treeitem" aria-level={depth + 1} aria-expanded={folder ? isOpen : undefined} aria-selected={on}
            className={`tr${folder ? ' is-folder' : ''}${on ? ' on' : ''}${over && drag && folder && over === path ? ' drop' : ''}${moving ? ' moving' : ''}`} style={{ '--d': depth } as React.CSSProperties}
            {...dragProps(folder ? { kind: 'folder', id: path } : { kind: 'note', id: r.n.id }, editing !== key && !(folder && isSystem(path)))} {...dropProps(path)}
            onContextMenu={(e) => openMenu(e, label, items())}>
            {editing === key
              ? <NameInput icon={folder ? 'carpeta' : 'nota'} value={folder ? r.f.name : r.n.title} label={folder ? 'Nombre de la carpeta' : 'Título de la nota'} onDone={(v) => {
                  setEditing(null);
                  if (v === null) return;
                  if (folder) { const p = ops.rename(path, v); if (isOpen) reveal(p); } else ops.renameNote(r.n, v);
                }} />
              : <button type="button" className="tr-main" title={folder ? path : r.n.title} onClick={() => (folder ? toggle(path) : onSelect(r.n))}>
                  {folder ? <><span className={`tr-chev${isOpen ? ' open' : ''}`}><Icon name="flecha" /></span><Icon name={path === INBOX ? 'bandeja' : path === DIARY ? 'diario' : 'carpeta'} /></> : <span className="tr-chev" />}
                  <span className="tr-name">{label}</span>
                  {folder && r.f.count > 0 && <span className="tr-count">{r.f.count}</span>}
                </button>}
            {folder && path !== DIARY && editing !== key && <button type="button" className="tr-dots tr-plus" tabIndex={-1} title="Nota nueva aquí" aria-label={`Nota nueva en ${label}`} onClick={() => { reveal(path); ops.newNote(path); }}><Icon name="anadir" /></button>}
            {editing !== key && <button type="button" className="tr-dots" tabIndex={-1} aria-label={`Acciones de ${label}`} onClick={(e) => openMenu(e, label, items(), e.currentTarget)}><Icon name="puntos" /></button>}
          </div>
        );
      })}
      {menu && <Menu at={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

function NameInput({ value, label, icon, onDone }: { value: string; label: string; icon: string; onDone: (v: string | null) => void }) {
  const [v, setV] = useState(value);
  const done = useRef(false);
  const end = (x: string | null) => { if (done.current) return; done.current = true; onDone(x && x.trim() && x.trim() !== value ? x.trim() : null); };
  return (
    <span className="tr-edit"><Icon name={icon} />
      <input autoFocus value={v} aria-label={label} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} onBlur={() => end(v)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') end(v); if (e.key === 'Escape') end(null); }} />
    </span>
  );
}

/** Nombre libre para una carpeta nueva dentro de `parent`. */
export function freeName(existing: string[], parent: string): string {
  const used = new Set(existing.filter((p) => parentOf(p) === parent).map((p) => nameOf(p).toLowerCase()));
  let name = 'Carpeta nueva';
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `Carpeta nueva ${i}`;
  return joinPath(parent, name);
}
