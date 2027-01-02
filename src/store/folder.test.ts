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

  it('al añadir texto, todo lo que no tocaste queda letra por letra y no hace falta copia', async () => {
    const { root, s, n } = await open();
    await s.saveNotes([{ ...n, html: `${n.html}<p>más</p>`, updatedAt: 8e15 }]);
    await s.saveNotes([{ ...n, html: `${n.html}<p>más y más</p>`, updatedAt: 8e15 }]);
    const t = root.file('A/Rara.md')!.text;
    expect(t).toContain(body.trimEnd());
    expect(t.trimEnd().endsWith('más y más')).toBe(true);
    expect(t).toContain('aliases: [uno, dos]\ncssclasses:\n  - ancho\nprioridad: 3');
    expect(root.entries.has('.papelera')).toBe(false);
  });

  it('al borrar algo que la app no sabe escribir, guarda antes el original una sola vez', async () => {
    const { root, s, n } = await open();
    const html = n.html.replace(/<table[\s\S]*<\/table>/, '');
    expect(html).not.toBe(n.html);
    await s.saveNotes([{ ...n, html, updatedAt: 8e15 }]);
    await s.saveNotes([{ ...n, html: `${html}<p>fin</p>`, updatedAt: 8e15 }]);
    const t = root.file('A/Rara.md')!.text;
    expect(t).not.toContain('| a | b |');
    for (const x of ['<!-- oculto -->', '> [!note] Aviso\n> cuerpo', '[^1]: pie', 'fin']) expect(t).toContain(x);
    const trash = (root.entries.get('.papelera') as FakeDir).entries.get('A') as FakeDir;
    expect([...trash.entries.values()].map((f) => (f as FakeFile).text)).toEqual([RARE]);
  });
});

