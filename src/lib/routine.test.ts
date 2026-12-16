import { describe, expect, it } from 'vitest';
import { dayIndex, parseDelimited, parseRoutine, routineToCsv, sortedByDay, rowsFor } from './routine';

const TSV = [
  'Día\tEjercicio\tSeries\tReps\tRIR\tCarga inicial\tCambio\tNota\tTipo',
  'Martes (antes de desayunar)\tHSPU\t4\t3-6\t\'2\tPeso corporal\tIgual\tCalistenia n.º 1\tCalistenia',
  'Lunes\tTrote zona 2\t\t30 min\t\tRitmo cómodo\tIgual\t\tCardio',
].join('\n');

describe('rutina', () => {
  it('reconoce el día por su primera palabra', () => {
    expect(dayIndex('Miércoles AM')).toBe(2);
    expect(dayIndex('miercoles PM')).toBe(2);
    expect(dayIndex('Martes (antes de desayunar)')).toBe(1);
    expect(dayIndex('Cada día')).toBe(-1);
  });

  it('importa lo pegado desde la hoja, ignora «Cambio» y quita el apóstrofo de texto', () => {
    const { rows, error } = parseRoutine(TSV);
    expect(error).toBeUndefined();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ day: 'Martes (antes de desayunar)', exercise: 'HSPU', sets: '4', reps: '3-6', rir: '2', load: 'Peso corporal', note: 'Calistenia n.º 1', kind: 'Calistenia' });
    expect(rows[1].sets).toBe('');
  });

  it('avisa si faltan columnas o filas', () => {
    expect(parseRoutine('Nombre\tEdad\nAna\t3').error).toMatch(/Día/);
    expect(parseRoutine('Día\tEjercicio').error).toBeTruthy();
  });

  it('lee CSV con comillas, comas y saltos dentro de una celda', () => {
    expect(parseDelimited('a,b\n"x, y","l1\nl2"\n')).toEqual([['a', 'b'], ['x, y', 'l1\nl2']]);
    expect(parseDelimited('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('exporta y vuelve a importar sin perder nada', () => {
    const { rows } = parseRoutine(TSV);
    rows[0].note = 'Con "comillas", y comas';
    const back = parseRoutine(routineToCsv(rows)).rows;
    expect(back.map(({ id, ...r }) => r)).toEqual(rows.map(({ id, ...r }) => r));
  });

  it('ordena por día de la semana y filtra un día', () => {
    const { rows } = parseRoutine(TSV);
    expect(sortedByDay(rows)[0].day).toBe('Lunes');
    expect(rowsFor(rows, 1)).toHaveLength(1);
  });
});
