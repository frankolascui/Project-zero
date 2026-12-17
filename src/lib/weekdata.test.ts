import { describe, expect, it } from 'vitest';
import { hm, metaLines, metaProgress, nightLite, weekData } from './weekdata';
import { EMPTY_PLAN } from './plan';
import type { Plan } from '../types';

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

// Un save de ejemplo de Excelsior con todo lo que recoge el informe.
const full = {
  ...state,
  quests: [
    { id: 'q1', title: 'Entregar informe', completedAt: at('2026-12-09'), deadline: '2026-12-09' },
    { id: 'q2', title: 'Llamar al banco', completedAt: null, deadline: '2026-12-11' },
    { id: 'q3', title: 'Padre', completedAt: null, deadline: '2026-12-10' },
    { id: 'q4', title: 'Hija', completedAt: null, parentId: 'q3' },
  ],
  priorities: [{ day: '2026-12-08', ids: ['q1', 'q2'] }],
  dayLogs: [{ day: '2026-12-08', energy: 4, mood: 3, advanced: 'el informe' }, { day: '2026-12-09', energy: 2, mood: 5 }],
  events: [
    { id: 'e1', title: 'Clase', day: '2026-11-30', time: '09:00', kind: 'bloque', repeat: 'weekly' },
    { id: 'e2', title: 'Examen', day: '2026-12-10', kind: 'examen' },
  ],
  sessions: [...state.sessions, { endedAt: at('2026-12-10'), minutes: 20, study: { cards: 40, cleared: true } }],
};
const night = (fecha: string, total: number, kg: number | null) => ({ fecha, reloj: { total_dormido_min: total, fases_min: {} }, preguntas: {}, cuerpo: { peso_kg: kg } });

describe('weekData completo', () => {
  const d = weekData(full, mon, [night('2026-12-08', 420, 72), night('2026-12-09', 480, 71.5), night('2026-12-20', 300, null)])!;
  it('recoge misiones, Las 3, sueño, cierre, calendario y Academy', () => {
    expect(d.quests.closed).toEqual(['Entregar informe']);
    expect(d.quests.pending).toEqual(['2026-12-11 · Llamar al banco']); // «Padre» tiene una hija abierta
    expect(d.top3).toEqual([{ day: '2026-12-08', items: [{ title: 'Entregar informe', done: false }, { title: 'Llamar al banco', done: false }] }]);
    expect(d.sleep).toEqual({ nights: 2, avgMin: 450, weightFrom: 72, weightTo: 71.5 });
    expect(d.close).toHaveLength(2);
    expect(d.events.map((e) => `${e.day} ${e.title}`)).toEqual(['2026-12-07 Clase', '2026-12-10 Examen']);
    expect(d.academy).toEqual({ sessions: 1, cards: 40 });
  });
  it('calcula el sueño real de una noche como Excelsior', () => {
    expect(nightLite({ fecha: '2026-12-01', reloj: { dormido: '23:30', despertar: '07:00', fases_min: { despierto: 30 } }, preguntas: {}, cuerpo: {} })?.sleepMin).toBe(420);
    expect(nightLite({ nada: 1 })).toBeNull();
  });
});

describe('metaLines', () => {
  const plan: Plan = {
    ...EMPTY_PLAN,
    goals: [
      { id: 'g1', title: 'Bajar peso', areaId: null, why: '', deadline: '2027-06-01', metric: { unit: 'kg', start: 80, target: 75 }, status: 'activa', createdAt: 1 },
      { id: 'g2', title: 'Inglés', areaId: null, why: '', deadline: '2027-06-01', status: 'activa', createdAt: 1, path: true },
      { id: 'g3', title: 'Vieja', areaId: null, why: '', deadline: '2027-06-01', status: 'pausada', createdAt: 1 },
    ],
    measures: [{ id: 'm1', goalId: 'g1', day: '2026-11-20', value: 78, note: '' }, { id: 'm2', goalId: 'g1', day: '2026-12-08', value: 76, note: '' }],
  };
  const practices = [
    { id: 'p1', day: '2026-11-30', goalId: 'g2', stepId: 's', pathTitle: '', title: '', drill: '', xp: 1, doneAt: 1 },
    { id: 'p2', day: '2026-12-08', goalId: 'g2', stepId: 's', pathTitle: '', title: '', drill: '', xp: 1, doneAt: 1 },
    { id: 'p3', day: '2026-12-09', goalId: 'g2', stepId: 's', pathTitle: '', title: '', drill: '', xp: 1, doneAt: null },
  ];
  const lines = metaLines({ plan, practices, excelsior: full, nights: [night('2026-12-08', 420, null)], week: mon });
  const by = (n: string) => lines.find((l) => l.name === n)!;
  it('da semana, base, objetivo y tendencia por meta activa', () => {
    expect(lines.some((l) => l.name === 'Vieja')).toBe(false);
    expect(by('Bajar peso')).toMatchObject({ week: 76, base: 80, target: 75, trend: [null, 78, 78, 78], scale: 'base' });
    expect(metaProgress(by('Bajar peso'))).toBeCloseTo(0.8);
    expect(by('Inglés')).toMatchObject({ week: 1, target: 2, trend: [null, null, null, 1], base: 1 });
  });
  it('incluye hábitos y medidas de Excelsior', () => {
    expect(by('Dormir')).toMatchObject({ week: 2, target: 7, group: 'hábito' });
    expect(by('Deep Work')).toMatchObject({ week: 140, group: 'medida', target: null });
    expect(by('Sueño medio').week).toBe(420);
  });
});

