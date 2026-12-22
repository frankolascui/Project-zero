// Lista + documento: a la izquierda buscas y eliges, a la derecha escribes.
import { useMemo, useState, type ReactNode } from 'react';
import { useBackClose } from '../lib/back';
import type { Area, Note, NoteKind } from '../types';
import { BELIEF_TAG, KIND_LABEL, cleanFolder, excerpt, folderTree, inFolder, renameFolder, searchNotes, sortNotes } from '../lib/notes';
import { areaPath } from '../lib/areas';
import { Editor } from './Editor';

interface Props {
  title: string;
  kind: NoteFilter;
  areaId: string | null;
  notes: Note[];
  areas: Area[];
  selected: Note | null;
  onSelect: (n: Note) => void;
  onNew: (folder?: string) => void;
  /** Móvil: vuelve de la nota abierta a la lista. */
  onBack?: () => void;
  onQuickIdea?: (text: string) => void;
  onChange: (n: Note) => void;
  /** Cambia varias notas a la vez (renombrar o mover una carpeta). */
  onChangeMany: (ns: Note[]) => void;
  onDelete: (n: Note) => void;
  onClearArea: () => void;
  /** Encima del editor (p. ej. el cierre del día de Excelsior en una entrada de diario). */
  aboveEditor?: (n: Note) => ReactNode;
  /** Filtro Todas / Diario / Notas / Ideas: en SSS todo son notas, como en Obsidian. */
  kindTabs?: { value: NoteFilter; onChange: (k: NoteFilter) => void };
}

/** Tipo de nota, o «creencia» (notas con la etiqueta #creencia: tu banco de creencias). */
export type NoteFilter = NoteKind | 'creencia' | null;
const KIND_TABS: [NoteFilter, string][] = [[null, 'Todas'], ['diario', 'Diario'], ['nota', 'Notas'], ['idea', 'Ideas'], ['creencia', 'Creencias']];

export function NotesView(p: Props) {
  useBackClose(!!p.selected && !!p.onBack, () => p.onBack?.());
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState('');
  const [idea, setIdea] = useState('');
  const scoped = useMemo(() => p.notes.filter((n) => (!p.kind || (p.kind === 'creencia' ? n.tags.includes(BELIEF_TAG) : n.kind === p.kind)) && (!p.areaId || n.areaIds.includes(p.areaId))), [p.notes, p.kind, p.areaId]);
  const list = useMemo(() => sortNotes(searchNotes(scoped.filter((n) => inFolder(n, folder)), q)), [scoped, q, folder]);
  const tree = useMemo(() => folderTree(scoped), [scoped]);
  const moveFolder = () => {
    const to = window.prompt('Nuevo nombre o ruta de la carpeta (usa / para subcarpetas; vacío = sacarla a la raíz).', folder);
    if (to === null) return;
    const changed = renameFolder(p.notes, folder, to, Date.now());
    if (changed.length) { p.onChangeMany(changed); setFolder(cleanFolder(to)); }
  };

  return (
    <section className={`split${p.selected ? ' has-sel' : ''}`}>
      <aside className="list">
        <div className="list-head">
          <h1>{p.title}</h1>
          <button type="button" className="primary" onClick={() => p.onNew(folder)}>+ Nueva</button>
        </div>
        {p.kindTabs && (
          <div className="chips kind-tabs">
            {KIND_TABS.map(([k, label]) => (
              <button type="button" key={label} className={`chip${p.kindTabs!.value === k ? ' on' : ''}`} onClick={() => p.kindTabs!.onChange(k)}>{label}</button>
            ))}
          </div>
        )}
        {p.areaId && (
          <p className="filter">Ámbito: {areaPath(p.areas, p.areaId)} <button type="button" className="link" onClick={p.onClearArea}>quitar</button></p>
        )}
        {p.onQuickIdea && (
          <form onSubmit={(e) => { e.preventDefault(); if (idea.trim()) { p.onQuickIdea!(idea.trim()); setIdea(''); } }}>
            <input className="capture" value={idea} placeholder="Captura una idea y pulsa Enter" onChange={(e) => setIdea(e.target.value)} />
          </form>
        )}
        <input className="search" value={q} placeholder="Buscar…" onChange={(e) => setQ(e.target.value)} />
        {tree.length > 0 && (
          <nav className="folders" aria-label="Carpetas">
            <button type="button" className={`folder${folder === '' ? ' on' : ''}`} onClick={() => setFolder('')}>Todas las carpetas</button>
            {tree.map((f) => (
              <button type="button" key={f.path} className={`folder${folder === f.path ? ' on' : ''}`} style={{ paddingLeft: 8 + f.depth * 14 }} onClick={() => setFolder(f.path)} title={f.path}>
                <span>{f.name}</span><span className="muted">{f.count}</span>
              </button>
            ))}
            {folder && <button type="button" className="link" onClick={moveFolder}>Renombrar o mover «{folder}»</button>}
          </nav>
        )}
        <p className="muted small">{list.length === 1 ? '1 nota' : `${list.length} notas`}</p>
        <ul className="items">
          {list.map((n) => (
            <li key={n.id}>
              <button type="button" className={`item${p.selected?.id === n.id ? ' on' : ''}`} onClick={() => p.onSelect(n)}>
                <span className="item-title">{n.title || 'Sin título'}</span>
                <span className="item-sub">{!p.kind && <em>{KIND_LABEL[n.kind]} · </em>}{excerpt(n, 90) || 'Vacía'}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <div className="pane">
        {p.selected
          ? <>{p.onBack && <button type="button" className="ghost back-list" onClick={p.onBack}>← Volver</button>}{p.aboveEditor?.(p.selected)}<Editor key={p.selected.id} note={p.selected} areas={p.areas} onChange={p.onChange} onDelete={p.onDelete} /></>
          : <div className="empty"><p className="muted">Elige una nota o crea una nueva.</p></div>}
      </div>
    </section>
  );
}
