// Insignias de rango dibujadas en SVG: escudo tallado con gema. Cada rango añade una pieza (galones, alas, corona, rayos),
// así se distinguen por la silueta y no solo por el color.
import { useId } from 'react';
import { RANKS } from '../lib/ranks';

const poly = (n: number, r: number, cx = 60, cy = 58, turn = -Math.PI / 2) =>
  Array.from({ length: n }, (_, i) => { const a = turn + (i * 2 * Math.PI) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const; });
const pts = (ps: readonly (readonly [number, number])[]) => ps.map((p) => p.map((v) => Math.round(v * 10) / 10).join(',')).join(' ');

/** Gema tallada: cada cara lleva una luz distinta, como si la iluminaran desde arriba a la izquierda. */
function Gem({ sides, r, c }: { sides: number; r: number; c: readonly string[] }) {
  const out = poly(sides, r), inn = poly(sides, r * 0.52);
  return (
    <g>
      {out.map((p, i) => {
        const j = (i + 1) % sides, a = -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / sides;
        const light = (Math.cos(a + (3 * Math.PI) / 4) + 1) / 2;
        return <g key={i}><polygon points={pts([p, out[j], inn[j], inn[i]])} fill={c[1]} /><polygon points={pts([p, out[j], inn[j], inn[i]])} fill={light > 0.5 ? '#fff' : '#000'} opacity={Math.abs(light - 0.5) * 1.1} /></g>;
      })}
      <polygon points={pts(inn)} fill={c[0]} /><polygon points={pts([inn[0], ...inn.slice(Math.ceil(sides / 2))])} fill="#fff" opacity=".35" />
    </g>
  );
}

/** Plumas de un lado; el otro es su espejo. */
const WINGS: Record<number, number> = { 5: 2, 6: 3, 7: 4, 8: 4, 9: 5, 10: 5 };
const feather = (k: number, n: number) => {
  const y = 80 - k * 10, len = 13 + k * (n > 4 ? 5 : 5.5), tip = y - 13 - k * 4;
  return `M84 ${y} L${84 + len} ${tip} L${84 + len - 5} ${tip + 11} L84 ${y + 9} Z`;
};
const GEM_SIDES = [0, 4, 4, 5, 6, 6, 6, 8, 8, 8, 10];

export function RankBadge({ rank, size = 48, title, dim = false }: { rank: number | null; size?: number; title?: string; dim?: boolean }) {
  const id = useId().replace(/:/g, '');
  const info = rank ? RANKS[rank - 1] : null;
  const label = title ?? (info ? `${info.name}, rango ${rank}` : 'Sin rango');
  if (!info || !rank) return (
    <svg className="rk-badge" width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={label}>
      <path d="M60 14 L94 28 V62 Q94 88 60 106 Q26 88 26 62 V28 Z" fill="none" stroke="var(--line-2)" strokeWidth="4" strokeDasharray="8 7" />
      <text x="60" y="72" textAnchor="middle" fontSize="34" fontWeight="700" fill="var(--ink-3)">?</text>
    </svg>
  );
  const [hi, mid, lo, deep] = info.colors, wings = WINGS[rank] ?? 0;
  const spikes = rank >= 9 ? 5 : rank >= 7 ? 3 : rank >= 4 ? 1 : 0;
  const url = (k: string) => `url(#${id}${k})`;
  return (
    <svg className={`rk-badge${dim ? ' dim' : ''}`} width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stopColor={hi} /><stop offset=".5" stopColor={mid} /><stop offset="1" stopColor={lo} /></linearGradient>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={lo} /><stop offset="1" stopColor={deep} /></linearGradient>
        <linearGradient id={`${id}w`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor={lo} /><stop offset="1" stopColor={hi} /></linearGradient>
        <radialGradient id={`${id}g`}><stop offset="0" stopColor={mid} stopOpacity=".75" /><stop offset="1" stopColor={mid} stopOpacity="0" /></radialGradient>
      </defs>
      {rank >= 7 && <circle cx="60" cy="58" r="60" fill={url('g')} />}
      {rank === 10 && Array.from({ length: 12 }, (_, i) => <path key={i} d="M50 58 L60 0 L70 58 Z" fill={i % 2 ? hi : mid} opacity=".55" transform={`rotate(${i * 30} 60 58)`} />)}
      {wings > 0 && [1, -1].map((s) => (
        <g key={s} transform={s === 1 ? undefined : 'matrix(-1 0 0 1 120 0)'}>
          {Array.from({ length: wings }, (_, k) => <path key={k} d={feather(k, wings)} fill={url('w')} stroke={deep} strokeWidth="1.6" strokeLinejoin="round" />)}
        </g>
      ))}
      {spikes > 0 && Array.from({ length: spikes }, (_, i) => { const x = 60 + (i - (spikes - 1) / 2) * 13, h = 17 - Math.abs(i - (spikes - 1) / 2) * 4; return <path key={i} d={`M${x - 6} 24 L${x} ${22 - h} L${x + 6} 24 Z`} fill={url('f')} stroke={deep} strokeWidth="1.6" strokeLinejoin="round" />; })}
      <path d="M60 18 L94 30 V64 Q94 92 60 111 Q26 92 26 64 V30 Z" fill={deep} />
      <path d="M60 14 L94 27 V60 Q94 88 60 106 Q26 88 26 60 V27 Z" fill={url('f')} />
      <path d="M60 24 L85 34 V60 Q85 81 60 95 Q35 81 35 60 V34 Z" fill={url('p')} />
      <path d="M60 24 L35 34 V60 Q35 81 60 95 Z" fill="#fff" opacity=".08" />
      <path d="M60 14 L26 27 V60 Q26 66 28 71 L35 66 V34 L60 24 Z" fill="#fff" opacity=".28" />
      {rank <= 4 && Array.from({ length: rank - 1 }, (_, i) => <path key={i} d={`M46 ${80 - i * 0 + i * 6} L60 ${86 + i * 6} L74 ${80 + i * 6}`} fill="none" stroke={hi} strokeWidth="3" opacity={0.95 - i * 0.12} strokeLinejoin="round" />)}
      <g transform={rank <= 4 ? 'translate(0 -5)' : 'translate(0 1)'}>
        <Gem sides={GEM_SIDES[rank]} r={[0, 13, 14, 15, 16, 19, 20, 22, 22, 22, 23][rank]} c={[hi, mid]} />
        {rank >= 8 && <path d="M60 47 L62.6 55.4 L71 58 L62.6 60.6 L60 69 L57.4 60.6 L49 58 L57.4 55.4 Z" fill="#fff" />}
      </g>
    </svg>
  );
}
