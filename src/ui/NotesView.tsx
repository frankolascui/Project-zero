// Notas: a la izquierda tu árbol de carpetas (o lo que buscas), a la derecha la nota.
import { useMemo, useState, type ReactNode } from 'react';
import { useBackClose } from '../lib/back';
import type { Area, Note } from '../types';
import { excerpt, searchNotes } from '../lib/notes';
import { allFolders, buildTree, INBOX, placeOf, starterFolders, type SortBy } from '../lib/folders';
import { areaPath } from '../lib/areas';
import { Editor } from './Editor';
import { FolderTree, noteLabel, type FolderOps } from './FolderTree';
import { Icon } from './Icon';
import { Menu, under, type MenuAt } from './Menu';

export type NewKind = 'nota' | 'diario' | 'creencia';

interface Props {
  notes: Note[];
  /** Carpetas creadas o que hay en el disco (también las vacías). */
  folders: string[];
  /** Notas en la papelera; null si las borradas van a la papelera del disco. */
  trash: Note[] | null;
  areas: Area[];
  areaId: string | null;
  onClearArea: () => void;
  selected: Note | null;
  onSelect: (n: Note) => void;
  onNew: (folder: string, kind?: NewKind) => void;
  onBack: () => void;
  onChange: (n: Note) => void;
  ops: FolderOps;
  onStarter: () => void;
  onRestore: (n: Note) => void;
  onEmptyTrash: () => void;
  onGraph: () => void;
  /** Encima del editor (p. ej. el cierre del día de Excelsior en una entrada de diario). */
  aboveEditor?: (n: Note) => ReactNode;
}

const SORT = 'pz:sort';

