// Nombres de archivo de las notas: válidos en Windows y Mac, y los mismos que usan los [[enlaces]] de Obsidian.
import type { Note } from '../types';

/** Nombres que Windows (y Chrome en cualquier sistema) no deja usar, con o sin extensión. */
const RESERVED = /^(con|prn|aux|nul|clock\$|conin\$|conout\$|com\d|lpt\d)(\.|$)/i;

/** Nombre de archivo seguro (sin extensión). Sin punto delante: un archivo oculto no se leería como nota. */
export function safeName(s: string): string {
  const t = s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[\\/:*?"<>|#^[\]]/g, '-').replace(/\s+/g, ' ').trim()
    .slice(0, 120).replace(/[\ud800-\udbff]$/, '').replace(/^[. ]+|[. ]+$/g, '').replace(/~(?=\d+$)/, '-');
  return RESERVED.test(t) ? `_${t}` : t;
}

/** Nombre con el que se enlaza una nota: el de su archivo (en el diario, la fecha). */
export const linkName = (n: Note) => safeName(n.kind === 'diario' && n.day ? n.day : n.title);
