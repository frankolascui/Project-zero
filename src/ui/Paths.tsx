// Caminos estilo Duolingo dentro del skill tree. Cada camino es una habilidad partida en pasos;
// solo se abre el siguiente cuando superas el actual. La IA (opcional) solo propone los pasos.
import { useState } from 'react';
import { clampXp } from '../lib/practice';
import { useNoteLinks } from './NoteLinks';
import { Icon } from './Icon';
import type { StepState } from '../lib/paths';
import type { Step } from '../types';
import type { Area, Plan, Practice } from '../types';
import { isPlanned, practicesOn, timesPracticed } from '../lib/practice';
import { areaPath, flatten } from '../lib/areas';
import { dayKey } from '../lib/ids';
import { addDays } from '../lib/plan';
import {
  completeStep, createPath, generatePath, loadAi, parseLines, parsePath, pathPrompt, pathProgress, pathState,
  saveAi, undoStep, generateXp, setPathXp, xpPrompt, pathSteps,
  addPathStep, editPathStep, treeBranches, addStepNote, removeStepNote, movePathStep, removePathStep, updatePath, type PathDraft, type PathStepDraft,
} from '../lib/paths';

interface PracticeProps { practices: Practice[]; onPractice: (stepId: string, day: string) => void; onDeletePath: (goalId: string) => void }
interface Props extends PracticeProps { areas: Area[]; plan: Plan; onPlan: (p: Plan) => void }

