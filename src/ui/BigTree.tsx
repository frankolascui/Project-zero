// Árbol grande de caminos, como una constelación: la raíz en el centro, un sector de color por ámbito y cada
// camino como una rama de nodos (un nodo por paso). Pulsar un nodo abre su camino en ese paso.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Area, Plan } from '../types';
import { HUB_R, layoutTree, activePaths, type TreeNode, type TreeZone } from '../lib/tree';
import { iconPath } from './Icon';
import { rankOf, TARGET } from '../lib/system';
import { levelOf, pathsXp, STEP_XP } from '../lib/level';
import { dayKey } from '../lib/ids';
import { isPlanned } from '../lib/practice';
import type { Practice } from '../types';

interface Props {
  areas: Area[]; plan: Plan; practices: Practice[];
  onOpen: (goalId: string, stepId: string | null) => void;
  onPractice: (stepId: string, day: string) => void;
  onAddPath: (areaId: string | null) => void;
  onOpenArea: (areaId: string) => void;
  onPause: (goalId: string, paused: boolean) => void;
}

/** Parte un texto en hasta `lines` líneas de `max` caracteres, con «…» si no cabe. */
export function wrap(text: string, max: number, lines: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (cur && (cur + ' ' + w).length > max) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(cur);
  if (out.length > lines) { const keep = out.slice(0, lines); keep[lines - 1] = `${keep[lines - 1].slice(0, max - 1).replace(/[\s,.;:]+$/, '')}…`; return keep; }
  return out.map((l) => (l.length > max ? `${l.slice(0, max - 1)}…` : l));
}

const hex = (r: number) => [[0, -r], [0.866 * r, -0.5 * r], [0.866 * r, 0.5 * r], [0, r], [-0.866 * r, 0.5 * r], [-0.866 * r, -0.5 * r]].map((p) => p.join(',')).join(' ');
const star = 'M0 -9 L2.6 -3 L9 -2.2 L4.3 2.2 L5.5 8.5 L0 5.4 L-5.5 8.5 L-4.3 2.2 L-9 -2.2 L-2.6 -3 Z';
const ICONS: Record<string, string> = { salud: 'salud', mente: 'mente', inteligencia: 'ideas', proposito: 'metas', relaciones: 'relaciones', fisica: 'rutina', hobbies: 'star' };
const P = (a: number, r: number) => `${Math.cos(a) * r} ${Math.sin(a) * r}`;
/** Sector del círculo entre dos ángulos, de un radio interior a uno exterior. */
const wedge = (a1: number, a2: number, r1: number, r2: number) => {
  const big = a2 - a1 > Math.PI ? 1 : 0;
  return `M${P(a1, r1)} L${P(a1, r2)} A${r2} ${r2} 0 ${big} 1 ${P(a2, r2)} L${P(a2, r1)} A${r1} ${r1} 0 ${big} 0 ${P(a1, r1)} Z`;
};
const key = (fn: () => void) => (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };

