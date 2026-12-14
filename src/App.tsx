// SSS: segundo cerebro. Diario, notas, ideas y skill tree; datos en Supabase (cuenta de Excelsior) o en este navegador.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Area, Data, Note, Plan, Practice } from './types';
import type { Store } from './store/types';
import { localStore } from './store/local';
import { cloudStore, currentSession, readExcelsiorState, sb, signOut } from './store/cloud';
import { BELIEF_TAG, BELIEF_TEMPLATE, journalFor, newNote, upsertNote } from './lib/notes';
import { addDays, EMPTY_PLAN } from './lib/plan';
import { isPlanned, practiceFor, practiceId, upsertPractice } from './lib/practice';
import { migrateToPaths } from './lib/migrate';
import { AREAS_VERSION, upgradeAreas } from './lib/areas';
import { importPaths } from './lib/paths';
import { download } from './ui/download';
import { excelsiorDay } from './lib/excelsior';
import { DayCloseBox } from './ui/ExcelsiorBits';
import { NoteLinksCtx, type NoteLinksApi } from './ui/NoteLinks';
import { resolveAll } from './lib/links';
import { GraphView } from './ui/Graph';
import { DEFAULT_GRAPH, type GraphOptions } from './lib/graph';
import { conflictCopy, PlanConflict } from './lib/sync';
import { dayKey } from './lib/ids';
import { Dashboard } from './ui/Dashboard';
import { Icon } from './ui/Icon';
import { ReviewView } from './ui/Review';
import { Base } from './ui/Base';
import { snapshotFrom } from './lib/habits';
import { NotesView, type NoteFilter } from './ui/NotesView';
import { ReportCard, useReportAuto } from './ui/ReportCard';
import { SkillTree } from './ui/SkillTree';
import { ImportExport } from './ui/ImportExport';
import { Login } from './ui/Login';

// Menú de 4: Hoy, Caminos, Notas y Grafo. Base vive en Caminos → Ámbitos, la revisión se abre desde Hoy
// y Ajustes (importar / exportar) va abajo del menú.
type View = 'hoy' | 'arbol' | 'revision' | 'notas' | 'grafo' | 'datos';
const NAV: { id: View; label: string }[] = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'arbol', label: 'Caminos' },
  { id: 'notas', label: 'Notas' },
  { id: 'grafo', label: 'Grafo' },
];
const LOCAL_FLAG = 'sss:local';
const SAVE_DELAY = 700;

