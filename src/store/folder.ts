// Modo carpeta: las notas son archivos .md de una carpeta de tu PC (como un vault de Obsidian).
// El resto (caminos, plan, ámbitos, práctica del día) sigue en el almacén de siempre: la nube o este navegador.
// Solo en Chrome/Edge de escritorio (File System Access). Nada se borra de verdad: borrar mueve a «.papelera».
import type { Data, Note } from '../types';
import type { Store } from './types';
import { fileToNote, idFromPath, isNotePath, mergeBody, noteToFile, notePath, rewriteFile, splitRaw, TRASH } from '../lib/mdfile';
import { htmlToMd, type NameOf } from '../lib/markdown';
import { linkName } from '../lib/mdname';
import { linkKey, noteHref, resolveWikiLinks, retarget, titleIndex } from '../lib/links';
import { markdownToHtml } from '../lib/obsidian';
import { PartialSave } from '../lib/sync';

/** Lo mínimo de la API de carpetas que se usa (así se puede probar con una carpeta falsa). */
export interface DirLike {
  name: string;
  values(): AsyncIterable<DirLike | FileLike>;
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirLike>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<FileLike>;
  removeEntry(name: string): Promise<void>;
}
export interface FileLike {
  kind: 'file';
  name: string;
  getFile(): Promise<{ lastModified: number; size?: number; text(): Promise<string> }>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void>; abort?(): Promise<void> }>;
}
const isDir = (h: DirLike | FileLike): h is DirLike => (h as { kind?: string }).kind === 'directory';

interface Entry { path: string; mtime: number; title: string; folder: string; day?: string;
  /** El texto tal como lo dio el archivo: si sigue igual, al guardar no se reescribe el cuerpo. */
  html: string;
  size?: number;
  /** Huella del texto del archivo la última vez que la app lo leyó o lo escribió. Si ya no coincide, cambió fuera. */
  sig: string }
interface Seen { path: string; mtime: number; size?: number; sig: string; note: Note }
const sigOf = (text: string) => idFromPath(text);
const errorText = (e: unknown) => (e as Error)?.message || String(e);

export interface FolderChanges { changed: Note[]; removed: string[] }
export type FolderStore = Store & {
  /**
   * Relee la carpeta: lo que cambió fuera (Obsidian, otro programa) desde la última vez.
   * `busy`: notas con texto tuyo sin guardar. No se tocan: al guardarlas se ve el choque y no se pierde ninguna versión.
   */
  rescan(busy?: (id: string) => boolean): Promise<FolderChanges>;
  /** Escribe notas que vienen de otro sitio (la nube, este navegador) sin pisar las que ya están. Devuelve cuántas escribió. */
  adopt(notes: Note[]): Promise<number>;
  folderName: string;
  /** Notas con enlaces puestos al día al renombrar otra, desde la última vez que se preguntó. */
  takeRelinked(): Note[];
  /** Carpetas que hay en el disco (también las vacías), según la última lectura. */
  folders(): string[];
  addFolder(path: string): Promise<void>;
  /** Quita una carpeta y sus subcarpetas solo si ya no queda ningún archivo dentro (un PDF o una imagen la conservan). */
  dropFolder(path: string): Promise<void>;
  /** Texto de Sistema/straight-seven.json (lo escribe el mentor), o null si no está. */
  readSystem(): Promise<string | null>;
  /** Deja el estado para el mentor en Sistema/estado.json. Solo si la carpeta Sistema ya existe. */
  writeState(text: string): Promise<void>;
};

export const SYSTEM_DIR = 'Sistema';

async function walk(dir: DirLike, prefix = '', dirs?: Set<string>): Promise<{ path: string; file: FileLike }[]> {
  const out: { path: string; file: FileLike }[] = [];
  for await (const h of dir.values()) {
    if (h.name.startsWith('.')) continue; // .obsidian, .papelera, .git…
    const path = prefix ? `${prefix}/${h.name}` : h.name;
    if (isDir(h)) { dirs?.add(path); out.push(...(await walk(h, path, dirs))); }
    else if (isNotePath(path)) out.push({ path, file: h });
  }
  return out;
}

