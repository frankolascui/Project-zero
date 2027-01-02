// Caminos, pantalla principal: como mucho tres caminos, cada uno con su paso de ahora. Lo demás espera plegado.
import type { Area, Goal, Plan, Practice } from '../types';
import { areaHue, mainPaths, makeMain } from '../lib/tree';
import { pathProgress, pathState } from '../lib/paths';
import { dayKey } from '../lib/ids';

interface Props {
  areas: Area[]; plan: Plan; practices: Practice[];
  onPlan: (p: Plan) => void;
  onOpen: (goalId: string, stepId: string | null) => void;
  onPractice: (stepId: string, day: string) => void;
  onNew: () => void;
}

export function MainPaths({ areas, plan, practices, onPlan, onOpen, onPractice, onNew }: Props) {
  const today = dayKey(Date.now());
  const { main, rest } = mainPaths(areas, plan, practices, today);
  const style = (g: Goal) => { const h = areaHue(areas, g.areaId); return { '--h': h ?? 0, '--s': h === null ? '0%' : '60%' } as React.CSSProperties; };
  const areaName = (g: Goal) => areas.find((a) => a.id === g.areaId)?.name ?? 'Sin ámbito';

  if (!main.length && !rest.length) return (
    <div className="mp-empty">
      <h2>Aún no tienes caminos</h2>
      <p className="muted">Un camino parte una habilidad en pasos pequeños. Aquí verás solo los principales.</p>
      <button type="button" className="primary" onClick={onNew}>Crear el primero</button>
    </div>
  );

  return (
    <>
      {main.length ? (
        <ul className="mp-list" aria-label="Caminos principales">
          {main.map((g) => {
            const pr = pathProgress(plan, g.id), step = pr.current!;
            const todays = practices.find((p) => p.stepId === step.id && p.day === today);
            return (
              <li key={g.id} className="mp-card" style={style(g)}>
                <button type="button" className="mp-open" onClick={() => onOpen(g.id, step.id)} aria-label={`Abrir ${g.title}`}>
                  <span className="mp-area"><i aria-hidden="true" />{areaName(g)}</span>
                  <strong className="mp-title">{g.title}</strong>
                  <span className="mp-steps" role="img" aria-label={`${pr.done} de ${pr.total} pasos`}>{pathState(plan, g.id).map((s) => <i key={s.step.id} className={s.state} />)}</span>
                  <span className="mp-now"><span className="muted small">Paso {step.order + 1} de {pr.total}</span><span>{step.title}</span></span>
                </button>
                {todays?.doneAt ? <span className="mp-done">Hecho hoy</span>
                  : <button type="button" className={todays ? 'ghost' : 'secondary'} title={todays ? 'Quitar de Hoy' : 'Llevar a Hoy'} onClick={() => onPractice(step.id, today)}>{todays ? 'En Hoy ✓' : 'Hacer hoy'}</button>}
              </li>
            );
          })}
        </ul>
      ) : <p className="muted">Ningún camino activo. Elige uno en «Más caminos».</p>}
      {rest.length > 0 && (
        <details className="mp-more" open={!main.length || undefined}>
          <summary>Más caminos <span className="muted">{rest.length}</span></summary>
          <ul>
            {rest.map((g) => {
              const pr = pathProgress(plan, g.id), done = g.status === 'cumplida' || (pr.total > 0 && !pr.current);
              return (
                <li key={g.id} style={style(g)}>
                  <button type="button" className="row-open" onClick={() => onOpen(g.id, pr.current?.id ?? null)}><span><i className="mp-dot" aria-hidden="true" />{g.title}</span>
                    <em>{done ? 'Cumplido' : `${g.status === 'pausada' ? 'En pausa · ' : ''}${pr.done} de ${pr.total}`}</em></button>
                  {!done && pr.current && <button type="button" className="ghost small" title="Sale entre los principales" onClick={() => onPlan(makeMain(plan, g.id, main))}>Hacer principal</button>}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </>
  );
}
