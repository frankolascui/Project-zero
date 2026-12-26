// Menú de acciones: junto al ratón o al botón en PC, hoja inferior en el móvil.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export interface MenuItem { label: string; icon?: string; danger?: boolean; hint?: string; run: () => void }
export interface MenuAt { x: number; y: number; title?: string; items: (MenuItem | null)[] }

/** Posición para abrir un menú debajo de un botón. */
export const under = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.bottom + 4 }; };

export function Menu({ at, onClose }: { at: MenuAt; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(at.x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(at.y, window.innerHeight - r.height - 8)) });
    const before = document.activeElement as HTMLElement | null;
    box.current!.querySelector('button')?.focus({ preventScroll: true });
    return () => { if (box.current?.contains(document.activeElement)) before?.focus({ preventScroll: true }); };
  }, [at]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault(); e.stopPropagation();
      const all = [...box.current!.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="menu-overlay" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onContextMenu={(e) => { e.preventDefault(); onClose(); }}>
      <div className="menu" role="menu" ref={box} style={pos} aria-label={at.title}>
        {at.title && <p className="menu-title">{at.title}</p>}
        {at.items.map((it, i) => it
          ? <button key={it.label} type="button" role="menuitem" className={it.danger ? 'danger' : undefined} onClick={() => { onClose(); it.run(); }}>
              {it.icon && <Icon name={it.icon} />}<span>{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
            </button>
          : <hr key={i} />)}
      </div>
    </div>
  );
}
