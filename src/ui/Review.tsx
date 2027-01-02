// Revisión semanal: vive aquí (qué funcionó, qué no, qué cambias). Los datos de la semana se leen de Excelsior (hábitos,
// Deep Work, metas medibles) en solo lectura. Se guarda sola. Las revisiones viejas de Excelsior se siguen viendo.
import { useEffect, useRef, useState } from 'react';
import type { Area, Plan, Practice, Review } from '../types';
import { addDays, mondayOf, reviewOf, saveReview } from '../lib/plan';
import { areaPath } from '../lib/areas';
import { dayKey } from '../lib/ids';
import { pathProgress } from '../lib/paths';
import { excelsiorReview } from '../lib/excelsior';
import { fmtValue, hm, metaLines, trendArrow, weekData } from '../lib/weekdata';
import { suggestChange } from '../lib/report';

interface Props { plan: Plan; areas: Area[]; practices: Practice[]; excelsior: unknown; nights?: unknown[]; onChange: (p: Plan) => void }
const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const VERDICTS = [['si', 'Sí, me lo quedo'], ['medias', 'A medias'], ['no', 'No, lo cambio']] as const;
type Form = { worked: string; failed: string; change: string; focus: string; prevVerdict?: Review['prevVerdict'] };
const formOf = (r?: Review): Form => ({ worked: r?.worked ?? '', failed: r?.failed ?? '', change: r?.change ?? r?.adjust ?? '', focus: r?.focus ?? '', prevVerdict: r?.prevVerdict });

