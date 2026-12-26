// SSS: segundo cerebro. Diario, notas, ideas y skill tree; datos en Supabase (cuenta de Excelsior) o en este navegador.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onLayer, useBackClose } from './lib/back';
import type { Data, Note, Plan, Practice } from './types';
import type { Store } from './store/types';
import { localStore } from './store/local';
import { cloudStore, currentSession, readExcelsiorNights, readExcelsiorState, sb, signOut } from './store/cloud';
import { BELIEF_TAG, BELIEF_TEMPLATE, journalFor, newNote, upsertNote } from './lib/notes';
import { addDays, EMPTY_PLAN } from './lib/plan';
import { isPlanned, practiceFor, practiceId, upsertPractice } from './lib/practice';
import { migrateToPaths } from './lib/migrate';
import { AREAS_VERSION, upgradeAreas } from './lib/areas';
import { importPaths } from './lib/paths';
import { applySystem, checkSystem, isSystem, systemHash, systemState } from './lib/system';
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
import { RoutineView } from './ui/RoutineView';
import { snapshotFrom } from './lib/habits';
import { NotesView, type NoteFilter } from './ui/NotesView';
import { QuickCapture } from './ui/QuickCapture';
import { useReportAuto } from './ui/ReportCard';
import { SkillTree } from './ui/SkillTree';
import { RankUp } from './ui/Ranks';
import { ImportExport } from './ui/ImportExport';
import { Login } from './ui/Login';
import { folderStore, type DirLike, type FolderStore } from './store/folder';
import { askVault, savedVault, vaultReady, vaultSupported, type VaultDir } from './lib/vault';
import { FolderGate } from './ui/FolderCard';

// Menú: Hoy, Caminos, Rutina, Notas y Grafo. La revisión se abre desde Hoy y Ajustes va abajo del menú.
type View = 'hoy' | 'arbol' | 'rutina' | 'revision' | 'notas' | 'grafo' | 'datos';
const NAV: { id: View; label: string }[] = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'arbol', label: 'Caminos' },
  { id: 'rutina', label: 'Rutina' },
  { id: 'notas', label: 'Notas' },
  { id: 'grafo', label: 'Grafo' },
];
const LOCAL_FLAG = 'sss:local';
/** Modo carpeta en este navegador: las notas viven en la carpeta guardada en vault.ts. */
export const FOLDER_FLAG = 'pz:folder';
/** Con carpeta y cuenta: guardar además una copia de las notas en la nube (para el móvil). */
export const MIRROR_FLAG = 'pz:folder-mirror';
const FOLD_FLAG = 'pz:nav-folded';
type MakeBase = (withNotes: boolean) => Store;
const isFolder = (s: Store | null): s is FolderStore => !!s && 'rescan' in s;
const SAVE_DELAY = 700;

