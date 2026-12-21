# Colmena como app de escritorio — diseño (borrador)

Estado: **borrador, sin aprobar.** Kilian pidió dejarlo estructurado y empezar solo cuando dé el visto bueno (2026-12-19, corto de cupo semanal). Antes de construir: revisar este documento con él, cerrar las "Preguntas abiertas" y pasar a `superpowers:writing-plans`.

## Intención

Que Colmena deje de ser una pestaña en `127.0.0.1:4777` y sea **la app de escritorio de Kilian para el día a día**, organizada como Claude Desktop: sus carpetas a un lado, las sesiones de cada una debajo, el progreso de cada sesión a la vista y cuántos tokens lleva cada modelo. Claude (su suscripción) y Gemini vía `agy` (Google AI Pro de estudiante) trabajan juntos ahí, cada uno con su login oficial. Es para él primero; si sirve para la postulación, mejor.

## Objetivos

- Ventana propia (no navegador), con icono, que se abre como cualquier app.
- Barra lateral: **proyectos (carpetas) → sesiones** de esa carpeta, con el estado en vivo de cada una (`trabajando`, `esperando`, `terminado`…) y el agente/modelo.
- Al abrir una sesión se ve **su terminal** (decisión A, abajo).
- **Tokens por sesión y por modelo**: lo gastado, a la vista en la sesión y sumado por proyecto/día.
- Sumar `agy` (Antigravity CLI) como agente, junto a Claude y OpenCode.

## No objetivos

- Vista de conversación con burbujas tipo Claude Desktop (opción B descartada por ahora).
- Mostrar "cuánto me queda" del plan como dato exacto (no hay fuente oficial; ver Tokens).
- Mac/Linux, firma de código, actualizaciones automáticas.

## Anti-objetivos (sería un fracaso aunque funcione)

- Usar el login de la suscripción de Claude o Google fuera de sus CLIs oficiales (va contra sus términos, riesgo de bloqueo). Colmena solo **abre las CLIs oficiales**.
- Tocar configuración global (`~/.claude/settings.json`, `~/.gemini/…`). Se mantiene la regla actual: hooks y MCP solo por sesión / por worktree.
- Romper `npx claude-colmena` en navegador: la app de escritorio envuelve lo mismo.

## Enfoques

- **A. Terminal dentro de una app con barra lateral** — elegido por Kilian. Sirve igual para cualquier agente de terminal y reutiliza todo lo de v0.6.
- **B. Vista de conversación tipo Claude Desktop** — más pulida, pero hay que interpretar la salida de cada agente por separado; varias veces más trabajo y se duplica por agente. Descartado por ahora.

Envoltorio de escritorio (decisión mía, a confirmar): **Electron**. El servidor ya es Node con `node-pty` (módulo nativo); Electron lo corre tal cual. Tauri obligaría a empaquetar Node aparte como sidecar.

## Qué existe y se reutiliza (v0.6.0, `main` 5b095c9)

