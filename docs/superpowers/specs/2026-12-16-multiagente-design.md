# Colmena v0.6: multiagente

Fecha: 2026-12-16. Decisiones de Kilian (grilling del 2026-12-15/16) salvo donde dice "decisión de Claude".

## Intención

Poner a dos o más agentes de IA a trabajar **a la vez sobre el mismo proyecto sin que se pisen**, cada uno en su propia rama (git worktree), para comparar resultados o repartirse tareas. Kilian va a usar Claude Code y Gemini CLI (suscripción Google AI Pro) en paralelo. Idea apropiada de Orca (orca.dev): un worktree por agente; aquí se adapta al modelo de Colmena (paneles, estado por hooks, lienzo).

## Qué se construye

### Agentes

| Agente | Cómo se lanza | Estado en vivo y avisos |
|---|---|---|
| Claude Code | `claude` (ya existe) | Sí (hooks vía `--settings`, ya existe) |
| Gemini CLI | `gemini` (0.73.0, instalado en `AppData\Roaming\npm`) | Sí, **si** se pueden cargar hooks solo para la sesión (ver "A verificar") |
| OpenCode | `%LOCALAPPDATA%\Programs\ai.opencode.desktop\resources\opencode-cli.exe` (lo trae la app de escritorio) | No en la v0.6 (usa plugins JS; queda para después) |
| Otro comando | La línea de comando que escriba Kilian (Copilot, Codex…) | No |
| Terminal | PowerShell (ya existe) | No |

- Colmena detecta al arrancar qué agentes están disponibles (Claude y Gemini en el PATH; OpenCode en la ruta de su app) y "Nueva sesión" solo ofrece los disponibles, más "Otro comando" y "Terminal".
- **Nunca se toca la configuración global** de ningún agente: ni `~\.claude\settings.json` ni `~\.gemini\settings.json` (esta carpeta además la comparte Antigravity). Si Gemini no permite hooks solo para la sesión, Gemini funciona igual pero sin estado en vivo (como "Otro comando").
- Antigravity queda fuera: es una app de escritorio, no un programa de terminal.

### Modelo por sesión

- Lista corta por agente más un campo libre:
  - Claude: Opus, Sonnet, Haiku → `--model opus|sonnet|haiku` (o lo que se escriba).
  - Gemini: los que ofrezca el plan (confirmar con `gemini` real) → `-m <modelo>`.
  - OpenCode: campo libre `proveedor/modelo` → su opción de modelo (confirmar el nombre de la opción).
  - Otro comando y Terminal: sin modelo.
- Sin modelo elegido, el agente usa su modelo por defecto.

### Aislar en su propia rama (git worktree)

- Casilla **"Aislar en su propia rama"** en "Nueva sesión":
  - aparece **marcada sola** si ya hay otra sesión abierta en esa misma carpeta (o en un worktree del mismo repo);
  - aparece **desactivada** con el aviso "Esta carpeta no usa git" si la carpeta no es un repositorio.
- Rama propuesta `colmena/<agente>-<n>` (n = siguiente número libre), editable. Sale de la rama actual del repo (`HEAD`).
- El worktree se crea **fuera del repo**, en una carpeta hermana: `<carpeta-padre>\<nombre-del-repo>-colmena\<rama-sin-barras>` (por ejemplo `Documents\colmena-colmena\colmena-gemini-1`).
- Al quitar un panel aislado, Colmena pregunta **"¿Borrar también la carpeta del worktree? La rama se conserva."** Si el worktree tiene cambios sin commit, **no se puede borrar** (la opción aparece desactivada con el motivo). La rama nunca se borra.
- Fuera de la v0.6: unir ramas, ver diffs, coordinador de agentes, bots.

### Identidad visual

- El **miel queda reservado** para Colmena y para "te espera".
- Cada agente tiene ícono y color propios, genéricos (no logos):
  - Claude Code: asterisco (lucide `Asterisk`) en terracota `#e07a5f`.
  - Gemini CLI: destello (lucide `Sparkle`) en azul `#7aa2f7`.
  - OpenCode: llaves (lucide `Braces`) en verde azulado `#5ec4b6` (decisión de Claude).
  - Otro comando y Terminal: `SquareTerminal` en gris.
- La cabecera del panel muestra además el **modelo** (texto pequeño) y, si está aislado, la **rama** con el ícono `GitBranch`.
- El ícono actual de Claude (`Sparkles`) se cambia: se parece al logo de Gemini.

### Qué sería fracasar

- Dos agentes en el mismo proyecto se pisan los archivos.
- Se pierde trabajo de un worktree (por ejemplo, borrarlo con cambios sin commit).

## A verificar con los programas reales (Tarea 1 del plan)

Estas respuestas cambian el detalle de la implementación, no lo que se construye:

1. **Hooks de Gemini solo para la sesión.** Candidatas, en orden:
   - a) variable de entorno que apunte a un archivo de configuración propio (p. ej. `GEMINI_CLI_SYSTEM_SETTINGS_PATH`, si existe y se suma sin pisar la del usuario);
   - b) `.gemini/settings.json` **dentro del worktree** que crea Colmena, excluido de git con `.git/info/exclude` del worktree (solo para sesiones aisladas);
   - c) si ninguna sirve: Gemini sin estado en vivo en la v0.6.
2. **Qué manda Gemini a cada hook** (nombre del evento y id de sesión en el JSON de entrada) y qué espera por stdout (el relay hoy no imprime nada).
3. **Mapeo de eventos de Gemini** a estados (propuesta): `SessionStart` → iniciando, `BeforeAgent`/`BeforeTool`/`AfterTool` → trabajando, `Notification` → esperando, `AfterAgent` → terminado.
4. **Reanudar con Gemini:** si existe `--resume` con id o "latest". Si no, "Reanudar" abre Gemini de nuevo en la misma carpeta.
5. **OpenCode:** que `opencode-cli.exe` abra su interfaz de terminal en un pty y cuál es su opción de modelo.
6. **Modelos que ofrece Gemini** con la cuenta de Kilian, para la lista corta.

### Decisión tras la verificación (Kilian, 2026-12-16)

**Gemini queda fuera de la v0.6.** Gemini CLI ya no funciona con cuentas personales, y Kilian usará su Google AI Pro en Antigravity, al lado de Colmena. Agentes de la v0.6: **Claude Code, OpenCode, Otro comando y Terminal**. Gemini se suma más adelante, con una llave de API, usando lo verificado abajo (`--session-id`, `--resume`, `-m`, `GEMINI_CLI_SYSTEM_DEFAULTS_PATH`).

- OpenCode se lanza como `opencode-cli.exe -s <id de la sesión de Colmena>`, en la carpeta de la sesión. "Reanudar" usa el mismo `-s <id>`, que continúa la sesión. **Sin selector de modelo**: se elige dentro de OpenCode.
- Modelos de Claude en la lista corta: `opus`, `sonnet`, `haiku`, más el campo libre.

### Resultados de la verificación (2026-12-16)

- **Gemini CLI 0.73.0 ya no funciona con la cuenta personal de Google** (`oauth_creds.json` presente). Responde: *"This client is no longer supported for Gemini Code Assist for individuals. To continue using Gemini, please migrate to the Antigravity suite of products"*. Solo sigue funcionando con una llave de API (Google AI Studio) o con un proyecto de Google Cloud. Por eso los hooks no se pudieron probar en vivo.
- Opciones de Gemini confirmadas con `--help`:
  - `-m/--model`;
  - `--session-id <uuid>` (igual que Claude);
  - `-r/--resume latest|<índice>`;
  - `--skip-trust`.
- Modelos de la cuenta (`--list-models`): `auto`, `gemini-2.5-pro`, `gemini-3.5-flash`, `gemini-3.1-flash-lite`.
- **Hooks por sesión:** el código de Gemini acepta `GEMINI_CLI_SYSTEM_DEFAULTS_PATH` (archivo base de menor prioridad), `GEMINI_CLI_SYSTEM_SETTINGS_PATH` y `GEMINI_CLI_USER_SETTINGS`. La vía **a** con `GEMINI_CLI_SYSTEM_DEFAULTS_PATH` es la candidata, pero falta probarla con una autenticación que funcione. `~/.gemini/settings.json` quedó intacto.
- **Antigravity** (44.9.1) no trae un agente de terminal: `resources/bin` solo tiene `agy-desktop-helper.exe`, `agy-desktop-rtc.exe` y `language_server.exe`. No puede ser un panel de Colmena.
- **OpenCode** (`resources/opencode-cli.exe`): `opencode [directorio]` abre su interfaz de terminal, `--session/-s <id>` crea o continúa una sesión con el id que le damos, y `--continue`. No expone una opción de modelo en la línea de comandos (se configura dentro de OpenCode).
- Gemini en Windows es un `.cmd`: hay que lanzarlo con `node <npm>/node_modules/@google/gemini-cli/bundle/gemini.js`, no con el shell, para que los argumentos no se partan.
- Script de la verificación: `spike/gemini-hooks-check.mjs`.

## Enfoque técnico (decisiones de Claude)

- **Registro de agentes** en el servidor (`server/agents.ts`): por agente, cómo detectarlo, cómo armar el comando (con modelo, hooks y reanudar) y si tiene estado en vivo. Es una función pura con pruebas.
- **Worktrees** con `git` vía `execFile` (sin shell): `git rev-parse`, `git worktree add -b <rama> <ruta> HEAD`, `git status --porcelain`, `git worktree remove`. El nombre de rama se valida con `git check-ref-format --branch` antes de usarlo, porque llega desde la interfaz.
- **Persistencia:** `state.json` guarda por sesión `agent`, `model`, `command`, `branch` y `worktree`, validados al cargar como el resto.
- Lo existente no cambia de comportamiento: las sesiones guardadas de tipo `claude` y `terminal` siguen funcionando igual.