export function NotesView(p: Props) {
  useBackClose(!!p.selected, p.onBack);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortBy>(() => (localStorage.getItem(SORT) === 'reciente' ? 'reciente' : 'nombre'));
  const [fold, setFold] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const tree = useMemo(() => buildTree(p.notes, p.folders, sort), [p.notes, p.folders, sort]);
  const searching = !!q.trim() || !!p.areaId;
  const found = useMemo(() => (searching ? searchNotes(p.areaId ? p.notes.filter((n) => n.areaIds.includes(p.areaId!)) : p.notes, q).sort((a, b) => b.updatedAt - a.updatedAt) : []), [p.notes, p.areaId, q, searching]);
  // Una nota nueva nace junto a la que tienes abierta.
  const here = p.selected && p.selected.kind !== 'diario' ? placeOf(p.selected) : '';
  const missing = useMemo(() => { const have = new Set(allFolders(p.notes, p.folders).map((f) => f.toLowerCase())); return starterFolders(p.areas).some((f) => !have.has(f.toLowerCase())); }, [p.notes, p.folders, p.areas]);
  const favs = p.ops.favs.flatMap((id) => p.notes.find((n) => n.id === id) ?? []);
  const newFolder = () => { setQ(''); p.onClearArea(); setEditing(`c:${p.ops.create('')}`); };

  const newMenu: MenuAt['items'] = [
    { label: 'Nota', icon: 'nota', run: () => p.onNew(here) },
    { label: 'Diario de hoy', icon: 'diario', run: () => p.onNew('', 'diario') },
    { label: 'Creencia', icon: 'mente', run: () => p.onNew(here, 'creencia') },
    null,
    { label: 'Carpeta', icon: 'carpetaNueva', run: newFolder },
  ];
  const moreMenu: MenuAt['items'] = [
    { label: sort === 'nombre' ? 'Ordenar por fecha' : 'Ordenar por nombre', icon: 'mas', run: () => { const s = sort === 'nombre' ? 'reciente' : 'nombre'; localStorage.setItem(SORT, s); setSort(s); } },
    { label: 'Plegar todo', icon: 'carpeta', run: () => setFold((n) => n + 1) },
    ...(missing ? [{ label: 'Crear estructura recomendada', icon: 'carpetaNueva', run: p.onStarter }] : []),
  ];

  return (
    <section className={`split${p.selected ? ' has-sel' : ''}`}>
      <aside className="list">
        <header className="list-head">
          <h1>Notas</h1>
          <button type="button" className="icon" aria-label="Ver el grafo" title="Grafo de notas" onClick={p.onGraph}><Icon name="grafo" /></button>
          <button type="button" className="icon" aria-label="Más opciones" title="Más opciones" onClick={(e) => setMenu({ ...under(e.currentTarget), items: moreMenu })}><Icon name="puntos" /></button>
          <button type="button" className="primary small" onClick={(e) => setMenu({ ...under(e.currentTarget), items: newMenu })}>Crear</button>
        </header>
        <label className="search"><Icon name="buscar" /><input value={q} placeholder="Buscar texto o #etiqueta" aria-label="Buscar notas" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); }} />
          {q && <button type="button" className="icon" aria-label="Borrar búsqueda" onClick={() => setQ('')}><Icon name="cerrar" /></button>}</label>
        {p.areaId && <p className="filter">{areaPath(p.areas, p.areaId)} <button type="button" className="link" onClick={p.onClearArea}>Ver todas</button></p>}
        <div className="list-body">
          {searching ? (
            <ul className="items">
              {found.map((n) => (
                <li key={n.id}><button type="button" className={`item${p.selected?.id === n.id ? ' on' : ''}`} onClick={() => p.onSelect(n)}>
                  <span className="item-title">{n.title || 'Sin título'}</span>
                  <span className="item-sub">{placeOf(n) && <em>{placeOf(n)}</em>}{excerpt(n, 80)}</span>
                </button></li>
              ))}
              {!found.length && <li className="muted small pad">Ninguna nota coincide.</li>}
            </ul>
          ) : (
            <>
            {favs.length > 0 && (
              <section className="favs" aria-label="Favoritos">
                <h2>Favoritos</h2>
                {favs.map((n) => (
                  <div key={n.id} className={`tr${p.selected?.id === n.id ? ' on' : ''}`}>
                    <button type="button" className="tr-main" onClick={() => p.onSelect(n)}><Icon name="star" /><span className="tr-name">{noteLabel(n)}</span></button>
                    <button type="button" className="tr-dots" title="Quitar de favoritos" aria-label={`Quitar ${noteLabel(n)} de favoritos`} onClick={() => p.ops.toggleFav(n.id)}><Icon name="cerrar" /></button>
                  </div>
                ))}
              </section>
            )}
            <FolderTree tree={tree} selected={p.selected} onSelect={p.onSelect} ops={p.ops} fold={fold} editing={editing} setEditing={setEditing} />
            </>
          )}
          {!searching && !p.notes.length && !p.folders.length && (
            <div className="list-empty">
              <p className="muted small">Aún no hay carpetas. Crea una estructura de partida o empieza con la tuya.</p>
              <button type="button" className="secondary small" onClick={p.onStarter}>Crear estructura recomendada</button>
            </div>
          )}
          {!searching && !!p.trash?.length && (
            <div className="trash">
              <button type="button" className="tr-main" aria-expanded={showTrash} onClick={() => setShowTrash(!showTrash)}><span className={`tr-chev${showTrash ? ' open' : ''}`}><Icon name="flecha" /></span><Icon name="papelera" /><span className="tr-name">Papelera</span><span className="tr-count">{p.trash.length}</span></button>
              {showTrash && <>
                <ul>{p.trash.map((n) => <li key={n.id}><span className="tr-name">{noteLabel(n)}</span><button type="button" className="link small" onClick={() => p.onRestore(n)}>Restaurar</button></li>)}</ul>
                <button type="button" className="link small danger" onClick={p.onEmptyTrash}>Vaciar papelera</button>
              </>}
            </div>
          )}
        </div>
      </aside>
      <div className="pane">
        {p.selected
          ? <><button type="button" className="ghost back-list" onClick={p.onBack}><Icon name="flecha" />Notas</button>{p.aboveEditor?.(p.selected)}
              <Editor key={p.selected.id} note={p.selected} areas={p.areas} onChange={p.onChange} onDelete={p.ops.removeNote} fav={p.ops.favs.includes(p.selected.id)} onFav={() => p.ops.toggleFav(p.selected!.id)} onMove={() => p.ops.pickFor({ note: p.selected!.id })} onTag={(t) => { setQ(`#${t}`); if (matchMedia('(max-width: 860px)').matches) p.onBack(); }} /></>
          : <NotesHome notes={p.notes} onSelect={p.onSelect} ops={p.ops} />}
      </div>
      {menu && <Menu at={menu} onClose={() => setMenu(null)} />}
    </section>
  );
}

/** Sin nota abierta: lo que falta por ordenar y lo último que tocaste. */
function NotesHome({ notes, onSelect, ops }: { notes: Note[]; onSelect: (n: Note) => void; ops: FolderOps }) {
  const inbox = notes.filter((n) => n.folder === INBOX).sort((a, b) => a.updatedAt - b.updatedAt);
  const recent = notes.filter((n) => n.folder !== INBOX).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  if (!notes.length) return <div className="empty"><p className="muted">Pulsa «Crear» para escribir tu primera nota.</p></div>;
  return (
    <div className="notes-home">
      {inbox.length > 0 && (
        <section>
          <h2>Por ordenar en Bandeja</h2>
          <ul>{inbox.slice(0, 6).map((n) => (
            <li key={n.id}><button type="button" className="row-open" onClick={() => onSelect(n)}><span>{n.title || 'Sin título'}</span></button>
              <button type="button" className="secondary small" onClick={() => ops.pickFor({ note: n.id })}>Mover a…</button></li>
          ))}</ul>
          {inbox.length > 6 && <p className="muted small">Y {inbox.length - 6} más en la carpeta.</p>}
        </section>
      )}
      <section>
        <h2>Recientes</h2>
        <ul>{recent.map((n) => (
          <li key={n.id}><button type="button" className="row-open" onClick={() => onSelect(n)}><span>{noteLabel(n)}</span><em>{placeOf(n)}</em></button></li>
        ))}</ul>
      </section>
    </div>
  );
}
