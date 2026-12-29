import { describe, expect, it } from 'vitest';
import { fileToNote, idFromPath, isNotePath, mergeBody, noteToFile, notePath, rewriteFile } from './mdfile';
import { htmlToMd } from './markdown';
import { markdownToHtml, splitFrontmatter } from './obsidian';
import { safeName } from './mdname';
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

describe('nombres y propiedades', () => {
  it('nunca da un nombre oculto, reservado o con caracteres de control', () => {
    expect(safeName('.NET')).toBe('NET');
    expect(safeName('...y luego')).toBe('y luego');
    expect(safeName('CON')).toBe('_CON');
    expect(safeName('a\tb\u0007')).toBe('a b');
    expect(safeName(`${'a'.repeat(119)} b`)).toBe('a'.repeat(119));
    const n = newNote('nota', T, { title: '.NET' });
    const path = notePath(n, () => false);
    expect(isNotePath(path)).toBe(true);
    expect(fileToNote(path, noteToFile(n, [], path), T).title).toBe('.NET');
  });

  it('respeta tus propiedades aunque se llamen como las de la app', () => {
    const old = '---\ntipo: libro\ndia: lunes\ncreada: 2024-01-02\ntags: [b, a]\nautor: X\n---\ntexto\n';
    const n = fileToNote('L.md', old, T);
    expect(n).toMatchObject({ kind: 'nota', day: undefined });
    const text = rewriteFile(old, { ...n, areaIds: ['mente'] }, 'L.md', 'texto\n');
    for (const l of ['tipo: libro', 'dia: lunes', 'creada: 2024-01-02', 'tags: [b, a]', 'autor: X', 'ambitos: [mente]']) expect(text.split('\n').filter((x) => x === l)).toHaveLength(1);
    expect(text.match(/^(tipo|creada|dia|tags):/gm)).toHaveLength(4);
  });

  it('una cabecera vacía o una raya no se comen el texto', () => {
    expect(splitFrontmatter('---\n---\nhola\n\n---\nfin').body).toBe('hola\n\n---\nfin');
    expect(splitFrontmatter('---\na: 1\n---- raro\n---\nhola').body).toBe('hola');
  });
});

describe('mergeBody: solo cambia lo que cambias', () => {
  const canon = (md: string) => htmlToMd(markdownToHtml(md));
  const SRC = '\n# Uno\nTexto  *suave* con \\ rara\n\n* a\n* b\n\n\n%% nota %%\n\n```js\nx  =  1\n```\n- [ ] t\n';

  it('sin cambios reales devuelve el mismo texto', () => {
    expect(mergeBody(SRC, canon(SRC), canon)).toEqual({ body: SRC, lossy: false });
  });

  it('un cambio en un párrafo no toca los demás', () => {
    const next = canon(SRC).replace('- a', '- a cambiada');
    const { body } = mergeBody(SRC, next, canon);
    expect(body).toContain('a cambiada');
    expect(body).toContain('# Uno\nTexto  *suave* con \\ rara');
    expect(body).toContain('```js\nx  =  1\n```\n- [ ] t\n');
  });

  it('conserva los finales de línea de Windows', () => {
    const { body } = mergeBody('uno\r\n\r\ndos\r\n', 'uno\n\ntres', canon);
    expect(body).toBe('uno\r\n\r\ntres\r\n');
  });

  it('vaciar la nota la vacía', () => {
    expect(mergeBody('uno\n', '', canon).body.trim()).toBe('');
  });
});

describe('ida y vuelta entre archivo y editor', () => {
  const canon = (md: string) => htmlToMd(markdownToHtml(md));

  it('una línea vacía dentro del código es un cambio de verdad', () => {
    const old = 'uno\n\n```js\na\nb\n```\n';
    expect(mergeBody(old, 'uno\n\n```js\na\n\nb\n```', canon).body).toBe('uno\n\n```js\na\n\nb\n```\n');
    expect(mergeBody('```\na\n\n\nb\n```\n', '```\na\n\nb\n```', canon).body).toBe('```\na\n\nb\n```\n');
  });

  it('puntos normales y tareas en la misma lista', () => {
    const md = '- uno\n- [ ] dos\n- [x] tres\n- cuatro';
    const html = markdownToHtml(md);
    expect(html.match(/<ul/g)).toHaveLength(3);
    expect(html.match(/data-type="taskList"/g)).toHaveLength(1);
    expect(canon(md)).toBe(md);
    expect(canon('- a\n    - b\n    - [ ] c\n- d')).toBe('- a\n    - b\n    - [ ] c\n- d');
  });

  it('una lista numerada conserva sus casillas como texto', () => {
    expect(markdownToHtml('1. [ ] a\n2. [x] b')).not.toContain('checkbox');
    expect(canon('1. [ ] a\n2. [x] b')).toBe('1. [ ] a\n2. [x] b');
  });

  it('dos listas seguidas no se unen', () => {
    for (const html of ['<ul><li><p>a</p></li></ul><ul><li><p>b</p></li></ul>', '<ol><li><p>a</p></li></ol><ol><li><p>b</p></li></ol>',
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>a</p></li></ul><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>b</p></li></ul>']) {
      const md = htmlToMd(html), back = markdownToHtml(md);
      expect(back.match(/<(ul|ol)/g), md).toHaveLength(2);
      expect(canon(md)).toBe(md);
    }
  });

  it('una lista dentro de otra sale sin líneas vacías; con varios párrafos o código, se respetan', () => {
    expect(htmlToMd('<ul><li><p>a</p><ul><li><p>b</p></li></ul></li><li><p>c</p></li></ul>')).toBe('- a\n    - b\n- c');
    const two = '<ul><li><p>a</p><p>b</p></li></ul>';
    expect(htmlToMd(two)).toBe('- a\n\n    b');
    expect(canon('- ```\n  x\n\n  y\n  ```')).toBe('- ```\n  x\n\n  y\n  ```');
    const code = '- a\n\n    ```\n    x\n\n    - y\n    ```';
    expect(canon(code).replace(/[ \t]+$/gm, '')).toBe(code);
  });

  it('los títulos con comillas no acumulan barras', () => {
    let n = { ...fileToNote('Dijo hola.md', 'x', T), title: 'Dijo "hola" \\ a: b' };
    for (let i = 0; i < 3; i++) n = fileToNote('Dijo hola.md', noteToFile(n, [], 'Dijo hola.md'), T);
    expect(n.title).toBe('Dijo "hola" \\ a: b');
    expect(splitFrontmatter('---\na: Dijo "hola"\nb: \'x\'\nt: ["a, b", c]\n---\n').meta).toEqual({ a: 'Dijo "hola"', b: 'x', t: ['a, b', 'c'] });
  });

  it('une tag: y tags:, y no borra tus comentarios de la cabecera', () => {
    const old = '---\n# mío\ntag: uno\ntags: [dos]\n\neditada: 2024-01-02\n# fin\n---\nx\n';
    const n = fileToNote('A.md', old, T);
    expect([...n.tags].sort()).toEqual(['dos', 'uno']);
    const same = rewriteFile(old, n, 'A.md', 'x\n');
    expect(same).toContain('# mío\ntag: uno\ntags: [dos]\n\n# fin\n');
    const more = rewriteFile(old, { ...n, tags: [...n.tags, 'tres'] }, 'A.md', 'x\n');
    expect([...fileToNote('A.md', more, T).tags].sort()).toEqual(['dos', 'tres', 'uno']);
    expect(more).toContain('# mío');
    expect(more.match(/^tags?:/gm)).toHaveLength(1);
  });
});
