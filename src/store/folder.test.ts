import { describe, expect, it } from 'vitest';
import { folderStore, type DirLike, type FileLike } from './folder';
import type { Store } from './types';
import { EMPTY_PLAN } from '../lib/plan';
import { newNote } from '../lib/notes';
import type { Note } from '../types';

// Carpeta falsa en memoria. `clock` hace de fecha de modificación de los archivos.
let clock = 1000;
class FakeFile implements FileLike {
  kind = 'file' as const;
  constructor(public name: string, public text = '', public mtime = ++clock) {}
  async getFile() { return { lastModified: this.mtime, text: async () => this.text }; }
  async createWritable() { let buf = ''; return { write: async (d: string) => { buf += d; }, close: async () => { this.text = buf; this.mtime = ++clock; } }; }
}
class FakeDir implements DirLike {
  kind = 'directory' as const;
  entries = new Map<string, FakeDir | FakeFile>();
  constructor(public name: string) {}
  async *values() { yield* this.entries.values(); }
  async getDirectoryHandle(name: string, o?: { create?: boolean }) {
    let d = this.entries.get(name);
    if (!d) { if (!o?.create) throw new Error('NotFound'); d = new FakeDir(name); this.entries.set(name, d); }
    return d as FakeDir;
  }
  async getFileHandle(name: string, o?: { create?: boolean }) {
    let f = this.entries.get(name);
    if (!f) { if (!o?.create) throw new Error('NotFound'); f = new FakeFile(name); this.entries.set(name, f); }
    return f as FakeFile;
  }
  async removeEntry(name: string) { this.entries.delete(name); }
  file(path: string): FakeFile | undefined {
    const parts = path.split('/'); let d: FakeDir = this;
    for (const p of parts.slice(0, -1)) { const x = d.entries.get(p); if (!(x instanceof FakeDir)) return undefined; d = x; }
    const f = d.entries.get(parts[parts.length - 1]); return f instanceof FakeFile ? f : undefined;
  }
  put(path: string, text: string) {
    const parts = path.split('/'); let d: FakeDir = this;
    for (const p of parts.slice(0, -1)) { if (!d.entries.has(p)) d.entries.set(p, new FakeDir(p)); d = d.entries.get(p) as FakeDir; }
    d.entries.set(parts[parts.length - 1], new FakeFile(parts[parts.length - 1], text));
  }
}

const base = (): Store & { saved: Note[] } => {
  const saved: Note[] = [];
  return {
    saved, kind: 'local',
    load: async () => ({ notes: [], areas: [], plan: EMPTY_PLAN }),
    saveNotes: async (n) => { saved.push(...n); return []; },
    deleteNote: async () => {}, saveAreas: async () => {}, savePlan: async () => {},
    listPractices: async () => [], putPractice: async () => {}, deletePractice: async () => {}, setPracticeDone: async () => {},
  };
};

