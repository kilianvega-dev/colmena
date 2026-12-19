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

## Para quien construya

- Primero verificar que `agy` está instalado y probar sus hooks en un worktree de prueba, sin tocar la config global.
- Confirmar el formato real del `usage` en los JSONL de Claude Code antes de sumarlo.
- El agente `implementador` no hace commits; los hace el controlador.
