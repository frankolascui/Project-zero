// Hoy como panel: hora y saludo, tu propósito, las prácticas de hoy de tus caminos, la base por ámbito,
// la revisión y el diario del día. Las prácticas son las mismas que ve Excelsior en su Hoy (una sola fuente).
import { useEffect, useState, type ReactNode } from 'react';
import type { Area, Note, Plan, Practice } from '../types';
import { childrenOf } from '../lib/areas';
import { areaBase } from '../lib/habits';
import { practicesOn } from '../lib/practice';
import { pathProgress } from '../lib/paths';
import { addDays, mondayOf, reviewOf } from '../lib/plan';
import { Editor } from './Editor';
import { ExcelsiorToday, DayCloseBox } from './ExcelsiorBits';
import type { ExcelsiorDay } from '../lib/excelsior';

type Go = (v: 'arbol' | 'revision' | 'ambitos') => void;
interface Props {
  /** Aviso arriba del todo (informe semanal), dentro del mismo scroll. */
  top?: ReactNode;
  plan: Plan; areas: Area[]; today: string; journal: Note | null;
  practices: Practice[]; onToggleDone: (p: Practice) => void; excelsior: ExcelsiorDay | null;
  onPlan: (p: Plan) => void; onNote: (n: Note) => void; onDeleteNote: (n: Note) => void; go: Go;
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  return now;
}

const greeting = (h: number) => (h < 6 ? 'Buenas noches' : h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches');
const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').toUpperCase();

export function Dashboard({ top, plan, areas, today, journal, practices, onToggleDone, excelsior, onPlan, onNote, onDeleteNote, go }: Props) {
  const now = useNow();
  const [purpose, setPurpose] = useState(plan.purpose ?? '');
  const list = practicesOn(practices, today);
  const done = list.filter((p) => p.doneAt).length;
  const next = plan.goals.filter((g) => g.path && g.status === 'activa').map((g) => ({ g, step: pathProgress(plan, g.id).current })).find((x) => x.step && !list.some((p) => p.stepId === x.step!.id));
  const h = now.getHours(), m = String(now.getMinutes()).padStart(2, '0');
  const wd = new Date(`${today}T12:00:00`).getDay();
  const reviewDue = (wd === 0 || wd === 1) && !reviewOf(plan, addDays(mondayOf(today), wd === 0 ? 0 : -7));
  const bases = childrenOf(areas, null).map((a) => ({ area: a, b: areaBase(plan, areas, a.id, today) })).filter((x) => x.b.habits > 0);

  return (
    <section className="dash">
      {top}
      <header className="dash-top">
        <div className="clock">{h % 12 || 12}:{m}<small>{h < 12 ? 'AM' : 'PM'}</small></div>
        <div className="greet">
          <span>{now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase())}</span>
          <strong>{greeting(h)}</strong>
        </div>
      </header>

      <div className="hero">
        <p className="label">Mi propósito</p>
        <input className="hero-text" value={purpose} placeholder="Escribe tu propósito" maxLength={40}
          onChange={(e) => setPurpose(e.target.value)} onBlur={() => purpose !== (plan.purpose ?? '') && onPlan({ ...plan, purpose: purpose.trim() })} />
      </div>

      <div className="dash-grid">
        <div className="col">
          <div className="card">
            <p className="label">Hoy · {shortDay(today)}</p>
            <div className="counter"><b>{done}</b><span>/ {list.length}</span><em>prácticas hechas</em></div>
            {!list.length && <p className="muted">Aún no has elegido qué practicar hoy.</p>}
            <div>
              {list.map((p) => (
                <label key={p.id} className="task">
                  <input type="checkbox" className="round" checked={!!p.doneAt} onChange={() => onToggleDone(p)} />
                  <span><span className={`task-title${p.doneAt ? ' done' : ''}`}>{p.title}</span><br /><span className="task-sub">{p.pathTitle}{p.drill ? ` · ${p.drill}` : ''} · {p.xp} XP</span></span>
                </label>
              ))}
            </div>
            <div className="row"><button type="button" className="primary" onClick={() => go('arbol')}>+ Elegir de tus caminos</button></div>
          </div>

          <div className="card journal-card">
            <p className="label">Diario</p>
            <DayCloseBox close={excelsior?.close ?? null} />
            {journal && <Editor key={journal.id} note={journal} areas={areas} onChange={onNote} onDelete={onDeleteNote} />}
          </div>
        </div>

        <div className="col">
          <div className="card">
            <p className="label">Tu día</p>
            <p className="big-msg">
              {!list.length ? (next ? `Elige qué practicar hoy. Siguiente paso: «${next.step!.title}» de ${next.g.title}.` : 'Crea tu primer camino en el skill tree.')
                  : done === list.length ? 'Todo lo elegido para hoy está hecho.'
                    : `Te quedan ${list.length - done} de ${list.length}. Las marcas también en Excelsior.`}
            </p>
          </div>

          <ExcelsiorToday day={excelsior} />

          <div className={`card review-card${reviewDue ? ' due' : ''}`}>
            <p className="label">Revisión semanal</p>
            <p className="muted small">{reviewDue ? 'Toca revisar la semana pasada: qué funcionó y qué cambias.' : 'Haz la revisión de la semana con tus datos de Excelsior.'}</p>
            <div className="row"><button type="button" className={reviewDue ? 'primary' : 'secondary'} onClick={() => go('revision')}>Abrir revisión</button></div>
          </div>

          <div className="card">
            <p className="label">Base por ámbito</p>
            {!bases.length && <p className="muted small">Asigna tus hábitos de Excelsior a ámbitos en <button type="button" className="link" onClick={() => go('ambitos')}>Caminos → Ámbitos</button>.</p>}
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

        </div>
      </div>
    </section>
  );
}
