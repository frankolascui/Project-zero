// Rangos en pantalla: la tarjeta de Hoy, la del ámbito en Caminos y la ventana que sale al subir de rango.
import { useEffect, useRef, useState } from 'react';
import type { Area, Plan } from '../types';
import { overall, rankName, rankView, type RankView } from '../lib/ranks';
import { areaHue } from '../lib/tree';
import { rankOf, TARGET } from '../lib/system';
import { useBackClose } from '../lib/back';
import { RankBadge } from './RankBadge';

const roots = (areas: Area[]) => areas.filter((a) => a.parentId === null).sort((a, b) => a.order - b.order);
const hueStyle = (areas: Area[], id: string) => { const h = areaHue(areas, id); return { '--h': h ?? 0, '--s': h === null ? '0%' : '60%' } as React.CSSProperties; };
const full = (v: RankView) => `${v.name}${v.division ? ` ${v.division}` : ''}`;

/** Hoy: tu rango de conjunto y los 7 ámbitos. No sale hasta que haces la entrevista. */
export function RanksCard({ plan, areas, onOpen }: { plan: Plan; areas: Area[]; onOpen: (areaId: string) => void }) {
  const all = overall(plan, areas);
  if (!all) return null;
  return (
    <div className="card rk-card">
      <div className="rk-top">
        <RankBadge rank={all.rank} size={84} />
        <div><p className="label">Tu rango</p><strong className="rk-name">{rankName(all.rank)}</strong>
          <span className="muted small">{all.at7} de {roots(areas).length} ámbitos en {rankName(TARGET)}. El más bajo: {all.lowest.area.name}.</span></div>
      </div>
      <ul className="rk-grid">
        {roots(areas).map((a) => { const v = rankView(plan, areas, a.id); return (
          <li key={a.id}><button type="button" className="rk-cell" onClick={() => onOpen(a.id)} title={v ? `${a.name}: ${full(v)}` : `${a.name}: sin rango`}>
            <RankBadge rank={v?.rank ?? null} size={44} /><span>{a.name}</span>
          </button></li>
        ); })}
      </ul>
    </div>
  );
}

/** Caminos: el rango del ámbito, con su división y lo que falta para el siguiente. */
export function AreaRank({ plan, areas, areaId }: { plan: Plan; areas: Area[]; areaId: string }) {
  const v = rankView(plan, areas, areaId), r = rankOf(plan, areas, areaId);
  if (!v || !r) return null;
  return (
    <div className="rk-area">
      <RankBadge rank={v.rank} size={104} />
      <strong className="rk-name">{full(v)}</strong>
      {v.next !== null ? (
        <>
          <div className="rk-next"><span className="bt-hud-bar" role="progressbar" aria-label={`Hacia ${rankName(v.next)}`} aria-valuemin={0} aria-valuemax={v.total} aria-valuenow={v.done}><i style={{ width: `${Math.round(v.pct * 100)}%` }} /></span><RankBadge rank={v.next} size={28} dim /></div>
          <span className="muted small">{v.done} de {v.total} {v.total === 1 ? 'paso' : 'pasos'} para {rankName(v.next)}</span>
        </>
      ) : <span className="muted small">{v.rank >= TARGET ? 'Meta cumplida. Ahora toca sostenerla.' : 'Aún no hay caminos para subir de aquí.'}</span>}
      {r.info.seven && <span className="small rk-seven"><b>Tu {rankName(TARGET)}:</b> {r.info.seven}</span>}
      {r.byPaths ? <span className="muted small">Subiste con tus caminos. Pide a tu mentor que lo confirme.</span> : r.info.missing && <span className="muted small">Falta: {r.info.missing}</span>}
      <span className="muted small">Empezaste en {rankName(r.info.start)}</span>
    </div>
  );
}