describe('almacén carpeta: choques con Obsidian', () => {
  const outside = (f: FakeFile, text: string, mtime = ++clock) => { f.text = text; f.mtime = mtime; };

  it('si escribes mientras se relee la carpeta, no pisa lo que editaste fuera', async () => {
    const root = new FakeDir('V');
    root.put('N.md', 'uno');
    const s = folderStore(root, base());
    const n = (await s.load()).notes[0];
    outside(root.file('N.md')!, 'uno, desde Obsidian');
    expect(await s.rescan((id) => id === n.id)).toEqual({ changed: [], removed: [] });
    const newer = await s.saveNotes([{ ...n, html: '<p>uno, desde la app</p>', updatedAt: 8e15 }]);
    expect(newer.map((x) => x.html.trim())).toEqual(['<p>uno, desde Obsidian</p>']);
    expect(root.file('N.md')!.text).toBe('uno, desde Obsidian');
  });

  it('nota un cambio de fuera aunque el archivo traiga una fecha más vieja', async () => {
    const root = new FakeDir('V');
    root.put('N.md', 'uno');
    const s = folderStore(root, base());
    const n = (await s.load()).notes[0];
    outside(root.file('N.md')!, 'restaurado', 5);
    expect(await s.saveNotes([{ ...n, html: '<p>mío</p>' }])).toHaveLength(1);
    expect(root.file('N.md')!.text).toBe('restaurado');
  });

  it('si solo cambió la fecha del archivo, no hay choque', async () => {
    const root = new FakeDir('V');
    root.put('N.md', 'uno');
    const s = folderStore(root, base());
    const n = (await s.load()).notes[0];
    root.file('N.md')!.mtime = ++clock;
    expect((await s.rescan()).changed).toEqual([]);
    root.file('N.md')!.mtime = ++clock;
    expect(await s.saveNotes([{ ...n, html: '<p>dos</p>', updatedAt: 8e15 }])).toEqual([]);
    expect(root.file('N.md')!.text).toContain('dos');
  });

  it('mover una nota recién editada fuera la mueve con el texto nuevo', async () => {
    const root = new FakeDir('V');
    root.put('N.md', 'uno');
    const s = folderStore(root, base());
    const n = (await s.load()).notes[0];
    outside(root.file('N.md')!, 'nuevo');
    const [theirs] = await s.freshNotes!([n.id]);
    expect(theirs.updatedAt).toBeGreaterThan(n.updatedAt);
    expect(await s.saveNotes([{ ...theirs, folder: 'B', updatedAt: 8e15 }])).toEqual([]);
    expect(root.file('B/N.md')!.text.endsWith('nuevo')).toBe(true);
    expect(root.file('N.md')).toBeUndefined();
  });

  it('varias copias de una nota con el mismo id son notas distintas y cada una guarda en su archivo', async () => {
    const root = new FakeDir('V');
    for (const f of ['Plan 1.md', 'Plan 2.md', 'Plan.md']) root.put(f, `---\nid: abc\n---\n${f}`);
    const s = folderStore(root, base());
    const { notes } = await s.load();
    expect(new Set(notes.map((n) => n.id)).size).toBe(3);
    expect(notes.find((n) => n.id === 'abc')!.title).toBe('Plan');
    const two = notes.find((n) => n.title === 'Plan 2')!;
    await s.saveNotes([{ ...two, html: '<p>cambiada</p>', updatedAt: 8e15 }]);
    expect(root.file('Plan 2.md')!.text).toContain('cambiada');
    expect(root.file('Plan 1.md')!.text).toContain('Plan 1.md');
    expect(root.file('Plan.md')!.text).toContain('Plan.md');
  });

  it('un archivo nuevo donde antes había otro no se queda con su nota', async () => {
    const root = new FakeDir('V');
    root.put('Sin título.md', 'vieja');
    const s = folderStore(root, base());
    const n = (await s.load()).notes[0];
    await s.saveNotes([{ ...n, title: 'Zeta', folder: 'Z', updatedAt: 8e15 }]);
    root.put('Sin título.md', 'nueva');
    const { changed } = await s.rescan();
    expect(changed).toHaveLength(1);
    expect(changed[0].id).not.toBe(n.id);
    const again = (await folderStore(root, base()).load()).notes;
    expect(again.find((x) => x.id === n.id)!.title).toBe('Zeta');
  });

  it('una nota que no se puede escribir no frena a las demás', async () => {
    const root = new FakeDir('V');
    const s = folderStore(root, base());
    await s.load();
    const bad = newNote('nota', 1, { title: 'Mala', folder: 'X' }), ok = newNote('nota', 1, { title: 'Buena', html: '<p>b</p>' });
    root.getDirectoryHandle = async () => { throw new Error('bloqueada'); };
    const err = await s.saveNotes([bad, ok]).catch((e) => e);
    expect(err).toMatchObject({ name: 'PartialSave', failed: [bad.id] });
    expect(root.file('Buena.md')!.text).toContain('b');
  });

  it('un archivo que no se puede leer un momento no da la nota por borrada', async () => {
    const root = new FakeDir('V');
    root.put('N.md', 'uno');
    const s = folderStore(root, base());
    await s.load();
    root.file('N.md')!.getFile = async () => { throw new Error('en uso'); };
    expect(await s.rescan()).toEqual({ changed: [], removed: [] });
  });
});

