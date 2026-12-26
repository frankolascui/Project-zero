import { describe, expect, it } from 'vitest';
import { DEFAULT_AREAS } from './areas';
import { newNote } from './notes';
import { allFolders, areaOfFolder, buildTree, folderName, inTrash, moveNote, putBackNote, rebased, relocateFolder, restored, starterFolders, trashed } from './folders';

const n = (title: string, folder: string, x = {}) => newNote('nota', 1, { id: title, title, folder, ...x });
const notes = [n('b', 'Libros/Filosofía'), n('a', 'Libros'), n('suelta', ''), newNote('diario', 1, { id: 'd', day: '2026-12-01' }), newNote('idea', 1, { id: 'i', folder: 'Bandeja' })];

describe('carpetas', () => {
  it('árbol: padres sin notas, carpetas vacías, Bandeja y Diario primero, cuenta con subcarpetas', () => {
    const t = buildTree(notes, ['Archivo/2025']);
    expect(t.folders.map((f) => f.path)).toEqual(['Bandeja', 'Diario', 'Archivo', 'Libros']);
    expect(t.folders[3].count).toBe(2);
    expect(t.folders[2].folders[0]).toMatchObject({ path: 'Archivo/2025', depth: 1, count: 0 });
    expect(t.notes.map((x) => x.id)).toEqual(['suelta']);
    expect(t.count).toBe(5);
  });

  it('renombrar y mover lleva todo lo que cuelga y no pierde carpetas vacías', () => {
    const r = relocateFolder(notes, ['Libros/Vacía', 'Archivo'], 'Libros', 'Archivo/Lecturas', 9);
    if ('error' in r) throw new Error(r.error);
    expect(r.notes.map((x) => x.folder).sort()).toEqual(['Archivo/Lecturas', 'Archivo/Lecturas/Filosofía']);
    expect(r.folders).toContain('Archivo/Lecturas/Vacía');
    expect(r.folders.some((p) => p.startsWith('Libros'))).toBe(false);
  });

  it('no confunde «Libros» con «Libros viejos»', () => {
    const r = relocateFolder([...notes, n('v', 'Libros viejos')], [], 'Libros', 'X', 9);
    expect('notes' in r && r.notes.map((x) => x.id).sort()).toEqual(['a', 'b']);
  });

  it('rechaza choques, ciclos y carpetas de la app', () => {
    expect(relocateFolder(notes, ['libros 2'], 'Libros', 'Libros 2', 9)).toHaveProperty('error');
    expect(relocateFolder(notes, [], 'Libros', 'Libros/Filosofía/Libros', 9)).toHaveProperty('error');
    expect(relocateFolder(notes, [], 'Bandeja', 'Otra', 9)).toHaveProperty('error');
    expect(relocateFolder(notes, [], 'Libros', 'libros', 9)).toHaveProperty('path', 'libros');
  });

  it('una idea ordenada pasa a nota y toma el ámbito de la carpeta', () => {
    expect(areaOfFolder(DEFAULT_AREAS, 'Áreas/salud y biología/Sueño')).toBe('salud');
    expect(moveNote(notes[4], 'Áreas/Mente y creencias', DEFAULT_AREAS, 5)).toMatchObject({ kind: 'nota', areaIds: ['mente'], updatedAt: 5 });
  });

  it('papelera de ida y vuelta', () => {
    for (const x of [notes[0], notes[2]]) {
      const t = trashed(x, 5);
      expect(inTrash(t)).toBe(true);
      expect(restored(t, 6).folder).toBe(x.folder);
    }
  });

  it('nombres válidos en Windows y estructura inicial sin repetir', () => {
    expect(folderName(' ..a/b: c. ')).toBe('a b c');
    const s = starterFolders(DEFAULT_AREAS);
    expect(new Set(s).size).toBe(s.length);
    expect(allFolders([], s).length).toBe(s.length);
  });

  it('mover no pisa lo escrito en otro dispositivo', () => {
    const mine = { ...n('a', 'Nueva', { html: 'viejo' }), updatedAt: 50 };
    expect(rebased(mine, { ...n('a', 'Libros', { html: 'nuevo' }), updatedAt: 40 }, 10)).toMatchObject({ folder: 'Nueva', html: 'nuevo', updatedAt: 50 });
    expect(rebased(mine, { ...n('a', 'Libros'), updatedAt: 10 }, 10)).toBe(mine);
  });

  it('deshacer devuelve la carpeta y respeta lo escrito mientras tanto', () => {
    const before = n('a', 'Libros', { html: 'uno' });
    expect(putBackNote(before, { ...before, folder: 'Otra', html: 'uno y dos' }, 9)).toMatchObject({ folder: 'Libros', html: 'uno y dos', updatedAt: 9 });
    expect(putBackNote(before, undefined, 9)).toMatchObject({ folder: 'Libros', html: 'uno' });
  });
});
