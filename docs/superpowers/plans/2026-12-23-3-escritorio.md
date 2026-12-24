# Etapa 3 — App de escritorio: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** abrir Colmena desde el menú Inicio en su propia ventana, con un instalador `.exe`, sin cambiar `npx claude-colmena`.

**Architecture:** el arranque sale de `server/index.ts` a una función `start()`. El proceso principal de Electron la llama y abre una ventana en `http://127.0.0.1:<puerto>`. La interfaz es la misma página, sin preload ni acceso a Node.

**Tech Stack:** el actual, más `electron` y `electron-builder` (ambos MIT) como `devDependencies`. Versiones vistas el 2026-12-23: 45.8.2 y 26.18.0.

**Spec:** `docs/superpowers/specs/2026-12-19-app-escritorio-design.md` (Partes nuevas, 1; Anti-objetivos; "Decisiones del 2026-12-23")

**Depende de:** nada de las etapas 1 y 2; va al final para empaquetar la app ya organizada.

## Global Constraints

- `npx claude-colmena` sigue igual. `dependencies` no crece y el paquete npm no incluye nada de escritorio (`files` sigue en `lib` y `dist`).
- El servidor escucha solo en 127.0.0.1, con las mismas validaciones de Host, Origin y token.
- Ventana con `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, sin preload.
- Solo Windows x64. Sin firma de código ni actualizaciones automáticas (no objetivos).
- Publicar el `.exe` en un release requiere el sí de Kilian.

## Review Focus

- Colmena ya está abierta por `npx` en el mismo puerto: la app lo dice y se cierra, sin escribir el mismo `state.json` (Tareas 1 y 2).
- Cerrar la ventana con agentes trabajando: pregunta antes (Tarea 2).
- Ctrl+R, Ctrl+W, Ctrl+C y Ctrl+V dentro de una terminal: llegan a la terminal, no recargan ni cierran la ventana (Tarea 2).
- El equipo no tiene `node` en el PATH: los hooks y la memoria lo necesitan; la app avisa en vez de quedarse siempre en "iniciando" (Tarea 2).
- Un enlace en la terminal o en la interfaz: abre el navegador, no reemplaza la app (Tarea 2).

---

### Task 1: Arranque reutilizable y prueba de Electron

**Files:** Create `server/start.ts`; Modify `server/index.ts`, `package.json`; Test `tests/start.test.ts`

**Interfaces — Produces:**

```ts
export interface Colmena { port: number; live(): number; close(): Promise<void> } // live = sesiones con proceso vivo
export function start(opts: { port: number; dataDir: string }): Promise<Colmena>; // EADDRINUSE se lanza tal cual
export function resolveOnPath(name: string): string | null;
```

- [ ] **Step 1: Comprobar lo que falta verificar.** `npm i -D electron@45.8.2 electron-builder@26.18.0`. Con un `main.mjs` de prueba en el scratchpad, abrir desde Electron un `pty.spawn('powershell.exe', ['-NoProfile', '-Command', 'echo pty-ok'])`. Esperado: imprime `pty-ok`, código 0, y `process.versions.node` es 24 o mayor. `node-pty` 1.1.0 trae binario N-API para win32-x64, así que no debería hacer falta recompilar. **Si falla, parar y contárselo a Kilian.** El 2026-12-23 el hook guardia de los plugins de TikTok e Instagram bloqueó este comando por error; si vuelve a pasar, lo corre Kilian en su terminal.
- [ ] **Step 2: Pruebas** en `tests/start.test.ts`, con `dataDir` en `mkdtemp`: `start` responde 200 en `/` si existe `dist` o 404 si no; `live()` es 0; un segundo `start` en el mismo puerto rechaza con `code === 'EADDRINUSE'` **y no toca** `state.json`; después de `close()` el puerto queda libre.
- [ ] **Step 3:** `npx vitest run tests/start.test.ts` → FAIL; mover el cuerpo de `index.ts` a `start.ts`; en `index.ts` quedan la validación de `COLMENA_PORT`, los mensajes, las señales y `process.exit`. → PASS.
- [ ] **Step 4:** `npm run build:server` y `node lib/index.js` con puerto y `APPDATA` de prueba → "Colmena en http://127.0.0.1:…", y Ctrl+C sale limpio.
- [ ] **Step 5: Commit** `refactor: arranque reutilizable`

### Task 2: La ventana

**Files:** Create `desktop/main.mjs`, `desktop/policy.mjs`, `desktop/icon.png` (512×512, el hexágono del encabezado de `web/App.tsx` sobre `#100e0d`); Modify `package.json`; Test `tests/desktop.test.ts`

