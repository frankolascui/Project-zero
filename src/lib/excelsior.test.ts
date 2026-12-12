import { describe, expect, it } from 'vitest';
import { excelsiorDay, excelsiorReview, excelsiorReviewWeeks } from './excelsior';

const noon = new Date('2026-12-12T12:00:00').getTime();
const state = {
  habits: [{ id: 'h1', name: 'Gym', frequency: 'daily' }, { id: 'h2', name: 'Leer', frequency: 'daily' }, { id: 'h3', name: 'Llamar', frequency: 'weekly' }],
  habitCompletions: [{ habitId: 'h1', day: '2026-12-12' }, { habitId: 'h2', day: '2026-12-11' }],
  quests: [{ id: 'q1', title: 'Informe', completedAt: 5 }, { id: 'q2', title: 'Correo', completedAt: null }],
  priorities: [{ day: '2026-12-12', ids: ['q1', 'q2', 'gone'] }],
  sessions: [{ endedAt: noon, minutes: 50 }, { endedAt: noon + 3600_000, minutes: 40 }, { endedAt: noon - 86400_000, minutes: 90 }],
  dayLogs: [{ day: '2026-12-12', energy: 4, mood: 3, advanced: 'Capítulo 2', improve: 'Dormir antes' }],
  weeklyReviews: [{ week: '2026-12-07', worked: 'Mañanas', failed: 'Noches', change: 'Móvil fuera', prevVerdict: 'si' }, { week: '2026-11-30', worked: 'x' }],
};

describe('lectura de Excelsior', () => {
  it('resume el día', () => {
    expect(excelsiorDay(state, '2026-12-12')).toEqual({
      habitsDone: 1, habitsTotal: 2, top3: [{ title: 'Informe', done: true }, { title: 'Correo', done: false }], deepWorkMin: 90,
      close: { energy: 4, mood: 3, advanced: 'Capítulo 2', improve: 'Dormir antes', note: undefined },
    });
    expect(excelsiorDay(state, '2026-12-13')!.close).toBeNull();
    expect(excelsiorDay(null, '2026-12-12')).toBeNull();
  });
  it('lee la revisión semanal', () => {
    expect(excelsiorReview(state, '2026-12-07')).toMatchObject({ worked: 'Mañanas', change: 'Móvil fuera', prevVerdict: 'si' });
    expect(excelsiorReview(state, '2026-12-14')).toBeNull();
    expect(excelsiorReviewWeeks(state)).toEqual(['2026-12-07', '2026-11-30']);
  });
});
