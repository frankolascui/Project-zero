import { describe, expect, it } from 'vitest';
import { backlinks, linkTargets, noteHref, resolveAll, resolveWikiLinks, retarget, suggestNotes, titleIndex, wikiQuery } from './links';
import { newNote } from './notes';

const a = newNote('nota', 1, { id: 'a', title: 'Hábitos atómicos', html: '' });
const b = newNote('nota', 2, { id: 'b', title: 'Sueño', html: `<p>ver <a href="${noteHref('a')}">Hábitos</a></p>` });
const c = newNote('idea', 3, { id: 'c', title: 'Idea suelta', html: '<p>[[Sueño]] y [[sueño|dormir]] y [[No existe]] y ![[foto.png]]</p><pre><code>[[Sueño]]</code></pre>' });

describe('enlaces [[ ]]', () => {
  it('lee los ids enlazados y los enlaces entrantes', () => {
    expect(linkTargets(b.html)).toEqual(['a']);
    expect(backlinks([a, b, c], 'a').map((n) => n.id)).toEqual(['b']);
  });
  it('detecta lo que escribes tras [[', () => {
    expect(wikiQuery('hola [[Háb')).toBe('Háb');
    expect(wikiQuery('hola [[')).toBe('');
    expect(wikiQuery('hola [[x]] y')).toBeNull();
  });
  it('sugiere primero lo que empieza igual', () => {
    expect(suggestNotes([a, b, c], 'su', null).map((n) => n.id)).toEqual(['b', 'c']);
    expect(suggestNotes([a, b, c], '', 'a').map((n) => n.id)).toEqual(['c', 'b']);
  });
  it('convierte [[ ]] con título existente, respeta alias, adjuntos, código e inexistentes', () => {
    const html = resolveWikiLinks(c.html, titleIndex([a, b, c]));
    expect(html).toContain(`<a href="${noteHref('b')}">Sueño</a> y <a href="${noteHref('b')}">dormir</a>`);
    expect(html).toContain('[[No existe]]');
    expect(html).toContain('![[foto.png]]');
    expect(html).toContain('<code>[[Sueño]]</code>');
  });
  it('resolveAll devuelve solo las notas que cambian', () => {
    expect(resolveAll([a, b, c], 9).map((n) => n.id)).toEqual(['c']);
  });
});

describe('exportar enlaces', () => {
  it('salen como [[Título]] con el título actual', async () => {
    const { noteToMarkdown } = await import('./markdown');
    const x = newNote('nota', 1, { id: 'x', title: 'Nuevo título' });
    const y = newNote('nota', 1, { id: 'y', title: 'Y', html: `<p>ver <a href="${noteHref('x')}">Viejo</a> y <a href="${noteHref('x')}">Nuevo título</a></p>` });
    const md = noteToMarkdown(y, [x, y]);
    expect(md).toContain('ver [[Nuevo título|Viejo]] y [[Nuevo título]]');
  });
});

describe('retarget', () => {
  it('cambia el destino en el texto y no dentro del código', () => {
    const md = '[[A]] y `[[A]]`\n~~~\n[[A]]\n~~~\n```js\n[[A]]\n```\n- [[A#s|x]]\n| [[A\\|y]] |\n~~~\n[[A]]';
    expect(retarget(md, (t) => (t === 'A' ? 'Z' : null)))
      .toBe('[[Z]] y `[[A]]`\n~~~\n[[A]]\n~~~\n```js\n[[A]]\n```\n- [[Z#s|x]]\n| [[Z\\|y]] |\n~~~\n[[A]]');
  });
});