- `server/` Node + `node-pty` + `ws`: terminales que sobreviven a recargas, estado por hooks (`hook-relay.cjs`), reanudar, worktree por sesión (`worktree.ts`), agentes (`agents.ts`), memoria compartida (`memory.ts`, `memory-mcp.cjs`), seguridad por Host/Origin + token.
- Front React + Vite + Tailwind + shadcn, xterm.js, lienzo con React Flow 13.
- Estado y carpetas recientes en `%APPDATA%\colmena\` (`store.ts`).

## Partes nuevas

1. **Cáscara de escritorio**: proceso principal de Electron que arranca el servidor actual y abre una ventana a él. El servidor sigue escuchando solo en 127.0.0.1.
2. **Barra lateral por proyecto**: agrupar sesiones por carpeta (la de origen, no la del worktree). Cuadrícula/lienzo se conservan como vista de "varias a la vez".
3. **Tokens**:
   - Claude: leer el uso (`usage`) de los mensajes en el transcript JSONL de cada sesión (la ruta llega en los hooks: `transcript_path`). Sumar entrada, salida y caché.
   - `agy`: **sin verificar** de dónde sacar el uso. Si no hay dato, mostrar "sin dato" y no inventar.
   - "Lo que queda del plan": a lo sumo una estimación marcada como tal, o nada.
4. **Agente `agy`**: según la investigación del 2026-12-16 (memoria `agentes-investigacion`): `--model`, `--conversation <id>`, hooks en `.agents/hooks.json` dentro del worktree (y en `.git/info/exclude`), nunca en `~/.gemini/config/hooks.json`.

## Ideas apropiadas (2026-12-20, sin aprobar)

Fuentes: [Overdrive](https://github.com/on-overdrive/overdrive) (MIT, app Go + Wails que corre varios agentes de terminal, cada uno en su worktree; v0.29.0) y un hilo de r/OrcaADE sobre usar Orca para trabajo que no es código. Solo se leyó el README, el historial y las versiones de Overdrive; no se instaló ni se copió código. Lo que se toma es la idea, rehecha para Colmena:

1. **Pasar la sesión a otro agente cuando se acaba el cupo** (Overdrive). Es el que más encaja: Kilian se queda corto de cupo semanal y quiere `agy` junto a Claude. Versión Colmena: botón "Pasar a…" en la cabecera del panel → abre el otro agente **en el mismo worktree** con un resumen de entrada (notas de la sesión + lo último de la conversación + `git diff --stat`), y la sesión anterior queda cerrada pero reanudable. Se apoya en los tokens por sesión (Partes nuevas, 3): mostrar "a este ritmo llegas al límite en ~X h" **solo como estimación marcada**, nunca como dato oficial (sigue el no objetivo).
2. **Revisión cruzada entre agentes** (pedido del hilo: "que Claude revise lo que hizo el otro y al revés"). Botón "Que lo revise…" → abre otro agente en solo lectura sobre el diff de esa rama y deja sus comentarios en un panel. No toca archivos.
3. **Comentarios sobre el diff, devueltos de una vez** (Overdrive). Ver el diff de la rama de la sesión, comentar líneas y mandar todos los comentarios juntos al agente como un solo mensaje. Más adelante: descartar por archivo.
4. **Al crear el worktree, copiar los archivos ignorados que hacen falta y correr la preparación** (Overdrive). Lista por proyecto de qué copiar (`.env`, `.env.local`) y un comando opcional (`npm install`). Copiar, nunca leer ni mostrar el contenido del `.env`.
5. **Carpetas sin git como proyecto de primera clase** (hilo: bóvedas de Obsidian, carpetas de notas). La barra lateral acepta cualquier carpeta; sin git simplemente no se ofrece "Aislar en su propia rama".
6. **Plantillas de tarea** (hilo: Orca trae plantillas para resúmenes de correo, notas de reunión). Prompts guardados por proyecto para arrancar una sesión con un clic. Pequeño y opcional.
7. **Lección para la memoria compartida** (hilo, sobre MausBot): los cambios de un bot a su propia memoria se aplicaban sin aprobación. En Colmena, una nota nueva en reglas **generales** debería quedar pendiente hasta que Kilian la apruebe en el botón «Memoria»; las notas de carpeta pueden seguir directas.

**Sobre el envoltorio:** Overdrive pesa 9 MB porque es Go + Wails sin Chromium. Para Colmena no aplica sin reescribir el servidor (Node + `node-pty`), así que **se mantiene Electron**; Wails/Tauri solo si algún día el servidor deja de ser Node.

**No se toma:** el "cuidado" automático de PRs que hace rebase y push solo (choca con la regla de Kilian de revisar antes de subir, y con el Auto-fix de la app de Claude), Jira/Linear, SSH, ni instalar con `irm … | iex`.

## Orden sugerido (cada paso entregable por sí solo)

1. `agy` como agente (lo que más valor da y ya está investigado).
2. Tokens de Claude por sesión.
3. Barra lateral por proyecto.
4. Cáscara Electron + instalador.

## Preguntas abiertas (para Kilian al retomar)

- ¿Electron está bien, o prefieres otra cosa?
- Tokens: ¿te basta "gastado por sesión/día", o quieres además un aviso al pasar cierto número?
- ¿La app debe seguir publicándose en npm, o ahora se distribuye como instalador `.exe`?
- ¿Se queda la cuadrícula/lienzo, o la barra lateral la reemplaza?
- De las "Ideas apropiadas", ¿cuáles entran y en qué orden? Propuesta: 1 (pasar a otro agente) justo después de los tokens, luego 5 y 4; 2, 3, 6 y 7 para después.

## Para quien construya

- Primero verificar que `agy` está instalado y probar sus hooks en un worktree de prueba, sin tocar la config global.
- Confirmar el formato real del `usage` en los JSONL de Claude Code antes de sumarlo.
- El agente `implementador` no hace commits; los hace el controlador.
