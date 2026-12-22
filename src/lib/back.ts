import { useEffect, useRef } from 'react';

/**
 * «Atrás» (el botón o el gesto del iPhone) cierra la ventana abierta en vez de sacarte de la app.
 * Cada ventana añade una entrada al historial con la misma dirección; al volver, se cierra la de arriba.
 * Si la cierras con su botón, la entrada se retira sola.
 */
type Layer = { id: number; url: string; close: () => void };
const layers: Layer[] = [];
let next = 0;
let ignore = 0;

/** La entrada actual del historial es de una ventana (no de una sección). */
export const onLayer = (): boolean => typeof history.state?.layer === 'number';

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignore > 0) ignore -= 1;
    else {
      // Ir a otra dirección (un enlace «#…») también avisa aquí: eso no es «atrás».
      const top = layers.at(-1);
      if (top && top.url !== location.href) return;
      layers.pop()?.close();
    }
    // Entrada de una ventana que ya no existe (se cerraron dos a la vez): se salta.
    if (onLayer() && !layers.some((l) => l.id === history.state.layer)) { ignore += 1; history.back(); }
  });
}

export function useBackClose(open: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const layer: Layer = { id: ++next, url: location.href, close: () => latest.current() };
    layers.push(layer);
    try {
      // Si la entrada actual es de una ventana que ya no existe, se aprovecha.
      const stale = onLayer() && !layers.some((l) => l.id === history.state.layer);
      history[stale ? 'replaceState' : 'pushState']({ layer: layer.id }, '');
    } catch { /* sin historial */ }
    return () => {
      const i = layers.indexOf(layer);
      if (i < 0) return; // ya la cerró «atrás»
      layers.splice(i, 1);
      // Se espera un momento: si se abre otra ventana en su lugar, reutiliza la entrada.
      setTimeout(() => {
        if (history.state?.layer !== layer.id) return;
        ignore += 1;
        history.back();
      }, 0);
    };
  }, [open]);
}