export function Paths({ areas, plan, onPlan, practices, onPractice, onDeletePath }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState<string | null | false>(false); // false = cerrado; string/null = ámbito elegido
  const paths = plan.goals.filter((g) => g.path && g.status !== 'descartada');
  const current = paths.find((g) => g.id === open);

  if (current) return <PathMap plan={plan} goalId={current.id} areas={areas} onPlan={onPlan} onBack={() => setOpen(null)} practices={practices} onPractice={onPractice} onDeletePath={onDeletePath} />;

  const today = dayKey(Date.now());
  const branches = treeBranches(areas, paths);
  const todayCount = practicesOn(practices, today).length;

  return (
    <div className="paths">
      {creating !== false
        ? <NewPath areas={areas} initialArea={creating} onCancel={() => setCreating(false)} onCreate={(d) => {
            const { plan: p, goal } = createPath(plan, d, Date.now());
            onPlan(p); setCreating(false); setOpen(goal.id);
          }} />
        : <div className="row"><button type="button" className="primary" onClick={() => setCreating(null)}>+ Nuevo camino</button>
            <span className="muted small">{paths.length} {paths.length === 1 ? 'camino' : 'caminos'} · {todayCount} en Hoy</span></div>}
      {paths.length === 0 && creating === false && <p className="muted">Aún no tienes caminos. Crea uno: por ejemplo «Backflip», y la app te lo parte en pasos (salto → tuck jump → … → backflip).</p>}
      <ol className="skilltree">
        {branches.map(({ area, items }) => (
          <li key={area?.id ?? 'none'} className={`branch${items.length ? '' : ' quiet'}`}>
            <div className="branch-head">
              <span className="branch-dot" />
              <strong>{area ? area.name : 'Sin ámbito'}</strong>
              {area && <span className={`phase ${plan.phases[area.id]?.phase ?? 'base'}`}>{plan.phases[area.id]?.phase === 'estable' ? 'Estable' : 'Base'}</span>}
              <span className="spacer" />
              {area && <button type="button" className="ghost small" onClick={() => setCreating(area.id)} title={`Nuevo camino en ${area.name}`}>+ Camino</button>}
            </div>
            {items.length > 0 && (
              <ul className="branch-paths">
                {items.map((g) => {
                  const pr = pathProgress(plan, g.id);
                  const pct = pr.total ? pr.done / pr.total : 0;
                  const C = 2 * Math.PI * 18;
                  const inToday = pr.current ? isPlanned(practices, pr.current.id, today) : false;
                  const sub = g.areaId && area && g.areaId !== area.id ? areaPath(areas, g.areaId).split(' › ').slice(1).join(' › ') : '';
                  return (
                    <li key={g.id}>
                      <button type="button" className={`skill${pr.current ? '' : ' done'}`} onClick={() => setOpen(g.id)}>
                        <svg className="skill-ring" viewBox="0 0 44 44" aria-hidden="true">
                          <circle className="track" cx="22" cy="22" r="18" />
                          <circle className="val" cx="22" cy="22" r="18" strokeDasharray={`${pct * C} ${C}`} />
                          <text x="22" y="26.5" textAnchor="middle">{pr.current ? `${pr.done}/${pr.total}` : '★'}</text>
                        </svg>
                        <span className="skill-text">
                          <strong>{g.title}</strong>
                          <span className="muted small">{sub ? `${sub} · ` : ''}{pr.current ? `Ahora: ${pr.current.title}` : 'Completado'}{inToday ? ' · en Hoy' : ''}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Tus notas del paso: lo que aprendes, dudas, vídeos. Quedan enlazadas al camino y salen en el grafo. */
function StepNotes({ plan, onPlan, goalTitle, areaId, stepId, stepTitle }: { plan: Plan; onPlan: (p: Plan) => void; goalTitle: string; areaId: string | null; stepId: string; stepTitle: string }) {
  const links = useNoteLinks();
  if (!links) return null;
  const ids = plan.steps.find((x) => x.id === stepId)?.notes ?? [];
  const notes = ids.map((id) => links.notes.find((n) => n.id === id)).filter((n): n is NonNullable<typeof n> => !!n);
  return (
    <div className="lesson-block step-notes">
      <span className="label">Tus notas del paso</span>
      {notes.length === 0 && <p className="muted small">Apunta aquí lo que aprendes, dudas o vídeos útiles.</p>}
      {notes.length > 0 && (
        <ul>
          {notes.map((n) => (
            <li key={n.id} className="row">
              <button type="button" className="link" onClick={() => links.open(n.id)}>{n.title || 'Sin título'}</button>
              <span className="spacer" />
              <button type="button" className="icon" title="Quitar del paso (la nota no se borra)" onClick={() => onPlan(removeStepNote(plan, stepId, n.id))}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="row"><button type="button" className="ghost small" onClick={() => {
        const id = links.create(`${goalTitle} · ${stepTitle}`, { areaIds: areaId ? [areaId] : [], tags: ['camino'] });
        onPlan(addStepNote(plan, stepId, id));
        links.open(id);
      }}>+ Nota del paso</button></div>
    </div>
  );
}

function PathMap({ plan, goalId, areas, onPlan, onBack, practices, onPractice, onDeletePath }: PracticeProps & { plan: Plan; goalId: string; areas: Area[]; onPlan: (p: Plan) => void; onBack: () => void }) {
  const goal = plan.goals.find((g) => g.id === goalId)!;
  const states = pathState(plan, goalId);
  const pr = pathProgress(plan, goalId);
  const [sel, setSel] = useState<string | null>(pr.current?.id ?? null);
  const today = dayKey(Date.now());
  const chosen = states.find((x) => x.step.id === sel);
  const [editing, setEditing] = useState(false);
  if (editing) return <PathEditor plan={plan} goalId={goalId} areas={areas} onPlan={onPlan} onDone={() => setEditing(false)} />;

  return (
    <div className="path-view">
      <div className="row">
        <button type="button" className="ghost" onClick={onBack}>← Caminos</button>
        <span className="spacer" />
        <button type="button" className="ghost small" onClick={() => setEditing(true)}>Editar camino</button>
        <button type="button" className="ghost small danger" onClick={() => {
          if (window.confirm(`¿Borrar el camino «${goal.title}» y su progreso?`)) {
            onPlan({ ...plan, goals: plan.goals.filter((g) => g.id !== goalId), steps: plan.steps.filter((s) => s.goalId !== goalId) });
            onDeletePath(goalId);
            onBack();
          }
        }}>Borrar camino</button>
      </div>
      <header className="path-head">
        <span className="label">{goal.areaId ? areaPath(areas, goal.areaId) : 'Sin ámbito'}</span>
        <h1>{goal.title}</h1>
        <div className="path-progress" role="progressbar" aria-valuemin={0} aria-valuemax={pr.total} aria-valuenow={pr.done}>
          <div className="bar"><div className="fill" style={{ width: `${pr.total ? (pr.done / pr.total) * 100 : 0}%` }} /></div>
          <span className="muted small">{goal.status === 'cumplida' ? 'Completado' : `${pr.done} de ${pr.total} pasos`}</span>
        </div>
        <XpButton plan={plan} goalId={goalId} onPlan={onPlan} />
      </header>
      <div className="path-body">
        <PathTrack states={states} sel={sel} onSelect={(id) => { setSel(id); if (window.matchMedia('(max-width: 860px)').matches) requestAnimationFrame(() => document.querySelector('.path-step')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }} />
        {chosen && (
          <aside className="card path-step">
            <span className="label">Paso {chosen.step.order + 1} de {states.length} · {chosen.state === 'hecho' ? 'Superado' : chosen.state === 'actual' ? 'Ahora' : 'Bloqueado'}</span>
            <h2 className="path-step-title">{chosen.step.title}</h2>
            {!chosen.step.detail && !chosen.step.check && !chosen.step.drill && <p className="muted small">Este paso aún no tiene explicación. Añádela en «Editar camino».</p>}
            {chosen.step.detail && <div className="lesson-block"><span className="label">Qué es</span><p>{chosen.step.detail}</p></div>}
            {chosen.step.check && <div className="lesson-block"><span className="label">Lo superas cuando</span><p>{chosen.step.check}</p></div>}
            {chosen.step.drill && <div className="lesson-block"><span className="label">Práctica de una sesión</span><p>{chosen.step.drill}</p></div>}
            <StepNotes plan={plan} onPlan={onPlan} goalTitle={goal.title} areaId={goal.areaId ?? null} stepId={chosen.step.id} stepTitle={chosen.step.title} />
            <p className="muted small">{chosen.step.xp ?? 15} XP en Excelsior por práctica · practicado {timesPracticed(practices, chosen.step.id)} {timesPracticed(practices, chosen.step.id) === 1 ? 'vez' : 'veces'}</p>
            {chosen.state === 'actual' && (
              <div className="step-actions">
                <div className="step-plan">
                <button type="button" className={isPlanned(practices, chosen.step.id, today) ? 'ghost' : 'teal'} onClick={() => onPractice(chosen.step.id, today)}
                  title={isPlanned(practices, chosen.step.id, today) ? 'Quitar de Hoy' : 'Llevar a Hoy (aquí y en Excelsior)'}>
                  {isPlanned(practices, chosen.step.id, today) ? 'En Hoy ✓' : 'Practicar hoy'}
                </button>
                <button type="button" className="secondary" onClick={() => onPractice(chosen.step.id, addDays(today, 1))}>
                  {isPlanned(practices, chosen.step.id, addDays(today, 1)) ? 'Mañana ✓' : 'Mañana'}
                </button>
                </div>
                <button type="button" className="primary step-pass" onClick={() => {
                  const p = completeStep(plan, chosen.step.id, Date.now());
                  onPlan(p);
                  setSel(pathProgress(p, goalId).current?.id ?? chosen.step.id);
                }}>Lo he superado</button>
              </div>
            )}
            {chosen.state === 'bloqueado' && <p className="muted small">Se abre cuando superes «{pr.current?.title}».</p>}
            {chosen.state === 'hecho' && <button type="button" className="ghost small" onClick={() => onPlan(undoStep(plan, chosen.step.id))}>Deshacer (vuelve a bloquear lo siguiente)</button>}
          </aside>
        )}
      </div>
    </div>
  );
}

// Mapa en zigzag: nodos unidos por una línea; tramo recorrido en color, el resto discontinuo.
const ROW = 104, NODE = 64, FINAL = 80, SWAY = [0, 56, 84, 56, 0, -56, -84, -56], W = 320;

function PathTrack({ states, sel, onSelect }: { states: { step: Step; state: StepState }[]; sel: string | null; onSelect: (id: string) => void }) {
  const last = states.length - 1;
  const pts = states.map((_, i) => ({ x: W / 2 + SWAY[i % SWAY.length], y: i * ROW + FINAL / 2 }));
  const seg = (i: number) => {
    const a = pts[i], b = pts[i + 1], m = (a.y + b.y) / 2;
    return `M${a.x} ${a.y} C${a.x} ${m} ${b.x} ${m} ${b.x} ${b.y}`;
  };
  const height = last * ROW + FINAL + 8;
  return (
    <div className="path-track" style={{ width: W, height }}>
      <svg className="path-line" width={W} height={height} aria-hidden="true">
        {pts.slice(0, -1).map((_, i) => (
          states[i + 1].state === 'bloqueado'
            ? <path key={i} d={seg(i)} className="todo" />
            : <g key={i}><path d={seg(i)} className="walked-glow" /><path d={seg(i)} className="walked" /></g>
        ))}
      </svg>
      <ol className="path-map">
        {states.map(({ step, state }, i) => {
          const final = i === last, size = final ? FINAL : NODE;
          return (
            <li key={step.id} className={`${state}${final ? ' final' : ''}${sel === step.id ? ' sel' : ''}`} style={{ left: pts[i].x, top: pts[i].y - size / 2 }}>
              {state === 'actual' && <span className="path-now">{final ? 'Último paso' : 'Ahora'}</span>}
              <button type="button" className={`path-node ${state}${sel === step.id ? ' sel' : ''}${final ? ' final' : ''}`}
                onClick={() => onSelect(step.id)} title={step.title} aria-label={`${i + 1}. ${step.title} (${state})`} aria-pressed={sel === step.id}>
                {state === 'hecho' ? <Icon name={final ? 'star' : 'check'} /> : state === 'bloqueado' ? <Icon name={final ? 'star' : 'lock'} /> : final ? <Icon name="star" /> : <span className="path-num">{i + 1}</span>}
              </button>
              <span className={`path-node-label ${state} ${SWAY[i % SWAY.length] > 0 ? 'to-left' : 'to-right'}`}>{step.title}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Editar un camino: nombre, porqué, ámbito y pasos (añadir, ordenar, reescribir, quitar). Se guarda al momento. */
function PathEditor({ plan, goalId, areas, onPlan, onDone }: { plan: Plan; goalId: string; areas: Area[]; onPlan: (p: Plan) => void; onDone: () => void }) {
  const goal = plan.goals.find((g) => g.id === goalId)!;
  const steps = pathSteps(plan, goalId);
  const [adding, setAdding] = useState('');
  return (
    <div className="path-view path-edit">
      <div className="row">
        <button type="button" className="primary" onClick={onDone}>Listo</button>
        <span className="muted small">Los cambios se guardan solos. Cambiar un paso conserva sus prácticas y su XP.</span>
      </div>
      <div className="card grid-gap">
        <label className="field"><span>Camino</span><input value={goal.title} onChange={(e) => onPlan(updatePath(plan, goalId, { title: e.target.value }))} /></label>
        <label className="field"><span>Por qué (sale en la revisión)</span><input value={goal.why} placeholder="Para qué lo quieres" onChange={(e) => onPlan(updatePath(plan, goalId, { why: e.target.value }))} /></label>
        <label className="field"><span>Ámbito</span>
          <select value={goal.areaId ?? ''} onChange={(e) => onPlan(updatePath(plan, goalId, { areaId: e.target.value || null }))}>
            <option value="">Sin ámbito</option>
            {flatten(areas).map((a) => <option key={a.id} value={a.id}>{areaPath(areas, a.id)}</option>)}
          </select>
        </label>
      </div>
      <ol className="edit-steps">
        {steps.map((st, i) => (
          <li key={st.id} className="card grid-gap">
            <div className="row">
              <span className="label">Paso {i + 1}{st.done ? ' · superado' : ''}</span>
              <span className="spacer" />
              <button type="button" className="icon" title="Subir" disabled={i === 0} onClick={() => onPlan(movePathStep(plan, st.id, -1))}>↑</button>
              <button type="button" className="icon" title="Bajar" disabled={i === steps.length - 1} onClick={() => onPlan(movePathStep(plan, st.id, 1))}>↓</button>
              <button type="button" className="icon danger" title="Quitar" disabled={steps.length <= 1} onClick={() => {
                if (window.confirm(`¿Quitar el paso «${st.title}»?`)) onPlan(removePathStep(plan, st.id));
              }}>×</button>
            </div>
            <input value={st.title} aria-label="Título del paso" onChange={(e) => onPlan(editPathStep(plan, st.id, { title: e.target.value }))} />
            <textarea rows={2} value={st.detail ?? ''} placeholder="Qué es y por qué va aquí" onChange={(e) => onPlan(editPathStep(plan, st.id, { detail: e.target.value || undefined }))} />
            <div className="row wrap">
              <label className="field grow"><span>Lo superas cuando</span><input value={st.check ?? ''} onChange={(e) => onPlan(editPathStep(plan, st.id, { check: e.target.value || undefined }))} /></label>
              <label className="field grow"><span>Práctica de una sesión</span><input value={st.drill ?? ''} onChange={(e) => onPlan(editPathStep(plan, st.id, { drill: e.target.value || undefined }))} /></label>
              <label className="field xp-field"><span>XP</span><input type="number" min={10} max={50} value={st.xp ?? 15}
                onChange={(e) => onPlan(editPathStep(plan, st.id, { xp: e.target.value === '' ? undefined : Number(e.target.value) }))}
                onBlur={() => st.xp !== undefined && st.xp !== clampXp(st.xp) && onPlan(editPathStep(plan, st.id, { xp: clampXp(st.xp) }))} /></label>
            </div>
          </li>
        ))}
      </ol>
      <form className="row" onSubmit={(e) => { e.preventDefault(); onPlan(addPathStep(plan, goalId, adding)); setAdding(''); }}>
        <input className="grow" value={adding} placeholder="+ Añadir paso al final" onChange={(e) => setAdding(e.target.value)} />
        <button type="submit" className="secondary" disabled={!adding.trim()}>Añadir</button>
      </form>
    </div>
  );
}

/** La IA reparte el XP de cada paso según el esfuerzo de una sesión. Solo se envían la habilidad y los pasos. */
function XpButton({ plan, goalId, onPlan }: { plan: Plan; goalId: string; onPlan: (p: Plan) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const ai = loadAi();
  if (!ai.key) return null;
  const goal = plan.goals.find((g) => g.id === goalId)!;
  const steps = pathSteps(plan, goalId);
  return (
    <span className="row">
      <button type="button" className="ghost small" disabled={busy} title="Solo se envían la habilidad y los pasos. Nada de tus notas ni del diario." onClick={async () => {
        setBusy(true); setMsg('');
        try { onPlan(setPathXp(plan, goalId, await generateXp(ai, xpPrompt(goal.title, steps), steps.length))); setMsg('XP actualizado'); }
        catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
      }}>{busy ? 'Calculando…' : 'Calcular XP con IA'}</button>
      {msg && <span className="muted small">{msg}</span>}
    </span>
  );
}

type Mode = 'ia' | 'pegar' | 'mano';

function NewPath({ areas, initialArea, onCreate, onCancel }: { areas: Area[]; initialArea?: string | null; onCancel: () => void; onCreate: (d: { title: string; areaId: string | null; why: string; deadline: string; steps: PathStepDraft[] }) => void }) {
  const [skill, setSkill] = useState('');
  const [level, setLevel] = useState('');
  const [areaId, setAreaId] = useState(initialArea ?? areas.find((a) => a.id === 'fisica')?.id ?? '');
  const [mode, setMode] = useState<Mode>(loadAi().key ? 'ia' : 'pegar');
  const [ai, setAi] = useState(loadAi());
  const [pasted, setPasted] = useState('');
  const [lines, setLines] = useState('');
  const [draft, setDraft] = useState<PathDraft | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const prompt = pathPrompt(skill || '…', level);

  const preview = (fn: () => PathDraft) => { setErr(''); try { setDraft(fn()); } catch (e) { setDraft(null); setErr((e as Error).message); } };

  return (
    <div className="card new-path">
      <span className="label">Nuevo camino</span>
      <div className="row wrap">
        <label className="field grow"><span>Habilidad</span><input autoFocus value={skill} placeholder="Backflip" onChange={(e) => setSkill(e.target.value)} /></label>
        <label className="field"><span>Ámbito</span>
          <select value={areaId} onChange={(e) => setAreaId(e.target.value)}>
            <option value="">Sin ámbito</option>
            {flatten(areas).map((a) => <option key={a.id} value={a.id}>{areaPath(areas, a.id)}</option>)}
          </select>
        </label>
      </div>
      <label className="field"><span>Tu nivel ahora (opcional)</span><input value={level} placeholder="Hago 10 sentadillas con salto, nunca he hecho acrobacias" onChange={(e) => setLevel(e.target.value)} /></label>

      <div className="chips">
        <button type="button" className={`chip${mode === 'ia' ? ' on' : ''}`} onClick={() => setMode('ia')}>Generar con IA</button>
        <button type="button" className={`chip${mode === 'pegar' ? ' on' : ''}`} onClick={() => setMode('pegar')}>Pegar de tu chat de IA</button>
        <button type="button" className={`chip${mode === 'mano' ? ' on' : ''}`} onClick={() => setMode('mano')}>A mano</button>
      </div>

      {mode === 'ia' && (
        <div className="grid-gap">
          <p className="muted small">Usa tu clave de Gemini (aistudio.google.com). Se guarda solo en este navegador. Solo se envía la habilidad y tu nivel, nada de tus notas ni del diario. La IA también propone el XP de cada paso (15 es lo normal).</p>
          <div className="row wrap">
            <label className="field grow"><span>Clave API</span><input type="password" value={ai.key} placeholder="AIza…" onChange={(e) => setAi({ ...ai, key: e.target.value.trim() })} onBlur={() => saveAi(ai)} /></label>
            <label className="field"><span>Modelo</span><input value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value.trim() })} onBlur={() => saveAi(ai)} /></label>
          </div>
          <button type="button" className="teal" disabled={!skill.trim() || !ai.key || busy} onClick={async () => {
            saveAi(ai); setBusy(true); setErr('');
            try { setDraft(await generatePath(ai, pathPrompt(skill, level))); } catch (e) { setDraft(null); setErr((e as Error).message); } finally { setBusy(false); }
          }}>{busy ? 'Generando…' : 'Generar camino'}</button>
        </div>
      )}
      {mode === 'pegar' && (
        <div className="grid-gap">
          <p className="muted small">Sin clave: copia este texto en ChatGPT, Claude o Gemini y pega aquí su respuesta.</p>
          <pre className="prompt-box">{prompt}</pre>
          <button type="button" className="secondary" disabled={!skill.trim()} onClick={() => { navigator.clipboard?.writeText(prompt).then(() => setCopied(true), () => setCopied(false)); }}>{copied ? 'Copiado ✓' : 'Copiar texto'}</button>
          <textarea value={pasted} placeholder='{"skill":"Backflip","steps":[…]}' onChange={(e) => { setPasted(e.target.value); if (e.target.value.trim()) preview(() => parsePath(e.target.value)); else { setDraft(null); setErr(''); } }} />
        </div>
      )}
      {mode === 'mano' && (
        <div className="grid-gap">
          <p className="muted small">Un paso por línea, del más fácil al objetivo. «Título: detalle» también vale.</p>
          <textarea value={lines} rows={6} placeholder={'Salto vertical\nTuck jump: rodillas al pecho\nRollo atrás\nBackflip con ayuda\nBackflip'}
            onChange={(e) => { setLines(e.target.value); const s = parseLines(e.target.value); setErr(''); setDraft(s.length ? { skill, steps: s } : null); }} />
        </div>
      )}

      {err && <p className="danger small">{err}</p>}
      {draft && (
        <div className="grid-gap">
          <span className="label">Vista previa · {draft.steps.length} pasos</span>
          <ol className="draft-steps">{draft.steps.map((s, i) => <li key={i}><strong>{s.title}</strong>{s.check && <span className="muted small"> · {s.check}</span>}<span className="muted small"> · {s.xp ?? 15} XP</span></li>)}</ol>
        </div>
      )}
      <div className="row">
        <button type="button" className="ghost" onClick={onCancel}>Cancelar</button>
        <span className="spacer" />
        <button type="button" className="primary" disabled={!skill.trim() || !draft || draft.steps.length < 2}
          onClick={() => draft && onCreate({ title: skill.trim(), areaId: areaId || null, why: '', deadline: addDays(dayKey(Date.now()), 90), steps: draft.steps })}>
          Crear camino
        </button>
      </div>
    </div>
  );
}
