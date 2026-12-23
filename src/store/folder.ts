// Modo carpeta: las notas son archivos .md de una carpeta de tu PC (como un vault de Obsidian).
// El resto (caminos, plan, ámbitos, práctica del día) sigue en el almacén de siempre: la nube o este navegador.
// Solo en Chrome/Edge de escritorio (File System Access). Nada se borra de verdad: borrar mueve a «.papelera».
import type { Data, Note } from '../types';
import type { Store } from './types';
import { fileToNote, isNotePath, noteToFile, notePath, TRASH } from '../lib/mdfile';
import { resolveWikiLinks, titleIndex } from '../lib/links';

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
  getFile(): Promise<{ lastModified: number; text(): Promise<string> }>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}
const isDir = (h: DirLike | FileLike): h is DirLike => (h as { kind?: string }).kind === 'directory';

interface Entry { path: string; mtime: number; title: string; folder: string; day?: string }

export interface FolderChanges { changed: Note[]; removed: string[] }
export type FolderStore = Store & {
  /** Relee la carpeta: lo que cambió fuera (Obsidian, otro programa) desde la última vez. */
  rescan(): Promise<FolderChanges>;
  /** Escribe notas que vienen de otro sitio (la nube, este navegador) sin pisar las que ya están. Devuelve cuántas escribió. */
  adopt(notes: Note[]): Promise<number>;
  folderName: string;
  /** Texto de Sistema/straight-seven.json (lo escribe el mentor), o null si no está. */
  readSystem(): Promise<string | null>;
  /** Deja el estado para el mentor en Sistema/estado.json. Solo si la carpeta Sistema ya existe. */
  writeState(text: string): Promise<void>;
};

export const SYSTEM_DIR = 'Sistema';

