// Informe semanal: se genera solo al abrir SSS tras cerrar la semana, queda copia en la nube (plan.reports)
// y se puede descargar o guardar en la carpeta de tu vault de Obsidian.
import { useEffect, useRef, useState } from 'react';
import type { Area, Note, Plan, Practice } from '../types';
import { addDays, mondayOf } from '../lib/plan';
import { dayKey } from '../lib/ids';
import { reportDue, reportFileName, reportOf, saveReport, weeklyReport } from '../lib/report';
import { forgetVault, pickVault, savedVault, vaultReady, vaultSupported, writeToVault } from '../lib/vault';
import { download } from './download';

interface AutoArgs { plan: Plan; areas: Area[]; notes: Note[]; practices: Practice[]; excelsior: unknown; ready: boolean; onPlan: (p: Plan) => void }

export const lastWeek = () => addDays(mondayOf(dayKey(Date.now())), -7);

/** Genera el informe de la semana pasada si falta (o si la revisión cambió) y, si el vault ya tiene permiso, lo escribe allí. */
export function useReportAuto(a: AutoArgs) {
  const latest = useRef(a);
  latest.current = a;
  const week = lastWeek();
  const due = a.ready && reportDue(a.plan, week);
  useEffect(() => {
    if (!due) return;
    const { plan, areas, notes, practices, excelsior, onPlan } = latest.current;
    const md = weeklyReport({ plan, areas, notes, practices, excelsior, week });
    onPlan(saveReport(plan, week, md, Date.now()));
    savedVault().then(async (dir) => { if (dir && await vaultReady(dir)) await writeToVault(dir, reportFileName(week), md, false); });
  }, [due, week]);
}

export function ReportCard({ plan, full = false }: { plan: Plan; full?: boolean }) {
  const week = lastWeek();
  const rep = reportOf(plan, week);
  const [dirName, setDirName] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { savedVault().then((d) => setDirName(d ? d.name : null)); }, []);

  const toVault = async (name: string, md: string) => {
    const dir = await savedVault();
    if (!dir) { setMsg('Elige primero la carpeta de tu vault.'); return; }
    setMsg((await writeToVault(dir, name, md, true)) ? `Guardado en «${dir.name}/Informes SSS».` : 'No se pudo escribir en la carpeta. Vuelve a elegirla.');
  };
  const choose = async () => { const d = await pickVault(); if (d) { setDirName(d.name); setMsg(''); if (rep) await toVault(reportFileName(rep.week), rep.md); } };

  if (!rep && !full) return null;
  const list = [...(plan.reports ?? [])].reverse();
  return (
    <div className="card report-card">
      <p className="label">Informe semanal</p>
      {rep
        ? <p className="muted small">Listo el informe de la semana del {rep.week}: revisión, hábitos, Deep Work y medibles. Las notas solo entran con la etiqueta #informe.</p>
        : <p className="muted small">Aún no hay informe de la semana pasada. Se crea solo al abrir SSS.</p>}
      <div className="row">
        {rep && <button type="button" className="primary" onClick={() => download(reportFileName(rep.week), rep.md, 'text/markdown')}>Descargar .md</button>}
        {rep && dirName && <button type="button" className="ghost" onClick={() => toVault(reportFileName(rep.week), rep.md)}>Guardar en el vault</button>}
        {full && vaultSupported() && <button type="button" className="ghost" onClick={choose}>{dirName ? `Vault: ${dirName} (cambiar)` : 'Elegir carpeta del vault'}</button>}
        {full && dirName && <button type="button" className="link" onClick={() => { forgetVault(); setDirName(null); }}>Olvidar carpeta</button>}
      </div>
      {full && !vaultSupported() && <p className="muted small">Guardar directo en el vault solo funciona en Chrome o Edge de PC. Aquí tienes la descarga.</p>}
      {full && dirName && <p className="muted small">Se escribe sola al abrir SSS si el navegador mantiene el permiso; si no, pulsa «Guardar en el vault».</p>}
      {msg && <p className="small">{msg}</p>}
      {full && list.length > 1 && (
        <ul className="small">{list.slice(1).map((r) => <li key={r.week}>Semana del {r.week} · <button type="button" className="link" onClick={() => download(reportFileName(r.week), r.md, 'text/markdown')}>Descargar</button></li>)}</ul>
      )}
    </div>
  );
}
