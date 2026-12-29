# Project Zero (antes SSS · Straight Seven)

Segundo cerebro personal: **diario**, **notas**, **ideas** y **skill tree**. Es la parte interna del sistema; lo externo (qué hacer ahora, organización, deep work) sigue en Excelsior.

Lema: **de metas a acciones prácticas del día**. Una meta a un año se descompone en progresiones con fecha y en acciones que puedes hacer hoy; tú eliges qué haces cada día, se registra lo hecho y se revisa cada semana.

## Apartados
- **Hoy**: práctica del día (hasta 3 pasos propuestos de tus caminos), captura rápida a Bandeja y el diario. A la derecha, rangos, semana y hábitos solo si hay datos. La revisión semanal se abre desde aquí.
- **Notas**: un solo árbol de carpetas para todo. El grafo se abre desde aquí.
- **Caminos**: un árbol de pasos por ámbito, con su rango y lo siguiente que toca.
- **Rutina**: tu rutina de gym en tabla.
- **Buscar** (Ctrl+K): ir a una nota o apartado, o crear una nota. Ctrl+I apunta una idea desde cualquier sitio. Ctrl+B pliega la barra.
- **Ajustes**: carpeta de notas en el PC, traer un vault de Obsidian, exportar y restaurar.

## Carpetas
- Reglas en `src/lib/folders.ts`. La carpeta de una nota es su ruta (`Proyectos/Excelsior`), igual que en el disco.
- **Bandeja** (ideas sin ordenar) y **Diario** son fijas: no se renombran, mueven ni borran.
- Se crean, renombran, arrastran, mueven y borran desde el árbol. Una idea que sale de Bandeja pasa a ser nota.
- Las carpetas vacías se guardan en `Plan.folders`; con carpeta en el PC, son las del disco.
- Lo borrado va a la **Papelera** (`.papelera/`), con «Deshacer» al momento. Con carpeta en el PC, se recupera desde el disco.
- Mover una nota dentro de una carpeta con nombre de ámbito le añade ese ámbito.
- Mover, renombrar o borrar no reescribe el texto de un archivo de Obsidian: sus tablas, propiedades y adjuntos quedan igual. Si editas uno con algo que la app no sabe escribir, el original se guarda antes en `.papelera`.
- Al editar, solo se reescriben los párrafos que cambias. Al renombrar, los `[[enlaces]]` de las otras notas la siguen.
- Si una nota cambia a la vez en la app y en Obsidian, se quedan las dos versiones: la de fuera y una «copia en conflicto» con la tuya.
- Si no se puede guardar, la app avisa y lo reintenta cada 10 s. Si no puede abrir la carpeta, lo dice y no muestra una app vacía.
- Al mover o borrar una carpeta del PC solo se tocan sus notas `.md`; otros archivos se quedan donde estaban.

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

### Publicación
Cada push a `main` pasa tests, compila y publica en https://frankolascui.github.io/project-zero/ (`.github/workflows/pages.yml`). Netlify está en pausa (`ignore` en `netlify.toml`) para no gastar créditos.

## Estructura
- `src/types.ts` modelo de datos · `src/lib/` reglas puras con tests (notas, skill tree, Obsidian, Markdown)
- `src/store/` dónde viven los datos: `local.ts` (IndexedDB) y `cloud.ts` (Supabase), misma interfaz
- `src/ui/` pantallas · `src/App.tsx` navegación y guardado
- `src/styles/` `base.css` (colores, controles, barra, menús), `notas.css`, `hoy.css` y `caminos.css` (también Rutina, Revisión y rangos)
