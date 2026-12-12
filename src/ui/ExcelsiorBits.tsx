// Piezas de solo lectura con datos de Excelsior: el resumen del día y el cierre del día.
import type { ExcelsiorDay } from '../lib/excelsior';

export function ExcelsiorToday({ day }: { day: ExcelsiorDay | null }) {
  if (!day) return null;
  return (
    <div className="card">
      <p className="label">Excelsior hoy</p>
      <div className="ex-stats">
        <span><b>{day.habitsDone}/{day.habitsTotal}</b> hábitos</span>
        <span><b>{day.deepWorkMin}</b> min de Deep Work</span>
      </div>
      {day.top3.length > 0 && (
        <>
          <p className="muted small">Las 3 de hoy</p>
          <ul className="ex-top3">
            {day.top3.map((q, i) => <li key={i} className={q.done ? 'done' : ''}>{q.done ? '✓ ' : '○ '}{q.title}</li>)}
          </ul>
        </>
      )}
      <p className="muted small">Se marca en Excelsior. Aquí solo se lee.</p>
    </div>
  );
}

const dots = (n?: number) => (n ? `${n}/5` : '—');

export function DayCloseBox({ close }: { close: ExcelsiorDay['close'] }) {
  if (!close) return null;
  return (
    <div className="day-close">
      <p className="label">Cierre del día en Excelsior</p>
      <p className="small">Energía {dots(close.energy)} · Ánimo {dots(close.mood)}</p>
      {close.advanced && <p className="small"><span className="muted">Avancé: </span>{close.advanced}</p>}
      {close.improve && <p className="small"><span className="muted">Mañana mejoro: </span>{close.improve}</p>}
      {close.note && <p className="small"><span className="muted">Nota: </span>{close.note}</p>}
    </div>
  );
}