export function App() {
  const [boot, setBoot] = useState<'loading' | 'login' | 'ready'>('loading');
  const [store, setStore] = useState<Store | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [data, setData] = useState<Data>({ notes: [], areas: [], plan: EMPTY_PLAN });
  const [view, setView] = useState<View>('hoy');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Note | null>(null); // nota nueva que aún no se ha guardado
  const [areaFilter, setAreaFilter] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<NoteFilter>(null);
  const [treeTab, setTreeTab] = useState<'caminos' | 'ambitos'>('caminos');
  const [status, setStatus] = useState<'ok' | 'saving' | string>('ok');
  const [practices, setPractices] = useState<Practice[]>([]);
  const [graphOpts, setGraphOpts] = useState<GraphOptions>(DEFAULT_GRAPH);
  /** Partida de Excelsior de esta cuenta, tal cual (solo lectura, solo en memoria). */
  const [exState, setExState] = useState<unknown>(null);
  const exRead = useRef(0);
  const pending = useRef(new Map<string, Note>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Prácticas de los últimos 120 días y de mañana: para Hoy y para contar cuántas veces practicaste cada paso.
  const loadPractices = useCallback(async (s: Store) => {
    const today = dayKey(Date.now());
    try { setPractices(await s.listPractices(addDays(today, -120), addDays(today, 1))); }
    catch (e) { setStatus((e as Error).message); }
  }, []);

  const start = useCallback(async (s: Store, uid?: string) => {
    try {
      const loaded = await s.load();
      // Con cuenta, los hábitos de Excelsior se releen al entrar (solo lectura). Si falla, se usa la última lectura.
      if (uid) {
        try {
          const st = await readExcelsiorState(uid);
          if (st) { loaded.plan = { ...loaded.plan, excelsior: snapshotFrom(st, 'nube', Date.now()) }; setExState(st); exRead.current = Date.now(); }
        } catch { /* sin Excelsior: seguimos */ }
      }
      // Una sola vez: toda meta pasa a ser un camino. Antes se descarga una copia de lo que había.
      const mig = migrateToPaths(loaded.plan);
      if (mig.changed) download(`sss-copia-antes-de-caminos-${dayKey(Date.now())}.json`, JSON.stringify(loaded, null, 2), 'application/json');
      loaded.plan = mig.plan;
      // Una vez: los ámbitos pasan de 6 a 7 («Mente y creencias»). Solo añade; si lo borras no vuelve.
      const upAreas = (loaded.plan.areasV ?? 1) < AREAS_VERSION;
      if (upAreas) {
        loaded.areas = upgradeAreas(loaded.areas);
        loaded.plan = { ...loaded.plan, areasV: AREAS_VERSION };
      }
      if (mig.changed || upAreas) {
        // Un solo guardado del plan (la versión en la nube no admite dos a la vez).
        (upAreas ? s.saveAreas(loaded.areas) : Promise.resolve()).then(() => s.savePlan(loaded.plan)).catch(() => { /* se reintenta en el próximo guardado */ });
      }
      setData(loaded);
      setStore(s);
      setBoot('ready');
      loadPractices(s);
    } catch (e) {
      setStatus((e as Error).message);
      setStore(s);
      setBoot('ready');
    }
  }, [loadPractices]);

  useEffect(() => {
    let done = false;
    currentSession().then((session) => {
      if (done) return;
      if (session) { setEmail(session.user.email ?? null); setUserId(session.user.id); start(cloudStore(session.user.id), session.user.id); }
      else if (localStorage.getItem(LOCAL_FLAG)) start(localStore());
      else setBoot('login');
    }).catch(() => (localStorage.getItem(LOCAL_FLAG) ? start(localStore()) : setBoot('login')));
    const { data: sub } = sb().auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session && !done) { done = true; setEmail(session.user.email ?? null); setUserId(session.user.id); start(cloudStore(session.user.id), session.user.id); }
    });
    return () => sub.subscription.unsubscribe();
  }, [start]);

  const flush = useCallback(async () => {
    if (!store || !pending.current.size) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const batch = [...pending.current.values()];
    pending.current.clear();
    setStatus('saving');
    try {
      const newer = await store.saveNotes(batch);
      if (newer.length) {
        // En la nube había una versión más nueva: manda esa y la tuya se conserva como copia aparte.
        const now = Date.now();
        const copies = newer.flatMap((theirs) => {
          const mine = batch.find((n) => n.id === theirs.id);
          const c = mine ? conflictCopy(mine, theirs, now) : null;
          return c ? [c] : [];
        });
        setData((d) => ({ ...d, notes: [...copies, ...newer].reduce(upsertNote, d.notes) }));
        if (copies.length) await store.saveNotes(copies);
        setStatus(copies.length
          ? `${copies.length === 1 ? 'Una nota cambió' : `${copies.length} notas cambiaron`} en otro dispositivo. Se cargó la versión más nueva y la tuya quedó como «copia en conflicto».`
          : 'ok');
        return;
      }
      setStatus(pending.current.size ? 'saving' : 'ok');
    } catch (e) {
      for (const n of batch) if (!pending.current.has(n.id)) pending.current.set(n.id, n);
      setStatus(`No se pudo guardar: ${(e as Error).message}`);
    }
  }, [store]);

  const planTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestPlan = useRef<Plan | null>(null);
  const savePlanNow = useCallback(async () => {
    if (planTimer.current) { clearTimeout(planTimer.current); planTimer.current = null; }
    const p = latestPlan.current;
    if (!p || !store) return;
    try {
      await store.savePlan(p);
      if (latestPlan.current === p) latestPlan.current = null;
      setStatus(pending.current.size ? 'saving' : 'ok');
    } catch (e) {
      if (e instanceof PlanConflict) {
        // Otra pestaña o dispositivo guardó antes: se carga su plan (conservando la lectura de Excelsior de esta sesión).
        latestPlan.current = null;
        setData((d) => ({ ...d, plan: { ...e.plan, excelsior: d.plan.excelsior ?? e.plan.excelsior } }));
        setStatus('El plan cambió en otro dispositivo. Se cargó la versión más nueva: repite tu último cambio.');
      } else setStatus(`No se pudo guardar el plan: ${(e as Error).message}`);
    }
  }, [store]);

  // Guardar al ocultar la pestaña (cambiar de app en el móvil, cerrar, bloquear): es el último momento seguro.
  // Al volver, se mira si otro dispositivo cambió el plan mientras tanto.
  useEffect(() => {
    const onVisibility = async () => {
      if (document.visibilityState === 'hidden') { flush(); savePlanNow(); return; }
      if (store) loadPractices(store); // Excelsior puede haber marcado alguna
      if (userId && Date.now() - exRead.current > 120_000) {
        exRead.current = Date.now();
        readExcelsiorState(userId).then((st) => { if (st) setExState(st); }).catch(() => {});
      }
      if (!store?.refreshPlan || latestPlan.current) return;
      const fresh = await store.refreshPlan().catch(() => null);
      if (fresh && !latestPlan.current) setData((d) => ({ ...d, plan: { ...fresh, excelsior: d.plan.excelsior ?? fresh.excelsior } }));
    };
    const onPageHide = () => { flush(); savePlanNow(); };
    const warn = (e: BeforeUnloadEvent) => {
      if (!pending.current.size && !latestPlan.current) return;
      flush(); savePlanNow();
      e.preventDefault();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', warn);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', warn);
    };
  }, [flush, savePlanNow, store, loadPractices, userId]);

  const changeNote = useCallback((n: Note) => {
    setData((d) => ({ ...d, notes: upsertNote(d.notes, n) }));
    setDraft((cur) => (cur?.id === n.id ? null : cur));
    setSelectedId(n.id);
    pending.current.set(n.id, n);
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  }, [flush]);

  const changeNotes = useCallback((ns: Note[]) => {
    setData((d) => ({ ...d, notes: ns.reduce(upsertNote, d.notes) }));
    for (const n of ns) pending.current.set(n.id, n);
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  }, [flush]);

  const changePlan = useCallback((plan: Plan) => {
    setData((d) => ({ ...d, plan }));
    latestPlan.current = plan;
    setStatus('saving');
    if (planTimer.current) clearTimeout(planTimer.current);
    planTimer.current = setTimeout(savePlanNow, 400);
  }, [savePlanNow]);

  // Informe semanal: se genera al abrir tras cerrar la semana (con los datos de Excelsior ya leídos).
  useReportAuto({ plan: data.plan, areas: data.areas, notes: data.notes, practices, excelsior: exState, ready: boot === 'ready' && (!userId || exState !== null), onPlan: (p) => changePlan(p) });

  const togglePractice = async (stepId: string, day: string) => {
    if (!store) return;
    try {
      if (isPlanned(practices, stepId, day)) {
        const id = practiceId(stepId, day);
        setPractices((l) => l.filter((x) => x.id !== id));
        await store.deletePractice(id);
      } else {
        const p = practiceFor(data.plan, stepId, day);
        if (!p) return;
        setPractices((l) => upsertPractice(l, p));
        await store.putPractice(p);
      }
    } catch (e) { setStatus((e as Error).message); loadPractices(store); }
  };

  const togglePracticeDone = async (p: Practice) => {
    if (!store) return;
    const doneAt = p.doneAt ? null : Date.now();
    setPractices((l) => l.map((x) => (x.id === p.id ? { ...x, doneAt } : x)));
    try { await store.setPracticeDone(p.id, doneAt); } catch (e) { setStatus((e as Error).message); loadPractices(store); }
  };

  /** Al borrar un camino se quitan sus prácticas de hoy en adelante; las pasadas quedan como historial. */
  const deletePathPractices = async (goalId: string) => {
    if (!store) return;
    const today = dayKey(Date.now());
    const gone = practices.filter((p) => p.goalId === goalId && p.day >= today);
    setPractices((l) => l.filter((p) => !gone.includes(p)));
    for (const p of gone) await store.deletePractice(p.id).catch((e) => setStatus((e as Error).message));
  };

  const linkApi: NoteLinksApi = {
    notes: data.notes,
    open: (id) => {
      const n = data.notes.find((x) => x.id === id) ?? pending.current.get(id);
      if (!n) { setStatus('Esa nota ya no existe.'); return; }
      setView('notas'); setKindFilter(null);
      setAreaFilter(null); setDraft(null); setSelectedId(n.id);
    },
    graph: (id) => { setGraphOpts((o) => ({ ...o, focus: id, tag: '' })); setView('grafo'); },
    create: (title, patch) => {
      const n = newNote('nota', Date.now(), { ...patch, title: title.trim() });
      setData((d) => ({ ...d, notes: upsertNote(d.notes, n) }));
      pending.current.set(n.id, n);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY);
      return n.id;
    },
  };

  /** Convierte los [[Título]] de todas las notas en enlaces (tras importar un vault, o a mano en Datos). */
  const convertLinks = async (notes: Note[]): Promise<number> => {
    const changed = resolveAll(notes, Date.now());
    if (!changed.length) return 0;
    setData((d) => ({ ...d, notes: changed.reduce(upsertNote, d.notes) }));
    await store?.saveNotes(changed);
    return changed.length;
  };

  const deleteNote = async (n: Note) => {
    if (!window.confirm(`¿Borrar «${n.title || 'Sin título'}»? No se puede deshacer.`)) return;
    pending.current.delete(n.id);
    setData((d) => ({ ...d, notes: d.notes.filter((x) => x.id !== n.id) }));
    setSelectedId(null);
    setDraft(null);
    if (data.notes.some((x) => x.id === n.id)) await store?.deleteNote(n.id).catch((e) => setStatus((e as Error).message));
  };

  const saveAreas = async (areas: Area[]) => {
    setData((d) => ({ ...d, areas }));
    try { await store?.saveAreas(areas); setStatus('ok'); } catch (e) { setStatus(`No se pudo guardar el árbol: ${(e as Error).message}`); }
  };

  const go = (v: View) => {
    setView(v);
    setAreaFilter(null);
    setDraft(null);
    if (v === 'hoy') {
      const { note, isNew } = journalFor(data.notes, Date.now());
      if (isNew) setDraft(note);
      setSelectedId(note.id);
    } else setSelectedId(null);
  };

  useEffect(() => { if (boot === 'ready' && view === 'hoy' && !selectedId) go('hoy'); }); // abre el diario de hoy al entrar

  if (boot === 'loading') return <main className="login"><p className="muted">Cargando…</p></main>;
  if (boot === 'login') return <Login onLocal={() => { localStorage.setItem(LOCAL_FLAG, '1'); start(localStore()); }} />;

  const selected = draft && draft.id === selectedId ? draft : data.notes.find((n) => n.id === selectedId) ?? null;
  const kind = areaFilter ? null : view === 'hoy' ? 'diario' : kindFilter;
  const createNew = (folder = '') => {
    if (kind === 'diario') {
      const { note, isNew } = journalFor(data.notes, Date.now());
      if (isNew) setDraft(note);
      setSelectedId(note.id);
      return;
    }
    const n = kind === 'creencia'
      ? newNote('nota', Date.now(), { tags: [BELIEF_TAG], areaIds: data.areas.some((a) => a.id === 'mente') ? ['mente'] : [], html: BELIEF_TEMPLATE })
      : newNote(kind ?? 'nota', Date.now(), { areaIds: areaFilter ? [areaFilter] : [], folder });
    setDraft(n);
    setSelectedId(n.id);
  };

  const baseView = (
    <Base plan={data.plan} areas={data.areas} onChange={changePlan}
      readCloud={store?.kind === 'cloud' && userId ? async () => {
        const st = await readExcelsiorState(userId);
        if (!st) throw new Error('No hay partida de Excelsior en esta cuenta.');
        changePlan({ ...data.plan, excelsior: snapshotFrom(st, 'nube', Date.now()) });
      } : null} />
  );

  return (
    <div className="app">
      <nav className="side">
        {NAV.map((n) => (
          <span key={n.id} style={{ display: 'contents' }}>
            <button type="button" data-label={n.label} aria-label={n.label} className={`nav${view === n.id ? ' on' : ''}`} onClick={() => go(n.id)}><Icon name={n.id} /></button>
          </span>
        ))}
        <span className="rail-sep" />
        <button type="button" data-label="Ajustes · importar y exportar" aria-label="Ajustes" className={`nav${view === 'datos' ? ' on' : ''}`} onClick={() => go('datos')}><Icon name="datos" /></button>
        <span className={`dot${status === 'saving' ? ' saving' : status !== 'ok' ? ' error' : ''}`} title={status === 'ok' ? 'Guardado' : status === 'saving' ? 'Guardando…' : status} />
        {store?.kind === 'cloud'
          ? <button type="button" className="nav" data-label={`Salir (${email ?? 'cuenta'})`} aria-label="Salir" onClick={async () => { await flush(); await signOut(); location.reload(); }}><Icon name="salir" /></button>
          : <button type="button" className="nav" data-label="Solo en este navegador · Entrar con cuenta" aria-label="Entrar con cuenta" onClick={() => { localStorage.removeItem(LOCAL_FLAG); location.reload(); }}><Icon name="entrar" /></button>}
      </nav>
      <NoteLinksCtx.Provider value={linkApi}>
      <main className="main">
        {status !== 'ok' && status !== 'saving' && <p className="toast" onClick={() => setStatus('ok')}>{status}</p>}
        {view === 'hoy' ? (
          <><ReportCard plan={data.plan} /><Dashboard plan={data.plan} areas={data.areas} today={dayKey(Date.now())} journal={selected}
            practices={practices} onToggleDone={togglePracticeDone} excelsior={excelsiorDay(exState, dayKey(Date.now()))}
            onPlan={changePlan} onNote={changeNote} onDeleteNote={deleteNote} go={(v) => { if (v === 'ambitos') { setTreeTab('ambitos'); go('arbol'); } else { if (v === 'arbol') setTreeTab('caminos'); go(v); } }} /></>
        ) : view === 'revision' ? (
          <><button type="button" className="ghost back-hoy" onClick={() => go('hoy')}>← Hoy</button>
          <ReviewView plan={data.plan} areas={data.areas} practices={practices} excelsior={exState} onChange={changePlan} /></>
        ) : view === 'arbol' ? (
          <SkillTree key={treeTab} initialTab={treeTab} base={baseView} areas={data.areas} notes={data.notes} plan={data.plan} onPlan={changePlan}
            practices={practices} onPractice={togglePractice} onDeletePath={deletePathPractices} onChange={saveAreas} onOpenArea={(id) => { setView('notas'); setAreaFilter(id); setSelectedId(null); setDraft(null); }} />
        ) : view === 'grafo' ? (
          <GraphView notes={data.notes} areas={data.areas} plan={data.plan} options={graphOpts} onOptions={setGraphOpts} onOpen={linkApi.open} />
        ) : view === 'datos' ? (
          <ImportExport data={data}
            onImport={async (notes) => { await store!.saveNotes(notes); setData((d) => ({ ...d, notes: [...notes, ...d.notes] })); await convertLinks([...notes, ...data.notes]); }}
            onConvertLinks={() => convertLinks(data.notes)}
            onImportPaths={(text) => { const r = importPaths(data.plan, text, data.areas, Date.now()); if (r.added.length) changePlan(r.plan); return r; }}
            onRestore={async (copy) => { await store!.saveNotes(copy.notes); await store!.saveAreas(copy.areas); if (copy.plan) await store!.savePlan({ ...EMPTY_PLAN, ...copy.plan }); setData(await store!.load()); }} />
        ) : (
          <NotesView title={areaFilter ? 'Notas del ámbito' : 'Notas'} kindTabs={areaFilter ? undefined : { value: kindFilter, onChange: (k) => { setKindFilter(k); setSelectedId(null); setDraft(null); } }} kind={kind} areaId={areaFilter} notes={data.notes} areas={data.areas}
            selected={selected} onSelect={(n) => { setDraft(null); setSelectedId(n.id); }} onNew={(f) => createNew(f)}
            onQuickIdea={kind === 'idea' ? (text) => changeNote(newNote('idea', Date.now(), { title: text.slice(0, 80), html: `<p>${escapeHtml(text)}</p>` })) : undefined}
            onChange={changeNote} onChangeMany={changeNotes} onDelete={deleteNote} onClearArea={() => setAreaFilter(null)}
            aboveEditor={(n) => (n.kind === 'diario' && n.day ? <DayCloseBox close={excelsiorDay(exState, n.day)?.close ?? null} /> : null)} />
        )}
      </main>
      </NoteLinksCtx.Provider>
    </div>
  );
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
