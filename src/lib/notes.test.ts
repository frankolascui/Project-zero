import { describe, expect, it } from 'vitest';
import { journalFor, newNote, parseTags, plainText, searchNotes, sortNotes, upsertNote, cleanFolder } from './notes';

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

  it('limpia rutas, busca por #etiqueta y el diario nuevo sigue al último', () => {
    expect(cleanFolder(' a // b/ ')).toBe('a/b');
    const a = newNote('nota', t, { title: 'Meditaciones', tags: ['Libro'] }), b = newNote('nota', t, { title: 'Libro suelto' });
    expect(searchNotes([a, b], '#libro')).toEqual([a]);
    expect(searchNotes([a, b], '#libro suelto')).toEqual([]);
    expect(journalFor([a], t).note.folder).toBe('Diario');
    expect(journalFor([newNote('diario', t, { day: '2020-01-01', folder: 'Mi diario' })], t).note.folder).toBe('Mi diario');
  });
});
