// Modelo de datos de SSS. Todo lo que se guarda (en local o en Supabase) tiene esta forma.

/** nota = conocimiento e ideas largas · diario = una entrada de journaling por día · idea = captura rápida */
export type NoteKind = 'nota' | 'diario' | 'idea';

export interface Note {
  id: string;
  kind: NoteKind;
  title: string;
  /** Contenido del editor en HTML (lo que produce TipTap). Se exporta a Markdown cuando hace falta. */
  html: string;
  tags: string[];
  /** Carpeta de origen (p. ej. la ruta del vault de Obsidian). Vacía = raíz. */
  folder: string;
  /** Ámbitos o subámbitos del skill tree con los que se relaciona. */
  areaIds: string[];
  /** Solo en el diario: el día de la entrada (YYYY-MM-DD). */
  day?: string;
  createdAt: number;
  updatedAt: number;
}

/** Un nodo del skill tree: un ámbito (parentId null) o un subámbito. */
export interface Area {
  id: string;
  name: string;
  parentId: string | null;
  /** Posición entre hermanos: 0 = más importante. */
  order: number;
  description?: string;
}

// ---------- De metas a acciones del día ----------

export type GoalStatus = 'activa' | 'pausada' | 'cumplida' | 'descartada';

/** Cómo se mide una meta: de un valor inicial a un objetivo, subiendo o bajando. */
export interface Metric { unit: string; start: number; target: number }

/** Una meta (normalmente a un año), colgada de un ámbito del skill tree. */
export interface Goal {
  id: string;
  title: string;
  areaId: string | null;
  why: string;
  deadline: string; // YYYY-MM-DD
  metric?: Metric;
  status: GoalStatus;
  createdAt: number;
  /** Camino estilo Duolingo: sus progresiones se desbloquean una a una. */
  path?: boolean;
  /** Elegido a mano como principal: sale antes que los demás en Caminos. */
  pinned?: boolean;
}

/** Progresión: un hito intermedio con fecha (trimestre, mes) entre la meta y las acciones. */
export interface Step {
  id: string; goalId: string; title: string;
  /** YYYY-MM-DD, o '' en los pasos de un camino (van en orden, sin fecha). */
  due: string; done: boolean; order: number;
  /** Solo en caminos: qué es, cómo sabes que lo has superado y qué practicar. */
  detail?: string; check?: string; drill?: string; doneAt?: number;
  /** XP que da en Excelsior practicar este paso. Sin valor = 15. La IA puede proponer otro al crear el camino. */
  xp?: number;
  /** Rango del ámbito (1–10) al que llegas al superarlo. Lo pone el sistema Straight Seven. */
  rank?: number;
  /** Notas que escribiste sobre este paso (ids). Salen en la lección del paso y en el grafo. */
  notes?: string[];
}

/**
 * Práctica de un paso en un día concreto. Es la fila de la tabla compartida sss_today:
 * SSS la crea («Practicar hoy») y Excelsior la muestra en su Hoy y la marca hecha. Una sola fuente, sin copias.
 */
export interface Practice {
  id: string;
  day: string; // YYYY-MM-DD
  goalId: string;
  stepId: string;
  pathTitle: string;
  title: string;
  drill: string;
  xp: number;
  doneAt: number | null;
}

/** Acción concreta del catálogo. `repeat`/`weekdays`/`date` son solo una sugerencia de cuándo hacerla:
 *  lo que se hace un día lo decide el usuario al planificar (ver Pick). 0 = lunes … 6 = domingo. */
export interface Action {
  id: string;
  goalId: string;
  stepId: string | null;
  title: string;
  repeat: 'una' | 'semanal';
  date?: string; // si es puntual
  weekdays?: number[]; // si es recurrente
  active: boolean;
  createdAt: number;
}

/** Decisión del usuario: hacer esta acción ese día. */
export interface Pick { actionId: string; day: string }

/** Tracking de acciones: la acción se hizo ese día. */
export interface ActionLog { actionId: string; day: string; at: number }

/** Tracking de la métrica de una meta. */
export interface Measure { id: string; goalId: string; day: string; value: number; note: string }

/** Revisión semanal: una por semana (lunes), con un balance por meta. */
export interface Review {
  week: string; // lunes YYYY-MM-DD
  worked: string;
  failed: string;
  /** Revisiones antiguas: «ajuste». Las nuevas usan `change`. */
  adjust: string;
  /** El cambio que pruebas la semana siguiente. */
  change?: string;
  /** Lo más importante de la semana que empieza. */
  focus?: string;
  /** ¿Sirvió el cambio de la semana anterior? */
  prevVerdict?: 'si' | 'medias' | 'no';
  perGoal: Record<string, string>; // goalId → nota de la revisión
  at: number;
}