describe('almacén carpeta', () => {
  it('lee un vault de Obsidian tal cual, sin tocar archivos ni .obsidian', async () => {
    const root = new FakeDir('Vault');
    root.put('Libros/Meditaciones.md', 'Ver [[Hábitos]] #estoicismo');
    root.put('Hábitos.md', 'texto');
    root.put('.obsidian/app.md', 'no es nota');
    const s = folderStore(root, base());
    const { notes } = await s.load();
    expect(notes.map((n) => n.title).sort()).toEqual(['Hábitos', 'Meditaciones']);
    const med = notes.find((n) => n.title === 'Meditaciones')!;
    expect(med.folder).toBe('Libros');
    expect(med.html).toContain('#nota/'); // el [[enlace]] ya apunta a la nota
    expect(root.file('Libros/Meditaciones.md')!.text).toBe('Ver [[Hábitos]] #estoicismo');
  });

  it('guardar escribe el .md; cambiar título o carpeta mueve el archivo', async () => {
    const root = new FakeDir('V');
    const s = folderStore(root, base());
    await s.load();
    const n = newNote('nota', 5, { title: 'Uno', html: '<p>a</p>' });
    expect(await s.saveNotes([n])).toEqual([]);
    expect(root.file('Uno.md')!.text).toContain(`id: ${n.id}`);
    await s.saveNotes([{ ...n, title: 'Dos', folder: 'Sub' }]);
    expect(root.file('Uno.md')).toBeUndefined();
    expect(root.file('Sub/Dos.md')!.text).toContain('a');
  });

  it('borrar mueve a .papelera, no elimina', async () => {
    const root = new FakeDir('V');
    const s = folderStore(root, base());
    await s.load();
    const n = newNote('nota', 5, { title: 'Fuera', html: '<p>x</p>' });
    await s.saveNotes([n]);
    await s.deleteNote(n.id);
    expect(root.file('Fuera.md')).toBeUndefined();
    const trash = (root.entries.get('.papelera') as FakeDir);
    expect([...trash.entries.keys()][0]).toMatch(/^Fuera /);
  });

  it('si el archivo cambió fuera, no lo pisa: devuelve la versión de fuera', async () => {
    const root = new FakeDir('V');
    const s = folderStore(root, base());
    await s.load();
    const n = newNote('nota', 5, { title: 'Nota', html: '<p>mía</p>' });
    await s.saveNotes([n]);
    const f = root.file('Nota.md')!;
    f.text = f.text.replace('mía', 'de Obsidian'); f.mtime = ++clock;
    const newer = await s.saveNotes([{ ...n, html: '<p>mía 2</p>' }]);
    expect(newer[0].html).toContain('de Obsidian');
    expect(root.file('Nota.md')!.text).toContain('de Obsidian');
  });

  it('rescan ve lo nuevo, lo editado y lo borrado fuera', async () => {
    const root = new FakeDir('V');
    root.put('A.md', 'a');
    root.put('B.md', 'b');
    const s = folderStore(root, base());
    const { notes } = await s.load();
    const b = notes.find((n) => n.title === 'B')!;
    root.put('C.md', 'c');
    root.entries.delete('B.md');
    const fa = root.file('A.md')!; fa.text = 'a2'; fa.mtime = ++clock;
    const r = await s.rescan();
    expect(r.changed.map((n) => n.title).sort()).toEqual(['A', 'C']);
    expect(r.removed).toEqual([b.id]);
    expect((await s.rescan()).changed).toEqual([]);
  });

  it('adopt vuelca notas de la nube sin duplicar las que ya están', async () => {
    const root = new FakeDir('V');
    root.put('Ya.md', 'x');
    const s = folderStore(root, base());
    await s.load();
    const n1 = newNote('nota', 5, { title: 'Ya', html: '<p>dup</p>' });
    const n2 = newNote('nota', 5, { title: 'Nueva', html: '<p>n</p>' });
    expect(await s.adopt([n1, n2])).toBe(1);
    expect(root.file('Nueva.md')).toBeDefined();
    expect(root.file('Ya.md')!.text).toBe('x');
  });

  it('con copia en la nube, también guarda allí', async () => {
    const b = base();
    const s = folderStore(new FakeDir('V'), b, true);
    await s.load();
    const n = newNote('nota', 5, { title: 'M', html: '<p>m</p>' });
    await s.saveNotes([n]);
    expect(b.saved.map((x) => x.id)).toEqual([n.id]);
  });
});

describe('almacén carpeta: guardados seguidos', () => {
  it('dos guardados a la vez de la misma nota no crean conflicto', async () => {
    const root = new FakeDir('V');
    const s = folderStore(root, base());
    await s.load();
    const n = newNote('nota', 5, { title: 'Rápida', html: '<p>1</p>' });
    await s.saveNotes([n]);
    const [a, b] = await Promise.all([s.saveNotes([{ ...n, html: '<p>2</p>' }]), s.saveNotes([{ ...n, html: '<p>3</p>' }])]);
    expect([...a, ...b]).toEqual([]);
    expect(root.file('Rápida.md')!.text).toContain('3');
  });

  it('sistema: lee straight-seven.json, escribe estado.json solo si existe Sistema y ninguno es nota', async () => {
    const root = new FakeDir('Vault');
    const fs = folderStore(root, base());
    await fs.load();
    expect(await fs.readSystem()).toBeNull();
    await fs.writeState('{}');
    expect(root.entries.size).toBe(0);
    root.put('Sistema/straight-seven.json', '{"rangos":[]}');
    expect(await fs.readSystem()).toBe('{"rangos":[]}');
    await fs.writeState('{"dia":1}');
    const f = root.file('Sistema/estado.json')!, t = f.mtime;
    expect(f.text).toBe('{"dia":1}');
    await fs.writeState('{"dia":1}');
    expect(f.mtime).toBe(t);
    expect((await fs.load()).notes).toEqual([]);
  });

  it('carpetas: las vacías se ven, se crean y solo se quitan si no queda ningún archivo', async () => {
    const root = new FakeDir('Vault');
    root.put('Libros/Filosofía/a.md', 'x');
    root.put('Libros/foto.png', 'bin');
    const s = folderStore(root, base());
    const { notes } = await s.load();
    await s.addFolder('Proyectos/Web');
    expect(s.folders().sort()).toEqual(['Libros', 'Libros/Filosofía', 'Proyectos', 'Proyectos/Web']);
    await s.saveNotes([{ ...notes[0], folder: 'Lecturas/Filosofía', updatedAt: 8e15 }]);
    await s.dropFolder('Libros');
    expect(root.file('Lecturas/Filosofía/a.md')).toBeTruthy();
    expect(root.file('Libros/foto.png')).toBeTruthy();
    expect(s.folders().sort()).toEqual(['Lecturas', 'Lecturas/Filosofía', 'Libros', 'Proyectos', 'Proyectos/Web']);
    await s.dropFolder('Proyectos');
    expect(root.entries.has('Proyectos')).toBe(false);
  });

  it('cambiar solo las mayúsculas del título no borra el archivo', async () => {
    const root = new FakeDir('Vault');
    root.put('idea.md', 'texto');
    const s = folderStore(root, base());
    const { notes } = await s.load();
    await s.saveNotes([{ ...notes[0], title: 'Idea', updatedAt: 8e15 }]);
    expect(root.file('idea.md')?.text).toContain('texto');
    expect(root.file('idea.md')?.text).toContain('titulo: "Idea"');
  });

  it('no pisa un archivo creado fuera que aún no se ha leído', async () => {
    const root = new FakeDir('Vault');
    const s = folderStore(root, base());
    await s.load();
    root.put('Libros/Nueva.md', 'de Obsidian');
    await s.saveNotes([newNote('nota', 1, { title: 'Nueva', folder: 'Libros', html: '<p>mía</p>' })]);
    expect(root.file('Libros/Nueva.md')?.text).toBe('de Obsidian');
    expect(root.file('Libros/Nueva (2).md')?.text).toContain('mía');
  });
});

