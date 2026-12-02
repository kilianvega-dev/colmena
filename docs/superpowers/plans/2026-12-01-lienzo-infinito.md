# Lienzo infinito: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** un modo "Lienzo" con paneles libres, desplazamiento y zoom, junto a la cuadrícula actual.

**Architecture:** `layout` opcional por sesión, guardado y difundido por el servidor. En la interfaz, React Flow 13 con un nodo por sesión que renderiza el `Panel` actual en `mode="canvas"`.

**Tech Stack:** `@xyflow/react` 13.0.3 (en devDependencies), React 19 y Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-lienzo-infinito-design.md`

## Restricciones globales

- Tamaño mínimo de panel 360×220; tamaño de una sesión nueva 640×400; separación de 40 px; filas de 3 columnas.
- Zoom entre 0,2 y 1. Cuenta como 100% entre 0,95 y 1,05, y al soltar se ajusta a 1.
- `onlyRenderVisibleElements` apagado. `layout` solo se manda al terminar de mover o de cambiar tamaño.
- La cuadrícula no cambia de comportamiento.

## Foco de revisión

1. Rueda sobre una terminal: hace scroll en la terminal, no zoom del lienzo. Ctrl + rueda sí hace zoom. Se prueba en el navegador.
2. Escribir y seleccionar texto en una terminal del lienzo no mueve el nodo. Se prueba en el navegador.
3. Un `layout` inválido en `state.json` o en un mensaje no rompe nada. Hay pruebas en `store.test` y `server.test`.
4. Alt+1…9 y el contador llegan a un panel fuera de pantalla y lo enfocan. Se prueba en el navegador.
5. Recargar conserva las posiciones (servidor) y la vista (`localStorage`). Se prueba en el navegador.

---

### Task 1: `layout` en el protocolo, el guardado y el servidor

**Files:** `server/protocol.ts`, `server/store.ts`, `server/sessions.ts`, `server/server.ts`, `tests/store.test.ts`, `tests/server.test.ts`

**Produces:**
- `type Layout = { x: number; y: number; w: number; h: number }` y `SessionInfo.layout?: Layout`.
- `ClientMessage` agrega `{ type: 'layout'; id: string; layout: Layout }`.
- `SessionManager.setLayout(id: string, layout: Layout): void`, que sube `w` y `h` al mínimo y emite `session`.

- [ ] Pruebas que fallan:
  - `store`: un `layout` con un campo no numérico se descarta y la sesión se conserva; un `layout` válido se mantiene.
  - `server`: `layout` válido se difunde y se guarda; `w: 100` queda en 360; `x: 'a'` da `error`.
- [ ] Implementar. El servidor persiste `layout` en `sessions` de `state.json`.
- [ ] `vitest`, `tsc`. Commit `feat: guardar la posición y el tamaño de cada panel`.

### Task 2: `nextFreeSpot`

**Files:** `web/canvas-layout.ts`, `tests/canvas-layout.test.ts`

**Produces:** `nextFreeSpot(layouts: Layout[], w = 640, h = 400): Layout`.

- [ ] Pruebas que fallan:
  - sin `layouts` da `{x:0, y:0, w:640, h:400}`;
  - con el hueco (0,0) ocupado da `{x:680, y:0, …}`;
  - con 3 ocupados en la fila da `{x:0, y:440, …}`;
  - un `layout` arbitrario que tapa el hueco (680,0) hace que se salte a (1360,0).
- [ ] Implementar. Commit `feat: hueco libre para paneles nuevos en el lienzo`.

### Task 3: el lienzo

**Files:** `package.json`, `web/Canvas.tsx` (nuevo), `web/Panel.tsx`, `web/App.tsx`, `web/useColmena.ts`, `web/styles.css`

- [ ] `npm i -D @xyflow/react@13.0.3` e importar `@xyflow/react/dist/style.css`.
- [ ] `Panel` recibe `mode`. En `canvas`: sin arrastre HTML5, la cabecera es la zona para arrastrar (`colmena-drag`), los botones, el campo de nombre y el `Kbd` llevan `nodrag`, y la terminal lleva `nodrag nowheel`, más un manejador de Ctrl + rueda que reenvía el zoom al lienzo.
- [ ] `Canvas`:
  - nodos desde las sesiones, con `NodeResizer` a 360×220 como mínimo y `dragHandle: '.colmena-drag'`;
  - al terminar de arrastrar o de cambiar tamaño, se manda `layout`;
  - las sesiones sin `layout` reciben `nextFreeSpot` y se manda el `layout`;
  - la vista se guarda en `localStorage` como `colmena.viewport`, con "Ver todo" la primera vez;
  - ajuste a 1 al soltar entre 0,95 y 1,05;
  - capa de clic cuando el zoom no está en 1 (centra al 100% y enfoca la terminal);
  - controles − / + / "Ver todo";
  - fondo de panal SVG que sigue a la vista.
- [ ] `App`: interruptor "Cuadrícula | Lienzo" guardado en `localStorage` como `colmena.vista` (cuadrícula por defecto); `revealPanel(id)` para Alt+1…9 y el contador.
- [ ] `useColmena`: "Abrir de nuevo" hereda el `layout` del panel viejo.
- [ ] `tsc`, `vitest`, `vite build`. Commit `feat: lienzo infinito con React Flow`.

### Task 4: verificación en el navegador, README y PR

- [ ] Verificar los 5 puntos del foco de revisión, que la cuadrícula siga igual y que la nitidez al 100% se mantenga.
- [ ] README: el lienzo en "Qué hace". Captura nueva si sale bien.
- [ ] Commit, push y PR.
