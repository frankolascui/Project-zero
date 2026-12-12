// Base: tus hábitos de Excelsior agrupados por ámbito. Primero estabilizar cada ámbito; luego mejorar habilidades.
import { useState } from 'react';
import type { Area, Plan } from '../types';
import { areaPath, childrenOf, flatten } from '../lib/areas';
import { areaBase, habitWeek, linkHabit, setPhase, snapshotFromBackup, weeklyTarget } from '../lib/habits';
import { addDays, mondayOf } from '../lib/plan';
import { dayKey } from '../lib/ids';

interface Props { plan: Plan; areas: Area[]; onChange: (p: Plan) => void; readCloud: (() => Promise<void>) | null }
const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)} %`);
const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

export function Base({ plan, areas, onChange, readCloud }: Props) {
  const today = dayKey(Date.now());
  const [msg, setMsg] = useState('');
  const snap = plan.excelsior;
  const monday = mondayOf(today);
  const lastWeeks = Array.from({ length: plan.stability.weeks }, (_, i) => addDays(monday, -7 * (plan.stability.weeks - i)));

  const fromFile = async (f: File | undefined) => {
    if (!f) return;
    try { onChange({ ...plan, excelsior: snapshotFromBackup(await f.text(), Date.now()) }); setMsg('Hábitos leídos de la copia de Excelsior.'); }
    catch (e) { setMsg((e as Error).message); }
  };

  return (
    <section className="base-sec">
      <header className="page-head">
        <h2>Base de cada ámbito</h2>
        <p className="muted">Primero estabilizar cada ámbito con sus hábitos; después, con el tiempo que quede, mejorar habilidades. Los hábitos se marcan en Excelsior; SSS solo los lee.</p>
      </header>

      <div className="card">
        <div className="row">
          {readCloud && <button type="button" onClick={async () => { setMsg(''); try { await readCloud(); setMsg('Actualizado desde Excelsior.'); } catch (e) { setMsg((e as Error).message); } }}>Actualizar desde Excelsior</button>}
          <label className="filebtn">Leer copia JSON de Excelsior<input type="file" accept=".json,application/json" onChange={(e) => fromFile(e.target.files?.[0])} /></label>
          <span className="muted small">{snap ? `Leído ${new Date(snap.readAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })} (${snap.source}) · ${snap.habits.length} hábitos` : 'Aún sin datos de Excelsior.'}</span>
        </div>
        <div className="row small">
          <span className="muted">Proponer «estable» cuando se cumpla al menos</span>
          <input className="num" type="number" min={50} max={100} value={Math.round(plan.stability.rate * 100)} onChange={(e) => onChange({ ...plan, stability: { ...plan.stability, rate: Math.min(1, Math.max(0.5, Number(e.target.value) / 100)) } })} />
          <span className="muted">% durante</span>
          <input className="num" type="number" min={1} max={12} value={plan.stability.weeks} onChange={(e) => onChange({ ...plan, stability: { ...plan.stability, weeks: Math.min(12, Math.max(1, Math.round(Number(e.target.value)) || 1)) } })} />
          <span className="muted">semanas seguidas.</span>
        </div>
        {msg && <p className="notice">{msg}</p>}
      </div>

      {childrenOf(areas, null).map((a) => {
        const b = areaBase(plan, areas, a.id, today);
        return (
          <div key={a.id} className="card">
            <div className="row">
              <span className="goal-title">{a.name}</span>
              <span className={`phase ${b.phase}`}>{b.phase === 'estable' ? 'Estable · toca mejorar' : 'Base · estabilizando'}</span>
              <span className="spacer" />
              <span className="muted small">Esta semana {pct(b.thisWeek)}</span>
            </div>
            {b.habits === 0
              ? <p className="muted small">Sin hábitos asignados.</p>
              : (
                <div className="row small">
                  {b.weeks.map((w) => <span key={w.monday} className={`wk${w.rate !== null && w.rate >= plan.stability.rate ? ' ok' : ''}`} title={`Semana del ${label(w.monday)}`}>{pct(w.rate)}</span>)}
                  <span className="muted">Racha: {b.streak}/{plan.stability.weeks} semanas</span>
                </div>
              )}
            {b.phase === 'base' && b.meets && (
              <div className="row"><span className="notice">Cumple el criterio. ¿Lo das por estable?</span>
                <button type="button" className="primary" onClick={() => onChange(setPhase(plan, a.id, 'estable', today))}>Sí, marcar estable</button></div>
            )}
            {b.phase === 'estable' && (
              <div className="row small">
                {b.thisWeek !== null && b.thisWeek < plan.stability.rate && b.weeks.at(-1)?.rate !== null && (b.weeks.at(-1)!.rate! < plan.stability.rate) && <span className="notice danger">La base se está cayendo: la semana pasada no llegó al criterio.</span>}
                <button type="button" className="ghost small" onClick={() => onChange(setPhase(plan, a.id, 'base', today))}>Volver a base</button>
              </div>
            )}
            {b.phase === 'base' && !b.meets && b.habits > 0 && (
              <button type="button" className="ghost small" onClick={() => { if (window.confirm('Aún no cumple el criterio. ¿Marcarlo estable igualmente?')) onChange(setPhase(plan, a.id, 'estable', today)); }}>Marcar estable igualmente</button>
            )}
          </div>
        );
      })}

      {snap && (
        <div className="card">
          <h2>Hábitos de Excelsior → ámbitos</h2>
          <table className="tbl">
            <thead><tr><th>Hábito</th><th>Objetivo</th>{lastWeeks.map((w) => <th key={w}>{label(w)}</th>)}<th>Ámbito</th></tr></thead>
            <tbody>
              {snap.habits.map((h) => (
                <tr key={h.id}>
                  <td>{h.name}</td>
                  <td className="muted">{weeklyTarget(h)}/sem</td>
                  {lastWeeks.map((w) => { const x = habitWeek(snap, h, w); return <td key={w} className={x && x.done / x.target >= plan.stability.rate ? 'ok' : 'muted'}>{x ? `${x.done}/${x.target}` : '—'}</td>; })}
                  <td>
                    <select value={plan.habitAreas[h.id] ?? ''} onChange={(e) => onChange(linkHabit(plan, h.id, e.target.value))}>
                      <option value="">Sin ámbito</option>
                      {flatten(areas).map((a) => <option key={a.id} value={a.id}>{areaPath(areas, a.id)}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
