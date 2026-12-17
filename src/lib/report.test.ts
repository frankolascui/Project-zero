import { describe, expect, it } from 'vitest';
import { EMPTY_PLAN } from './plan';
import { newNote } from './notes';
import { reportDue, saveReport, weeklyReport } from './report';
import type { Plan } from '../types';

const week = '2026-12-07';
const at = (d: string) => new Date(`${d}T10:00:00`).getTime();
const ex = { habits: [{ id: 'h', name: 'Dormir', frequency: 'daily', createdAt: at('2026-11-01') }], habitCompletions: [{ habitId: 'h', day: '2026-12-08' }], sessions: [{ endedAt: at('2026-12-09'), minutes: 60 }], goals: [] };
const plan: Plan = { ...EMPTY_PLAN, reviews: [{ week, worked: 'rutina', failed: '', adjust: '', change: 'dormir antes', focus: 'examen', perGoal: {}, at: 5 }] };

describe('informe semanal', () => {
  it('incluye revisión, hábitos y Deep Work, y solo las notas marcadas', () => {
    const marked = newNote('nota', 1, { title: 'Idea clave', html: '<p>Texto largo</p>', tags: ['informe'] });
    const other = newNote('nota', 1, { title: 'Privada', html: '<p>no entra</p>' });
    const md = weeklyReport({ plan, areas: [], notes: [marked, other], practices: [], excelsior: ex, week });
    expect(md).toContain('- Funcionó: rutina');
    expect(md).toContain('- Cambio para la semana siguiente: dormir antes');
    expect(md).toContain('| Dormir | 1 | 7 |');
    expect(md).toContain('Deep Work: 1 h 00 min');
    expect(md).toContain('### Idea clave');
    expect(md).not.toContain('Privada');
  });
  it('muestra semana / base / objetivo por meta y cierra con 1 cambio', () => {
    const p2: Plan = { ...plan, goals: [{ id: 'g1', title: 'Bajar peso', areaId: null, why: '', deadline: '2027-06-01', metric: { unit: 'kg', start: 80, target: 75 }, status: 'activa', createdAt: 1 }],
      measures: [{ id: 'm', goalId: 'g1', day: '2026-12-08', value: 78, note: '' }] };
    const md = weeklyReport({ plan: p2, areas: [], notes: [], practices: [], excelsior: ex, week });
    expect(md).toContain('| Meta | Esta semana | Base | Objetivo | Tendencia (4 semanas) |');
    expect(md).toContain('| Bajar peso | 78 kg | 80 kg | 75 kg |');
    expect(md).toContain('| Dormir | 1 veces | ');
    expect(md).toContain('## 1 cambio para la semana');
    expect(md).toContain('- Tu cambio: dormir antes');
    expect(md).toContain('Lo que muestran los datos: «Dormir»');
  });
  it('sin revisión ni Excelsior lo dice claro', () => {
    const md = weeklyReport({ plan: EMPTY_PLAN, areas: [], notes: [], practices: [], excelsior: null, week });
    expect(md).toContain('Sin revisión escrita todavía');
    expect(md).toContain('Sin datos de Excelsior');
  });
  it('se regenera solo si falta o la revisión es posterior', () => {
    expect(reportDue(plan, week)).toBe(true);
    const saved = saveReport(plan, week, 'x', 10);
    expect(reportDue(saved, week)).toBe(false);
    expect(reportDue({ ...saved, reviews: [{ ...saved.reviews[0], at: 20 }] }, week)).toBe(true);
  });
  it('guarda como mucho 12 informes', () => {
    let p = EMPTY_PLAN;
    for (let i = 0; i < 15; i++) p = saveReport(p, `2026-01-${String(i + 1).padStart(2, '0')}`, 'x', i);
    expect(p.reports).toHaveLength(12);
  });
});
