// Hoy: qué practicar, apuntar algo y el diario. A la derecha, solo lo que tiene algo que decir hoy.
// Las prácticas son las mismas que ve Excelsior en su Hoy (una sola fuente).
import { useEffect, useState } from 'react';
import type { Area, Note, Plan, Practice } from '../types';
import { childrenOf } from '../lib/areas';
import { areaBase } from '../lib/habits';
import { practicesOn } from '../lib/practice';
import { pathProgress } from '../lib/paths';
import { activePaths } from '../lib/tree';
import { addDays, mondayOf, reviewOf } from '../lib/plan';
import { Editor } from './Editor';
import { Icon } from './Icon';
import { RanksCard } from './Ranks';
import { ReportCard } from './ReportCard';
import { ExcelsiorToday, DayCloseBox } from './ExcelsiorBits';
import type { ExcelsiorDay } from '../lib/excelsior';

type Go = (v: 'arbol' | 'revision') => void;
interface Props {
  plan: Plan; areas: Area[]; today: string; journal: Note | null;
  practices: Practice[]; onToggleDone: (p: Practice) => void; excelsior: ExcelsiorDay | null;
  /** Pone o quita un paso de hoy. */
  onPlanStep: (stepId: string) => void;
  /** Guarda una idea en Bandeja. */
  onCapture: (text: string) => void;
  /** Con cuenta: las prácticas se ven también en el Hoy de Excelsior. */
  cloud: boolean;
  onPlan: (p: Plan) => void; onNote: (n: Note) => void; go: Go; onRank: (areaId: string) => void;
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  return now;
}

