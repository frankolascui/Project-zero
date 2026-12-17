// Árbol grande de caminos, como una constelación: la raíz en el centro, un sector de color por ámbito y cada
// camino como una rama de nodos (un nodo por paso). Pulsar un nodo abre su camino en ese paso.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Area, Plan } from '../types';
import { HUB_R, layoutTree, activePaths, type TreeNode } from '../lib/tree';
import { iconPath } from './Icon';
import { dayKey } from '../lib/ids';
import type { Practice } from '../types';

interface Props {
  areas: Area[]; plan: Plan; practices: Practice[];
  onOpen: (goalId: string, stepId: string | null) => void;
  onAddPath: (areaId: string | null) => void;
  onOpenArea: (areaId: string) => void;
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

export function BigTree({ areas, plan, practices, onOpen, onAddPath, onOpenArea }: Props) {
  const layout = layoutTree(areas, plan);
  const today = dayKey(Date.now());
  const active = new Set(activePaths(plan, practices, today).map((a) => a.goal.id));
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const fit = (min: number, tall = false) => Math.min(1, Math.max(min, Math.min((box.current?.clientWidth ?? layout.width) / layout.width, tall ? (window.innerHeight - 120) / layout.height : Infinity)));
  useLayoutEffect(() => { setZoom(fit(0.7)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Al abrir (y al ajustar) el centro del árbol queda a la vista.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [zoom]);
  const clamp = (z: number) => Math.min(1.5, Math.max(0.25, Math.round(z * 100) / 100));

  const node = (n: TreeNode, goalId: string, pathTitle: string) => (
    <g key={n.stepId} className={`bt-node ${n.state}${n.final ? ' final' : ''}`} transform={`translate(${n.x} ${n.y})`} role="button" tabIndex={0}
      aria-label={`${pathTitle}, paso ${n.index + 1}: ${n.title} (${n.state})`} onClick={() => onOpen(goalId, n.stepId)} onKeyDown={key(() => onOpen(goalId, n.stepId))}>
      <title>{`${n.index + 1}. ${n.title}`}</title>
      <polygon points={hex(n.r + 7)} className="bt-hit" />
      <polygon points={hex(n.r)} className="bt-hex" />
      {n.final ? <path d={star} className="bt-star" transform="scale(.72)" />
        : n.state === 'hecho' ? <path d="M-4.5 .4 L-1.3 3.6 L4.8 -3.4" className="bt-check" />
        : <text className="bt-num" y="3.6" textAnchor="middle">{n.index + 1}</text>}
    </g>
  );

  const empty = layout.zones.every((z) => !z.paths.length);

  return (
    <div className="bt">
      <div className="bt-tools">
        <button type="button" className="ghost small" aria-label="Alejar" onClick={() => setZoom((z) => clamp(z - 0.15))}>−</button>
        <span className="muted small bt-zoom">{Math.round(zoom * 100)} %</span>
        <button type="button" className="ghost small" aria-label="Acercar" onClick={() => setZoom((z) => clamp(z + 0.15))}>+</button>
        <button type="button" className="ghost small" onClick={() => setZoom(fit(0.25, true))}>Ajustar</button>
      </div>
      <div className="bt-scroll" ref={box}>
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
                      <g key={p.goal.id} className={`bt-path${on ? ' on' : ''}${p.current ? '' : ' complete'}`}>
                        {p.nodes.map((n, i) => {
                          const from = pts[i], dx = n.x - from.x, dy = n.y - from.y, len = Math.hypot(dx, dy) || 1;
                          const r0 = i === 0 ? HUB_R : p.nodes[i - 1].r, r1 = n.r;
                          return <line key={n.stepId} x1={from.x + (dx / len) * r0} y1={from.y + (dy / len) * r0} x2={n.x - (dx / len) * r1} y2={n.y - (dy / len) * r1} className={`bt-edge ${n.state === 'bloqueado' ? 'todo' : 'walked'}`} />;
                        })}
                        {p.nodes.map((n) => node(n, p.goal.id, p.goal.title))}
                        {p.current && on && (
                          <g className="bt-now" transform={`translate(${p.current.x + (Math.cos(p.angle) >= 0 ? 1 : -1) * 20} ${p.current.y})`}>
                            {wrap(p.current.title, 18, 2).map((l, i) => <text key={i} y={i * 12 - 2} textAnchor={Math.cos(p.angle) >= 0 ? 'start' : 'end'}>{l}</text>)}
                          </g>
                        )}
                        <g role="button" tabIndex={0} className="bt-title" onClick={() => onOpen(p.goal.id, p.current?.stepId ?? null)} onKeyDown={key(() => onOpen(p.goal.id, p.current?.stepId ?? null))}>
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
        {empty && <p className="muted bt-empty">Aún no tienes caminos. Pulsa «+ camino» en un ámbito para crear el primero.</p>}
      </div>
    </div>
  );
}
