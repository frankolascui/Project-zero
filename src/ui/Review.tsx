// Revisión semanal: la de verdad vive en Excelsior (qué funcionó, qué falló, qué cambias). Aquí se lee
// y solo se añade una nota por camino: ¿avanzo de paso?, ¿sigue teniendo sentido? Se guarda sola.
import { useEffect, useRef, useState } from 'react';
import type { Area, Plan, Practice } from '../types';
import { addDays, mondayOf, reviewOf, saveReview } from '../lib/plan';
import { areaPath } from '../lib/areas';
import { dayKey } from '../lib/ids';
import { pathProgress } from '../lib/paths';
import { excelsiorReview } from '../lib/excelsior';

interface Props { plan: Plan; areas: Area[]; practices: Practice[]; excelsior: unknown; onChange: (p: Plan) => void }
const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const VERDICT = { si: 'sí', medias: 'a medias', no: 'no' } as const;

export function ReviewView({ plan, areas, practices, excelsior, onChange }: Props) {
  const today = dayKey(Date.now());
  const [week, setWeek] = useState(addDays(mondayOf(today), -7));
  const end = addDays(week, 6);
  const saved = reviewOf(plan, week);
  const [notes, setNotes] = useState<Record<string, string>>(saved?.perGoal ?? {});
  const ex = excelsiorReview(excelsior, week);
  const paths = plan.goals.filter((g) => g.path && g.status === 'activa');

  // Autoguardado: 800 ms después de dejar de escribir, y al cambiar de semana o salir.
  const latest = useRef({ plan, week, notes, dirty: false });
  latest.current = { ...latest.current, plan, week, notes };
  const save = () => {
    const { plan: p, week: w, notes: n, dirty } = latest.current;
    if (!dirty) return;
    latest.current.dirty = false;
    const old = reviewOf(p, w);
    onChange(saveReview(p, { week: w, worked: old?.worked ?? '', failed: old?.failed ?? '', adjust: old?.adjust ?? '', perGoal: n }, Date.now()));
  };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); save(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (goalId: string, text: string) => {
    setNotes((n) => ({ ...n, [goalId]: text }));
    latest.current.dirty = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 800);
  };
  const load = (w: string) => { save(); setWeek(w); setNotes(reviewOf(plan, w)?.perGoal ?? {}); };

  return (
    <section className="page">
      <header className="page-head">
        <h1>Revisión semanal</h1>
        <div className="row">
          <button type="button" className="ghost" onClick={() => load(addDays(week, -7))}>←</button>
          <span>Semana del {label(week)} al {label(end)}</span>
          <button type="button" className="ghost" disabled={addDays(week, 7) > today} onClick={() => load(addDays(week, 7))}>→</button>
        </div>
      </header>

      <div className="card">
        <p className="label">Revisión de Excelsior</p>
        {ex ? (
          <div className="grid-gap small">
            {ex.prevVerdict && <p><span className="muted">¿Sirvió el cambio anterior? </span>{VERDICT[ex.prevVerdict]}</p>}
            {ex.worked && <p><span className="muted">Funcionó: </span>{ex.worked}</p>}
            {ex.failed && <p><span className="muted">No funcionó: </span>{ex.failed}</p>}
            {ex.change && <p><span className="muted">Cambio para la semana siguiente: </span>{ex.change}</p>}
            {ex.focus && <p><span className="muted">Lo importante: </span>{ex.focus}</p>}
          </div>
        ) : <p className="muted small">{excelsior ? 'Esta semana aún no tiene revisión en Excelsior. Hazla allí.' : 'La revisión semanal se hace en Excelsior. Entra con tu cuenta para verla aquí.'}</p>}
        {saved && (saved.worked || saved.failed || saved.adjust) && (
          <div className="grid-gap small">
            <p className="muted">Revisión antigua de SSS</p>
            {saved.worked && <p><span className="muted">Funcionó: </span>{saved.worked}</p>}
            {saved.failed && <p><span className="muted">No funcionó: </span>{saved.failed}</p>}
            {saved.adjust && <p><span className="muted">Ajuste: </span>{saved.adjust}</p>}
          </div>
        )}
      </div>

      <h2>Tus caminos esta semana</h2>
      {!paths.length && <p className="muted">No hay caminos activos.</p>}
      {paths.map((g) => {
        const pr = pathProgress(plan, g.id);
        const passed = plan.steps.filter((s) => s.goalId === g.id && s.doneAt && dayKey(s.doneAt) >= week && dayKey(s.doneAt) <= end).length;
        const inWeek = practices.filter((p) => p.goalId === g.id && p.day >= week && p.day <= end);
        const done = inWeek.filter((p) => p.doneAt).length;
        return (
          <div key={g.id} className="card">
            <p className="goal-title">{g.title} <span className="muted small">{g.areaId ? areaPath(areas, g.areaId) : ''}</span></p>
            <p className="small">Prácticas: {done}/{inWeek.length} hechas · Pasos superados: {passed} · Ahora: {pr.current?.title ?? 'completado'} ({pr.done}/{pr.total})</p>
            {g.why && <p className="small muted">Por qué: {g.why}</p>}
            <textarea rows={2} value={notes[g.id] ?? ''} placeholder="¿Avanzo de paso? ¿Sigue teniendo sentido?" onChange={(e) => edit(g.id, e.target.value)} onBlur={save} />
          </div>
        );
      })}
      <p className="muted small">Las notas se guardan solas.</p>
    </section>
  );
}