const greeting = (h: number) => (h < 6 ? 'Buenas noches' : h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches');
const SUGGEST = 3;

export function Dashboard({ plan, areas, today, journal, practices, onToggleDone, onPlanStep, onCapture, excelsior, onPlan, onNote, go, onRank, cloud }: Props) {
  const now = useNow();
  const [purpose, setPurpose] = useState(plan.purpose ?? '');
  const [idea, setIdea] = useState('');
  const [saved, setSaved] = useState('');
  const list = practicesOn(practices, today);
  const done = list.filter((p) => p.doneAt).length;
  // Lo que podrías hacer hoy: el paso actual de cada camino, primero los que tienes en marcha.
  const active = activePaths(plan, practices, today).map((x) => x.goal);
  const next = [...active, ...plan.goals.filter((g) => g.path && g.status === 'activa' && !active.includes(g))]
    .flatMap((g) => { const step = pathProgress(plan, g.id).current; return step && !list.some((p) => p.stepId === step.id) ? [{ g, step }] : []; }).slice(0, list.length ? 1 : SUGGEST);
  const wd = new Date(`${today}T12:00:00`).getDay();
  const reviewDue = (wd === 0 || wd === 1) && !reviewOf(plan, addDays(mondayOf(today), wd === 0 ? 0 : -7));
  const bases = childrenOf(areas, null).map((a) => ({ area: a, b: areaBase(plan, areas, a.id, today) })).filter((x) => x.b.habits > 0);

  return (
    <section className="page wide dash">
      <header className="page-head">
        <div>
          <h1>{greeting(now.getHours())}</h1>
          <p className="muted">{now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase())}</p>
        </div>
        <input className="purpose" value={purpose} placeholder="Escribe tu propósito" aria-label="Mi propósito" title="Mi propósito" maxLength={40}
          onChange={(e) => setPurpose(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={() => purpose !== (plan.purpose ?? '') && onPlan({ ...plan, purpose: purpose.trim() })} />
      </header>

      <div className="dash-grid">
        <div className="col">
          <div className="card">
            <div className="card-head">
              <h2>Práctica de hoy</h2>
              {list.length > 0 && <span className="muted small">{done === list.length ? 'Todo hecho' : `${done} de ${list.length}`}</span>}
              <span className="spacer" />
              <button type="button" className="link small" onClick={() => go('arbol')}>Ver caminos</button>
            </div>
            {list.length > 0 && (
              <ul className="tasks">
                {list.map((p) => (
                  <li key={p.id}>
                    <label className="task">
                      <input type="checkbox" className="round" checked={!!p.doneAt} onChange={() => onToggleDone(p)} />
                      <span><span className={`task-title${p.doneAt ? ' done' : ''}`}>{p.title}</span>
                        <span className="task-sub">{p.pathTitle}{p.drill ? ` · ${p.drill}` : ''} · {p.xp} XP</span></span>
                    </label>
                    {!p.doneAt && <button type="button" className="icon" aria-label={`Quitar «${p.title}» de hoy`} title="Quitar de hoy" onClick={() => onPlanStep(p.stepId)}><Icon name="cerrar" /></button>}
                  </li>
                ))}
              </ul>
            )}
            {next.length > 0 && (
              <ul className="tasks suggest">
                {!list.length && <li className="muted small">Elige qué practicar hoy. Es el paso siguiente de tus caminos.</li>}
                {next.map(({ g, step }) => (
                  <li key={step.id}>
                    <span className="task"><span><span className="task-title">{step.title}</span><span className="task-sub">{g.title}</span></span></span>
                    <button type="button" className="secondary small" onClick={() => onPlanStep(step.id)}>Hacer hoy</button>
                  </li>
                ))}
              </ul>
            )}
            {!list.length && !next.length && (
              <div className="list-empty">
                <p className="muted small">{plan.goals.some((g) => g.path) ? 'No hay pasos pendientes en tus caminos activos.' : 'Aún no tienes caminos. Crea el primero y sus pasos saldrán aquí.'}</p>
                <button type="button" className="primary small" onClick={() => go('arbol')}>Ir a Caminos</button>
              </div>
            )}
            {cloud && list.length > 0 && <p className="muted small">También sale en Excelsior.</p>}
          </div>

          <form className="capture-line" onSubmit={(e) => { e.preventDefault(); if (!idea.trim()) return; onCapture(idea.trim()); setSaved(idea.trim()); setIdea(''); }}>
            <Icon name="bandeja" />
            <input value={idea} placeholder="Apunta una idea" aria-label="Apunta una idea" onChange={(e) => { setIdea(e.target.value); setSaved(''); }} />
            {idea.trim() ? <button type="submit" className="secondary small">Guardar</button> : <span className="muted small" aria-live="polite">{saved ? 'Guardada en Bandeja' : ''}</span>}
          </form>

          <div className="card">
            <div className="card-head"><h2>Diario</h2></div>
            <DayCloseBox close={excelsior?.close ?? null} />
            {journal && <Editor bare key={journal.id} note={journal} areas={areas} onChange={onNote} />}
          </div>
        </div>

        <div className="col">
          <RanksCard plan={plan} areas={areas} onOpen={onRank} />
          <ExcelsiorToday day={excelsior} />
          <ReportCard plan={plan} reviewDue={reviewDue} onReview={() => go('revision')} />
          {bases.length > 0 && (
            <div className="card">
              <div className="card-head"><h2>Hábitos por ámbito</h2></div>
            {bases.map(({ area, b }) => {
              const r = b.thisWeek ?? 0, C = 2 * Math.PI * 16;
              return (
                <div key={area.id} className="ring-row">
                  <svg className="ring" viewBox="0 0 40 40"><circle className="track" cx="20" cy="20" r="16" /><circle className={`val${r >= plan.stability.rate ? ' ok' : ''}`} cx="20" cy="20" r="16" strokeDasharray={`${Math.min(1, r) * C} ${C}`} /></svg>
                  <div><div className="ring-name">{area.name}</div><div className="task-sub">{b.thisWeek === null ? 'sin datos' : `${Math.round(r * 100)} % esta semana`} · racha {b.streak}/{plan.stability.weeks}</div></div>
                  <span className="spacer" />
                  <span className="pill">{b.phase === 'estable' ? 'Estable' : 'Base'}</span>
                </div>
              );
            })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
