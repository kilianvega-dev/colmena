# Colmena v0.6 multiagente: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Actualización 2026-12-16:** Gemini queda fuera de la v0.6 (ver "Decisión tras la verificación" en el spec). En este plan se ignora todo lo de Gemini: su lanzamiento, sus eventos en `state.ts`, su detección y sus pruebas. `SessionKind` queda en `'claude' | 'opencode' | 'custom' | 'terminal'` y `detectAgents` recibe `{ claudeBin, opencodeBin }`. OpenCode: `opencode-cli.exe -s <id>` en la carpeta de la sesión, sin modelo. La Tarea 1 ya está hecha.

**Goal:** elegir agente (Claude Code, OpenCode, otro comando) y modelo por sesión, y aislar cada sesión en su propio git worktree para que varios agentes trabajen a la vez en el mismo repo.

**Architecture:**
- Un registro de agentes en el servidor (`server/agents.ts`) arma el comando de cada uno.
- Un módulo de worktrees (`server/worktree.ts`) habla con `git` sin shell.
- `SessionManager` usa los dos módulos.
- El protocolo y el guardado suman los campos nuevos.
- La interfaz los muestra.

**Tech Stack:** igual que hoy. Node 24 (TS directo), node-pty, ws, React 19, Vitest. Sin dependencias nuevas.

**Spec:** `docs/superpowers/specs/2026-12-16-multiagente-design.md`

## Restricciones globales

- Nunca escribir en `~\.claude\settings.json` ni en `~\.gemini\settings.json`.
- El nombre de rama llega desde la interfaz: validarlo con `git check-ref-format --branch` antes de usarlo, y llamar a `git` siempre con `execFile` (sin shell).
- Un worktree con cambios sin commit nunca se borra. La rama nunca se borra.
- Los worktrees van en `<padre>\<repo>-colmena\<rama con "/" cambiado por "-">`, fuera del repo.
- Rama por defecto: `colmena/<agente>-<n>`, saliendo de `HEAD`.
- Miel solo para Colmena y "esperando". Agentes:
  - Claude: `Asterisk` en `#e07a5f`;
  - Gemini: `Sparkle` en `#7aa2f7`;
  - OpenCode: `Braces` en `#5ec4b6`;
  - otro y terminal: `SquareTerminal` en gris.
- Las sesiones guardadas de tipo `claude` y `terminal` siguen funcionando igual. Las 100 pruebas actuales (más o menos) siguen en verde.
- Versión al publicar: 0.6.0.

## Foco de revisión

1. **Nombre de rama malicioso o inválido** (`../x`, `a b`, `--force`): se rechaza con un error claro antes de llamar a `git worktree add`. Prueba en la Tarea 3.
2. **Quitar un panel aislado con cambios sin commit y "borrar worktree" pedido**: el worktree queda y el cliente recibe un error explicativo. Prueba en la Tarea 4.
3. **Carpeta que no es repo y se pide aislar**: error claro y no se crea nada. Prueba en la Tarea 4.
4. **Agente no instalado** (por ejemplo, se pide `gemini` sin tenerlo): error claro, sin sesión fantasma. Prueba en la Tarea 4.
5. **`state.json` viejo, sin los campos nuevos**: carga igual. Prueba en la Tarea 4.

---

### Task 1: verificar Gemini CLI y OpenCode con los programas reales

**Files:** `spike/agentes-check.ts` (nuevo, se conserva) y la sección "A verificar" del spec (se completa con los resultados).

- [ ] Con node-pty, lanzar `gemini` en una carpeta temporal con un `settings.json` de hooks propio, probando las vías **a** y **b** del spec, en ese orden. Registrar en un log los eventos que llegan, el JSON de entrada (nombre del evento, id de sesión) y si Gemini se queja de que el relay no imprime nada.
- [ ] Probar `gemini --help` para ver las opciones de modelo y de reanudar, y anotar la lista de modelos disponibles.
- [ ] Lanzar `opencode-cli.exe` en un pty: ¿abre su interfaz de terminal? Anotar su opción de modelo con `--help`.
- [ ] Escribir los resultados en el spec, en "A verificar", con fecha. **Si la vía a y la vía b fallan, Gemini queda sin estado en vivo** (`live: false`), sin preguntar.
- [ ] Commit `docs: resultados de la verificación de Gemini CLI y OpenCode`.

