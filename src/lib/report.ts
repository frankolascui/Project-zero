// Informe semanal en Markdown: tu revisión + hábitos, Deep Work y medibles de Excelsior + tus caminos.
// Las notas NO entran por defecto (cargarían la memoria de la IA): solo las que marcas con la etiqueta #informe.
import type { Area, Note, Plan, Practice, WeeklyReport } from '../types';
import { addDays, reviewOf } from './plan';
import { areaPath } from './areas';
import { dayKey } from './ids';
import { pathProgress } from './paths';
import { plainText } from './notes';
import { excelsiorReview } from './excelsior';
import { hm, weekData } from './weekdata';

export const REPORT_TAG = 'informe';
const NOTE_CHARS = 1500;
const MAX_NOTES = 10;
const MAX_REPORTS = 12;
const VERDICT = { si: 'sí, me lo quedo', medias: 'a medias', no: 'no, lo cambio' } as const;

const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

interface Input { plan: Plan; areas: Area[]; notes: Note[]; practices: Practice[]; excelsior: unknown; week: string }

export function weeklyReport({ plan, areas, notes, practices, excelsior, week }: Input): string {
  const end = addDays(week, 6);
  const L: string[] = [`# Informe semanal · ${label(week)} – ${label(end)}`, ''];

  // Revisión (la de SSS; si es una semana vieja, la que hizo Excelsior)
  const r = reviewOf(plan, week);
  const old = !r ? excelsiorReview(excelsior, week) : null;
  const prev = reviewOf(plan, addDays(week, -7))?.change ?? excelsiorReview(excelsior, addDays(week, -7))?.change;
  const rev = r ?? old;
  L.push('## Revisión');
  if (!rev || !(rev.worked || rev.failed || ('change' in rev && rev.change) || ('focus' in rev && rev.focus))) L.push('- Sin revisión escrita todavía.');
  else {
    if (prev && rev.prevVerdict) L.push(`- Cambio que se probaba: ${prev} → ¿sirvió? ${VERDICT[rev.prevVerdict]}`);
    if (rev.worked) L.push(`- Funcionó: ${rev.worked}`);
    if (rev.failed) L.push(`- No funcionó: ${rev.failed}`);
    const change = 'change' in rev ? rev.change : undefined;
    const focus = 'focus' in rev ? rev.focus : undefined;
    if (change) L.push(`- Cambio para la semana siguiente: ${change}`);
    if (focus) L.push(`- Lo más importante de la semana siguiente: ${focus}`);
  }
  L.push('');

  // Datos de Excelsior
  const d = weekData(excelsior, week);
  L.push('## Datos de Excelsior');
  if (!d) L.push('- Sin datos de Excelsior (no había cuenta conectada).');
  else {
    L.push(`- Deep Work: ${hm(d.deepWork.minutes)} en ${d.deepWork.sessions} ${d.deepWork.sessions === 1 ? 'sesión' : 'sesiones'}${d.deepWork.focusPct !== null ? ` · foco medio ${d.deepWork.focusPct} %` : ''}`);
    if (d.habits.length) {
      L.push('', '| Hábito | Hecho | Objetivo |', '|---|---|---|', ...d.habits.map((h) => `| ${h.name} | ${h.done} | ${h.target} |`), '');
    }
    if (d.goals.length) L.push(...d.goals.map((g) => `- ${g.name}: ${g.current}${g.unit ? ` ${g.unit}` : ''} (desde ${g.start}, meta ${g.target})`));
  }
  L.push('');

  // Caminos
  const paths = plan.goals.filter((g) => g.path && g.status === 'activa');
  L.push('## Caminos');
  if (!paths.length) L.push('- Sin caminos activos.');
  for (const g of paths) {
    const pr = pathProgress(plan, g.id);
    const inWeek = practices.filter((p) => p.goalId === g.id && p.day >= week && p.day <= end);
    const passed = plan.steps.filter((s) => s.goalId === g.id && s.doneAt && dayKey(s.doneAt) >= week && dayKey(s.doneAt) <= end).length;
    L.push(`- **${g.title}**${g.areaId ? ` (${areaPath(areas, g.areaId)})` : ''}: prácticas ${inWeek.filter((p) => p.doneAt).length}/${inWeek.length}, pasos superados ${passed}, ahora «${pr.current?.title ?? 'completado'}» (${pr.done}/${pr.total})`);
    const note = r?.perGoal[g.id]?.trim();
    if (note) L.push(`  - Nota: ${note}`);
  }
  L.push('');

  // Notas marcadas
  const marked = notes.filter((n) => n.tags.includes(REPORT_TAG)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_NOTES);
  if (marked.length) {
    L.push(`## Notas marcadas con #${REPORT_TAG}`);
    for (const n of marked) {
      const t = plainText(n.html);
      L.push('', `### ${n.title || 'Sin título'}`, t.length > NOTE_CHARS ? `${t.slice(0, NOTE_CHARS)}…` : t);
    }
    L.push('');
  }
  return `${L.join('\n').trimEnd()}\n`;
}

export const reportFileName = (week: string) => `Informe semanal ${week}.md`;
export const reportOf = (plan: Plan, week: string): WeeklyReport | undefined => plan.reports?.find((x) => x.week === week);

/** ¿Hay que (re)generar el informe de esa semana? Falta, o la revisión se editó después de generarlo. */
export function reportDue(plan: Plan, week: string): boolean {
  const rep = reportOf(plan, week);
  if (!rep) return true;
  const rev = reviewOf(plan, week);
  return !!rev && rev.at > rep.at;
}

export function saveReport(plan: Plan, week: string, md: string, now: number): Plan {
  const list = [...(plan.reports ?? []).filter((x) => x.week !== week), { week, md, at: now }].sort((a, b) => a.week.localeCompare(b.week));
  return { ...plan, reports: list.slice(-MAX_REPORTS) };
}