describe('almacén carpeta: enlaces', () => {
  it('al renombrar o mover una nota, los enlaces de los otros archivos la siguen y nada más cambia', async () => {
    const root = new FakeDir('V');
    root.put('Mente/Foco.md', 'x');
    root.put('A.md', 'Ver [[foco]], [[Foco#Uno|así]] y [[Mente/Foco]].\n\n`[[Foco]]` | [[Otra]]  \n* raro\n');
    const s = folderStore(root, base());
    const { notes } = await s.load();
    const foco = notes.find((n) => n.title === 'Foco')!;
    await s.saveNotes([{ ...foco, title: 'Atención', folder: 'Mente/2', updatedAt: 8e15 }]);
    expect(root.file('A.md')!.text).toBe('Ver [[Atención]], [[Atención#Uno|así]] y [[Mente/2/Atención]].\n\n`[[Foco]]` | [[Otra]]  \n* raro\n');
    expect((await s.rescan()).changed).toEqual([]);
    const again = (await folderStore(root, base()).load()).notes;
    expect(again.find((n) => n.title === 'A')!.html.split(`#nota/${foco.id}`)).toHaveLength(4);
  });

  it('entiende enlaces al día, a la ruta y con «&», y escribe el nombre del archivo', async () => {
    const root = new FakeDir('V');
    root.put('Diario/2026-12-28.md', 'x'); root.put('Yo & tú.md', 'x');
    root.put('A.md', '[[2026-12-28]] [[Diario/2026-12-28|ayer]] [[Yo & tú]]');
    const s = folderStore(root, base());
    const { notes } = await s.load();
    const a = notes.find((n) => n.title === 'A')!, d = notes.find((n) => n.kind === 'diario')!;
    expect(a.html.match(/#nota\//g)).toHaveLength(3);
    const q = newNote('nota', 1, { title: '¿Qué?', html: '<p>q</p>' });
    await s.saveNotes([q, { ...a, html: `<p><a href="#nota/${d.id}">el lunes</a> <a href="#nota/${q.id}">¿Qué?</a></p>`, updatedAt: 8e15 }]);
    expect(root.file('A.md')!.text).toContain('[[2026-12-28|el lunes]] [[¿Qué-|¿Qué?]]');
  });

  it('dos notas con el mismo nombre se enlazan por su ruta', async () => {
    const root = new FakeDir('V');
    root.put('A/Índice.md', 'a'); root.put('B/Índice.md', 'b'); root.put('N.md', 'n');
    const s = folderStore(root, base());
    const { notes } = await s.load();
    const b = notes.find((n) => n.folder === 'B')!, n = notes.find((x) => x.title === 'N')!;
    await s.saveNotes([{ ...n, html: `<p><a href="#nota/${b.id}">Índice</a></p>`, updatedAt: 8e15 }]);
    expect(root.file('N.md')!.text).toContain('[[B/Índice|Índice]]');
    const again = (await folderStore(root, base()).load()).notes;
    expect(again.find((x) => x.title === 'N')!.html).toContain(`#nota/${b.id}`);
  });

  it('si no se puede escribir, no deja archivos vacíos ni copias numeradas', async () => {
    const root = new FakeDir('V'), s = folderStore(root, base());
    await s.load();
    const write = FakeFile.prototype.createWritable;
    FakeFile.prototype.createWritable = async () => { throw new Error('disco lleno'); };
    const n = newNote('nota', 5, { title: 'Uno', html: '<p>a</p>' });
    try { for (let i = 0; i < 3; i++) await expect(s.saveNotes([n])).rejects.toThrow('disco lleno'); }
    finally { FakeFile.prototype.createWritable = write; }
    expect([...root.entries.keys()]).toEqual([]);
    await s.saveNotes([n]);
    expect([...root.entries.keys()]).toEqual(['Uno.md']);
  });

  it('tras renombrar una nota, las que enlazan a ella se siguen guardando con [[nombre]] a secas', async () => {
    const root = new FakeDir('V'), s = folderStore(root, base());
    root.put('A.md', 'a'); root.put('B.md', 'Ver [[A]]\n\nfin\n');
    const { notes } = await s.load();
    const a = notes.find((n) => n.title === 'A')!, b = notes.find((n) => n.title === 'B')!;
    await s.saveNotes([{ ...a, title: 'Z' }]);
    const [up] = s.takeRelinked();
    expect(up).toMatchObject({ id: b.id });
    expect(up.html).toContain('>Z</a>');
    expect(s.takeRelinked()).toEqual([]);
    await s.saveNotes([{ ...up, html: up.html.replace('Ver', 'Mira') }]);
    expect(root.file('B.md')!.text).toContain('Mira [[Z]]\n\nfin\n');
  });

  it('renombrar una nota y mover otra que la enlaza, a la vez', async () => {
    const root = new FakeDir('V'), s = folderStore(root, base());
    root.put('A.md', 'a'); root.put('B.md', 'Ver  [[A]]\n');
    const { notes } = await s.load();
    const a = notes.find((n) => n.title === 'A')!, b = notes.find((n) => n.title === 'B')!;
    await s.saveNotes([{ ...a, title: 'Z' }, { ...b, folder: 'C' }]);
    expect(root.file('C/B.md')!.text).toContain('Ver  [[Z]]\n');
    expect(s.takeRelinked()[0]).toMatchObject({ id: b.id, folder: 'C' });
  });
});
