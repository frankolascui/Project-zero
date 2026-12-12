import { describe, expect, it } from 'vitest';
import type { Area } from '../types';
import { DEFAULT_AREAS, upgradeAreas, addArea, areaPath, childrenOf, flatten, moveArea, removeArea } from './areas';

describe('skill tree', () => {
  it('los 7 ámbitos salen en el orden de prioridad', () => {
    expect(childrenOf(DEFAULT_AREAS, null).map((a) => a.name)).toEqual([
      'Salud y biología', 'Mente y creencias', 'Inteligencia general', 'Propósito y emprendimiento', 'Relaciones sociales', 'Capacidad física', 'Hobbies y otras skills',
    ]);
  });

  it('un árbol antiguo de 6 recibe «Mente y creencias» tras Salud sin perder su orden ni subámbitos', () => {
    const old: Area[] = [
      { id: 'fisica', name: 'Capacidad física', parentId: null, order: 0 },
      { id: 'salud', name: 'Salud y biología', parentId: null, order: 1 },
      { id: 'inteligencia', name: 'Inteligencia en general', parentId: null, order: 2 },
      { id: 'sueno', name: 'Sueño', parentId: 'salud', order: 0 },
    ];
    const up = upgradeAreas(old);
    expect(childrenOf(up, null).map((a) => a.id)).toEqual(['fisica', 'salud', 'mente', 'inteligencia']);
    expect(up.find((a) => a.id === 'inteligencia')!.name).toBe('Inteligencia general');
    expect(childrenOf(up, 'salud').map((a) => a.id)).toEqual(['sueno']);
    expect(upgradeAreas(up)).toEqual(up);
  });

  it('añadir, mover y borrar subámbitos', () => {
    let a = addArea(DEFAULT_AREAS, 'salud', 'Sueño');
    a = addArea(a, 'salud', 'Nutrición');
    const [sueno, nutri] = childrenOf(a, 'salud');
    expect(areaPath(a, nutri.id)).toBe('Salud y biología › Nutrición');
    a = moveArea(a, nutri.id, -1);
    expect(childrenOf(a, 'salud').map((x) => x.name)).toEqual(['Nutrición', 'Sueño']);
    a = addArea(a, sueno.id, 'Regularidad');
    a = removeArea(a, sueno.id);
    expect(a.find((x) => x.name === 'Regularidad')).toBeUndefined();
    expect(childrenOf(a, 'salud').map((x) => [x.name, x.order])).toEqual([['Nutrición', 0]]);
  });

  it('no mueve más allá de los extremos ni crea nombres vacíos', () => {
    expect(moveArea(DEFAULT_AREAS, 'salud', -1)).toEqual(DEFAULT_AREAS);
    expect(addArea(DEFAULT_AREAS, null, '   ')).toBe(DEFAULT_AREAS);
  });

  it('orden de árbol para elegir ámbitos', () => {
    const a = addArea(DEFAULT_AREAS, 'salud', 'Sueño');
    expect(flatten(a).slice(0, 3).map((x) => x.name)).toEqual(['Salud y biología', 'Sueño', 'Mente y creencias']);
  });
});