async function dirFor(root: DirLike, folder: string, create: boolean): Promise<DirLike> {
  let d = root;
  for (const part of folder.split('/').filter(Boolean)) d = await d.getDirectoryHandle(part, { create });
  return d;
}
const split = (path: string) => { const i = path.lastIndexOf('/'); return i < 0 ? ['', path] : [path.slice(0, i), path.slice(i + 1)]; };

/** Convierte los [[Título]] en enlaces por id, sin tocar la fecha de edición. */
function linkUp(notes: Note[], idx: Map<string, string>): Note[] {
  return notes.map((n) => { const html = resolveWikiLinks(n.html, idx); return html === n.html ? n : { ...n, html }; });
}

/**
 * `base`: almacén para todo lo que no son notas. `mirror`: además guarda una copia de cada nota en `base`
 * (para leerlas en el móvil). Sin copia, las notas no salen de tu PC.
 */
export function folderStore(root: DirLike, base: Store, mirror = false): FolderStore {
  const byId = new Map<string, Entry>();
  // Rutas ocupadas, en minúsculas: en Windows y Mac «Nota.md» y «nota.md» son el mismo archivo.
  const paths = new Set<string>();
  const low = (p: string) => p.toLowerCase();
  let dirs = new Set<string>();
  let notes: Note[] = [];
  /** Notas cuyo archivo cambió solo porque otra nota se renombró: la app tiene que ver el enlace nuevo. */
  const relinked = new Map<string, { note: Note; was: string }>();
  /** Archivos borrados en esta visita: «Deshacer» los devuelve letra por letra. */
  const gone = new Map<string, { text: string; html: string }>();

  // Una sola operación de disco a la vez: dos guardados seguidos de la misma nota no se confunden con un cambio de fuera.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(f: () => Promise<T>): Promise<T> => { const r = queue.then(f, f); queue = r.catch(() => {}); return r; };

  const track = (id: string, e: Entry) => {
    const old = byId.get(id);
    if (old) paths.delete(low(old.path));
    byId.set(id, e); paths.add(low(e.path));
  };

  const pathOf = (id: string) => byId.get(id)?.path;
  const baseOf = (path: string) => split(path)[1].replace(/\.md$/i, '');
  const index = (all: Note[]) => titleIndex(all, pathOf);
  /** A qué nombre se enlaza cada nota: el de su archivo, o su ruta si hay otro archivo que se llama igual. */
  const linkNames = (): NameOf => {
    const times = new Map<string, number>();
    return (id) => {
      if (!times.size) for (const e of byId.values()) { const k = low(baseOf(e.path)); times.set(k, (times.get(k) ?? 0) + 1); }
      const e = byId.get(id);
      if (!e) { const n = notes.find((x) => x.id === id); return n && (linkName(n) || undefined); }
      const base = baseOf(e.path);
      return times.get(low(base))! > 1 ? e.path.replace(/\.md$/i, '') : base;
    };
  };

  /** Mira todos los archivos. Solo lee los que han cambiado; `same` = los que siguen como estaban (o no se han podido leer). */
  async function scan(): Promise<{ fresh: Seen[]; same: Set<string> }> {
    const found = new Set<string>();
    const files = await walk(root, '', found);
    dirs = found;
    const known = new Map([...byId].map(([id, e]) => [e.path, { id, e }]));
    const same = new Set<string>(), read: Seen[] = [];
    for (const { path, file } of files) {
      const k = known.get(path);
      try {
        const f = await file.getFile();
        if (k && k.e.mtime === f.lastModified && k.e.size === f.size) { same.add(k.id); continue; }
        const text = await f.text(), sig = sigOf(text);
        if (k && k.e.sig === sig) { Object.assign(k.e, { mtime: f.lastModified, size: f.size }); same.add(k.id); continue; }
        read.push({ path, mtime: f.lastModified, size: f.size, sig, note: fileToNote(path, text, f.lastModified) });
      } catch { if (k) same.add(k.id); } // un archivo que ahora no se puede leer no tumba la carpeta ni da la nota por borrada
    }
    // Cada archivo, un id. Si varios traen el mismo (copias de una nota), se lo queda el que ya lo tenía, luego el que lo
    // lleva escrito y luego el de nombre más corto; los demás reciben uno propio, siempre el mismo.
    const order = (r: Seen) => (known.get(r.path)?.id === r.note.id ? 0 : r.note.id !== idFromPath(r.path) ? 1 : 2);
    const used = new Set(same), fresh: Seen[] = [];
    for (const r of read.sort((x, y) => order(x) - order(y) || x.path.length - y.path.length || (x.path < y.path ? -1 : 1))) {
      let id = r.note.id;
      for (let i = 0; used.has(id); i++) id = idFromPath(`copia ${i} ${r.path}`);
      used.add(id);
      fresh.push(id === r.note.id ? r : { ...r, note: { ...r.note, id } });
    }
    return { fresh, same };
  }

  const entry = (r: Omit<Seen, 'note'>, n: Note): Entry => ({ path: r.path, mtime: r.mtime, size: r.size, sig: r.sig, title: n.title, folder: n.folder, day: n.day, html: n.html });

  async function writeFile(path: string, text: string): Promise<Omit<Seen, 'note'>> {
    const [folder, name] = split(path);
    const dir = await dirFor(root, folder, true), existed = !!(await fileAt(path));
    const fh = await dir.getFileHandle(name, { create: true });
    let w: Awaited<ReturnType<FileLike['createWritable']>> | undefined;
    try {
      w = await fh.createWritable();
      await w.write(text);
      await w.close();
    } catch (e) {
      await w?.abort?.().catch(() => {});
      // Sin esto quedaría un archivo vacío, y cada reintento crearía otro con «(2)», «(3)»…
      if (!existed && await fh.getFile().then((f) => f.text()).then((t) => !t, () => false)) await removeFile(path);
      throw e;
    }
    const f = await fh.getFile();
    return { path, mtime: f.lastModified, size: f.size, sig: sigOf(text) };
  }

  async function fileAt(path: string): Promise<FileLike | null> {
    const [folder, name] = split(path);
    try { return await (await dirFor(root, folder, false)).getFileHandle(name); } catch { return null; }
  }

  async function removeFile(path: string) {
    const [folder, name] = split(path);
    try { await (await dirFor(root, folder, false)).removeEntry(name); } catch { /* ya no estaba */ }
  }

  /** Mueve un archivo a .papelera/ (copia y borra: la API no tiene «mover» en todos los navegadores). */
  async function toTrash(path: string): Promise<string | null> {
    const fh = await fileAt(path);
    if (!fh) return null;
    const text = await (await fh.getFile()).text();
    await copyToTrash(path, text);
    await removeFile(path);
    return text;
  }

  async function copyToTrash(path: string, text: string, mark = '') {
    const [folder, name] = split(path);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const to = `${TRASH}/${folder ? `${folder}/` : ''}${name.replace(/\.md$/i, '')}${mark} ${stamp}`;
    let at = `${to}.md`;
    for (let i = 2; await fileAt(at); i++) at = `${to} (${i}).md`;
    await writeFile(at, text);
  }

  const textAt = async (path: string) => { const fh = await fileAt(path); return fh ? (await fh.getFile()).text() : undefined; };

  /** Escribe la nota. `old`: el texto que tiene ahora su archivo, si ya existe. */
  async function writeNote(n: Note, all: Note[], old?: string): Promise<void> {
    const e = byId.get(n.id);
    // Se mantiene el nombre del archivo mientras no cambien título, carpeta ni día (no rompe enlaces de Obsidian).
    const keep = e && e.title === n.title && e.folder === n.folder && e.day === n.day;
    const own = e ? low(e.path) : '';
    // También cuenta como ocupado un archivo creado fuera (Obsidian) que aún no se ha leído: nunca se pisa.
    const taken = new Set<string>();
    const next = () => notePath(n, (p) => low(p) !== own && (paths.has(low(p)) || taken.has(p)));
    let path = keep ? e.path : next();
    while (low(path) !== own && await fileAt(path)) { taken.add(path); path = next(); }
    // Si solo cambian las mayúsculas es el mismo archivo: se escribe en él, no se «mueve» (se borraría).
    if (e && low(path) === own) path = e.path;
    const from = e ?? gone.get(n.id);
    const before = old ?? (e ? undefined : gone.get(n.id)?.text);
    // Lo caro (nombres e índice de toda la carpeta) solo se calcula si hace falta: mover una carpeta grande no espera.
    let idx: Map<string, string> | null = null;
    const names = linkNames(), index0 = () => (idx ??= index(all));
    let text: string;
    if (before === undefined || !from) text = noteToFile(n, all, path, `${htmlToMd(n.html, names)}\n`);
    else {
      let { body } = splitRaw(before);
      const md = n.html === from.html ? '' : htmlToMd(n.html, names);
      if (n.html !== from.html && md !== htmlToMd(from.html, names)) {
        const merged = mergeBody(body, md, (x) => htmlToMd(resolveWikiLinks(markdownToHtml(x), index0()), names));
        // Cambias algo que la app no sabe escribir igual: el original queda antes en .papelera.
        if (merged.lossy) await copyToTrash(e?.path ?? path, before, ' (antes de editar)');
        body = merged.body;
      }
      text = rewriteFile(before, n, path, body);
    }
    const href = noteHref(n.id);
    const linked = e && (e.path !== path || e.title !== n.title) ? all.filter((x) => x.id !== n.id && byId.get(x.id)?.html.includes(href)) : [];
    if (linked.length) index0(); // antes de mover: a quién apuntaba cada nombre
    const done = await writeFile(path, text);
    gone.delete(n.id);
    if (e && e.path !== path) await removeFile(e.path);
    for (let d = split(path)[0]; d; d = split(d)[0]) dirs.add(d);
    track(n.id, entry(done, n));
    if (e && linked.length) await relink(n, e, path, index0(), linked);
  }

  /** La nota cambió de nombre o de sitio: los [[enlaces]] de los otros archivos la siguen, como hace Obsidian. */
  async function relink(n: Note, was: Entry, path: string, idx: Map<string, string>, linked: Note[]) {
    const oldPath = linkKey(was.path), renamed = low(baseOf(was.path)) !== low(baseOf(path)) || was.title !== n.title;
    const names = new Set([was.title, baseOf(was.path)].map(linkKey).filter(Boolean));
    const to = linkNames()(n.id)!;
    for (const other of linked) {
      const e = byId.get(other.id);
      if (!e) continue;
      try {
        const old = await textAt(e.path);
        if (old === undefined) continue;
        const text = retarget(old, (t) => {
          const k = linkKey(t);
          if (k === oldPath && k.includes('/')) return path.replace(/\.md$/i, '');
          return renamed && names.has(k) && (idx.get(k) ?? n.id) === n.id ? to : null;
        });
        if (text === old) continue;
        const done = await writeFile(e.path, text);
        // Si además había cambiado fuera, la huella vieja se queda: la próxima lectura lo verá.
        if (sigOf(old) !== e.sig) continue;
        const cur = notes.find((x) => x.id === other.id);
        const html = resolveWikiLinks(markdownToHtml(splitRaw(text).body), index(notes));
        Object.assign(e, { mtime: done.mtime, size: done.size, sig: done.sig });
        if (!cur || cur.html !== e.html) continue; // se está guardando ahora mismo con texto nuevo
        const was = relinked.get(cur.id)?.was ?? e.html;
        e.html = html;
        const next = { ...cur, html };
        notes = notes.map((x) => (x.id === next.id ? next : x));
        relinked.set(next.id, { note: next, was });
      } catch { /* ese enlace se queda como estaba */ }
    }
  }

  /** Borra carpetas vacías de dentro afuera. Devuelve si quedó vacía. */
  async function prune(dir: DirLike): Promise<boolean> {
    let empty = true;
    const subs: DirLike[] = [];
    for await (const h of dir.values()) { if (isDir(h)) subs.push(h); else empty = false; }
    for (const d of subs) { if (await prune(d)) await dir.removeEntry(d.name); else empty = false; }
    return empty;
  }

  /** Da por buena la versión del disco de una nota que cambió fuera. */
  function take(id: string, e: Entry, f: { lastModified: number; size?: number }, text: string): Note {
    const raw = { ...fileToNote(e.path, text, f.lastModified), id };
    notes = notes.map((x) => (x.id === id ? raw : x));
    const [theirs] = linkUp([raw], index(notes));
    notes = notes.map((x) => (x.id === id ? theirs : x));
    byId.set(id, entry({ path: e.path, mtime: f.lastModified, size: f.size, sig: sigOf(text) }, theirs));
    return theirs;
  }

  const store: FolderStore = {
    kind: base.kind,
    folders: () => [...dirs],
    addFolder: (path) => serial(async () => {
      await dirFor(root, path, true);
      for (let d = path; d; d = split(d)[0]) dirs.add(d);
    }),
    dropFolder: (path) => serial(async () => {
      const [parent, name] = split(path);
      try {
        const at = await dirFor(root, parent, false);
        if (await prune(await at.getDirectoryHandle(name))) await at.removeEntry(name);
      } catch { /* ya no estaba */ }
      const found = new Set<string>();
      await walk(root, '', found);
      dirs = found;
    }),
    takeRelinked: () => { const out = [...relinked.values()].map((r) => r.note); relinked.clear(); return out; },
    folderName: root.name,
    async load(): Promise<Data> {
      const [rest, files] = await Promise.all([base.load(), serial(async () => { byId.clear(); paths.clear(); return (await scan()).fresh; })]);
      for (const r of files) track(r.note.id, entry(r, r.note));
      notes = files.map((r) => r.note);
      notes = linkUp(notes, index(notes));
      for (const n of notes) byId.get(n.id)!.html = n.html;
      return { ...rest, notes };
    },
    saveNotes: (changed) => serial(async () => {
      const all = new Map(notes.map((n) => [n.id, n]));
      for (const n of changed) all.set(n.id, n);
      notes = [...all.values()];
      const newer: Note[] = [], failed: string[] = [];
      let error = '';
      for (const c of changed) {
        // Solo cambia de sitio y otra nota acaba de actualizar sus enlaces: se guarda con los enlaces nuevos.
        const up = relinked.get(c.id), n = up && c.html === up.was ? { ...c, html: up.note.html } : c;
        if (up && n === c) relinked.delete(c.id);
        else if (up) { relinked.set(c.id, { note: n, was: up.was }); notes = notes.map((x) => (x.id === c.id ? n : x)); }
        try {
          const e = byId.get(n.id), fh = e && await fileAt(e.path), f = fh ? await fh.getFile() : null;
          const text = await f?.text();
          if (e && f && text !== undefined && sigOf(text) !== e.sig) {
            // Se editó fuera desde la última lectura: manda el archivo y tu versión queda como copia.
            newer.push(take(n.id, e, f, text));
            continue;
          }
          await writeNote(n, notes, text);
        } catch (err) { failed.push(n.id); error ||= `«${n.title || 'Sin título'}»: ${errorText(err)}`; } // una nota que falla no frena a las demás
      }
      if (mirror) await base.saveNotes(changed.filter((n) => !failed.includes(n.id) && !newer.some((x) => x.id === n.id))).catch(() => []);
      if (failed.length) throw new PartialSave(error, failed, newer);
      return newer;
    }),
    // Para mover una nota que se acaba de editar fuera: se mueve con el texto nuevo.
    freshNotes: (ids) => serial(async () => {
      const out: Note[] = [];
      for (const id of ids) {
        const e = byId.get(id), fh = e && await fileAt(e.path), f = fh ? await fh.getFile() : null;
        const text = await f?.text();
        if (e && f && text !== undefined && sigOf(text) !== e.sig) out.push({ ...take(id, e, f, text), updatedAt: Date.now() });
      }
      return out;
    }),
    deleteNote: (id) => serial(async () => {
      const e = byId.get(id);
      if (e) {
        const text = await toTrash(e.path);
        if (text !== null) gone.set(id, { text, html: e.html });
        paths.delete(low(e.path)); byId.delete(id);
      }
      notes = notes.filter((n) => n.id !== id);
      if (mirror) await base.deleteNote(id).catch(() => {});
    }),
    rescan: (busy = () => false) => serial(async () => {
      const { fresh, same } = await scan();
      const at = new Map(fresh.map((r) => [r.note.id, r]));
      const changed: Seen[] = [], removed: string[] = [];
      for (const [id, e] of [...byId]) {
        const r = at.get(id);
        if (r && busy(id)) { track(id, { ...e, path: r.path }); at.delete(id); } // la huella vieja delata el choque al guardar
        else if (!r && !same.has(id)) { paths.delete(low(e.path)); byId.delete(id); if (!busy(id)) removed.push(id); }
      }
      for (const r of at.values()) { track(r.note.id, entry(r, r.note)); changed.push(r); }
      if (!changed.length && !removed.length) return { changed: [], removed: [] };
      const map = new Map(notes.map((n) => [n.id, n]));
      for (const id of removed) map.delete(id);
      for (const r of changed) map.set(r.note.id, r.note);
      notes = [...map.values()];
      notes = linkUp(notes, index(notes));
      const out = notes.filter((n) => at.has(n.id));
      for (const n of out) byId.get(n.id)!.html = n.html;
      if (mirror && out.length) await base.saveNotes(out).catch(() => []);
      return { changed: out, removed };
    }),
    adopt: (incoming) => serial(async () => {
      const key = (n: Note) => `${n.kind}|${n.folder}|${n.kind === 'diario' ? n.day : n.title}`.toLowerCase();
      const have = new Set(notes.map(key));
      const fresh = incoming.filter((n) => !byId.has(n.id) && !have.has(key(n)));
      const all = [...notes, ...fresh];
      for (const n of fresh) await writeNote(n, all);
      notes = all;
      return fresh.length;
    }),
    readSystem: () => serial(async () => {
      const fh = await fileAt(`${SYSTEM_DIR}/straight-seven.json`);
      return fh ? (await fh.getFile()).text() : null;
    }),
    writeState: (text) => serial(async () => {
      try { await dirFor(root, SYSTEM_DIR, false); } catch { return; }
      const path = `${SYSTEM_DIR}/estado.json`;
      const fh = await fileAt(path);
      if (fh && (await (await fh.getFile()).text()) === text) return;
      await writeFile(path, text);
    }),
    saveAreas: (a) => base.saveAreas(a),
    savePlan: (p) => base.savePlan(p),
    refreshPlan: base.refreshPlan ? () => base.refreshPlan!() : undefined,
    listPractices: (f, t) => base.listPractices(f, t),
    putPractice: (p) => base.putPractice(p),
    deletePractice: (id) => base.deletePractice(id),
    setPracticeDone: (id, d) => base.setPracticeDone(id, d),
  };
  return store;
}
