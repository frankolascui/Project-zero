// Skill tree: tus ámbitos por prioridad, sus subámbitos, y bajo cada uno las metas y todo lo que puedes hacer.
// Aquí eliges qué va a hoy y a esta semana. No hay puntuaciones.
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Area, Note, Plan } from '../types';
import { addArea, childrenOf, moveArea, removeArea, renameArea } from '../lib/areas';
import { dayKey } from '../lib/ids';
import { mondayOf } from '../lib/plan';
import { Routine } from './Routine';
import { Paths } from './Paths';

import type { Practice } from '../types';

interface Props {
  practices: Practice[];
  onPractice: (stepId: string, day: string) => void;
  onDeletePath: (goalId: string) => void;
  areas: Area[];
  notes: Note[];
  plan: Plan;
  onChange: (areas: Area[]) => void;
  onPlan: (p: Plan) => void;
  onOpenArea: (id: string) => void;
  /** Base de cada ámbito (hábitos de Excelsior y fase Base/Estable), debajo del árbol. */
  base?: ReactNode;
  initialTab?: 'caminos' | 'ambitos' | 'rutina';
}

const PlanCtx = createContext<{ plan: Plan; onPlan: (p: Plan) => void; today: string; monday: string } | null>(null);

export function SkillTree({ areas, notes, plan, practices, onPractice, onDeletePath, onChange, onPlan, onOpenArea, base, initialTab }: Props) {
  const today = dayKey(Date.now());
  const count = (id: string) => notes.filter((n) => n.areaIds.includes(id)).length;
  const [tab, setTab] = useState<'caminos' | 'ambitos' | 'rutina'>(initialTab ?? 'caminos');
  return (
    <section className={`page${tab === 'rutina' ? ' wide' : ''}`}>
      <header className="page-head">
        <h1>Skill tree</h1>
        <p className="muted">{tab === 'caminos'
          ? 'Caminos paso a paso: cada habilidad se abre nivel a nivel, como en Duolingo.'
          : tab === 'rutina'
            ? 'Tu rutina de gym. Edita cualquier celda; se guarda sola.'
            : 'Tus ámbitos por prioridad y su base de hábitos. Pulsa uno para ver sus notas.'}</p>
        <div className="chips">
          <button type="button" className={`chip${tab === 'caminos' ? ' on' : ''}`} onClick={() => setTab('caminos')}>Caminos</button>
          <button type="button" className={`chip${tab === 'ambitos' ? ' on' : ''}`} onClick={() => setTab('ambitos')}>Ámbitos</button>
          <button type="button" className={`chip${tab === 'rutina' ? ' on' : ''}`} onClick={() => setTab('rutina')}>Rutina</button>
        </div>
      </header>
      {tab === 'rutina' ? <Routine plan={plan} onPlan={onPlan} /> : tab === 'caminos' ? <Paths areas={areas} plan={plan} onPlan={onPlan} practices={practices} onPractice={onPractice} onDeletePath={onDeletePath} /> : (
      <PlanCtx.Provider value={{ plan, onPlan, today, monday: mondayOf(today) }}>
      <ol className="tree">
        {childrenOf(areas, null).map((a, i) => (
          <Node key={a.id} area={a} areas={areas} depth={0} rank={i + 1} count={count} onChange={onChange} onOpenArea={onOpenArea} />
        ))}
      </ol>
      {base}
      </PlanCtx.Provider>
      )}
    </section>
  );
}

interface NodeProps { area: Area; areas: Area[]; depth: number; rank: number; count: (id: string) => number; onChange: (a: Area[]) => void; onOpenArea: (id: string) => void }

function Node({ area, areas, depth, rank, count, onChange, onOpenArea }: NodeProps) {
  const [adding, setAdding] = useState('');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(area.name);
  const kids = childrenOf(areas, area.id);
  const n = count(area.id);
  const ctx = useContext(PlanCtx)!;
  return (
    <li className={`node depth-${Math.min(depth, 2)}`}>
      <div className="node-row">
        <span className="rank">{depth === 0 ? String(rank).padStart(2, '0') : '·'}</span>
        {editing ? (
          <input autoFocus className="node-edit" value={name} onChange={(e) => setName(e.target.value)}
            onBlur={() => { onChange(renameArea(areas, area.id, name)); setEditing(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setName(area.name); setEditing(false); } }} />
        ) : (
          <button type="button" className="node-name" onClick={() => onOpenArea(area.id)} title="Ver sus notas">{area.name}</button>
        )}
        {depth === 0 && <span className={`phase ${ctx.plan.phases[area.id]?.phase ?? 'base'}`}>{ctx.plan.phases[area.id]?.phase === 'estable' ? 'Estable' : 'Base'}</span>}
        <span className="muted small">{n === 1 ? '1 nota' : `${n} notas`}</span>
        <span className="spacer" />
        <button type="button" className="icon" title="Subir prioridad" onClick={() => onChange(moveArea(areas, area.id, -1))}>↑</button>
        <button type="button" className="icon" title="Bajar prioridad" onClick={() => onChange(moveArea(areas, area.id, 1))}>↓</button>
        <button type="button" className="icon" title="Renombrar" onClick={() => { setName(area.name); setEditing(true); }}>✎</button>
        <button type="button" className="icon danger" title="Borrar" onClick={() => {
          const extra = kids.length ? ` y sus ${kids.length} subámbitos` : '';
          if (window.confirm(`¿Borrar «${area.name}»${extra}? Las notas no se borran.`)) onChange(removeArea(areas, area.id));
        }}>×</button>
      </div>
      {kids.length > 0 && (
        <ol className="tree">
          {kids.map((k, i) => <Node key={k.id} area={k} areas={areas} depth={depth + 1} rank={i + 1} count={count} onChange={onChange} onOpenArea={onOpenArea} />)}
        </ol>
      )}
      <form className="node-add" onSubmit={(e) => { e.preventDefault(); onChange(addArea(areas, area.id, adding)); setAdding(''); }}>
        <input value={adding} placeholder={`+ Subámbito de ${area.name}`} onChange={(e) => setAdding(e.target.value)} />
      </form>
    </li>
  );
}