### Task 2: protocolo y registro de agentes

**Files:** `server/protocol.ts`, `server/agents.ts` (nuevo) y `tests/agents.test.ts` (nuevo).

**Produces:**
- `type SessionKind = 'claude' | 'gemini' | 'opencode' | 'custom' | 'terminal'`.
- `SessionInfo` suma `model?: string; command?: string; branch?: string; worktree?: string`.
- `ClientMessage` `create` suma `model?: string; command?: string; isolate?: { branch: string }`; `remove` suma `deleteWorktree?: boolean`.
- `interface AgentInfo { kind: SessionKind; label: string; available: boolean; live: boolean; models: string[] }`. `snapshot` suma `agents: AgentInfo[]`.
- En `server/agents.ts`:
  - `detectAgents(env: { claudeBin: string | null; geminiBin: string | null; opencodeBin: string | null }): AgentInfo[]`, función pura que recibe las rutas resueltas;
  - `buildLaunch(kind, ctx: { id; resuming; resumeId?; model?; command?; hooksPath; mcpPath; geminiSettings?; bins; shell }): { file: string; args: string[]; env?: Record<string,string> }`.
- `custom` se lanza con el shell, pasándole la línea de comando: `powershell.exe -NoLogo -Command <command>`. La línea la escribe el propio usuario en su propia máquina, así que esto no abre ningún riesgo nuevo.

- [ ] Pruebas que fallan:
  - `buildLaunch('claude', {model:'sonnet', …})` incluye `--model sonnet` y los `--settings` / `--mcp-config` actuales;
  - `buildLaunch('claude', {resuming:true, resumeId:'r'})` usa `--resume r`;
  - `buildLaunch('gemini', {model:'x'})` incluye `-m x` y los hooks según la vía que salió de la Tarea 1;
  - `buildLaunch('custom', {command:'copilot'})` lanza el shell con `copilot`;
  - `detectAgents` marca `available:false` los que tienen ruta `null` y siempre incluye `custom` y `terminal` disponibles.
- [ ] Implementar. Commit `feat: registro de agentes (Claude, Gemini, OpenCode, otro comando)`.

### Task 3: worktrees

**Files:** `server/worktree.ts` (nuevo) y `tests/worktree.test.ts` (nuevo, usa un repo git temporal con un commit).

**Produces (todas con `execFile('git', …)`):**
- `repoRoot(cwd: string): Promise<string | null>`: `git rev-parse --show-toplevel`, o `null` si la carpeta no es un repo.
- `nextBranch(repo: string, agent: string): Promise<string>`: `colmena/<agente>-<n>` con el primer `n` libre (lo comprueba con `git branch --list`).
- `assertBranchName(name: string): Promise<void>`: lanza `Nombre de rama no válido: <name>` si `git check-ref-format --branch` falla.
- `worktreePath(repo: string, branch: string): string`: `<dirname(repo)>\<basename(repo)>-colmena\<branch con / → ->`.
- `addWorktree(repo: string, branch: string): Promise<string>`: `git worktree add -b <branch> <path> HEAD` y devuelve la ruta.
- `isDirty(path: string): Promise<boolean>`: `git status --porcelain` no vacío.
- `removeWorktree(repo: string, path: string): Promise<void>`: lanza `El worktree tiene cambios sin guardar` si `isDirty`; si no, `git worktree remove <path>`.

