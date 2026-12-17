// «Ahora»: los caminos que estás haciendo ahora, a mano y arriba. Entran los que fijas y los que practicas
// (últimos 14 días) o tienes en Hoy.
import type { Area, Plan, Practice } from '../types';
import { activePaths, areaHue } from '../lib/tree';
import { pathProgress } from '../lib/paths';
import { isPlanned } from '../lib/practice';
import { dayKey } from '../lib/ids';

interface Props {
  areas: Area[]; plan: Plan; practices: Practice[];
  onOpen: (goalId: string, stepId: string | null) => void;
  onPractice: (stepId: string, day: string) => void;
}

export function NowStrip({ areas, plan, practices, onOpen, onPractice }: Props) {
  const today = dayKey(Date.now());
  const list = activePaths(plan, practices, today);
  return (
    <section className={`now${list.length ? '' : ' empty'}`} aria-label="Ahora">
      <div className="row now-head"><span className="label">Ahora</span><span className="muted small">{list.length ? `${list.length} en curso` : ''}</span></div>
      {!list.length && <p className="muted small">Nada en curso. Abre un camino y pulsa «Fijar en Ahora»; también entra solo si practicas un paso.</p>}
      {list.length > 0 && (
        <ul className="now-list">
          {list.map(({ goal, pinned }) => {
            const pr = pathProgress(plan, goal.id);
            const hue = areaHue(areas, goal.areaId ?? null);
            const inToday = pr.current ? isPlanned(practices, pr.current.id, today) : false;
            return (
              <li key={goal.id} className="now-card" style={{ '--h': hue ?? 0, '--s': hue === null ? '0%' : '60%' } as React.CSSProperties}>
                <button type="button" className="now-open" onClick={() => onOpen(goal.id, pr.current?.id ?? null)}>
                  <span className="now-dot" aria-hidden="true" />
                  <span className="now-text">
                    <strong>{goal.title}{pinned && <span className="now-pin">fijado</span>}</strong>
                    <span className="muted small">Paso {pr.done + 1} de {pr.total}: {pr.current?.title}</span>
                  </span>
                </button>
                <div className="now-bar" role="progressbar" aria-valuemin={0} aria-valuemax={pr.total} aria-valuenow={pr.done}><span style={{ width: `${pr.total ? (pr.done / pr.total) * 100 : 0}%` }} /></div>
                {pr.current && <button type="button" className={`small ${inToday ? 'ghost' : 'secondary'}`} onClick={() => onPractice(pr.current!.id, today)}>{inToday ? 'En Hoy ✓' : 'Practicar hoy'}</button>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
