# Colmena

[![CI](https://github.com/kilianvega-dev/colmena/actions/workflows/ci.yml/badge.svg)](https://github.com/kilianvega-dev/colmena/actions/workflows/ci.yml)

[Español](README.md) · **English**

A local dashboard for working with several Claude Code sessions at once. Each session lives in its own panel, in its own folder, and Colmena shows you which one is **working**, which one is **waiting for you** and which one is **done**. When one stops to ask you something, it lets you know.

*Colmena* is Spanish for "beehive".

![Colmena with a Claude session waiting, one terminal running the tests and another showing the git log](docs/captura.jpg)

## Why it exists

With two or three Claude sessions open in different terminals, it's easy to lose track of which one is waiting for your answer. Colmena puts them on a single page and reads each session's state from Claude Code's official events (hooks), not by scraping terminal text.

## What it does

- **Panels in a grid** with Claude Code sessions or plain terminals (PowerShell), with draggable dividers.
- **Live status** for each Claude session: `iniciando` (starting), `trabajando` (working), `esperando` (waiting), `terminado` (done), `cerrado` (closed). The UI is in Spanish.
- **Alerts** when a session switches to waiting: a short beep, a browser notification, a highlighted panel and the count in the tab title, for example `(2) Colmena`.
- **Nothing is lost on reload:** terminals live on the server, so reopening the tab shows the latest output of each one.
- **Resume** after a restart: Colmena remembers your sessions and picks them up again with `claude --resume`.
- **Project sidebar:** your folders on the left, with their sessions underneath and the status of each one. One click shows every session, a single project or a single terminal, and the ones you can't see keep working. Sessions isolated on their own branch appear under their repo, and each folder's `+` button opens a new session there.
- **Shared memory:** what one Claude session learns, the others know. Each session gets `recordar` (remember) and `buscar` (search) tools and starts with the notes for its folder plus the general rules. The "Memoria" button shows who wrote what and lets you delete notes. The idea comes from [BrainHUD](https://github.com/LATINALU/BrainHUD), adapted for Colmena.
- **Tokens and context:** every Claude and Antigravity panel shows how many tokens it has used. Click it for the breakdown: how much came from cache, how much the starting context takes, which tools weigh the most and usage per model. Totals are the ones each CLI records; the starting context and per-tool figures are estimates and say "aprox.". Everything is read from files on your computer and nothing leaves it. With Antigravity installed, the header shows what is left of your weekly quota; Claude doesn't publish that figure, so it isn't shown.
- **Infinite canvas** ("Cuadrícula | Lienzo" toggle): place panels wherever you want, resize them from the corner and zoom out to see them all. Terminals are used at 100%; when zoomed out, clicking a panel zooms into it and lets you type. Alt+1…9 and the "te espera" counter move the view to a panel even when it's off-screen.
- **Your own background:** the "Fondo" button swaps the honeycomb for a drawing of a bee or a picture of yours, with opacity, blur and darkening. It stays still while you move the canvas, and the terminals stay opaque so everything is easy to read. Your picture is stored only on your computer. The idea comes from [Deska](https://deska.dev/appearance), adapted for Colmena.
- **Keyboard shortcuts:** Alt+N for a new session, Alt+1…9 to jump to a panel, Alt+Shift+←/→ to reorder in the grid. Double-click or F2 renames a panel.

![The canvas with four terminals placed freely over a honeycomb background](docs/lienzo.jpg)

## Several agents on the same project

Each panel can be **Claude Code**, **Antigravity CLI** (`agy`, to use Gemini with your Google account), **OpenCode**, **another command** (for example `copilot`) or a **terminal**. Colmena only lists the agents you have installed, and for Claude and Antigravity you can pick a model from the list or type another.

To let two agents work on the same repo at once without stepping on each other, tick **Aislar en su propia rama** (isolate on its own branch):

- Colmena creates a *git worktree*: a separate working copy in `<repo>-colmena\<branch>`, on the branch `colmena/<agent>-<n>`, starting from where your repo is now. You can also type the branch name.
- The box ticks itself when another session is already open in that folder.
- Each panel header shows the agent's icon and color, its model and its branch.
- When you remove an isolated panel you choose **Conservar carpeta** (keep folder) or **Borrar carpeta** (delete folder). A folder with uncommitted changes is never deleted, and the branch is always kept, so the work stays in git to review or merge.

Live status (working, waiting…) comes from Claude Code's and Antigravity CLI's hooks. Antigravity's live in `%APPDATA%\colmena\agy\`, without touching `~/.gemini` or your repo; it doesn't report permission prompts, so at that point it still shows as working. Other agents show as open or closed. Antigravity and OpenCode resume into the same conversation. The idea comes from [Orca](https://orca.dev), adapted for Colmena.

## Requirements

- Windows 10 or 11 (Mac and Linux are untested).
- Node 24 or later.
- [Claude Code](https://docs.claude.com/en/docs/claude-code) installed and on the PATH (or its path in the `COLMENA_CLAUDE` variable).

## Usage

```powershell
npx claude-colmena
```

Open http://127.0.0.1:4777. With **Nueva sesión** (New session) you pick the agent and a folder, either from your recent ones or by pasting a path. Change the port with the `COLMENA_PORT` variable.

### Desktop app (Windows)

Colmena can also open from the Start menu, in its own window and without a browser. It is the same as `npx claude-colmena`, with the same data and the same port, so use one or the other, not both at once.

Download `Colmena-Setup-<version>.exe` from the [latest release](https://github.com/kilianvega-dev/colmena/releases/latest) and open it. You can also build it from source with `npm install` and `npm run dist:win`; it ends up in `release\`.

- When you open the installer, Windows shows "Windows protected your PC" because it isn't signed with a paid certificate. To continue: **More info**, then **Run anyway**.
- The app also needs Node installed and on the PATH: the hooks and the shared memory run on it. Without Node the app opens and the terminals work, but there is no live status or memory.
- **It updates itself, when you say so**: on opening and every 4 hours it looks for a new version in this repo's releases and downloads it. Once ready, "Hay una versión nueva" (There is a new version) shows up at the top left with **Reiniciar y actualizar** (Restart and update). It never restarts or installs on its own, and it asks first if you have open sessions. How a version gets published: [`docs/publicar.md`](docs/publicar.md) (in Spanish).
- Uninstalling it leaves your sessions and notes in `%APPDATA%\colmena\`.

## How it works

```
browser (React + xterm.js)
      │  WebSocket
Node server (node-pty)  ◄──── POST /hook ──── hook-relay.cjs
      │                                            ▲
      └── claude --session-id <id> --settings hooks.json
```

- Each Claude session is started with `--settings` pointing to Colmena's own hooks file. Those hooks run `hook-relay.cjs`, which sends the event to the local server.
- **`~/.claude/settings.json` is never touched,** nor any other global configuration. The hooks only exist in the sessions Colmena opens, so your other Claude Code sessions are unaffected.
- State and recent folders are saved in `%APPDATA%\colmena\`.
- Each session also gets `--mcp-config` with a tiny dependency-free MCP (`memory-mcp.cjs`). It writes nothing itself: it forwards `recordar` and `buscar` to the server, the only writer, which signs each note with its session and shows it live. Notes live in `%APPDATA%\colmena\memoria\` as Markdown in Claude Code's memory format.

## Security

- The server listens **only on `127.0.0.1`**. There is no authentication, so don't expose it to the network.
- It rejects requests whose `Host` or `Origin` aren't Colmena's own, so no web page open in your browser can connect to your terminals (this also blocks DNS rebinding).
- Hook events and memory requests require a random token generated at every start.
- One session's notes reach the others, so each note shows which session wrote it and can be deleted from "Memoria".

## Development

```powershell
npm install
npm start       # from source, without the npm package
npm run dev     # server + Vite at http://localhost:5173
npm test        # Vitest tests
npm run desktop   # the desktop app, without installing it
npm run dist:win  # builds the installer in release\
```

In `npm run dev`, every `node --watch` restart kills the server without the clean shutdown, and open terminals may stay alive. For daily use, run `npm start`.

The design docs and plans are in [`docs/superpowers/`](docs/superpowers/) (in Spanish).

## Credits

- UI components from [shadcn/ui](https://ui.shadcn.com) (MIT).
- The animated sphere in the empty state is the Fluid Orb from [Rare UI](https://rareui.com).
- The canvas runs on [React Flow](https://reactflow.dev) (MIT).

## License

[MIT](LICENSE)