const SEEN = 'pz:ranks-seen';
type Seen = Record<string, number>;
// Si el navegador no deja guardar, vale la memoria de esta visita.
const memory = new Map<string, string>();
const readSeen = (key: string): Seen | null => {
  try { const v = JSON.parse(memory.get(key) ?? localStorage.getItem(key) ?? 'null'); return v && typeof v === 'object' ? v as Seen : null; } catch { return null; }
};
const writeSeen = (key: string, value: string) => {
  try { localStorage.setItem(key, value); memory.delete(key); } catch { memory.set(key, value); }
};

/** Sale sola al subir de rango (o la primera vez, con tu punto de partida). Si bajas, no dice nada: solo se apunta. */
export function RankUp({ plan, areas, account }: { plan: Plan; areas: Area[]; /** cada cuenta lleva sus rangos vistos */ account: string }) {
  const [queue, setQueue] = useState<({ kind: 'start' } | { kind: 'up'; area: Area; from: number; to: number })[]>([]);
  const btn = useRef<HTMLButtonElement>(null);
  const now = JSON.stringify(Object.fromEntries(roots(areas).flatMap((a) => { const r = rankOf(plan, areas, a.id); return r ? [[a.id, r.rank]] : []; })));
  useEffect(() => {
    const cur = JSON.parse(now) as Seen;
    if (!Object.keys(cur).length) return;
    const seen = readSeen(`${SEEN}:${account}`);
    writeSeen(`${SEEN}:${account}`, now);
    if (!seen) { setQueue([{ kind: 'start' }]); return; }
    const ups = roots(areas).flatMap((area) => (seen[area.id] && cur[area.id] > seen[area.id] ? [{ kind: 'up' as const, area, from: seen[area.id], to: cur[area.id] }] : []));
    if (ups.length) setQueue((q) => [...q, ...ups]);
  }, [now, account]); // eslint-disable-line react-hooks/exhaustive-deps
  const item = queue[0], close = () => setQueue([]);
  useBackClose(!!item, close);
  useEffect(() => {
    if (!item) return;
    btn.current?.focus();
    // En la ventana y no en el diálogo: pulsar el fondo quita el foco y Escape debe seguir cerrando.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setQueue([]); }
      if (e.key === 'Tab') { e.preventDefault(); btn.current?.focus(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [item]);
  if (!item) return null;
  const all = overall(plan, areas);
  return (
    <div className="rk-overlay" role="dialog" aria-modal="true" aria-label={item.kind === 'up' ? 'Subes de rango' : 'Tu punto de partida'}>
      <div className="rk-modal" key={item.kind === 'up' ? `${item.area.id}${item.to}` : 'start'} style={item.kind === 'up' ? hueStyle(areas, item.area.id) : undefined}>
        {item.kind === 'up' ? (
          <>
            <p className="label">{item.area.name}</p>
            <div className="rk-swap"><span className="rk-old"><RankBadge rank={item.from} size={190} /></span><span className="rk-new"><RankBadge rank={item.to} size={190} /></span></div>
            <strong className="rk-big">{rankName(item.to)}</strong>
            <p className="muted">{item.to >= TARGET ? 'Has llegado a tu meta en este ámbito.' : `Subes desde ${rankName(item.from)}.`}</p>
          </>
        ) : (
          <>
            <p className="label">Tu punto de partida</p>
            {all && <span className="rk-new"><RankBadge rank={all.rank} size={150} /></span>}
            <strong className="rk-big">{all && rankName(all.rank)}</strong>
            <ul className="rk-grid">{roots(areas).map((a) => <li key={a.id} className="rk-cell"><RankBadge rank={rankOf(plan, areas, a.id)?.rank ?? null} size={52} /><span>{a.name}</span></li>)}</ul>
            <p className="muted small">Mide dónde estás, no lo que vales. La meta es {rankName(TARGET)} en los {roots(areas).length}.</p>
          </>
        )}
        <button ref={btn} type="button" className="primary" onClick={() => setQueue((q) => q.slice(1))}>Continuar</button>
      </div>
    </div>
  );
}
