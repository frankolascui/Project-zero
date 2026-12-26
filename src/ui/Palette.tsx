// Lista con buscador: ir a una nota o sección (Ctrl+K) y elegir la carpeta de destino.
import { useEffect, useRef, useState } from 'react';
import { useBackClose } from '../lib/back';
import { Icon } from './Icon';

export interface PaletteItem { id: string; label: string; hint?: string; icon?: string; /** se ve sin haber escrito nada */ first?: boolean }

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MAX = 60;

export function Palette({ title, placeholder, items, onPick, onClose, create }: {
  title: string; placeholder: string; items: PaletteItem[]; onPick: (id: string) => void; onClose: () => void;
  /** Crear lo que has escrito cuando no existe. */
  create?: { label: (q: string) => string; run: (q: string) => void };
}) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  useBackClose(true, onClose);
  const words = fold(q).split(/\s+/).filter(Boolean);
  const score = (it: PaletteItem) => (fold(it.label).startsWith(words[0]) ? 0 : words.every((w) => fold(it.label).includes(w)) ? 1 : 2);
  const found = words.length
    ? items.filter((it) => { const hay = fold(`${it.label} ${it.hint ?? ''}`); return words.every((w) => hay.includes(w)); }).sort((a, b) => score(a) - score(b))
    : items.some((it) => it.first) ? items.filter((it) => it.first) : items;
  const shown = found.slice(0, MAX);
  const canCreate = !!create && !!q.trim() && !items.some((it) => fold(it.label) === fold(q.trim()));
  const total = shown.length + (canCreate ? 1 : 0);
  const cur = Math.min(sel, Math.max(0, total - 1));
  const go = (i: number) => {
    if (i < shown.length) { onClose(); onPick(shown[i].id); } else if (canCreate) { onClose(); create!.run(q.trim()); }
  };
  useEffect(() => { listRef.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [cur, q]);
  return (
    <div className="palette-overlay" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <input autoFocus value={q} placeholder={placeholder} aria-label={title} onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((cur + 1) % Math.max(1, total)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((cur - 1 + total) % Math.max(1, total)); }
            else if (e.key === 'Enter' && total) { e.preventDefault(); go(cur); }
          }} />
        <ul ref={listRef} role="listbox">
          {shown.map((it, i) => (
            <li key={it.id} role="option" aria-selected={i === cur}>
              <button type="button" tabIndex={-1} className={i === cur ? 'on' : ''} onPointerMove={() => setSel(i)} onClick={() => go(i)}>
                <Icon name={it.icon ?? 'nota'} /><span>{it.label}</span>{it.hint && <em>{it.hint}</em>}
              </button>
            </li>
          ))}
          {canCreate && (
            <li role="option" aria-selected={cur === shown.length}>
              <button type="button" tabIndex={-1} className={cur === shown.length ? 'on' : ''} onPointerMove={() => setSel(shown.length)} onClick={() => go(shown.length)}>
                <Icon name="nueva" /><span>{create!.label(q.trim())}</span>
              </button>
            </li>
          )}
          {!total && <li className="palette-none">Nada con «{q}».</li>}
        </ul>
      </div>
    </div>
  );
}