export function App() {
  const [boot, setBoot] = useState<'loading' | 'login' | 'folder' | 'ready'>('loading');
  /** Carpeta guardada que espera un clic para volver a dar permiso (el navegador lo quita al cerrarse). */
  const [gate, setGate] = useState<VaultDir | null>(null);
  const makeBase = useRef<MakeBase>(() => localStore());
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD_FLAG) === '1');
  const [sheet, setSheet] = useState(false);
  useBackClose(sheet, () => setSheet(false));
  const toggleFold = useCallback(() => setFolded((f) => { localStorage.setItem(FOLD_FLAG, f ? '0' : '1'); return !f; }), []);
  const [store, setStore] = useState<Store | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [data, setData] = useState<Data>({ notes: [], areas: [], plan: EMPTY_PLAN });
  const [view, setView] = useState<View>('hoy');
  const [treeArea, setTreeArea] = useState<string | null>(null); // ámbito con el que se abre Caminos
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Note | null>(null); // nota nueva que aún no se ha guardado
  const [areaFilter, setAreaFilter] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<NoteFilter>(null);
  const [status, setStatus] = useState<'ok' | 'saving' | string>('ok');
  const [systemMsg, setSystemMsg] = useState('');
  const [systemErr, setSystemErr] = useState('');
  const [practices, setPractices] = useState<Practice[]>([]);
  const [graphOpts, setGraphOpts] = useState<GraphOptions>(DEFAULT_GRAPH);
  /** Partida de Excelsior de esta cuenta, tal cual (solo lectura, solo en memoria). */
  const [exState, setExState] = useState<unknown>(null);
  const [exNights, setExNights] = useState<unknown[] | null>(null);
  const exRead = useRef(0);
  /** La partida se leyó bien: sin esto no se escribe nada automático sobre un plan vacío por error. */
  const loadedOk = useRef(false);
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
          readExcelsiorNights(uid).then(setExNights);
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
      loadedOk.current = true;
      setStore(s);
      setBoot('ready');
      loadPractices(s);
    } catch (e) {
      setStatus((e as Error).message);
      setStore(s);
      setBoot('ready');
    }
  }, [loadPractices]);

  /** Arranca con la carpeta si este navegador la tiene conectada; si no, como siempre. */
  const begin = useCallback(async (mk: MakeBase, uid?: string) => {
    makeBase.current = mk;
    if (localStorage.getItem(FOLDER_FLAG) && vaultSupported()) {
      const dir = await savedVault();
      if (dir) {
        if (await vaultReady(dir)) return start(folderStore(dir as unknown as DirLike, mk(false), !!localStorage.getItem(MIRROR_FLAG)), uid);
        setGate(dir); setBoot('folder');
        return;
      }
      localStorage.removeItem(FOLDER_FLAG);
    }
    return start(mk(true), uid);
  }, [start]);

  useEffect(() => {
    let done = false;
    currentSession().then((session) => {
      if (done) return;
      if (session) { done = true; setEmail(session.user.email ?? null); setUserId(session.user.id); begin((w) => cloudStore(session.user.id, w), session.user.id); }
      else if (localStorage.getItem(LOCAL_FLAG)) begin((w) => localStore(w));
      else setBoot('login');
    }).catch(() => (localStorage.getItem(LOCAL_FLAG) ? begin((w) => localStore(w)) : setBoot('login')));
    const { data: sub } = sb().auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session && !done) { done = true; setEmail(session.user.email ?? null); setUserId(session.user.id); begin((w) => cloudStore(session.user.id, w), session.user.id); }
    });
    return () => sub.subscription.unsubscribe();
  }, [begin]);

  /** Conecta una carpeta: escribe en ella las notas que ya tienes (sin pisar las suyas) y pasa a usarla. Devuelve cuántas escribió. */
  const connectFolder = async (dir: VaultDir): Promise<number> => {
    await flush();
    const fs = folderStore(dir as unknown as DirLike, makeBase.current(false), !!localStorage.getItem(MIRROR_FLAG));
    await fs.load();
    const written = await fs.adopt(data.notes);
    localStorage.setItem(FOLDER_FLAG, '1');
    await start(fs, userId ?? undefined);
    return written;
  };
  const disconnectFolder = () => { localStorage.removeItem(FOLDER_FLAG); localStorage.removeItem(MIRROR_FLAG); location.reload(); };
  const setMirror = async (on: boolean) => {
    if (on) {
      // Primera vez: sube todas las notas de la carpeta; luego cada guardado va a los dos sitios.
      await makeBase.current(false).saveNotes(data.notes);
      localStorage.setItem(MIRROR_FLAG, '1');
    } else localStorage.removeItem(MIRROR_FLAG);
    location.reload();
  };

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
      onFocus();
      if (store) loadPractices(store); // Excelsior puede haber marcado alguna
      if (userId && Date.now() - exRead.current > 120_000) {
        exRead.current = Date.now();
        readExcelsiorState(userId).then((st) => { if (st) setExState(st); }).catch(() => {});
        readExcelsiorNights(userId).then(setExNights);
      }
      if (!store?.refreshPlan || latestPlan.current) return;
      const fresh = await store.refreshPlan().catch(() => null);
      if (fresh && !latestPlan.current) setData((d) => ({ ...d, plan: { ...fresh, excelsior: d.plan.excelsior ?? fresh.excelsior } }));
    };
    const onPageHide = () => { flush(); savePlanNow(); };
    // Modo carpeta: al volver a la ventana (p. ej. desde Obsidian) se relee lo que cambió fuera.
    let lastScan = 0;
    const onFocus = async () => {
      if (!isFolder(store) || Date.now() - lastScan < 1500) return;
      lastScan = Date.now();
      const { changed, removed } = await store.rescan().catch(() => ({ changed: [], removed: [] as string[] }));
      const mine = changed.filter((n) => !pending.current.has(n.id));
      if (!mine.length && !removed.length) return;
      setData((d) => ({ ...d, notes: mine.reduce(upsertNote, d.notes.filter((n) => !removed.includes(n.id))) }));
      if (removed.length) setSelectedId((cur) => (cur && removed.includes(cur) ? null : cur));
    };
    window.addEventListener('focus', onFocus);
    const warn = (e: BeforeUnloadEvent) => {
      if (!pending.current.size && !latestPlan.current) return;
      flush(); savePlanNow();
      e.preventDefault();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('focus', onFocus);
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

  // Sistema Straight Seven: lo que escribe el mentor en la carpeta entra solo al abrir o al volver a la ventana…
  const latest = useRef(data);
  latest.current = data;
  const badSystem = useRef('');
  useEffect(() => {
    if (boot !== 'ready' || !isFolder(store) || !loadedOk.current) return;
    const read = async () => {
      const text = await store.readSystem().catch(() => null);
      if (!text) return;
      const { plan, areas } = latest.current, hash = systemHash(text);
      if (plan.systemSeen === hash || badSystem.current === hash) return;
      try {
        const r = applySystem(plan, text, areas, Date.now());
        changePlan(r.plan);
        setSystemErr('');
        setSystemMsg(`Tu mentor actualizó el sistema: ${r.ranked.length} rangos y ${r.added.length} caminos nuevos.${r.warnings.length ? ` Avisos: ${r.warnings.join(' ')}` : ''}`);
      } catch (e) { badSystem.current = hash; setSystemErr((e as Error).message); setSystemMsg((e as Error).message); }
    };
    // Al volver, se deja que antes llegue el plan de otro dispositivo. Si aun así chocan y manda el otro, cambia
    // `systemSeen` y este efecto vuelve a aplicar el archivo sobre el plan bueno.
    let t: ReturnType<typeof setTimeout> | undefined;
    const onFocus = () => { clearTimeout(t); t = setTimeout(read, 1200); };
    read();
    window.addEventListener('focus', onFocus);
    return () => { clearTimeout(t); window.removeEventListener('focus', onFocus); };
  }, [boot, store, changePlan, data.plan.systemSeen]);
  // …y el estado (rangos, pasos superados, prácticas) vuelve a la carpeta para que el mentor lo lea.
  useEffect(() => {
    if (boot !== 'ready' || !isFolder(store) || !loadedOk.current) return;
    const t = setTimeout(() => { store.writeState(systemState(data.plan, data.areas, practices, dayKey(Date.now()), [...(systemErr ? [systemErr] : []), ...(data.plan.systemWarnings ?? []), ...checkSystem(data.plan, data.areas)])).catch(() => {}); }, 1000);
    return () => clearTimeout(t);
  }, [boot, store, data.plan, data.areas, practices, systemErr]);

  // Informe semanal: se genera al abrir tras cerrar la semana (con los datos de Excelsior ya leídos).
  useReportAuto({ plan: data.plan, areas: data.areas, notes: data.notes, practices, excelsior: exState, nights: exNights ?? undefined, ready: boot === 'ready' && (!userId || (exState !== null && exNights !== null)), onPlan: (p) => changePlan(p) });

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
    if (!window.confirm(isFolder(store)
      ? `¿Borrar «${n.title || 'Sin título'}»? El archivo va a la carpeta .papelera de «${store.folderName}».`
      : `¿Borrar «${n.title || 'Sin título'}»? No se puede deshacer.`)) return;
    pending.current.delete(n.id);
    setData((d) => ({ ...d, notes: d.notes.filter((x) => x.id !== n.id) }));
    setSelectedId(null);
    setDraft(null);
    if (data.notes.some((x) => x.id === n.id)) await store?.deleteNote(n.id).catch((e) => setStatus((e as Error).message));
  };

  const go = (v: View) => {
    setView(v);
    setTreeArea(null);
    setAreaFilter(null);
    setDraft(null);
    if (v === 'hoy') {
      const { note, isNew } = journalFor(data.notes, Date.now());
      if (isNew) setDraft(note);
      setSelectedId(note.id);
    } else setSelectedId(null);
  };

  useEffect(() => { if (boot === 'ready' && view === 'hoy' && !selectedId) go('hoy'); });

  // «Atrás» vuelve a la sección anterior: cada sección es una entrada del historial.
  // En un efecto de diseño, para que vaya antes que las ventanas que abra la propia sección.
  useLayoutEffect(() => {
    if (boot !== 'ready' || history.state?.view === view) return;
    const first = history.state?.view === undefined && !onLayer();
    history[first || onLayer() ? 'replaceState' : 'pushState']({ view }, '');
  }, [view, boot]);

  const [capturing, setCapturing] = useState(false);
  // Atajos como en Excelsior: Ctrl+B pliega la barra; Ctrl+↑/↓ cambia de sección.
  const goRef = useRef(go);
  goRef.current = go;
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const v = e.state?.view as View | undefined;
      if (v && v !== viewRef.current) goRef.current(v);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() === 'b') { e.preventDefault(); toggleFold(); return; }
      if (e.key.toLowerCase() === 'i') {
        // Dentro del editor, Ctrl+I sigue siendo cursiva.
        if ((e.target as HTMLElement | null)?.closest('[contenteditable="true"]')) return;
        e.preventDefault(); setCapturing(true); return;
      }
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      const i = Math.max(NAV.findIndex((n) => n.id === viewRef.current), 0);
      goRef.current(NAV[(i + (e.key === 'ArrowDown' ? 1 : NAV.length - 1)) % NAV.length].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleFold]); // abre el diario de hoy al entrar

  if (boot === 'loading') return <main className="login"><p className="muted">Cargando…</p></main>;
  if (boot === 'folder' && gate) return (
    <FolderGate name={gate.name}
      onOpen={async () => { if (await askVault(gate)) { setBoot('loading'); start(folderStore(gate as unknown as DirLike, makeBase.current(false), !!localStorage.getItem(MIRROR_FLAG)), userId ?? undefined); } }}
      onSkip={() => { localStorage.removeItem(FOLDER_FLAG); setBoot('loading'); start(makeBase.current(true), userId ?? undefined); }} />
  );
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

  const statusText = status === 'ok' ? 'Guardado' : status === 'saving' ? 'Guardando…' : status;
  const statusDot = <span className={`dot${status === 'saving' ? ' saving' : status !== 'ok' ? ' error' : ''}`} aria-label={statusText} />;
  const whereLabel = isFolder(store) ? `Carpeta «${store.folderName || 'tu carpeta'}»` : store?.kind === 'cloud' ? 'Nube' : 'Este navegador';
  const accountButton = (cls: 'nav') => store?.kind === 'cloud'
    ? <button type="button" className={cls} aria-label="Salir" title={`Salir (${email ?? 'cuenta'})`} onClick={async () => { await flush(); await signOut(); location.reload(); }}><Icon name="salir" />{cls === 'nav' && <span className="nav-label">Salir</span>}</button>
    : <button type="button" className={cls} aria-label="Entrar con cuenta" title="Entrar con cuenta" onClick={() => { localStorage.removeItem(LOCAL_FLAG); location.reload(); }}><Icon name="entrar" />{cls === 'nav' && <span className="nav-label">Entrar</span>}</button>;

  return (
    <div className={`app${folded ? ' folded' : ''}`}>
      <nav className="side" aria-label="Secciones">
        <button type="button" className="nav side-fold" onClick={toggleFold} aria-expanded={!folded} data-label={folded ? 'Abrir la barra' : 'Cerrar la barra'}
          aria-label={folded ? 'Abrir la barra lateral' : 'Cerrar la barra lateral'} title={`${folded ? 'Abrir' : 'Cerrar'} la barra lateral (Ctrl+B)`}>
          <Icon name="panel" /><span className="nav-label">Project Zero</span>
        </button>
        {NAV.map((n) => (
          <button key={n.id} type="button" data-label={n.label} aria-label={n.label} aria-current={view === n.id ? 'page' : undefined} title={`${n.label} · Ctrl + ↑ / ↓ para cambiar de sección`}
            className={`nav${view === n.id ? ' on' : ''}`} onClick={() => go(n.id)}>
            <Icon name={n.id} /><span className="nav-label">{n.label}</span>
          </button>
        ))}
        <button type="button" className={`nav mob-only${view === 'datos' ? ' on' : ''}`} data-label="Más" onClick={() => setSheet(true)} aria-haspopup="dialog">
          <Icon name="mas" /><span className="nav-label">Más</span>{statusDot}
        </button>
        <span className="rail-sep" />
        <button type="button" aria-label="Ajustes" data-label="Ajustes" className={`nav side-only${view === 'datos' ? ' on' : ''}`} onClick={() => go('datos')} title="Ajustes · carpeta, importar y exportar">
          <Icon name="ajustes" /><span className="nav-label">Ajustes</span>
        </button>
        <span className="side-only side-status" title={`${statusText} · ${whereLabel}`}>{statusDot}<span className="nav-label">{whereLabel}</span></span>
        <span className="side-only">{accountButton('nav')}</span>
      </nav>
      {sheet && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label="Más" onClick={() => setSheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <p className="label">Más</p>
            <button type="button" className={`nav${view === 'datos' ? ' on' : ''}`} onClick={() => { go('datos'); setSheet(false); }}><Icon name="ajustes" /><span className="nav-label">Ajustes</span></button>
            {accountButton('nav')}
            <p className="me-sub sheet-foot">{statusDot}{email ?? 'Sin cuenta'} · {whereLabel}</p>
          </div>
        </div>
      )}
      {capturing && (
        <QuickCapture onClose={() => setCapturing(false)}
          onSave={(text) => changeNote(newNote('idea', Date.now(), { folder: 'Bandeja', title: text.slice(0, 80), html: `<p>${escapeHtml(text)}</p>` }))} />
      )}
      <RankUp plan={data.plan} areas={data.areas} account={userId ?? 'local'} />
      <NoteLinksCtx.Provider value={linkApi}>
      <main className="main">
        {status !== 'ok' && status !== 'saving' && <p className="toast" onClick={() => setStatus('ok')}>{status}</p>}
        {systemMsg && <p className="notice" role="status">{systemMsg} <button type="button" className="link" onClick={() => setSystemMsg('')}>Cerrar</button></p>}
        {view === 'hoy' ? (
          <Dashboard plan={data.plan} areas={data.areas} today={dayKey(Date.now())} journal={selected}
            practices={practices} onToggleDone={togglePracticeDone} excelsior={excelsiorDay(exState, dayKey(Date.now()))}
            onPlan={changePlan} onNote={changeNote} onDeleteNote={deleteNote} go={go} cloud={!!userId} onRank={(id) => { go('arbol'); setTreeArea(id); }} />
        ) : view === 'revision' ? (
          <><button type="button" className="ghost back-hoy" onClick={() => go('hoy')}>← Hoy</button>
          <ReviewView plan={data.plan} areas={data.areas} practices={practices} excelsior={exState} nights={exNights ?? undefined} onChange={changePlan} /></>
        ) : view === 'arbol' ? (
          <SkillTree startArea={treeArea} areas={data.areas} notes={data.notes} plan={data.plan} onPlan={changePlan}
            practices={practices} onPractice={togglePractice} onDeletePath={deletePathPractices} onOpenArea={(id) => { setView('notas'); setAreaFilter(id); setSelectedId(null); setDraft(null); }} />
        ) : view === 'rutina' ? (
          <RoutineView plan={data.plan} onPlan={changePlan} />
        ) : view === 'grafo' ? (
          <GraphView notes={data.notes} areas={data.areas} plan={data.plan} options={graphOpts} onOptions={setGraphOpts} onOpen={linkApi.open} />
        ) : view === 'datos' ? (
          <ImportExport data={data}
            folder={{ supported: vaultSupported(), name: isFolder(store) ? store.folderName || 'tu carpeta' : null, cloud: !!userId, mirror: !!localStorage.getItem(MIRROR_FLAG), onConnect: connectFolder, onDisconnect: disconnectFolder, onMirror: setMirror }}
            onImport={async (notes) => { await store!.saveNotes(notes); setData((d) => ({ ...d, notes: [...notes, ...d.notes] })); await convertLinks([...notes, ...data.notes]); }}
            onConvertLinks={() => convertLinks(data.notes)}
            onImportPaths={(text) => {
              if (isSystem(text)) { const s = applySystem(data.plan, text, data.areas, Date.now()); changePlan(s.plan); return s; }
              const r = importPaths(data.plan, text, data.areas, Date.now()); if (r.added.length) changePlan(r.plan); return r; }}
            onRestore={async (copy) => { await store!.saveNotes(copy.notes); await store!.saveAreas(copy.areas); if (copy.plan) await store!.savePlan({ ...EMPTY_PLAN, ...copy.plan }); setData(await store!.load()); }} />
        ) : (
          <NotesView title={areaFilter ? 'Notas del ámbito' : 'Notas'} kindTabs={areaFilter ? undefined : { value: kindFilter, onChange: (k) => { setKindFilter(k); setSelectedId(null); setDraft(null); } }} kind={kind} areaId={areaFilter} notes={data.notes} areas={data.areas}
            selected={selected} onSelect={(n) => { setDraft(null); setSelectedId(n.id); }} onNew={(f) => createNew(f)} onBack={() => { setDraft(null); setSelectedId(null); }}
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