// ---------- Base: hábitos de Excelsior por ámbito ----------

/** Lo que SSS lee de Excelsior (solo lectura): sus hábitos y cuándo se marcaron. */
export interface ExcelsiorHabit { id: string; name: string; frequency: 'daily' | 'weekly'; perWeek?: number; perDay?: number; createdAt: number }
export interface ExcelsiorSnapshot { habits: ExcelsiorHabit[]; completions: { habitId: string; day: string }[]; readAt: number; source: 'nube' | 'archivo' }

/** Fase de un ámbito: primero se estabiliza con hábitos (base); cuando tú lo confirmas, pasa a estable y toca mejorar. */
export type Phase = 'base' | 'estable';
export interface Stability { rate: number; weeks: number }

export interface Plan {
  goals: Goal[];
  steps: Step[];
  actions: Action[];
  picks: Pick[];
  logs: ActionLog[];
  measures: Measure[];
  reviews: Review[];
  /** Tu propósito, el que encabeza Hoy. */
  purpose?: string;
  excelsior?: ExcelsiorSnapshot;
  /** hábito de Excelsior → ámbito o subámbito de SSS (lo asignas tú). */
  habitAreas: Record<string, string>;
  /** Fase confirmada por ti, por ámbito. Sin entrada = base. */
  phases: Record<string, { phase: Phase; since: string }>;
  /** Criterio para proponer «estable»: cumplimiento mínimo durante N semanas seguidas. */
  stability: Stability;
  /**
   * 1 = las metas antiguas ya se convirtieron en caminos (2026-12-12). Desde entonces toda meta es un camino.
   * `actions`, `picks`, `logs` y `measures` quedan guardados sin usarse, para poder volver atrás.
   */
  /** Versión de los ámbitos por defecto ya aplicada (ver AREAS_VERSION). */
  areasV?: number;
  pathsMigrated?: number;
  /** Informes semanales ya generados (Markdown), los últimos 12. Copia en la nube del archivo que descargas. */
  reports?: WeeklyReport[];
  /** Rangos por ámbito (id del ámbito de primer nivel). */
  ranks?: Record<string, RankInfo>;
  /** Huella del último straight-seven.json aplicado: cada versión se aplica una sola vez. */
  systemSeen?: string;
  /** Caminos que ya entraron por ese archivo (por nombre en minúsculas): si los borras o renombras, no vuelven. */
  systemPaths?: Record<string, SystemPath>;
  /** Lo que estaba mal en el último archivo aplicado; se lo enseña al mentor en estado.json. */
  systemWarnings?: string[];
  /** Carpetas de notas creadas a mano (así existen aunque estén vacías). Con carpeta de PC no se usa: mandan las del disco. */
  folders?: string[];
  /** Notas favoritas (ids), arriba del árbol de carpetas y en este orden. */
  favs?: string[];
  /** Tu rutina de gym (tabla editable). Vive en el plan, así viaja con la nube. */
  routine?: RoutineRow[];
}

/** Rango de un ámbito, medido por el mentor en la entrevista o en una revisión (ver lib/system.ts). */
export interface RankInfo {
  rank: number;
  /** El primero que tuviste: tu punto de partida. */
  start: number;
  /** Cuándo se aplicó en la app (ms) y el día de la medición que escribió el mentor. */
  at: number; date: string;
  /** Qué es un 7 para ti en este ámbito, en hechos. */
  seven: string;
  why: string; missing: string;
}

/** Lo último que dijo el archivo del mentor de un camino: solo se aplica lo que cambie desde entonces. */
export interface SystemPath { goalId: string; active: boolean; steps: string[] }

/** Una fila de la rutina: todo es texto libre, como en una hoja de cálculo. */
export interface RoutineRow {
  id: string;
  /** «Martes», «Miércoles AM», «Jueves (antes de desayunar)»… La primera palabra decide el día. */
  day: string;
  exercise: string;
  sets: string;
  reps: string;
  rir: string;
  load: string;
  note: string;
  kind: string;
}

export interface WeeklyReport { week: string; md: string; at: number }

export interface Data {
  notes: Note[];
  areas: Area[];
  plan: Plan;
}