export function BigTree({ areas, plan, practices, onOpen, onPractice, onAddPath, onOpenArea, onPause }: Props) {
  const [sel, setSel] = useState<{ goalId: string; stepId: string } | null>(null);
  const today = dayKey(Date.now());
  const activeList = activePaths(plan, practices, today);
  const all = layoutTree(areas, plan);
  const startZone = all.zones.find((z) => z.paths.some((p) => p.goal.id === activeList[0]?.goal.id)) ?? all.zones.find((z) => z.paths.length) ?? all.zones[0];
  const [areaKey, setAreaKey] = useState<string | null>(null);
  const curKey = all.zones.some((z) => z.key === areaKey) ? areaKey! : startZone?.key;
  const layout = layoutTree(areas, plan, curKey);
  const zone = layout.zones[0] as TreeZone | undefined;
  const active = new Set(activeList.map((a) => a.goal.id));
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [tick, setTick] = useState(0);
  const [view, setView] = useState({ l: 0, t: 0, w: 0, h: 0 });
  const readView = () => { const el = box.current; if (el) setView({ l: el.scrollLeft, t: el.scrollTop, w: el.clientWidth, h: el.clientHeight }); };
  useEffect(readView, [zoom, tick]);
  const fit = (min: number, tall = false) => Math.min(1, Math.max(min, Math.min((box.current?.clientWidth ?? layout.width) / layout.width, tall ? (box.current?.clientHeight ?? window.innerHeight) / layout.height : Infinity)));
  // Cámara de juego: el mapa abre con zoom, centrado en lo que haces ahora (o en la raíz si no hay nada en curso).
  const mine = layout.zones.flatMap((z) => z.paths);
  const hero = mine.find((p) => p.goal.id === activeList[0]?.goal.id);
  const heroNode = hero ? hero.current ?? hero.nodes[0] : undefined;
  const focus = { x: layout.cx + (heroNode?.x ?? (zone?.hub.x ?? 0) * 0.8), y: layout.cy + (heroNode?.y ?? (zone?.hub.y ?? 0) * 0.8) };
  const START_ZOOM = 1.1;
  const camera = useRef<{ x: number; y: number; smooth: boolean } | null>(null);
  const aim = (x: number, y: number, z: number, smooth: boolean) => { camera.current = { x, y, smooth }; setZoom(z); setTick((t) => t + 1); };
  useLayoutEffect(() => { setSel(null); aim(focus.x, focus.y, START_ZOOM, false); }, [curKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = box.current, c = camera.current;
    if (!el || !c) return;
    camera.current = null;
    el.scrollTo({ left: c.x * zoom - el.clientWidth / 2, top: c.y * zoom - el.clientHeight / 2, behavior: c.smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  }, [zoom, tick]);
  // Arrastrar para moverte y Ctrl + rueda para acercar, como en un mapa.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom((z) => clamp(z - e.deltaY * 0.002)); } };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = useRef<{ x: number; y: number; l: number; t: number } | null>(null);
  const clamp = (z: number) => Math.min(3, Math.max(0.25, Math.round(z * 100) / 100));

  const jump = (e: React.PointerEvent<SVGSVGElement>, smooth: boolean) => {
    const r = e.currentTarget.getBoundingClientRect();
    aim(((e.clientX - r.left) / r.width) * layout.width, ((e.clientY - r.top) / r.height) * layout.height, zoom, smooth);
  };
  const pick = (goalId: string, n: TreeNode) => { setSel({ goalId, stepId: n.stepId }); aim(layout.cx + n.x, layout.cy + n.y, Math.max(zoom, 1), true); };
  const node = (n: TreeNode, goalId: string, pathTitle: string, icon: string) => {
    const w = n.final ? 38 : 30, h = n.final ? 44 : 36;
    return (
      <g key={n.stepId} className={`bt-node ${n.state}${n.final ? ' final' : ''}${sel?.stepId === n.stepId ? ' sel' : ''}`} transform={`translate(${n.x} ${n.y})`} role="button" tabIndex={0}
        aria-label={`${pathTitle}, paso ${n.index + 1}: ${n.title} (${n.state})`} onClick={() => pick(goalId, n)} onKeyDown={key(() => pick(goalId, n))}>
        <title>{n.state === 'bloqueado' ? `${n.index + 1}. Bloqueado` : `${n.index + 1}. ${n.title}`}</title>
        <rect x={-w / 2 - 6} y={-h / 2 - 6} width={w + 12} height={h + 12} className="bt-hit" />
        {n.state === 'actual' && <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="7" className="bt-ring" />}
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="7" className="bt-hex" />
        {n.final ? <path d={star} className="bt-star" transform="scale(.8)" />
          : n.state === 'hecho' ? <path d="M-6 .6 L-1.8 4.8 L6.4 -4.6" className="bt-check" />
          : n.state === 'bloqueado' ? <text className="bt-unk" y="3.6" textAnchor="middle">???</text>
          : <g className="bt-card-icon" transform="translate(-8.4 -8.4) scale(.7)"><path d={icon} /></g>}
      </g>
    );
  };

  const selGoal = sel ? plan.goals.find((g) => g.id === sel.goalId) : undefined;
  const selStep = sel ? plan.steps.find((x) => x.id === sel.stepId) : undefined;
  const selNode = sel ? layout.zones.flatMap((z) => z.paths).find((p) => p.goal.id === sel.goalId)?.nodes.find((n) => n.stepId === sel.stepId) : undefined;
  const planned = selStep ? isPlanned(practices, selStep.id, today) : false;
  const stateText = selNode?.state === 'hecho' ? 'Superado' : selNode?.state === 'actual' ? 'Ahora' : 'Bloqueado';

  const allSteps = mine.flatMap((p) => p.nodes);
  const totalSteps = allSteps.length, doneSteps = allSteps.filter((n) => n.state === 'hecho').length;
  const lv = levelOf(pathsXp(plan));
  const empty = layout.zones.every((z) => !z.paths.length);

  const zStats = (z: TreeZone) => {
    const nodes = z.paths.flatMap((p) => p.nodes), done = nodes.filter((n) => n.state === 'hecho');
    return { total: nodes.length, done: done.length, xp: done.reduce((t, n) => t + (plan.steps.find((x) => x.id === n.stepId)?.xp ?? STEP_XP), 0) };
  };
  const hueStyle = (z: TreeZone) => ({ '--h': z.hue ?? 0, '--s': z.hue === null ? '0%' : '60%' } as React.CSSProperties);
  const iconOf = (z: TreeZone) => iconPath(ICONS[z.area?.id ?? ''] ?? 'arbol');
  const zs = zone ? zStats(zone) : { total: 0, done: 0, xp: 0 };
  const ranks = new Map(all.zones.map((z) => [z.key, z.area ? rankOf(plan, areas, z.area.id) : null]));
  const measured = [...ranks.values()].filter((r) => r !== null);
  const zr = zone ? ranks.get(zone.key) ?? null : null;
  const stepDetail = (txt?: string) => (txt ? txt.slice(0, 110) + (txt.length > 110 ? '…' : '') : '');

  return (
    <div className="bt">
      <nav className="bt-tabs" aria-label="Ámbitos">
        {all.zones.map((z) => (
          <button key={z.key} type="button" className={`bt-tab${z.key === curKey ? ' on' : ''}`} style={hueStyle(z)} onClick={() => setAreaKey(z.key)} aria-pressed={z.key === curKey}>
            <svg className="bt-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={iconOf(z)} /></svg>
            <span>{z.area?.name ?? 'Sin ámbito'}</span>
          </button>
        ))}
      </nav>
      <div className="bt-layout">
      <aside className="bt-side bt-left" aria-label="Progreso">
        <div className="bt-rank">
          <span className="label">Progreso</span>
          <strong className="bt-rank-name">Nivel {lv.level}</strong>
          <span className="bt-hud-bar"><i style={{ width: `${Math.round(lv.pct * 100)}%` }} /></span>
          <span className="muted small">{lv.into} / {lv.need} XP</span>
          {measured.length > 0 && <span className="small">Straight Seven: <b>{measured.filter((r) => r.rank >= TARGET).length} de {all.zones.filter((z) => z.area).length}</b> ámbitos en {TARGET}</span>}
        </div>
        <div className="bt-side-title"><span className="label">Ámbitos</span><span className="muted small">{doneSteps} de {totalSteps} pasos</span></div>
        <ul className="bt-area-list">
          {all.zones.map((z) => { const st = zStats(z); return (
            <li key={z.key}>
              <button type="button" className={`bt-area-row${z.key === curKey ? ' on' : ''}`} style={hueStyle(z)} onClick={() => setAreaKey(z.key)}>
                <svg className="bt-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d={iconOf(z)} /></svg>
                <span className="bt-area-row-name">{z.area?.name ?? 'Sin ámbito'}</span>
                <span className="muted small">{ranks.get(z.key) ? <b className="bt-rk" title={`Rango ${ranks.get(z.key)!.rank}; meta ${TARGET}`}>{ranks.get(z.key)!.rank}</b> : null}{st.done}/{st.total}</span>
                <span className="bt-row-bar"><i style={{ width: `${st.total ? Math.round((st.done / st.total) * 100) : 0}%` }} /></span>
              </button>
            </li>
          ); })}
        </ul>
      </aside>
      <div className="bt-main">
      {empty && <p className="muted bt-empty">Este ámbito aún no tiene caminos. Pulsa «+ camino» para crear el primero.</p>}
      <div className="bt-tools">
        <span className="bt-legend muted small" aria-hidden="true"><i className="lg hecho" />Superado <i className="lg actual" />Ahora <i className="lg bloqueado" />Bloqueado</span>
        <span className="spacer" />
        <button type="button" className="ghost small" aria-label="Alejar" onClick={() => { const z = clamp(zoom - 0.15); const el = box.current; aim(el ? (el.scrollLeft + el.clientWidth / 2) / zoom : focus.x, el ? (el.scrollTop + el.clientHeight / 2) / zoom : focus.y, z, false); }}>−</button>
        <span className="muted small bt-zoom">{Math.round(zoom * 100)} %</span>
        <button type="button" className="ghost small" aria-label="Acercar" onClick={() => { const z = clamp(zoom + 0.15); const el = box.current; aim(el ? (el.scrollLeft + el.clientWidth / 2) / zoom : focus.x, el ? (el.scrollTop + el.clientHeight / 2) / zoom : focus.y, z, false); }}>+</button>
        <button type="button" className="ghost small" onClick={() => aim(focus.x, focus.y, START_ZOOM, true)}>Centrar</button>
        <button type="button" className="ghost small" onClick={() => aim(layout.cx, layout.cy, fit(0.25, true), true)}>Ver todo</button>
      </div>
      <div className="bt-frame">
      <div className="bt-scroll" ref={box} onScroll={readView}
        onPointerDown={(e) => { if ((e.target as Element).closest('[role="button"]') || e.button !== 0) return; drag.current = { x: e.clientX, y: e.clientY, l: e.currentTarget.scrollLeft, t: e.currentTarget.scrollTop }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (!d) return; e.currentTarget.scrollLeft = d.l - (e.clientX - d.x); e.currentTarget.scrollTop = d.t - (e.clientY - d.y); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <svg className="bt-svg" width={layout.width * zoom} height={layout.height * zoom} viewBox={`0 0 ${layout.width} ${layout.height}`} role="group" aria-label="Árbol de caminos">
          <g transform={`translate(${layout.cx} ${layout.cy})`}>
            {layout.zones.map((z) => (
              <path key={`w-${z.key}`} d={wedge(z.angle - z.sector / 2, z.angle + z.sector / 2, 34, layout.outer)} className="bt-wedge" style={{ '--h': z.hue ?? 0, '--s': z.hue === null ? '0%' : '60%' } as React.CSSProperties} />
            ))}
            {layout.zones.map((z) => <line key={`r-${z.key}`} x1="0" y1="0" x2={z.hub.x} y2={z.hub.y} className="bt-edge bt-root-edge" />)}
            <polygon points={hex(15)} className="bt-hex bt-root" /><circle r="3.5" className="bt-root-dot" />
            {layout.zones.map((z) => {
              const style = { '--h': z.hue ?? 0, '--s': z.hue === null ? '0%' : '60%' } as React.CSSProperties;
              const lines = (z.area?.name ?? 'Sin ámbito').toUpperCase();
              const icon = iconPath(ICONS[z.area?.id ?? ''] ?? 'arbol');
              return (
                <g key={z.key} className={`bt-zone${z.paths.length ? '' : ' quiet'}`} style={style}>
                  {z.paths.map((p) => {
                    const on = active.has(p.goal.id);
                    const pts = [z.hub, ...p.nodes];
                    return (
                      <g key={p.goal.id} className={`bt-path${on ? ' on' : ''}${p.current ? '' : ' complete'}${sel?.goalId === p.goal.id ? ' picked' : ''}`}>
                        {p.nodes.map((n, i) => {
                          const from = pts[i], dx = n.x - from.x, dy = n.y - from.y, len = Math.hypot(dx, dy) || 1;
                          const r0 = i === 0 ? HUB_R : p.nodes[i - 1].r, r1 = n.r;
                          return <line key={n.stepId} x1={from.x + (dx / len) * r0} y1={from.y + (dy / len) * r0} x2={n.x - (dx / len) * r1} y2={n.y - (dy / len) * r1} className={`bt-edge ${n.state === 'bloqueado' ? 'todo' : 'walked'}`} />;
                        })}
                        {p.nodes.map((n) => node(n, p.goal.id, p.goal.title, icon))}
                        {p.current && on && (
                          <g className="bt-now" transform={`translate(${p.current.x + (Math.cos(p.angle) >= 0 ? 1 : -1) * 20} ${p.current.y})`}>
                            {wrap(p.current.title, 18, 2).map((l, i) => <text key={i} y={i * 12 - 2} textAnchor={Math.cos(p.angle) >= 0 ? 'start' : 'end'}>{l}</text>)}
                          </g>
                        )}
                        <g role="button" tabIndex={0} className="bt-title" onClick={() => pick(p.goal.id, (p.current ?? p.nodes[0]))} onKeyDown={key(() => pick(p.goal.id, (p.current ?? p.nodes[0])))}>
                          <title>{p.goal.title}</title>
                          {wrap(p.goal.title, 15, 2).map((l, i) => <text key={i} x={p.tip.x} y={p.tip.y + 3 + i * 13} textAnchor={p.tip.anchor}>{l}</text>)}
                        </g>
                      </g>
                    );
                  })}
                  {/* ámbito: icono en un anillo de color */}
                  <g transform={`translate(${z.hub.x} ${z.hub.y})`} role="button" tabIndex={0} className="bt-hub" onClick={() => z.area && onOpenArea(z.area.id)} onKeyDown={key(() => z.area && onOpenArea(z.area.id))}>
                    {z.area && <title>{`${z.area.name} · ver sus notas`}</title>}
                    <circle r={HUB_R} className="bt-hub-ring" />
                    <g transform="translate(-10 -10) scale(.84)" className="bt-hub-icon"><path d={icon} /></g>
                  </g>
                  <g className="bt-label">
                    <g role={z.area ? 'button' : undefined} tabIndex={z.area ? 0 : undefined} className="bt-area-name" onClick={() => z.area && onOpenArea(z.area.id)} onKeyDown={key(() => z.area && onOpenArea(z.area.id))}>
                      <text x={z.label.x} y={z.label.y} textAnchor={z.label.anchor} className="bt-area">{lines}</text>
                      <text x={z.label.x} y={z.label.y + 16} textAnchor={z.label.anchor} className="bt-sub">{z.paths.length === 1 ? '1 camino' : `${z.paths.length} caminos`}</text>
                    </g>
                    <g role="button" tabIndex={0} className="bt-add" onClick={() => onAddPath(z.area?.id ?? null)} onKeyDown={key(() => onAddPath(z.area?.id ?? null))}>
                      <title>{`Nuevo camino${z.area ? ` en ${z.area.name}` : ''}`}</title>
                      <text x={z.label.x} y={z.label.y + 33} textAnchor={z.label.anchor}>+ camino</text>
                    </g>
                  </g>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      <div className="bt-mini" aria-hidden="true">
        <svg viewBox={`0 0 ${layout.width} ${layout.height}`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); jump(e, true); }} onPointerMove={(e) => { if (e.buttons === 1) jump(e, false); }}>
          <g transform={`translate(${layout.cx} ${layout.cy})`}>
            {layout.zones.map((z) => <path key={z.key} d={wedge(z.angle - z.sector / 2, z.angle + z.sector / 2, 34, layout.outer)} className="bt-mini-wedge" style={{ '--h': z.hue ?? 0, '--s': z.hue === null ? '0%' : '60%' } as React.CSSProperties} />)}
            {layout.zones.flatMap((z) => z.paths.flatMap((p) => p.nodes.map((n) => <circle key={n.stepId} cx={n.x} cy={n.y} r="17" className={`bt-mini-dot ${n.state}`} style={{ '--h': z.hue ?? 0, '--s': z.hue === null ? '0%' : '60%' } as React.CSSProperties} />)))}
          </g>
          <rect x={view.l / zoom} y={view.t / zoom} width={view.w / zoom} height={view.h / zoom} className="bt-mini-view" />
        </svg>
      </div>
      </div>
      </div>
      <aside className="bt-side bt-right" aria-label="Rama de vida" style={zone ? hueStyle(zone) : undefined}>
        <div className="bt-side-head">
          <span className="bt-big-ico">{zone && <svg className="bt-ico" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d={iconOf(zone)} /></svg>}</span>
          <div><span className="label">Rama de vida</span><strong className="bt-side-name">{zone?.area?.name ?? 'Sin ámbito'}</strong></div>
        </div>
        {zr && (
          <div className="bt-seven">
            <div className="bt-side-title"><span className="label">Rango</span><strong>{zr.rank} <span className="muted small">de {TARGET} · empezaste en {zr.info.start}</span></strong></div>
            <span className="bt-pips" aria-hidden="true">{Array.from({ length: TARGET }, (_, i) => <i key={i} className={i < zr.rank ? 'on' : ''} />)}</span>
            {zr.info.seven && <span className="small"><b>Tu 7:</b> {zr.info.seven}</span>}
            {zr.byPaths ? <span className="muted small">Subiste con tus caminos. Pide a tu mentor que lo confirme.</span> : zr.info.missing && <span className="muted small">Falta: {zr.info.missing}</span>}
          </div>
        )}
        <div className="bt-stats">
          <div><span className="label">Puntos</span><b>{zs.xp}</b></div>
          <div><span className="label">Pasos</span><b>{zs.done}/{zs.total}</b></div>
          <div><span className="label">Caminos</span><b>{zone?.paths.length ?? 0}</b></div>
        </div>
        {selGoal && selStep && selNode && (
          <div className="bt-sel" aria-live="polite">
            <span className="label">{selGoal.title} · {selGoal.status === 'pausada' ? 'En pausa' : stateText}{selStep.rank ? ` · rango ${selStep.rank}` : ''}</span>
            <strong>{selNode.index + 1}. {selStep.title}</strong>
            {selStep.check && <span className="muted small">Lo superas cuando: {selStep.check}</span>}
            <div className="row bt-detail-actions">
              {selNode.state === 'actual' && <button type="button" className={`small ${planned ? 'ghost' : 'secondary'}`} onClick={() => onPractice(selStep.id, today)}>{planned ? 'En Hoy ✓' : 'Practicar hoy'}</button>}
              <button type="button" className="small primary" onClick={() => onOpen(selGoal.id, selStep.id)}>Abrir paso →</button>
              {(selGoal.status === 'activa' || selGoal.status === 'pausada') && <button type="button" className="small ghost" onClick={() => onPause(selGoal.id, selGoal.status === 'activa')}>{selGoal.status === 'pausada' ? 'Activar camino' : 'Pausar'}</button>}
              <button type="button" className="icon" aria-label="Cerrar" onClick={() => setSel(null)}>×</button>
            </div>
          </div>
        )}
        <div className="bt-side-title"><span className="label">Caminos</span></div>
        <ul className="bt-line-list">
          {(zone?.paths ?? []).map((p) => { const d = p.nodes.filter((n) => n.state === 'hecho').length; return (
            <li key={p.goal.id}>
              <button type="button" className="bt-line" onClick={() => pick(p.goal.id, p.current ?? p.nodes[0])}>
                <span className="bt-line-name">{p.goal.title}{p.goal.status === 'pausada' && <span className="muted small"> · en pausa</span>}</span><span className="muted small">{d}/{p.nodes.length}</span>
                <span className="bt-row-bar"><i style={{ width: `${p.nodes.length ? Math.round((d / p.nodes.length) * 100) : 0}%` }} /></span>
              </button>
            </li>
          ); })}
        </ul>
        <button type="button" className="ghost small bt-add-path" onClick={() => onAddPath(zone?.area?.id ?? null)}>+ camino</button>
        {(zone?.paths ?? []).some((p) => p.current && p.goal.status !== 'pausada') && <div className="bt-side-title"><span className="label">Siguiente en cada camino</span></div>}
        <div className="bt-next-list">
          {(zone?.paths ?? []).filter((p) => p.current && p.goal.status !== 'pausada').map((p) => { const st = plan.steps.find((x) => x.id === p.current!.stepId); if (!st) return null; const pl = isPlanned(practices, st.id, today); return (
            <div key={p.goal.id} className="bt-next-card">
              <span className="label">{p.goal.title}</span>
              <strong>{st.title}</strong>
              {st.detail && <span className="muted small">{stepDetail(st.detail)}</span>}
              <div className="row bt-detail-actions">
                <button type="button" className={`small ${pl ? 'ghost' : 'secondary'}`} onClick={() => onPractice(st.id, today)}>{pl ? 'En Hoy ✓' : 'Practicar hoy'}</button>
                <button type="button" className="small ghost" onClick={() => pick(p.goal.id, p.current!)}>Ir al paso</button>
              </div>
            </div>
          ); })}
        </div>
      </aside>
      </div>
    </div>
  );
}