- [ ] Pruebas que fallan:
  - `repoRoot` de una carpeta sin git da `null`;
  - `nextBranch` da `colmena/gemini-1`, y `-2` si la 1 existe;
  - `assertBranchName('../x')` y `assertBranchName('a b')` lanzan;
  - `addWorktree` crea la carpeta y la rama;
  - `removeWorktree` con un archivo nuevo sin commit lanza y deja la carpeta;
  - sin cambios, la borra y la rama sigue en `git branch --list`.
- [ ] Implementar. Commit `feat: crear y quitar worktrees de git sin perder trabajo`.

### Task 4: sesiones, servidor y guardado

**Files:** `server/sessions.ts`, `server/server.ts`, `server/store.ts`, `server/state.ts`, `server/index.ts` y las pruebas existentes de esos módulos.

- [ ] `SessionManager.create(kind, cwd, opts: { layout?; model?; command?; isolate?: { branch } })`:
  - si `isolate`: `repoRoot` (error `Esta carpeta no usa git` si es `null`), `assertBranchName`, `addWorktree`, y lanza en la ruta del worktree;
  - guarda `branch` y `worktree` en `info`;
  - si el agente no está disponible: error `<Agente> no está instalado` sin sesión fantasma (igual que hoy con `claude.exe`).
- [ ] `remove(id, { deleteWorktree })`: si se pide y hay worktree, `removeWorktree`. Si lanza, el panel se quita igual, el worktree queda y se manda `error` con el motivo.
- [ ] `resume` para Gemini según la Tarea 1.
- [ ] `state.ts`: eventos de Gemini según el mapeo verificado.
- [ ] `store.ts`: validar los campos nuevos (texto opcional; `kind` entre los cinco valores).
- [ ] `index.ts`: resolver las rutas de `gemini` y de `opencode-cli.exe`, y pasar `detectAgents` al servidor para el `snapshot`.
- [ ] Pruebas del foco de revisión 2 a 5, y las existentes en verde. Commit `feat: sesiones con agente, modelo y rama propia`.

### Task 5: interfaz

**Files:** `web/NewSessionDialog.tsx`, `web/Panel.tsx`, `web/App.tsx` (o donde se pida confirmar al quitar) y `web/agents-ui.ts` (nuevo: ícono, color y etiqueta por `kind`).

- [ ] "Nueva sesión":
  - selector de agente con los `available` del `snapshot`;
  - modelo: lista de `models` más campo libre;
  - campo "Comando" solo para `custom`;
  - casilla "Aislar en su propia rama": marcada sola si ya hay una sesión en ese `cwd`, desactivada con "Esta carpeta no usa git" si el servidor lo indica (puede venir como error al crear, en la v0.6 basta);
  - campo de rama precargado con `colmena/<agente>-<n>` (se puede calcular en el cliente y el servidor lo valida).
- [ ] `Panel`: ícono y color del agente en lugar de `Sparkles`; modelo en texto pequeño; `GitBranch` y la rama si hay worktree.
- [ ] Quitar un panel aislado: confirmación "¿Borrar también la carpeta del worktree? La rama se conserva." con "Conservar carpeta" (por defecto) y "Borrar carpeta".
- [ ] `tsc`, `vitest` y `vite build`. Commit `feat: elegir agente, modelo y rama al crear una sesión`.

### Task 6: verificación, README y publicación

- [ ] En el navegador, con un repo de prueba:
  - Claude y Gemini aislados a la vez en el mismo repo, cada uno escribe un archivo distinto, y las ramas quedan separadas;
  - estado en vivo de Gemini (si la Tarea 1 lo habilitó);
  - quitar con cambios sin commit no borra;
  - quitar limpio borra la carpeta y conserva la rama;
  - OpenCode abre;
  - "Otro comando" con `copilot`.
- [ ] Revisión final con `impeccable` (auditoría) de la interfaz nueva.
- [ ] README (español e inglés): sección "Varios agentes".
- [ ] PR, unir, versión 0.6.0, release en GitHub y `npm publish --auth-type=web` (lo confirma Kilian en el navegador).
