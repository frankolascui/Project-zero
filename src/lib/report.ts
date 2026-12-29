// Informe semanal en Markdown: tu revisión + hábitos, Deep Work y medibles de Excelsior + tus caminos.
// Las notas NO entran por defecto (cargarían la memoria de la IA): solo las que marcas con la etiqueta #informe.
import type { Area, Note, Plan, Practice, WeeklyReport } from '../types';
import { addDays, reviewOf } from './plan';
import { areaPath } from './areas';
import { dayKey } from './ids';
import { pathProgress } from './paths';
import { plainText } from './notes';
import { excelsiorReview } from './excelsior';
import { fmtValue, hm, metaLines, metaProgress, trendArrow, weekData, type MetaLine } from './weekdata';

export const REPORT_TAG = 'informe';
const NOTE_CHARS = 1500;
const MAX_NOTES = 10;
const MAX_REPORTS = 12;
const VERDICT = { si: 'sí, me lo quedo', medias: 'a medias', no: 'no, lo cambio' } as const;

const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

interface Input { plan: Plan; areas: Area[]; notes: Note[]; practices: Practice[]; excelsior: unknown; nights?: unknown[]; week: string }

export function weeklyReport({ plan, areas, notes, practices, excelsior, nights, week }: Input): string {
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

  // Metas: esta semana / base / objetivo / tendencia de 4 semanas
  const metas = metaLines({ plan, areas, practices, excelsior, nights, week });
  L.push('## Metas: semana, base y objetivo');
  if (!metas.length) L.push('- Sin metas activas ni datos que medir.');
  else {
    L.push('| Meta | Esta semana | Base | Objetivo | Tendencia (4 semanas) |', '|---|---|---|---|---|',
      ...metas.map((m) => `| ${m.name.replace(/\|/g, '\\|')} | ${fmtValue(m.week, m.unit)} | ${fmtValue(m.base, m.unit)} | ${fmtValue(m.target, m.unit)} | ${trendText(m)} |`));
    L.push('', 'Base = valor inicial de la meta, o la media de las 4 semanas anteriores. Tendencia: de la más antigua a la más reciente.');
  }
  L.push('');

  // Datos de Excelsior
  const d = weekData(excelsior, week, nights);
  L.push('## Datos de Excelsior');
  if (!d) L.push('- Sin datos de Excelsior (no había cuenta conectada).');
  else {
    L.push(`- Deep Work: ${hm(d.deepWork.minutes)} en ${d.deepWork.sessions} ${d.deepWork.sessions === 1 ? 'sesión' : 'sesiones'}${d.deepWork.focusPct !== null ? ` · foco medio ${d.deepWork.focusPct} %` : ''}`);
    if (d.academy.sessions) L.push(`- Academy: ${d.academy.sessions} ${d.academy.sessions === 1 ? 'repaso' : 'repasos'}, ${d.academy.cards} tarjetas`);
    if (d.sleep.nights) L.push(`- Sueño: ${d.sleep.nights} noches apuntadas${d.sleep.avgMin !== null ? ` · media ${hm(d.sleep.avgMin)}` : ''}${d.sleep.weightFrom !== null ? ` · peso ${d.sleep.weightFrom} → ${d.sleep.weightTo} kg` : ''}`);
    if (d.habits.length) {
      L.push('', '| Hábito | Hecho | Objetivo |', '|---|---|---|', ...d.habits.map((h) => `| ${h.name.replace(/\|/g, '\\|')} | ${h.done} | ${h.target} |`), '');
    }
    if (d.goals.length) L.push(...d.goals.map((g) => `- ${g.name}: ${g.current}${g.unit ? ` ${g.unit}` : ''} (desde ${g.start}, meta ${g.target})`));
    if (d.quests.closed.length) L.push('', `Misiones cerradas (${d.quests.closed.length}):`, ...d.quests.closed.map((t) => `- ${t}`));
    if (d.quests.pending.length) L.push('', 'Misiones con fecha hasta el domingo y sin cerrar:', ...d.quests.pending.map((t) => `- ${t}`));
    if (d.top3.length) L.push('', 'Las 3 de cada día:', ...d.top3.map((t) => `- ${label(t.day)}: ${t.items.map((i) => `${i.done ? '✓' : '✗'} ${i.title}`).join(' · ')}`));
    if (d.close.length) L.push('', 'Cierre del día:', ...d.close.map((c) => `- ${label(c.day)}: ${[c.energy && `energía ${c.energy}/5`, c.mood && `ánimo ${c.mood}/5`, c.advanced && `avancé: «${c.advanced}»`, c.improve && `mejoraría: «${c.improve}»`].filter(Boolean).join(' · ')}`));
    if (d.events.length) L.push('', 'Calendario:', ...d.events.map((e) => `- ${label(e.day)}${e.time ? ` ${e.time}` : ''} · ${e.kind} · ${e.title}`));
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
  // Cierre: un solo cambio
  L.push('## 1 cambio para la semana');
  const mine = rev && 'change' in rev ? rev.change : undefined;
  if (mine) L.push(`- Tu cambio: ${mine}`);
  const sug = suggestChange(metas);
  L.push(sug ? `- Lo que muestran los datos: ${sug}` : '- Sin datos suficientes para proponer un cambio.', '');
  return `${L.join('\n').trimEnd()}\n`;
}

function trendText(m: MetaLine): string {
  if (m.trend.every((t) => t === null)) return 'sin historial';
  return `${m.trend.map((t) => fmtValue(t, m.unit)).join(' → ')} ${trendArrow(m)}`.trim();
}

/** La meta con menos avance hacia su objetivo: ahí va el cambio. */
export function suggestChange(metas: MetaLine[]): string | null {
  const worst = metas.map((m) => ({ m, p: metaProgress(m) })).filter((x): x is { m: MetaLine; p: number } => x.p !== null && x.p < 1)
    .sort((a, b) => a.p - b.p)[0];
  if (!worst) return null;
  const { m } = worst;
  return `«${m.name}» va al ${Math.round(worst.p * 100)} % (${fmtValue(m.week, m.unit)} de ${fmtValue(m.target, m.unit)}). Prueba un solo cambio ahí: ${m.scale === 'base' || m.unit === '%' ? 'elige la acción más pequeña que lo mueva' : !m.week ? 'empieza con la versión más pequeña' : 'añade una sesión más'} y revísalo el domingo.`;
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
