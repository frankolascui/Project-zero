// Árbol grande de caminos, como el de un RPG: arriba la raíz, debajo una zona de color por ámbito y en cada zona
// los caminos como cadenas de nodos (un nodo por paso). Pulsar un nodo abre su camino en ese paso.
import { useRef, useState } from 'react';
import type { Area, Plan } from '../types';
import { ROOT_Y, ZONE_TOP, HUB_Y, TITLE_Y, layoutTree, activePaths, type TreeNode } from '../lib/tree';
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
const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1} C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`;

export function BigTree({ areas, plan, practices, onOpen, onAddPath, onOpenArea }: Props) {
  const layout = layoutTree(areas, plan);
  const today = dayKey(Date.now());
  const active = new Set(activePaths(plan, practices, today).map((a) => a.goal.id));
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const fit = () => Math.min(1, Math.max(0.4, (box.current?.clientWidth ?? layout.width) / layout.width));
  const clamp = (z: number) => Math.min(1.5, Math.max(0.4, Math.round(z * 100) / 100));

  const node = (n: TreeNode, goalId: string, pathTitle: string) => (
    <g key={n.stepId} className={`bt-node ${n.state}${n.final ? ' final' : ''}`} transform={`translate(${n.x} ${n.y})`} role="button" tabIndex={0}
      aria-label={`${pathTitle}, paso ${n.index + 1}: ${n.title} (${n.state})`}
      onClick={() => onOpen(goalId, n.stepId)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(goalId, n.stepId); } }}>
      <title>{`${n.index + 1}. ${n.title}`}</title>
      <polygon points={hex(n.r + 6)} className="bt-hit" />
      <polygon points={hex(n.r)} className="bt-hex" />
      {n.final ? <path d={star} className="bt-star" transform={n.r > 20 ? 'scale(1)' : 'scale(.8)'} />
        : n.state === 'hecho' ? <path d="M-6 0.5 L-1.8 4.8 L6.5 -4.6" className="bt-check" />
        : n.state === 'bloqueado' ? <text className="bt-num" y="4.5" textAnchor="middle">{n.index + 1}</text>
        : <text className="bt-num" y="5" textAnchor="middle">{n.index + 1}</text>}
    </g>
  );

  const empty = layout.zones.every((z) => !z.paths.length);

  return (
    <div className="bt">
      <div className="bt-tools">
        <button type="button" className="ghost small" aria-label="Alejar" onClick={() => setZoom((z) => clamp(z - 0.15))}>−</button>
        <span className="muted small bt-zoom">{Math.round(zoom * 100)} %</span>
        <button type="button" className="ghost small" aria-label="Acercar" onClick={() => setZoom((z) => clamp(z + 0.15))}>+</button>
        <button type="button" className="ghost small" onClick={() => setZoom(fit())}>Ajustar</button>
      </div>
      <div className="bt-scroll" ref={box}>
        <svg className="bt-svg" width={layout.width * zoom} height={layout.height * zoom} viewBox={`0 0 ${layout.width} ${layout.height}`} role="group" aria-label="Árbol de caminos">
          {/* raíz y ramas a cada ámbito */}
          {layout.zones.map((z) => <path key={`r-${z.key}`} d={curve(layout.rootX, ROOT_Y + 14, z.hubX, HUB_Y - 8)} className="bt-edge bt-root-edge" />)}
          <g transform={`translate(${layout.rootX} ${ROOT_Y})`}><polygon points={hex(15)} className="bt-hex bt-root" /><circle r="3.5" className="bt-root-dot" /></g>
          {layout.zones.map((z) => {
            const style = { '--h': z.hue ?? 0, '--s': z.hue === null ? '0%' : '60%' } as React.CSSProperties;
            return (
              <g key={z.key} className={`bt-zone${z.paths.length ? '' : ' quiet'}`} style={style}>
                <rect x={z.x} y={ZONE_TOP} width={z.w} height={layout.height - ZONE_TOP - 6} rx="18" className="bt-zone-bg" />
                {/* ámbito: punto y nombre (abre sus notas) */}
                <circle cx={z.hubX} cy={HUB_Y} r="6" className="bt-hub" />
                <g role={z.area ? 'button' : undefined} tabIndex={z.area ? 0 : undefined} className={z.area ? 'bt-hub-name' : undefined}
                  onClick={() => z.area && onOpenArea(z.area.id)} onKeyDown={(e) => { if (z.area && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpenArea(z.area.id); } }}>
                  {z.area && <title>Ver sus notas</title>}
                  {wrap(z.area?.name ?? 'Sin ámbito', Math.max(14, Math.floor(z.w / 8)), 2).map((l, i) => <text key={i} x={z.hubX} y={HUB_Y + 26 + i * 15} textAnchor="middle" className="bt-area">{l}</text>)}
                </g>
                <g role="button" tabIndex={0} className="bt-add" onClick={() => onAddPath(z.area?.id ?? null)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAddPath(z.area?.id ?? null); } }}>
                  <title>{`Nuevo camino${z.area ? ` en ${z.area.name}` : ''}`}</title>
                  <text x={z.hubX} y={HUB_Y + 62} textAnchor="middle">+ camino</text>
                </g>
                {z.paths.map((p) => {
                  const on = active.has(p.goal.id);
                  return (
                    <g key={p.goal.id} className={`bt-path${on ? ' on' : ''}${p.current ? '' : ' complete'}`}>
                      <path d={curve(z.hubX, HUB_Y + 6, p.x, TITLE_Y - 20)} className="bt-edge" />
                      <g role="button" tabIndex={0} className="bt-title" onClick={() => onOpen(p.goal.id, p.current?.stepId ?? null)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(p.goal.id, p.current?.stepId ?? null); } }}>
                        <title>{p.goal.title}</title>
                        {wrap(p.goal.title, 17, 2).map((l, i) => <text key={i} x={p.x} y={TITLE_Y + i * 15} textAnchor="middle">{l}</text>)}
                      </g>
                      {p.nodes.slice(0, -1).map((n, i) => <line key={i} x1={n.x} x2={n.x} y1={n.y + n.r} y2={p.nodes[i + 1].y - p.nodes[i + 1].r} className={`bt-edge ${p.nodes[i + 1].state === 'bloqueado' ? 'todo' : 'walked'}`} />)}
                      {p.nodes[0] && <line x1={p.x} x2={p.x} y1={TITLE_Y + 24} y2={p.nodes[0].y - p.nodes[0].r} className="bt-edge" />}
                      {p.nodes.map((n) => node(n, p.goal.id, p.goal.title))}
                      {p.current && (
                        <g className="bt-now" transform={`translate(${p.current.x} ${p.current.y + p.current.r + 16})`}>
                          {wrap(p.current.title, 19, 2).map((l, i) => <text key={i} y={i * 13} textAnchor="middle">{l}</text>)}
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
        {empty && <p className="muted bt-empty">Aún no tienes caminos. Pulsa «+ camino» en un ámbito para crear el primero.</p>}
      </div>
    </div>
  );
}