async function walk(dir: DirLike, prefix = ''): Promise<{ path: string; file: FileLike }[]> {
  const out: { path: string; file: FileLike }[] = [];
  for await (const h of dir.values()) {
    if (h.name.startsWith('.')) continue; // .obsidian, .papelera, .git…
    const path = prefix ? `${prefix}/${h.name}` : h.name;
    if (isDir(h)) out.push(...(await walk(h, path)));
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
function linkUp(notes: Note[]): Note[] {
  const idx = titleIndex(notes);
  return notes.map((n) => { const html = resolveWikiLinks(n.html, idx); return html === n.html ? n : { ...n, html }; });
}

/**
 * `base`: almacén para todo lo que no son notas. `mirror`: además guarda una copia de cada nota en `base`
 * (para leerlas en el móvil). Sin copia, las notas no salen de tu PC.
 */
export function folderStore(root: DirLike, base: Store, mirror = false): FolderStore {
  const byId = new Map<string, Entry>();
  const paths = new Set<string>();
  let notes: Note[] = [];

  // Una sola operación de disco a la vez: dos guardados seguidos de la misma nota no se confunden con un cambio de fuera.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(f: () => Promise<T>): Promise<T> => { const r = queue.then(f, f); queue = r.catch(() => {}); return r; };

  const track = (id: string, e: Entry) => {
    const old = byId.get(id);
    if (old) paths.delete(old.path);
    byId.set(id, e); paths.add(e.path);
  };

  async function readAll(): Promise<{ note: Note; path: string; mtime: number }[]> {
    const files = await walk(root);
    const out: { note: Note; path: string; mtime: number }[] = [];
    for (const { path, file } of files) {
      try {
        const f = await file.getFile();
        out.push({ note: fileToNote(path, await f.text(), f.lastModified), path, mtime: f.lastModified });
      } catch { /* un archivo que no se puede leer no tumba la carpeta */ }
    }
    // Dos archivos con el mismo id (copiado a mano): el segundo pasa a tener id propio por su ruta.
    const seen = new Set<string>();
    for (const r of out) {
      if (seen.has(r.note.id)) r.note = { ...r.note, id: `${r.note.id}-${r.path.length}${r.path.charCodeAt(0)}` };
      seen.add(r.note.id);
    }
    return out;
  }

  async function writeFile(path: string, text: string): Promise<number> {
    const [folder, name] = split(path);
    const fh = await (await dirFor(root, folder, true)).getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
    return (await fh.getFile()).lastModified;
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
  async function toTrash(path: string) {
    const fh = await fileAt(path);
    if (!fh) return;
    const text = await (await fh.getFile()).text();
    const [folder, name] = split(path);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    await writeFile(`${TRASH}/${folder ? `${folder}/` : ''}${name.replace(/\.md$/i, '')} ${stamp}.md`, text);
    await removeFile(path);
  }

  async function writeNote(n: Note, all: Note[]): Promise<void> {
    const e = byId.get(n.id);
    // Se mantiene el nombre del archivo mientras no cambien título, carpeta ni día (no rompe enlaces de Obsidian).
    const keep = e && e.title === n.title && e.folder === n.folder && e.day === n.day;
    const path = keep ? e.path : notePath(n, (p) => paths.has(p) && p !== e?.path);
    const mtime = await writeFile(path, noteToFile(n, all, path));
    if (e && e.path !== path) await removeFile(e.path);
    track(n.id, { path, mtime, title: n.title, folder: n.folder, day: n.day });
  }

  const store: FolderStore = {
    kind: base.kind,
    folderName: root.name,
    async load(): Promise<Data> {
      const [rest, files] = await Promise.all([base.load(), readAll()]);
      byId.clear(); paths.clear();
      for (const r of files) track(r.note.id, { path: r.path, mtime: r.mtime, title: r.note.title, folder: r.note.folder, day: r.note.day });
      notes = linkUp(files.map((r) => r.note));
      return { ...rest, notes };
    },
    saveNotes: (changed) => serial(async () => {
      const all = new Map(notes.map((n) => [n.id, n]));
      for (const n of changed) all.set(n.id, n);
      notes = [...all.values()];
      const newer: Note[] = [];
      for (const n of changed) {
        const e = byId.get(n.id);
        if (e) {
          // ¿Se editó fuera desde la última lectura? Entonces manda el archivo y tu versión queda como copia.
          const fh = await fileAt(e.path);
          const f = fh ? await fh.getFile() : null;
          if (f && f.lastModified > e.mtime) {
            const theirs = { ...fileToNote(e.path, await f.text(), f.lastModified), id: n.id };
            e.mtime = f.lastModified;
            const fixed = linkUp([...notes.filter((x) => x.id !== n.id), theirs]).find((x) => x.id === n.id) ?? theirs;
            notes = notes.map((x) => (x.id === n.id ? fixed : x));
            newer.push(fixed);
            continue;
          }
        }
        await writeNote(n, notes);
      }
      if (mirror) await base.saveNotes(changed.filter((n) => !newer.some((x) => x.id === n.id))).catch(() => []);
      return newer;
    }),
    deleteNote: (id) => serial(async () => {
      const e = byId.get(id);
      notes = notes.filter((n) => n.id !== id);
      if (e) { await toTrash(e.path); paths.delete(e.path); byId.delete(id); }
      if (mirror) await base.deleteNote(id).catch(() => {});
    }),
    rescan: () => serial(async () => {
      const files = await readAll();
      const seenIds = new Set<string>();
      const changed: Note[] = [];
      for (const r of files) {
        seenIds.add(r.note.id);
        const e = byId.get(r.note.id);
        if (e && e.path === r.path && e.mtime === r.mtime) continue;
        track(r.note.id, { path: r.path, mtime: r.mtime, title: r.note.title, folder: r.note.folder, day: r.note.day });
        changed.push(r.note);
      }
      const removed = [...byId.keys()].filter((id) => !seenIds.has(id));
      for (const id of removed) { paths.delete(byId.get(id)!.path); byId.delete(id); }
      if (!changed.length && !removed.length) return { changed: [], removed: [] };
      const map = new Map(notes.map((n) => [n.id, n]));
      for (const id of removed) map.delete(id);
      for (const n of changed) map.set(n.id, n);
      notes = linkUp([...map.values()]);
      const ids = new Set(changed.map((n) => n.id));
      return { changed: notes.filter((n) => ids.has(n.id)), removed };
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
