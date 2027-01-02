import { describe, expect, it } from 'vitest';
import { slashItems, slashQuery } from './slash';

describe('menú «/»', () => {
  it('solo se abre al empezar una palabra', () => {
    expect(slashQuery('/')).toBe('');
    expect(slashQuery('hola /tít')).toBe('tít');
    for (const t of ['y/o', '2/1', 'https://', 'a / b', '/uno dos', '//']) expect(slashQuery(t)).toBeNull();
  });
  it('encuentra por cualquier palabra, sin tildes', () => {
    expect(slashItems('tit').map((i) => i.id)).toEqual(['titulo']);
    expect(slashItems('LIS').map((i) => i.id)).toEqual(['lista', 'numeros']);
    expect(slashItems('linea').map((i) => i.id)).toEqual(['separador']);
    expect(slashItems('', false).some((i) => i.id === 'nota')).toBe(false);
    expect(slashItems('zzz')).toEqual([]);
  });
});
