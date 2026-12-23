# Project Zero (antes SSS · Straight Seven)

Segundo cerebro personal: **diario**, **notas**, **ideas** y **skill tree**. Es la parte interna del sistema; lo externo (qué hacer ahora, organización, deep work) sigue en Excelsior.

Lema: **de metas a acciones prácticas del día**. Una meta a un año se descompone en progresiones con fecha y en acciones que puedes hacer hoy; tú eliges qué haces cada día, se registra lo hecho y se revisa cada semana.

## Base primero, habilidades después
- **Base**: los hábitos se marcan en Excelsior y SSS los lee: solo lectura, de la tabla `saves` de la misma cuenta al entrar, o de una copia JSON de Excelsior sin cuenta. Asignas cada hábito a un ámbito o subámbito. Por ámbito: cumplimiento semanal (marcas / objetivo), últimas N semanas y racha.
- Cuando un ámbito cumple el criterio (por defecto 80 % durante 4 semanas seguidas, editable), SSS **propone** marcarlo estable; lo confirmas tú. Estable = toca mejorar habilidades con metas. Si la base cae, lo avisa.

## De metas a acciones
- **Metas**: meta (normalmente a un año) colgada de un ámbito, con métrica opcional (valor inicial → objetivo) → **progresiones** (hitos con fecha) → **acciones** (con frecuencia sugerida). Barra de avance con la marca de dónde deberías ir según el tiempo transcurrido, cumplimiento de acciones de 7 días y gráfica de la métrica.
- **Skill tree**: bajo cada ámbito, sus metas activas y todas sus acciones. «Hoy» o un día de la semana para elegir qué haces. SSS no elige por ti.
- **Semana**: lo elegido para cada día. «Proponer según frecuencia» rellena con la frecuencia sugerida de cada acción, solo si aceptas.
- **Hoy**: lo elegido para hoy (marcar hecho = tracking), lo que quedó sin hacer en días anteriores (pasar a hoy) y el diario del día.
- **Revisión**: cada semana, por meta: hechas/elegidas, avance frente al ritmo y avisos calculados (sin acciones, nada elegido esta semana, progresiones vencidas, sin medir). Qué funcionó, qué no y qué ajustas. Si la de la semana pasada falta, Hoy y el menú lo avisan.

## Qué hay en este prototipo (v0)
- **Hoy**: abre la entrada de diario del día. Solo se guarda cuando escribes algo.
- **Diario, Notas, Ideas**: lista con búsqueda (sin tildes ni mayúsculas) y filtro por carpeta, y editor tipo documento (títulos, listas, tareas, citas, enlaces). Guarda solo.
- **Ideas**: captura rápida con Enter.
- **Skill tree**: los 7 ámbitos por prioridad (Salud y biología › Mente y creencias › Inteligencia general › Propósito y emprendimiento › Relaciones sociales › Capacidad física › Hobbies y otras skills). Subámbitos que añades tú, con renombrar, ordenar y borrar. Cada nota se puede ligar a ámbitos; al pulsar un ámbito ves sus notas.
- **Importar / exportar**: importa un vault de Obsidian (carpeta → carpetas, frontmatter y #etiquetas → etiquetas, `YYYY-MM-DD.md` → diario, `[[enlaces]]` conservados como texto; no duplica al reimportar). Exporta todo a Markdown en .zip o una copia completa en JSON.
- **Cuenta**: entrar con el mismo email que Excelsior (email + código, mismo Supabase) o usarla sin cuenta, solo en este navegador (IndexedDB).
- Sin IA todavía: llegará como un ajuste, sin rehacer nada.

## Sistema Straight Seven
Un rango del 1 al 10 por ámbito, con el 7 como meta (tu 7, escrito en hechos).
- Tu mentor (Claude, con las instrucciones de `CLAUDE.md` en tu carpeta de notas) hace la entrevista y escribe `Sistema/straight-seven.json`: `rangos` por ámbito y `paths` con pasos que llevan `rango`.
- La app lo aplica sola al abrir o al volver a la ventana, una vez por versión. No borra ni cambia caminos que ya tienes. Sin carpeta: Ajustes → Importar caminos.
- El rango sube a N cuando están hechos los pasos de ese rango en todos los caminos del ámbito. Una medición nueva del mentor manda.
- Los 10 rangos: Hierro, Bronce, Plata, Oro, Platino, Esmeralda, **Diamante** (7, la meta), Maestro, Gran Maestro y Challenger. Dentro de cada uno, III, II y I según los pasos hechos (`src/lib/ranks.ts`). Insignias propias en SVG (`src/ui/RankBadge.tsx`).
- La app deja `Sistema/estado.json` (rangos, pasos, prácticas de 28 días y avisos) para que el mentor lo lea. Reglas en `src/lib/system.ts`.

## Puesta en marcha
```bash
npm install
npm run dev     # desarrollo
npm test        # tests de reglas
npm run build   # dist/ para Netlify
```

### Una vez, en Supabase (proyecto de Excelsior)
1. **SQL Editor** → pegar y ejecutar `supabase/schema.sql` (crea `sss_notes`, `sss_tree`, `sss_plan`, `sss_today` y las funciones de guardado seguro `sss_save_plan` y `sss_save_notes`; no toca tablas de Excelsior). Se puede volver a ejecutar sin riesgo cuando se añaden tablas. Sin el SQL del 2026-12-12 la app guarda como antes, sin protección contra pisarse entre dispositivos.
2. El acceso es igual que en Excelsior (email + código), así que no hace falta tocar Authentication.

### Vista previa: GitHub Pages
Cada push a `main` pasa tests, compila y publica en https://frankolascui.github.io/SSS/ (`.github/workflows/pages.yml`). Netlify está en pausa (`ignore = "exit 0"` en `netlify.toml`) para no gastar créditos.

## Estructura
- `src/types.ts` modelo de datos · `src/lib/` reglas puras con tests (notas, skill tree, Obsidian, Markdown)
- `src/store/` dónde viven los datos: `local.ts` (IndexedDB) y `cloud.ts` (Supabase), misma interfaz
- `src/ui/` pantallas · `src/App.tsx` navegación y guardado
