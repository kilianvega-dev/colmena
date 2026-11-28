# Pulido visual "Panal de noche": plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** dar a Colmena la identidad "Panal de noche" sin cambiar su comportamiento.

**Architecture:** shadcn/ui inicializado sobre el Vite + Tailwind 4 que ya existe, con alias `@/` apuntando a `web/`. Los colores van en variables CSS con acento miel. Los componentes actuales (`App`, `Panel`, `NewSessionDialog`) se reescriben por dentro conservando sus props y su lógica.

**Tech Stack:** React 19, Tailwind 4, shadcn/ui (Radix), lucide-react, Fluid Orb de Rare UI.

**Spec:** `docs/superpowers/specs/2026-11-28-pulido-visual-design.md`

## Restricciones globales

- Acento miel `#F5A524`, reservado para `esperando`, el contador y el botón principal.
- Los estados se distinguen por punto **y** texto, nunca solo por color. Contraste AA en todo el texto.
- Movimiento solo en `trabajando` (latido) y `esperando` (borde que respira), y se apaga con `prefers-reduced-motion`.
- Las dependencias de interfaz nuevas van en `devDependencies`.
- Sin cambios de comportamiento: siguen pasando las 74 pruebas, y funcionan los atajos, renombrar, arrastrar y los avisos.
- Crédito visible a Rare UI en el README, con enlace a https://rareui.com.

## Foco de revisión

1. **El orb con `prefers-reduced-motion`:** debe quedar quieto o mostrarse estático. Se verifica en el navegador en la Tarea 3.
2. **El diálogo de shadcn** debe conservar el foco en la ruta, Enter para crear, Escape para cerrar y el error dentro del diálogo. Se verifica en la Tarea 3.
3. **El contador "N te esperan"** solo aparece si N > 0, y al hacer clic enfoca el primer panel en `esperando`. Hay una prueba de `firstWaiting` en la Tarea 2.
4. **Los botones de ícono** deben tener nombre accesible (`aria-label`) y tooltip. Se revisa en el navegador en la Tarea 2.
5. **Las teclas del atajo** no deben llegar a xterm cuando el foco está en un botón de ícono. Se cubre al repetir la prueba de Alt+N y Alt+1 en la Tarea 3.

---

### Task 1: shadcn, colores y tema de la terminal

**Files:** `components.json`, `tsconfig.json` (`paths`), `vite.config.ts` (`resolve.alias`), `web/styles.css`, `web/lib/utils.ts`, `web/components/ui/*`, `web/Panel.tsx` (solo el tema de xterm), `package.json`

- [ ] `npx shadcn@latest init`, con el alias `@/*` → `web/*`. Mover a `devDependencies` lo que instale.
- [ ] `npx shadcn@latest add button dialog tooltip badge kbd` y `npm i -D lucide-react`.
- [ ] En `web/styles.css`, variables de shadcn en modo oscuro sobre `stone`, con `--primary` = miel `#F5A524` y su texto oscuro, más dos animaciones: `latido` (punto) y `respira` (borde), ambas desactivadas con `prefers-reduced-motion`.
- [ ] xterm: `fontFamily: '"Cascadia Mono", Consolas, monospace'`, fondo igual al del panel y cursor miel.
- [ ] Verificar: `npx tsc --noEmit`, `npx vitest run` (74 pruebas) y `npx vite build`.
- [ ] Commit `feat: base de shadcn y colores Panal de noche`.

### Task 2: cabecera de panel, barra superior y contador

**Files:** `web/Panel.tsx`, `web/App.tsx`, `web/notify.ts`, `tests/notify.test.ts`

**Produces:** `firstWaiting(sessions: SessionInfo[], ids: string[]): string | null` en `web/notify.ts`. Devuelve el primer id de `ids` cuya sesión está en `esperando`, o `null`.

- [ ] Prueba que falla: `firstWaiting` con orden `['a','b','c']`, donde `b` y `c` esperan, da `'b'`; si ninguna espera, da `null`.
- [ ] Implementar `firstWaiting`.
- [ ] `Panel`: `Kbd` con el número, ícono de tipo (`Sparkles` para Claude, `SquareTerminal` para terminal), nombre en negrita, píldora de estado con punto (latido en `trabajando`) y acciones como `Button` de ícono (`Play` Reanudar, `RotateCcw` Abrir de nuevo, `Square` Cerrar, `X` Quitar) con `Tooltip` y `aria-label`. Borde miel con `respira` en `esperando`.
- [ ] `App`: barra con un hexágono en SVG, la palabra "Colmena", el botón contador "N te esperan" (solo si N > 0; al hacer clic enfoca `firstWaiting`) y el botón miel "Nueva sesión" con tooltip "Alt+N".
- [ ] Verificar: `tsc`, `vitest` y `vite build`.
- [ ] Commit `feat: cabeceras, barra y contador de sesiones que esperan`.

### Task 3: diálogo, estado vacío, README y captura

**Files:** `web/NewSessionDialog.tsx`, `web/App.tsx`, `web/components/ui/fluid-orb.tsx` (de Rare UI), `README.md`, `docs/captura.jpg`

- [ ] `npx shadcn@latest add swamimalode07/rare-ui/fluid-orb`.
- [ ] `NewSessionDialog` con el `Dialog` de shadcn: mismas props y mismo comportamiento (foco en la ruta, Enter, Escape, error visible).
- [ ] Estado vacío: `FluidOrb` miel, "Abre tu primera sesión", el botón y la pista `Alt+N`.
- [ ] README: línea de crédito a Rare UI con enlace a https://rareui.com y la captura nueva.
- [ ] Verificar en el navegador: el diálogo (foco, Enter, Escape, error), Alt+N y Alt+1, el contador al hacer clic, el estado vacío y `prefers-reduced-motion`.
- [ ] Commit `feat: diálogo y estado vacío Panal de noche; captura nueva`.
