# Etapa 2 — Barra lateral por proyecto: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ver las carpetas a la izquierda con sus sesiones debajo, y pasar de "todas" a un proyecto o a una sola terminal con un clic.

**Architecture:** cada sesión guarda su carpeta de origen (`project`), distinta de `cwd` cuando está aislada. La agrupación y el filtro son funciones puras en `web/projects.ts`. La cuadrícula y el lienzo se conservan y reciben solo las sesiones visibles.

**Tech Stack:** el actual. Sin dependencias nuevas.

**Spec:** `docs/superpowers/specs/2026-12-19-app-escritorio-design.md` (Objetivos; Partes nuevas, 2; idea 5; "Decisiones del 2026-12-23")

**Depende de:** etapa 1 unida (`usage` en `useColmena`, `spent` y `formatTokens` en `web/usage-format.ts`).

## Global Constraints

- Imports con `.ts`, `import type`, sin `enum`, `namespace` ni parameter properties.
- Textos en español. Los atajos actuales (Alt+N, Alt+1…9, Alt+Shift+←/→) no cambian.
- Ningún atajo nuevo con Ctrl: chocaría con las terminales.
- Cambiar de vista nunca cierra ni reinicia una sesión.

## Review Focus

- Reordenar con un proyecto filtrado: los paneles ocultos conservan su lugar (Tarea 2; hoy el servidor manda al final los ids que faltan).
- Sesiones aisladas creadas antes de esta versión, sin `project`: aparecen bajo su repo, no como carpeta aparte (Tarea 1).
- La misma carpeta escrita `C:\Repo`, `c:\repo\` o `C:/Repo`: un solo proyecto (Tarea 1).
- "1 te espera" cuando esa sesión está oculta por el filtro: el clic la muestra y la enfoca (Tarea 2).
- Se quita la última sesión del proyecto que se está viendo: la vista no queda en blanco sin salida (Tarea 2).

---

### Task 1: Carpeta de origen y agrupación

**Files:** Create `web/projects.ts`; Modify `server/protocol.ts`, `server/sessions.ts`, `server/server.ts`, `server/store.ts`; Test `tests/projects.test.ts`, `tests/server.test.ts`, `tests/store.test.ts`

**Interfaces — Produces:**

```ts
// SessionInfo gana: project?: string   (solo en sesiones aisladas; en las demás es cwd)
export interface Project { key: string; path: string; name: string; sessions: SessionInfo[] }
export function projectPath(s: SessionInfo): string; // project ?? worktree sin "-colmena\<rama>" ?? cwd
export function projectKey(path: string): string;    // "/" → "\", sin barra final, minúsculas
export function groupByProject(sessions: SessionInfo[], ids: string[], recents: string[]): Project[];
```

Orden: primero los proyectos con sesiones, según `ids`; después las carpetas recientes sin sesiones. Dos carpetas distintas con el mismo nombre muestran también la carpeta padre en `name` (`clientes\web`).

- [ ] **Step 1: Pruebas**
  - `projectPath`: con `project` lo usa; sin él y con `worktree: 'C:\\r\\app-colmena\\colmena-agy-1'` → `C:\r\app`; sin nada → `cwd`.
  - `groupByProject`: las tres escrituras de la misma carpeta dan un proyecto; una reciente que ya tiene sesiones no se repite; dos `web` se distinguen; las sesiones siguen el orden de `ids`.
  - server: crear con `isolate` → `session.project` es la carpeta pedida y `cwd` el worktree; sobrevive a guardar y restaurar.
  - store: un `project` que no es texto se descarta sin perder la sesión.
- [ ] **Step 2:** `npx vitest run` → fallan solo las nuevas.
- [ ] **Step 3: Implementar.** Pasar `project` por las mismas vías que `branch` y `worktree` (opciones de `create`, `persist`, `OPTIONAL_TEXT`).
- [ ] **Step 4:** `npx vitest run` y `npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat: cada sesión recuerda su proyecto`

### Task 2: Qué se ve

**Files:** Modify `web/projects.ts`, `web/shortcuts.ts`, `web/App.tsx`; Test `tests/projects.test.ts`, `tests/shortcuts.test.ts`

**Interfaces — Produces:**

```ts
export type Focus = { type: 'all' } | { type: 'project'; key: string } | { type: 'session'; id: string };
export function visibleIds(focus: Focus, ids: string[], sessions: SessionInfo[]): string[];
export function validFocus(focus: Focus, sessions: SessionInfo[], projects: Project[]): Focus;
// shortcuts.ts: mueve dentro de los visibles y devuelve la lista completa
export function movedVisible(all: string[], visible: string[], id: string, to: number): string[];
```

`validFocus`: una sesión que ya no existe pasa a `all`; un proyecto que ya no está en la lista, a `all`. Un proyecto sin sesiones sigue siendo válido y muestra su estado vacío.

- [ ] **Step 1: Pruebas**
  - `visibleIds` para los tres tipos.
  - `validFocus` para sesión quitada, proyecto desaparecido y proyecto vacío.
  - `movedVisible(['a','x','b','y','c'], ['a','b','c'], 'c', 0)` → `['c','x','a','y','b']`: los ocultos no se mueven.
- [ ] **Step 2:** `npx vitest run tests/projects.test.ts tests/shortcuts.test.ts` → FAIL; implementar; → PASS.
- [ ] **Step 3: `App.tsx`.** Guardar `focus` en `localStorage` como `colmena.foco` (con `try/catch`, como `colmena.vista`). Cuadrícula, lienzo, posiciones y Alt+1…9 usan los ids visibles. El título, el sonido y "N te esperan" siguen contando todas. `revealPanel(id)` con una sesión oculta pone `{ type: 'session', id }` y enfoca al montarse (reutilizar `refocus`).
- [ ] **Step 4:** `npx vitest run` → PASS. **Commit** `feat: filtrar por proyecto o por sesión`

### Task 3: La barra

**Files:** Create `web/Sidebar.tsx`; Modify `web/App.tsx`, `web/NewSessionDialog.tsx`, `README.md`, `README.en.md`

**Interfaces:**
- Consumes: `groupByProject`, `Focus`, `usage`, `spent`, `formatTokens`, `AGENT_UI`, `hasLiveStatus`.
- Produces: `Sidebar({ projects, focus, usage, onFocus, onNew })`; `NewSessionDialog` recibe `initialCwd?: string`.

- [ ] **Step 1: Diseño.** Leer `~/.claude/referencias/paneles.md` y usar `impeccable`. Mantener el lenguaje "Panal de noche": el miel solo para "te espera".
- [ ] **Step 2: Construir**, dentro de un `<nav aria-label="Proyectos">`:
  - "Todas las sesiones" arriba.
  - Cada proyecto: botón de plegar con `aria-expanded`, nombre (ruta completa en `title`), tokens de hoy sumados y un botón "Nueva sesión en <nombre>" que abre el diálogo con `initialCwd`.
  - Cada sesión: ícono y color del agente, nombre, punto de estado con su texto para lectores de pantalla, modelo y tokens. La activa lleva `aria-current="true"`.
  - El punto de estado usa el mapa `DOT` de `Panel.tsx`: moverlo a `web/agents-ui.ts` y usarlo en los dos sitios.
  - La suma lleva la leyenda "hoy, en los paneles abiertos": un panel quitado deja de contar.
- [ ] **Step 3: Ancho.** 260 px. Un botón en el encabezado la oculta y se recuerda en `colmena.barra`. Por debajo de 900 px empieza oculta y se abre encima del contenido; se cierra con Escape o al elegir.
- [ ] **Step 4: Vacíos.** Proyecto sin sesiones: "Aún no hay sesiones en <nombre>" y el botón de crear. Sin proyectos: la bienvenida actual, sin barra.
- [ ] **Step 5: Comprobar en el navegador** (servidor aislado): dos repos y una carpeta sin git; una sesión aislada bajo su repo; pasar entre las tres vistas sin perder texto en las terminales; recargar y conservar la vista; reordenar con filtro. Después, agente `revisor-web` a 375, 768 y 1280 px.
- [ ] **Step 6:** README en los dos idiomas. `npx tsc --noEmit`, `npx vitest run`, `npx vite build`, `npm run build:server` → sin errores. **Commit** `feat: barra lateral por proyecto`
