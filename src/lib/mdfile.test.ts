import { describe, expect, it } from 'vitest';
import { fileToNote, idFromPath, isNotePath, noteToFile, notePath } from './mdfile';
import { newNote } from './notes';
import { resolveAll } from './links';

const T = Date.parse('2026-12-16T10:00:00Z');

describe('nota ↔ archivo .md', () => {
  it('ida y vuelta conserva id, tipo, etiquetas, ámbitos, carpeta y fechas', () => {
    const n = newNote('idea', T, { title: 'Mi idea', html: '<p>Hola <strong>mundo</strong></p>', tags: ['foco', 'creencia'], areaIds: ['mente'], folder: 'Ideas/2026' });
    const path = notePath(n, () => false);
    expect(path).toBe('Ideas/2026/Mi idea.md');
    const back = fileToNote(path, noteToFile(n, [n], path), T);
    expect(back).toMatchObject({ id: n.id, kind: 'idea', title: 'Mi idea', tags: ['foco', 'creencia'], areaIds: ['mente'], folder: 'Ideas/2026', createdAt: T, updatedAt: T });
    expect(back.html).toContain('<strong>mundo</strong>');
  });

  it('el diario va por día y recupera su título', () => {
    const n = newNote('diario', T, { day: '2026-12-16', title: 'x', html: '<p>hoy</p>' });
    const path = notePath(n, () => false);
    expect(path).toBe('2026-12-16.md');
    const back = fileToNote(path, noteToFile(n, [], path), T);
    expect(back.kind).toBe('diario');
    expect(back.day).toBe('2026-12-16');
    expect(back.title).toMatch(/2026/);
  });

  it('títulos con símbolos prohibidos o repetidos se guardan en la cabecera', () => {
    const n = newNote('nota', T, { title: '¿Qué es 1/2?', html: '<p>a</p>' });
    const path = notePath(n, (p) => p === '¿Qué es 1-2-.md');
    expect(path).toBe('¿Qué es 1-2- (2).md');
    expect(fileToNote(path, noteToFile(n, [], path), T).title).toBe('¿Qué es 1/2?');
  });

  it('un archivo de Obsidian sin cabecera también es una nota, con id estable', () => {
    const a = fileToNote('Libros/Meditaciones.md', '# Marco Aurelio\n\nTexto con #estoicismo', T);
    expect(a.kind).toBe('nota');
    expect(a.title).toBe('Meditaciones');
    expect(a.folder).toBe('Libros');
    expect(a.tags).toEqual(['estoicismo']);
    expect(a.id).toBe(idFromPath('Libros/Meditaciones.md'));
    expect(fileToNote('2026-01-02.md', 'hola', T).kind).toBe('diario');
  });

  it('enlaces [[ ]] salen con el título y vuelven a ser enlaces al cargar', () => {
    const b = newNote('nota', T, { title: 'Destino', html: '<p>b</p>' });
    const a = newNote('nota', T, { title: 'Origen', html: `<p>ver <a href="#nota/${b.id}">Destino</a></p>` });
    const text = noteToFile(a, [a, b], 'Origen.md');
    expect(text).toContain('[[Destino]]');
    const loaded = [fileToNote('Origen.md', text, T), fileToNote('Destino.md', noteToFile(b, [], 'Destino.md'), T)];
    const fixed = resolveAll(loaded, T);
    expect(fixed[0].html).toContain(`#nota/${b.id}`);
  });

  it('listas de tareas sobreviven al viaje', () => {
    const n = newNote('nota', T, { title: 'Tareas', html: '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>hecha</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>pendiente</p></div></li></ul>' });
    const text = noteToFile(n, [], 'Tareas.md');
    expect(text).toContain('- [x] hecha');
    expect(text).toContain('- [ ] pendiente');
    const html = fileToNote('Tareas.md', text, T).html;
    expect(html).toContain('data-type="taskList"');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain('data-checked="false"');
  });

  it('ignora carpetas ocultas (.obsidian, .papelera) y lo que no es .md', () => {
    expect(isNotePath('a/b.md')).toBe(true);
    expect(isNotePath('.obsidian/x.md')).toBe(false);
    expect(isNotePath('.papelera/x.md')).toBe(false);
    expect(isNotePath('foto.png')).toBe(false);
  });
});