**Interfaces — Produces:**

```js
// policy.mjs, sin importar electron para poder probarlo
export const isOwn = (url, port) => boolean;       // mismo origen http://127.0.0.1:<port>
export const isExternal = (url) => boolean;        // solo http: y https:
export const allowPermission = (name) => boolean;  // notifications, clipboard-read, clipboard-sanitized-write
```

Script: `"desktop": "npm run build && npm run build:server && electron desktop/main.mjs"`.

- [ ] **Step 1: Pruebas** de `policy.mjs`: `http://127.0.0.1:4777/x` es propia; `http://127.0.0.1:4778` y `http://127.0.0.1.evil.com:4777` no; `file:`, `javascript:` y `ms-settings:` no son externas; `media` y `geolocation` se niegan.
- [ ] **Step 2:** `npx vitest run tests/desktop.test.ts` → FAIL; implementar `policy.mjs`; → PASS.
- [ ] **Step 3: `main.mjs`**, importando `../lib/start.js`:
  - `requestSingleInstanceLock`: abrirla otra vez trae la ventana al frente.
  - `app.setAppUserModelId('dev.kilianvega.colmena')`, para que las notificaciones digan Colmena.
  - Puerto `COLMENA_PORT` o 4777, y los mismos datos que `npx` (`%APPDATA%\colmena`). Los datos propios de Electron van a `%APPDATA%\colmena\electron` (`app.setPath('userData', …)` antes de `ready`).
  - `EADDRINUSE`: diálogo "Colmena ya está abierta en otra ventana o en el navegador. Ciérrala y vuelve a intentarlo." y salir.
  - Sin `node` en el PATH: aviso "Colmena necesita Node.js para mostrar el estado en vivo y la memoria compartida. Puedes seguir sin eso." y continuar.
  - `Menu.setApplicationMenu(null)`: el menú de Electron se queda con Ctrl+R y Ctrl+W.
  - `setWindowOpenHandler` siempre niega y abre las externas con `shell.openExternal`; `will-navigate` niega todo lo que no sea propio; los permisos siguen `allowPermission` y solo para el origen propio.
  - Al cerrar con `live() > 0`: "Hay N sesiones abiertas. Si sales, se detienen; podrás reanudarlas después.", con **Cancelar** por defecto y **Salir**. Después, `close()` y `app.quit()`.
  - Fondo `#100e0d` y `show` en `ready-to-show`; recordar tamaño y posición en `userData/ventana.json`, ignorando los que ya no caben en ninguna pantalla.
- [ ] **Step 4: Comprobar a mano** con `npm run desktop` (`APPDATA` de prueba): los cinco casos de Review Focus, una sesión de Claude y una de agy con estado en vivo, copiar y pegar en la terminal, y una notificación.
- [ ] **Step 5: Commit** `feat: Colmena en su propia ventana`

### Task 3: Instalador

**Files:** Create `electron-builder.yml`; Modify `package.json`, `.gitignore` (`release/`), `README.md`, `README.en.md`

- [ ] **Step 1: Configuración:** `appId: dev.kilianvega.colmena`, `productName: Colmena`, `directories.output: release`, `files: [lib, dist, desktop, package.json]`, `extraMetadata.main: desktop/main.mjs`, `asar: false`, `npmRebuild: false`, `win.target: nsis` x64, `win.icon: desktop/icon.png`, `nsis: { oneClick: true, perMachine: false }`, `publish: null`. `asar: false` va con un comentario: `node` corre `hook-relay.cjs` y `memory-mcp.cjs` desde fuera, y no puede leer dentro de un `.asar`.
- [ ] **Step 2:** script `"dist:win": "npm run build && npm run build:server && electron-builder --win"`. Ejecutarlo → `release/Colmena Setup <versión>.exe`. Anotar el peso.
- [ ] **Step 3:** `npm pack --dry-run` → la lista de archivos es la misma de antes (solo `lib`, `dist`, README, LICENSE, `package.json`).
- [ ] **Step 4: Instalar y probar.** Lo instala Kilian: Windows mostrará "Windows protegió su PC" porque no está firmado. Abrir desde Inicio, crear una sesión de Claude y ver el estado en vivo, reiniciar la app y reanudar, desinstalar y confirmar que `%APPDATA%\colmena\state.json` sigue ahí.
- [ ] **Step 5:** README en los dos idiomas: instalar con el `.exe` o con `npx`, por qué sale el aviso de Windows, y que hace falta Node para el estado en vivo.
- [ ] **Step 6: Commit** `feat: instalador de Windows`. Subir el `.exe` a un release, solo con el sí de Kilian.
