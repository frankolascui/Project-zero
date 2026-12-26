// Rutina de gym: una tabla editable, como tu hoja. Se guarda en el plan (nube o local). Importar = pegar desde la hoja o subir .csv.
import { useRef, useState } from 'react';
import type { Plan, RoutineRow } from '../types';
import { DAY_NAMES, KINDS, emptyRow, parseRoutine, removeRow, routineOf, routineToCsv, rowsFor, setRoutine, sortedByDay, updateRow } from '../lib/routine';
import { weekday } from '../lib/plan';
import { dayKey } from '../lib/ids';
import { download } from './download';

interface Props { plan: Plan; onPlan: (p: Plan) => void }

const COLS: { key: keyof RoutineRow; label: string; w: number }[] = [
  { key: 'exercise', label: 'Ejercicio', w: 230 }, { key: 'sets', label: 'Series', w: 56 }, { key: 'reps', label: 'Reps', w: 80 },
  { key: 'rir', label: 'RIR', w: 60 }, { key: 'load', label: 'Carga', w: 130 }, { key: 'note', label: 'Nota', w: 240 },
];

export function Routine({ plan, onPlan }: Props) {
  const rows = routineOf(plan);
  const todayIdx = weekday(dayKey(Date.now()));
  const [filter, setFilter] = useState<'hoy' | 'todos' | number>(rows.length ? 'todos' : 'todos');
  const [importing, setImporting] = useState(false);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const save = (next: RoutineRow[]) => onPlan(setRoutine(plan, next));
  const shown = filter === 'todos' ? sortedByDay(rows) : rowsFor(rows, filter === 'hoy' ? todayIdx : filter);

  const doImport = (replace: boolean) => {
    const r = parseRoutine(text);
    if (r.error) { setMsg(r.error); return; }
    save(replace ? r.rows : [...rows, ...r.rows]);
    setText(''); setImporting(false);
    setMsg(`${replace ? 'Rutina reemplazada' : 'Añadidas'}: ${r.rows.length} filas.`);
  };

  return (
    <div className="routine">
      {rows.length > 0 && <div className="chips">
        <button type="button" className={`chip${filter === 'todos' ? ' on' : ''}`} onClick={() => setFilter('todos')}>Semana</button>
        <button type="button" className={`chip${filter === 'hoy' ? ' on' : ''}`} onClick={() => setFilter('hoy')}>Hoy</button>
        {DAY_NAMES.map((d, i) => (
          <button key={d} type="button" className={`chip day${filter === i ? ' on' : ''}${i === todayIdx ? ' today' : ''}`} onClick={() => setFilter(i)} title={d}>{d[0]}</button>
        ))}
      </div>}

      {rows.length === 0 && !importing ? (
        <p className="muted">Aún no hay rutina. Pega tu hoja de gym o empieza fila a fila.</p>
      ) : (
        <div className="routine-scroll">
          <table className="routine-table">
            <thead><tr><th style={{ width: 150 }}>Día</th>{COLS.map((c) => <th key={c.key} style={{ width: c.w }}>{c.label}</th>)}<th style={{ width: 120 }}>Tipo</th><th style={{ width: 36 }} /></tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={COLS.length + 3} className="muted">Nada este día.</td></tr>}
              {shown.map((r) => (
                <tr key={r.id}>
                  <td data-label="Día"><input value={r.day} aria-label="Día" onChange={(e) => save(updateRow(rows, r.id, { day: e.target.value }))} /></td>
                  {COLS.map((c) => (
                    <td key={c.key} data-label={c.label} className={`rt-${c.key}`}><input value={r[c.key]} aria-label={c.label} onChange={(e) => save(updateRow(rows, r.id, { [c.key]: e.target.value }))} /></td>
                  ))}
                  <td data-label="Tipo">
                    <select value={r.kind} aria-label="Tipo" onChange={(e) => save(updateRow(rows, r.id, { kind: e.target.value }))}>
                      {[...new Set([...KINDS, r.kind].filter(Boolean))].map((k) => <option key={k}>{k}</option>)}
                    </select>
                  </td>
                  <td className="rt-del"><button type="button" className="ghost danger small" aria-label={`Borrar ${r.exercise || 'fila'}`} onClick={() => save(removeRow(rows, r.id))}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="row">
        <button type="button" className="secondary small" onClick={() => save([...rows, emptyRow(filter === 'todos' ? '' : DAY_NAMES[filter === 'hoy' ? todayIdx : filter])])}>+ Fila</button>
        <button type="button" className={`${rows.length || importing ? 'secondary' : 'primary'} small`} onClick={() => { setImporting(!importing); setMsg(''); }}>{importing ? 'Cancelar' : 'Pegar mi hoja'}</button>
        {rows.length > 0 && <button type="button" className="ghost small" onClick={() => download('rutina.csv', routineToCsv(sortedByDay(rows)), 'text/csv;charset=utf-8')}>Descargar CSV</button>}
        {msg && <span className="muted small">{msg}</span>}
      </div>

      {importing && (
        <div className="routine-import">
          <p className="muted small">Copia las celdas de tu hoja (con la fila de títulos: Día, Ejercicio, Series, Reps, RIR, Carga inicial, Nota, Tipo) y pégalas aquí. La columna «Cambio» se ignora.</p>
          <textarea value={text} rows={6} placeholder="Pega aquí la tabla" onChange={(e) => setText(e.target.value)} />
          <div className="row">
            <button type="button" className="primary small" disabled={!text.trim()} onClick={() => doImport(true)}>Reemplazar la rutina</button>
            {rows.length > 0 && <button type="button" className="secondary small" disabled={!text.trim()} onClick={() => doImport(false)}>Añadir a la actual</button>}
            <button type="button" className="ghost small" onClick={() => file.current?.click()}>Subir .csv</button>
            <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); e.target.value = ''; }} />
          </div>
        </div>
      )}
    </div>
  );
}