export function ReviewView({ plan, areas, practices, excelsior, nights, onChange }: Props) {
  const today = dayKey(Date.now());
  const [week, setWeek] = useState(addDays(mondayOf(today), -7));
  const end = addDays(week, 6);
  const saved = reviewOf(plan, week);
  const [notes, setNotes] = useState<Record<string, string>>(saved?.perGoal ?? {});
  const [form, setForm] = useState<Form>(formOf(saved));
  const exOld = !saved ? excelsiorReview(excelsior, week) : null;
  const data = weekData(excelsior, week, nights);
  const metas = metaLines({ plan, areas, practices, excelsior, nights, week });
  const suggestion = suggestChange(metas);
  const paths = plan.goals.filter((g) => g.path && g.status === 'activa');
  const idle = paths.filter((g) => !metas.some((m) => m.group === 'meta' && m.name === g.title));
  const prevWeek = addDays(week, -7);
  const prevChange = reviewOf(plan, prevWeek)?.change ?? reviewOf(plan, prevWeek)?.adjust ?? excelsiorReview(excelsior, prevWeek)?.change;

  // Autoguardado: 800 ms después de dejar de escribir, y al cambiar de semana o salir.
  const latest = useRef({ plan, week, notes, form, dirty: false });
  latest.current = { ...latest.current, plan, week, notes, form };
  const save = () => {
    const { plan: p, week: w, notes: n, form: f, dirty } = latest.current;
    if (!dirty) return;
    latest.current.dirty = false;
    onChange(saveReview(p, { week: w, worked: f.worked, failed: f.failed, adjust: '', change: f.change, focus: f.focus, prevVerdict: f.prevVerdict, perGoal: n }, Date.now()));
  };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); save(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const touch = () => { latest.current.dirty = true; if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(save, 800); };
  const edit = (goalId: string, text: string) => { setNotes((n) => ({ ...n, [goalId]: text })); touch(); };
  const field = (k: keyof Omit<Form, 'prevVerdict'>, v: string) => { setForm((f) => ({ ...f, [k]: v })); touch(); };
  const load = (w: string) => { save(); const r = reviewOf(plan, w); setWeek(w); setNotes(r?.perGoal ?? {}); setForm(formOf(r)); };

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
        <p className="label">Datos de la semana (de Excelsior)</p>
        {data ? (
          <div className="grid-gap small">
            <p><span className="muted">Deep Work: </span>{hm(data.deepWork.minutes)} en {data.deepWork.sessions} {data.deepWork.sessions === 1 ? 'sesión' : 'sesiones'}{data.deepWork.focusPct !== null ? ` · foco medio ${data.deepWork.focusPct} %` : ''}</p>
            {data.habits.length > 0 && <p><span className="muted">Hábitos: </span>{data.habits.map((h) => `${h.name} ${h.done}/${h.target}`).join(' · ')}</p>}
            {data.goals.length > 0 && <p><span className="muted">Medibles: </span>{data.goals.map((g) => `${g.name} ${g.current}${g.unit ? ` ${g.unit}` : ''} (meta ${g.target})`).join(' · ')}</p>}
          </div>
        ) : <p className="muted small">Entra con tu cuenta para ver aquí los hábitos, el Deep Work y lo medible de Excelsior.</p>}
      </div>

      <div className="card">
        <p className="label">Metas: semana, base y objetivo</p>
        {metas.length ? (
          <div className="metas-scroll">
            <table className="metas-table">
              <thead><tr><th>Meta</th><th>Semana</th><th>Base</th><th>Objetivo</th><th>4 semanas</th></tr></thead>
              <tbody>{metas.map((m) => (
                <tr key={`${m.group}-${m.name}`}>
                  <td>{m.name}</td><td>{fmtValue(m.week, m.unit)}</td><td>{fmtValue(m.base, m.unit)}</td><td>{fmtValue(m.target, m.unit)}</td>
                  <td className="muted">{m.trend.every((t) => t === null) ? '—' : `${m.trend.map((t) => fmtValue(t, m.unit)).join(' → ')} ${trendArrow(m)}`}</td>
                </tr>))}</tbody>
            </table>
          </div>
        ) : !idle.length && <p className="muted small">Sin metas activas ni datos que medir esta semana.</p>}
        {idle.length > 0 && <p className="small"><span className="muted">Sin practicar: </span>{idle.map((g) => g.title).join(' · ')}</p>}
        {suggestion && <p className="small"><span className="muted">1 cambio sugerido: </span>{suggestion}</p>}
      </div>

      <div className="card grid-gap">
        {prevChange && (
          <div className="grid-gap small">
            <p><span className="muted">Cambio que probabas: </span>{prevChange}</p>
            <div className="chips">
              {VERDICTS.map(([v, name]) => (
                <button type="button" key={v} className={`chip${form.prevVerdict === v ? ' on' : ''}`} onClick={() => { setForm((f) => ({ ...f, prevVerdict: v })); touch(); }}>{name}</button>
              ))}
            </div>
          </div>
        )}
        <label className="small">Qué funcionó<textarea rows={2} maxLength={400} value={form.worked} onChange={(e) => field('worked', e.target.value)} onBlur={save} /></label>
        <label className="small">Qué no funcionó<textarea rows={2} maxLength={400} value={form.failed} onChange={(e) => field('failed', e.target.value)} onBlur={save} /></label>
        <label className="small">Un cambio para la semana siguiente<textarea rows={2} maxLength={200} value={form.change} onChange={(e) => field('change', e.target.value)} onBlur={save} /></label>
        <label className="small">Lo más importante de la semana siguiente<textarea rows={2} maxLength={200} value={form.focus} onChange={(e) => field('focus', e.target.value)} onBlur={save} /></label>
        {exOld && (exOld.worked || exOld.failed || exOld.change) && (
          <div className="grid-gap small">
            <p className="muted">Revisión de esa semana hecha en Excelsior (antigua)</p>
            {exOld.worked && <p><span className="muted">Funcionó: </span>{exOld.worked}</p>}
            {exOld.failed && <p><span className="muted">No funcionó: </span>{exOld.failed}</p>}
            {exOld.change && <p><span className="muted">Cambio: </span>{exOld.change}</p>}
            {exOld.focus && <p><span className="muted">Lo importante: </span>{exOld.focus}</p>}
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
