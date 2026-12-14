import { describe, expect, it } from 'vitest';
import { hm, weekData } from './weekdata';

const mon = '2026-12-07';
const at = (d: string, h = 10) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();
const state = {
  habits: [{ id: 'h1', name: 'Dormir', frequency: 'daily', createdAt: at('2026-11-01') }, { id: 'h2', name: 'Nuevo', frequency: 'daily', createdAt: at('2026-12-09') }],
  habitCompletions: [{ habitId: 'h1', day: '2026-12-07' }, { habitId: 'h1', day: '2026-12-08' }, { habitId: 'h1', day: '2026-12-15' }],
  sessions: [{ endedAt: at('2026-12-08'), minutes: 90, focusPct: 80 }, { endedAt: at('2026-12-09'), minutes: 30 }, { endedAt: at('2026-12-20'), minutes: 50 }],
  goals: [{ name: 'Peso', unit: 'kg', start: 70, current: 72, target: 75 }, { name: 'sin datos' }],
};

describe('weekData', () => {
  it('suma hábitos, Deep Work y metas de esa semana', () => {
    const d = weekData(state, mon)!;
    expect(d.habits).toEqual([{ name: 'Dormir', done: 2, target: 7 }]); // «Nuevo» se creó a mitad de semana: no cuenta
    expect(d.deepWork).toEqual({ minutes: 120, sessions: 2, focusPct: 85 });
    expect(d.goals).toEqual([{ name: 'Peso', unit: 'kg', start: 70, current: 72, target: 75 }]);
  });
  it('sin partida devuelve null y formatea horas', () => {
    expect(weekData(null, mon)).toBeNull();
    expect(hm(125)).toBe('2 h 05 min');
  });
});
