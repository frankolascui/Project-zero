// Insignias de rango en SVG: una forma plana por rango, con borde claro, canto oscuro y una estrella blanca.
// Desde Esmeralda se añade una pieza por rango (alas, brillo, destellos): se distinguen por la silueta y no solo por el color.
import { useId } from 'react';
import { RANKS } from '../lib/ranks';

type Pt = readonly [number, number];
const CX = 60, CY = 57;
const path = (ps: readonly Pt[]) => `M${ps.map((p) => p.map((v) => Math.round(v * 10) / 10).join(' ')).join(' L')} Z`;
/** Polígono regular; con `inner` alterna dos radios y sale una estrella. */
const poly = (n: number, r: number, turn = 0, inner = r) =>
  path(Array.from({ length: inner === r ? n : n * 2 }, (_, i) => {
    const k = inner === r ? n : n * 2, a = -Math.PI / 2 + turn + (i * 2 * Math.PI) / k, q = i % 2 && inner !== r ? inner : r;
    return [CX + Math.cos(a) * q, CY + Math.sin(a) * q] as const;
  }));

// Solo el núcleo: el borde, el centro y el canto salen de engordar el mismo trazo, así el marco mide igual en todas.
const SHAPES: readonly string[] = [
  poly(4, 34, Math.PI / 4),
  'M34 33 H86 V56 A26 26 0 0 1 34 56 Z',
  poly(4, 33),
  poly(5, 31, Math.PI / 5),
  poly(6, 31),
  poly(6, 31),
  poly(7, 31),
  'M33 32 L60 41 L87 32 L83 68 L60 87 L37 68 Z',
  'M33 34 L47 40 L60 29 L73 40 L87 34 L83 68 L60 87 L37 68 Z',
  poly(10, 34, 0, 27),
];
const NONE = poly(7, 31);
const STAR = 'M60 41 L65 52 L76 57 L65 62 L60 73 L55 62 L44 57 L55 52 Z';

/** Plumas del ala derecha, de abajo arriba; la izquierda es su espejo. */
const WINGS: Record<number, number> = { 6: 1, 7: 2, 8: 3, 9: 3, 10: 3 };
const FEATHERS = ['M78 76 L98 69 L106 60 L102 74 L84 86 Z', 'M80 62 L100 53 L111 41 L107 58 L84 72 Z', 'M80 48 L101 37 L115 20 L111 42 L84 58 Z'];

function Star() {
  return (
    <>
      <path d={STAR} fill="#000" stroke="#000" strokeWidth="13" opacity=".2" />
      <path d={STAR} fill="#fff" stroke="#fff" strokeWidth="3" />
      <path d="M60 57 L76 57 L65 62 L60 73 Z" fill="#000" opacity=".09" />
      <path d="M60 57 L44 57 L55 62 L60 73 Z" fill="#000" opacity=".04" />
    </>
  );
}

export function RankBadge({ rank, size = 48, title, dim = false }: { rank: number | null; size?: number; title?: string; dim?: boolean }) {
  const id = useId().replace(/:/g, '');
  const info = rank ? RANKS[rank - 1] : null;
  const label = title ?? (info ? `${info.name}, rango ${rank}` : 'Sin rango');
  const svg = { width: size, height: size, viewBox: '0 0 120 120', role: 'img', 'aria-label': label, strokeLinejoin: 'round' } as const;
  if (!info || !rank) return (
    <svg className="rk-badge" {...svg}>
      <path d={NONE} fill="#6b7078" stroke="#6b7078" strokeWidth="24" />
      <path d={NONE} fill="#2b2d31" stroke="#2b2d31" strokeWidth="7" />
      <g opacity=".55"><Star /></g>
    </svg>
  );
  const [rimA, rimB, inA, inB, deep] = info.colors, shape = SHAPES[rank - 1], wings = WINGS[rank] ?? 0, top = rank === 10;
  const url = (k: string) => `url(#${id}${k})`;
  const grad = (k: string, stops: readonly string[], x2 = 60) => (
    <linearGradient id={`${id}${k}`} gradientUnits="userSpaceOnUse" x1={120 - x2} y1="14" x2={x2} y2="100">
      {stops.map((c, i) => <stop key={i} offset={i / (stops.length - 1)} stopColor={c} />)}
    </linearGradient>
  );
  return (
    <svg className={`rk-badge${dim ? ' dim' : ''}`} {...svg}>
      <defs>
        {top ? grad('r', [rimA, '#dfeaf8', rimB], 95) : grad('r', [rimA, rimB])}
        {top ? grad('c', [inA, '#5cc0f5', inB, '#b5e58c'], 90) : grad('c', [inA, inB])}
        <radialGradient id={`${id}g`}><stop offset=".5" stopColor={inB} stopOpacity=".38" /><stop offset="1" stopColor={inB} stopOpacity="0" /></radialGradient>
      </defs>
      {rank >= 7 && <circle cx={CX} cy={CY + 2} r="60" fill={url('g')} />}
      {top && [[60, 3, .34], [36, 9, .22], [84, 9, .22]].map(([x, y, k]) => <path key={x} d={STAR} fill="#fff" stroke="#fff" strokeWidth="4" transform={`translate(${x} ${y}) scale(${k}) translate(${-CX} ${-CY})`} />)}
      {wings > 0 && [1, -1].map((s) => (
        <g key={s} transform={s === 1 ? undefined : 'matrix(-1 0 0 1 120 0)'}>
          {FEATHERS.slice(0, wings).map((d) => <g key={d}><path d={d} fill={deep} stroke={deep} strokeWidth="7" transform="translate(0 2)" /><path d={d} fill={url('r')} stroke={url('r')} strokeWidth="3" /></g>)}
        </g>
      ))}
      <g transform={wings ? `translate(${CX} ${CY}) scale(.88) translate(${-CX} ${-CY})` : undefined}>
        <path d={shape} fill={deep} stroke={deep} strokeWidth="24" transform="translate(0 6)" />
        <path d={shape} fill={url('r')} stroke={url('r')} strokeWidth="24" />
        <path d={shape} fill={url('c')} stroke={url('c')} strokeWidth="7" />
        <Star />
      </g>
    </svg>
  );
}
