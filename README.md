# Colmena

[![CI](https://github.com/kilianvega-dev/colmena/actions/workflows/ci.yml/badge.svg)](https://github.com/kilianvega-dev/colmena/actions/workflows/ci.yml)

**Español** · [English](README.en.md)

Un panel local para trabajar con varias sesiones de Claude Code a la vez. Cada sesión vive en su propio panel, con su carpeta, y Colmena te muestra cuál está **trabajando**, cuál **te está esperando** y cuál **terminó**. Si una se detiene a preguntarte algo, te avisa.

![Colmena con una sesión de Claude esperando, una terminal con las pruebas y otra con el historial de git](docs/captura.jpg)

## Por qué existe

Con dos o tres sesiones de Claude abiertas en terminales distintas es fácil perder de vista cuál está esperando tu respuesta. Colmena las junta en una sola página y saca el estado de cada una de los eventos oficiales de Claude Code (hooks), no de leer el texto de la terminal.

## Qué hace

- **Paneles en cuadrícula** con sesiones de Claude Code o terminales normales (PowerShell), con divisiones que puedes arrastrar.
- **Estado en vivo** de cada sesión de Claude: `iniciando`, `trabajando`, `esperando`, `terminado`, `cerrado`.
- **Avisos** cuando una sesión pasa a `esperando`: sonido corto, notificación del navegador, panel resaltado y la cuenta en el título de la pestaña, por ejemplo `(2) Colmena`.
- **Nada se pierde al recargar**: las terminales viven en el servidor, y al volver a abrir la pestaña ves lo último que mostró cada una.
- **Reanudar** después de reiniciar: Colmena recuerda tus sesiones y las retoma con `claude --resume`.
- **Barra lateral por proyecto**: tus carpetas a la izquierda, con sus sesiones debajo y el estado de cada una. Con un clic ves todas las sesiones, las de un proyecto o una sola terminal, y las que no se ven siguen trabajando. Las sesiones aisladas en su rama aparecen bajo su repo, y el botón `+` de cada carpeta abre ahí una sesión nueva.
- **Memoria compartida**: lo que una sesión de Claude aprende lo saben las demás. Cada sesión tiene las herramientas `recordar` y `buscar`, y al empezar ve las notas de su carpeta y las reglas generales. El botón «Memoria» muestra quién anotó qué y deja borrar notas. Idea tomada de [BrainHUD](https://github.com/LATINALU/BrainHUD) y adaptada a Colmena.
- **Tokens y contexto**: cada panel de Claude y de Antigravity muestra cuántos tokens lleva. Un clic abre el detalle: cuánto salió de la caché, cuánto ocupa el contexto de inicio, qué herramientas pesan más y el gasto por modelo. Los totales son los que anota cada CLI; el contexto de inicio y el peso por herramienta son aproximados y llevan «aprox.». Todo se lee de los archivos de tu equipo y nada sale de él. Si tienes Antigravity, arriba ves cuánto te queda del cupo semanal; Claude no publica ese dato, así que no se muestra.
- **Lienzo infinito** (interruptor "Cuadrícula | Lienzo"): acomoda los paneles donde quieras, cámbiales el tamaño desde la esquina y aléjate para verlos todos. Las terminales se usan al 100%; alejado, un clic en un panel lo acerca y te deja escribiendo. Alt+1…9 y el contador "te espera" llevan la vista hasta el panel aunque esté fuera de pantalla.
- **Fondo a tu gusto**: el botón «Fondo» cambia el panal por el dibujo de una abeja o por una imagen tuya, con opacidad, desenfoque y oscurecimiento. Se queda quieto mientras mueves el lienzo, y las terminales siguen opacas para que todo se lea. Tu imagen se guarda solo en tu equipo. Idea tomada de [Deska](https://deska.dev/appearance) y adaptada a Colmena.

![El lienzo con cuatro terminales acomodadas libremente sobre un fondo de panal](docs/lienzo.jpg)

## Varios agentes en el mismo proyecto

Cada panel puede ser **Claude Code**, **Antigravity CLI** (`agy`, para usar Gemini con tu cuenta de Google), **OpenCode**, **otro comando** (por ejemplo `copilot`) o una **terminal**. Colmena muestra solo los agentes que tienes instalados, y en Claude y Antigravity puedes elegir un modelo de la lista o escribir otro.

Para que dos agentes trabajen a la vez en el mismo repo sin pisarse, marca **Aislar en su propia rama**:

- Colmena crea un *git worktree*: una copia de trabajo aparte en `<repo>-colmena\<rama>`, en la rama `colmena/<agente>-<n>`, que sale de donde está tu repo ahora. También puedes escribir el nombre de la rama.
- La casilla se marca sola si ya hay otra sesión abierta en esa carpeta.
- La cabecera de cada panel muestra el ícono y el color del agente, su modelo y su rama.
- Al quitar un panel aislado eliges **Conservar carpeta** o **Borrar carpeta**. Si la carpeta tiene cambios sin guardar, no se borra. La rama se conserva siempre, así que el trabajo queda en git para revisarlo o unirlo.

El estado en vivo (`trabajando`, `esperando`…) llega por los hooks de Claude Code y de Antigravity CLI. Los de Antigravity viven en `%APPDATA%\colmena\agy\`, sin tocar `~/.gemini` ni tu repo; como no avisa cuando pide un permiso, en ese momento sigue como `trabajando`. Los demás agentes se ven como `abierta` o `cerrada`. Antigravity y OpenCode se reanudan en su misma conversación. Idea tomada de [Orca](https://orca.dev) y adaptada a Colmena.

## Requisitos

- Windows 10 u 11 (Mac y Linux aún no están probados).
- Node 24 o superior.
- [Claude Code](https://docs.claude.com/en/docs/claude-code) instalado y en el PATH (o su ruta en la variable `COLMENA_CLAUDE`).

## Uso

```powershell
npx claude-colmena
```

Abre http://127.0.0.1:4777. Con **Nueva sesión** eliges el agente y una carpeta, ya sea de las recientes o pegando la ruta. El puerto se cambia con la variable `COLMENA_PORT`.

### App de escritorio (Windows)

Colmena también se puede abrir desde el menú Inicio, en su propia ventana y sin navegador. Es lo mismo que `npx claude-colmena`, con los mismos datos y el mismo puerto, así que se usa una o la otra, no las dos a la vez.

Descarga `Colmena-Setup-<versión>.exe` de la [última versión](https://github.com/kilianvega-dev/colmena/releases/latest) y ábrelo. También puedes construirlo desde el código con `npm install` y `npm run dist:win`; queda en `release\`.

- Al abrir el instalador, Windows muestra «Windows protegió su PC», porque no está firmado con un certificado de pago. Para seguir: **Más información** y luego **Ejecutar de todas formas**.
- Node tiene que estar instalado y en el PATH también con la app: los hooks y la memoria compartida corren con él. Sin Node, la app abre y las terminales funcionan, pero no hay estado en vivo ni memoria.
- **Se actualiza sola, cuando tú digas**: al abrir y cada 4 horas busca una versión nueva en las *releases* de este repo y la descarga. Cuando está lista, arriba a la izquierda aparece «Hay una versión nueva» con **Reiniciar y actualizar**. Nunca se reinicia ni se instala por su cuenta, y si tienes sesiones abiertas pregunta antes. Cómo se publica una versión: [`docs/publicar.md`](docs/publicar.md).
- Al desinstalarla, tus sesiones y notas se quedan en `%APPDATA%\colmena\`.

## Cómo funciona

```
navegador (React + xterm.js)
      │  WebSocket
servidor Node (node-pty)  ◄──── POST /hook ──── hook-relay.cjs
      │                                              ▲
      └── claude --session-id <id> --settings hooks.json
```

- Cada sesión de Claude se lanza con `--settings` apuntando a un archivo de hooks propio de Colmena. Esos hooks ejecutan `hook-relay.cjs`, que manda el evento al servidor local.
- **No se toca `~/.claude/settings.json`** ni ninguna configuración global. Los hooks solo existen en las sesiones que abre Colmena, así que tus otras sesiones de Claude Code no se enteran.
- También se lanza con `--mcp-config`, que le da un MCP mínimo y sin dependencias (`memory-mcp.cjs`). Ese MCP no escribe nada por su cuenta: le pasa `recordar` y `buscar` al servidor, que es el único que escribe las notas, las firma con la sesión y las muestra en vivo.
- El estado y las carpetas recientes se guardan en `%APPDATA%\colmena\`; las notas, en `%APPDATA%\colmena\memoria\` (Markdown con el formato de memoria de Claude Code).

## Seguridad

- El servidor escucha **solo en `127.0.0.1`**. No hay autenticación, así que no lo expongas a la red.
- Rechaza peticiones cuyo `Host` u `Origin` no sean los de Colmena, para que ninguna página web abierta en tu navegador pueda conectarse a tus terminales (también bloquea el DNS rebinding).
- Los eventos de los hooks y la memoria exigen un token aleatorio que se genera en cada arranque.
- Las notas de una sesión llegan a las demás. Por eso cada nota dice qué sesión la escribió y se puede borrar desde «Memoria».

## Desarrollo

```powershell
npm install
npm start       # desde el código, sin npm
npm run dev     # servidor + Vite en http://localhost:5173
npm test        # pruebas con Vitest
npm run desktop   # la app de escritorio, sin instalarla
npm run dist:win  # construye el instalador en release\
```

En `npm run dev`, cada reinicio de `node --watch` corta el servidor sin pasar por el apagado limpio, y las terminales abiertas pueden quedar vivas. Para uso diario usa `npm start`.

El diseño y el plan de la v1 están en [`docs/superpowers/`](docs/superpowers/).

## Créditos

- Componentes de interfaz de [shadcn/ui](https://ui.shadcn.com) (MIT).
- La esfera animada del estado vacío es la Fluid Orb de [Rare UI](https://rareui.com).
- El lienzo funciona con [React Flow](https://reactflow.dev) (MIT).

## Licencia

[MIT](LICENSE)