describe('almacén carpeta: no se pierde nada de Obsidian', () => {
  const RARE = `---
aliases: [uno, dos]
cssclasses:
  - ancho
prioridad: 3
---
Con ![[foto.png]], [[No existe|alias]] y $x_1$ #tema.

| a | b |
|---|:-:|
| 1 | [[Otra\\|o]] |

> [!note] Aviso
> cuerpo

<!-- oculto -->
nota[^1]

[^1]: pie
`;
  const body = RARE.slice(RARE.indexOf('Con '));
  const open = async () => {
    const root = new FakeDir('V');
    root.put('A/Rara.md', RARE); root.put('Otra.md', 'x');
    const s = folderStore(root, base());
    const { notes } = await s.load();
    return { root, s, n: notes.find((x) => x.title === 'Rara')! };
  };
  const keeps = (text = '') => { expect(text.endsWith(body)).toBe(true); expect(text).toContain('aliases: [uno, dos]\ncssclasses:\n  - ancho\nprioridad: 3'); };

  it('mover, renombrar o añadir un ámbito deja el texto letra por letra', async () => {
    const { root, s, n } = await open();
    await s.saveNotes([{ ...n, folder: 'B', areaIds: ['mente'], updatedAt: 8e15 }]);
    keeps(root.file('B/Rara.md')!.text);
    expect(root.file('B/Rara.md')!.text).toContain('ambitos: [mente]');
    await s.saveNotes([{ ...n, folder: 'B', title: 'Otra cosa', updatedAt: 8e15 }]);
    keeps(root.file('B/Otra cosa.md')!.text);
    expect(root.entries.has('.papelera')).toBe(false);
  });

  it('borrar y deshacer devuelve el archivo igual', async () => {
    const { root, s, n } = await open();
    await s.deleteNote(n.id);
    await s.saveNotes([{ ...n, updatedAt: 8e15 }]);
    keeps(root.file('A/Rara.md')!.text);
  });

  it('al editarla conserva propiedades, tabla y adjuntos, y guarda una vez el original', async () => {
    const { root, s, n } = await open();
    await s.saveNotes([{ ...n, html: `${n.html}<p>más</p>`, updatedAt: 8e15 }]);
    await s.saveNotes([{ ...n, html: `${n.html}<p>más y más</p>`, updatedAt: 8e15 }]);
    const t = root.file('A/Rara.md')!.text;
    for (const x of ['aliases: [uno, dos]', '![[foto.png]]', '[[No existe|alias]]', '$x_1$', '| 1 | [[Otra\\|o]] |', '> [!note] Aviso', 'más y más']) expect(t).toContain(x);
    const trash = (root.entries.get('.papelera') as FakeDir).entries.get('A') as FakeDir;
    expect([...trash.entries.values()].map((f) => (f as FakeFile).text)).toEqual([RARE]);
  });
});
