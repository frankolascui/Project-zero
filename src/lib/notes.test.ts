import { describe, expect, it } from 'vitest';
import { journalFor, newNote, parseTags, plainText, searchNotes, sortNotes, upsertNote, cleanFolder, folderTree, inFolder, renameFolder } from './notes';

const t = new Date('2026-12-09T15:00:00').getTime();

describe('notas', () => {
  it('el diario de hoy se crea una vez y luego se reutiliza', () => {
    const first = journalFor([], t);
    expect(first.isNew).toBe(true);
    expect(first.note.day).toBe('2026-12-09');
    const again = journalFor([first.note], t + 3600_000);
    expect(again.isNew).toBe(false);
    expect(again.note.id).toBe(first.note.id);
  });

  it('busca sin tildes ni mayúsculas, con todas las palabras', () => {
    const a = newNote('nota', t, { title: 'Sueño profundo', html: '<p>Rutina de noche</p>' });
    const b = newNote('nota', t, { title: 'Ideas', html: '<p>negocio</p>' });
    expect(searchNotes([a, b], 'SUENO rutina').map((n) => n.id)).toEqual([a.id]);
    expect(searchNotes([a, b], '')).toHaveLength(2);
  });

  it('ordena el diario por día y lo demás por última edición', () => {
    const d1 = newNote('diario', t, { day: '2026-12-01' }), d2 = newNote('diario', t - 1, { day: '2026-12-05' });
    expect(sortNotes([d1, d2]).map((n) => n.day)).toEqual(['2026-12-05', '2026-12-01']);
  });

  it('upsert sustituye o añade al principio', () => {
    const a = newNote('nota', t), b = newNote('nota', t);
    expect(upsertNote([a], b)[0].id).toBe(b.id);
    expect(upsertNote([a, b], { ...a, title: 'x' })).toHaveLength(2);
  });

  it('etiquetas y texto plano', () => {
    expect(parseTags('salud, #ideas  foco salud')).toEqual(['salud', 'ideas', 'foco']);
    expect(plainText('<p>Hola &amp; adiós</p><p>dos</p>')).toBe('Hola & adiós\ndos');
  });

  it('carpetas: limpia rutas, filtra con subcarpetas y arma el árbol', () => {
    expect(cleanFolder(' a // b/ ')).toBe('a/b');
    const a = newNote('nota', t, { folder: 'Salud' }), b = newNote('nota', t, { folder: 'Salud/Sueño' }), c = newNote('nota', t, { folder: 'Saludable' }), d = newNote('nota', t);
    expect([a, b, c, d].filter((n) => inFolder(n, 'Salud')).map((n) => n.id)).toEqual([a.id, b.id]);
    expect(folderTree([a, b, c, d]).map((f) => [f.path, f.depth, f.count])).toEqual([['Salud', 0, 2], ['Salud/Sueño', 1, 1], ['Saludable', 0, 1]]);
    expect(folderTree([{ ...b }]).map((f) => f.path)).toEqual(['Salud', 'Salud/Sueño']);
  });

  it('carpetas: renombrar mueve las subcarpetas y no se mete dentro de sí misma', () => {
    const a = newNote('nota', t, { folder: 'Salud' }), b = newNote('nota', t, { folder: 'Salud/Sueño' }), c = newNote('nota', t, { folder: 'Otra' });
    expect(renameFolder([a, b, c], 'Salud', 'Vida/Salud', t + 1).map((n) => n.folder)).toEqual(['Vida/Salud', 'Vida/Salud/Sueño']);
    expect(renameFolder([a, b, c], 'Salud', '', t + 1).map((n) => n.folder)).toEqual(['', 'Sueño']);
    expect(renameFolder([a, b], 'Salud', 'Salud/Dentro', t)).toEqual([]);
  });
});
