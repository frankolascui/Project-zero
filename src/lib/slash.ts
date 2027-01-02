// Menú «/» del editor, como en Notion: qué se está buscando y qué opciones encajan.
export type SlashId = 'titulo' | 'subtitulo' | 'lista' | 'numeros' | 'tareas' | 'cita' | 'codigo' | 'separador' | 'nota';
export interface SlashItem { id: SlashId; label: string; icon: string; /** otras palabras con las que también se encuentra */ also: string }

export const SLASH: SlashItem[] = [
  { id: 'titulo', label: 'Título', icon: 'titulo', also: 'h1 encabezado' },
  { id: 'subtitulo', label: 'Subtítulo', icon: 'subtitulo', also: 'h2 encabezado' },
  { id: 'lista', label: 'Lista', icon: 'vinetas', also: 'puntos viñetas' },
  { id: 'numeros', label: 'Lista numerada', icon: 'numeros', also: 'números 1' },
  { id: 'tareas', label: 'Tareas', icon: 'tarea', also: 'casillas pendientes todo' },
  { id: 'nota', label: 'Enlazar una nota', icon: 'enlace', also: 'link wiki' },
  { id: 'cita', label: 'Cita', icon: 'cita', also: 'quote' },
  { id: 'codigo', label: 'Código', icon: 'codigo', also: 'code' },
  { id: 'separador', label: 'Separador', icon: 'separador', also: 'línea raya' },
];

/** Lo escrito tras «/» si empieza una palabra: «y/o», fechas y direcciones no abren el menú. */
export function slashQuery(textBefore: string): string | null {
  const m = /(?:^|\s)\/([\p{L}\d]{0,20})$/u.exec(textBefore);
  return m ? m[1] : null;
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Opciones que empiezan (en cualquiera de sus palabras) por lo buscado. Sin tildes ni mayúsculas. */
export function slashItems(query: string, links = true): SlashItem[] {
  const q = plain(query);
  return SLASH.filter((i) => (links || i.id !== 'nota') && plain(`${i.label} ${i.also}`).split(' ').some((w) => w.startsWith(q)));
}
