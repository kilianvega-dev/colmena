import { createServer as createHttp } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocketServer, WebSocket } from 'ws';
import type { SessionManager } from './sessions.ts';
import { SESSION_KINDS } from './protocol.ts';
import type { AgentInfo, ClientMessage, Quota, ServerMessage, SessionUsage } from './protocol.ts';
import { UsageReader } from './usage.ts';
import { addWorktree, mainRepo, nextBranch, removeWorktree, repoRoot } from './worktree.ts';
import { parseHookPayload } from './hooks.ts';
import { isAllowedHost, isAllowedOrigin, sameToken } from './security.ts';
import { addRecent, isLayout, saveState } from './store.ts';
import { deleteNote, formatResults, instructionsFor, loadNotes, recordNote, searchNotes } from './memory.ts';

interface Opts {
  manager: SessionManager;
  port: number;
  token: string;
  staticDir: string | null;
  devPort?: number;
  stateFile: string;
  recents: string[];
  order?: string[];
  memoryDir: string;
  agents: AgentInfo[];
  readQuota?: () => Promise<Quota[]>;
}

const USAGE_WAIT = 300; // el hook puede llegar antes de que el agente termine de escribir su transcript
const USAGE_EVERY = 2000;
const QUOTA_EVERY = 5 * 60_000;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

export async function createServer(opts: Opts): Promise<{ close(): Promise<void>; port: number }> {
  const { manager, token, staticDir, devPort, stateFile, memoryDir } = opts;
  let recents = opts.recents;
  const ids = manager.list().map((s) => s.id);
  const saved = (opts.order ?? []).filter((id) => ids.includes(id));
  let order: string[] = [...saved, ...ids.filter((id) => !saved.includes(id))];
  let port = opts.port;

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  const send = (ws: WebSocket, m: ServerMessage) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  };
  const broadcast = (m: ServerMessage) => wss.clients.forEach((c) => send(c, m));
  const snapshot = (): ServerMessage => ({ type: 'snapshot', sessions: manager.list(), order, recents, agents: opts.agents });

  let timer: NodeJS.Timeout | null = null;
  // En cola: dos guardados a la vez (el de close() y uno programado) pisarían el mismo .tmp.
  // Cada uno toma el estado al ejecutarse, así que el último escrito siempre es el más nuevo.
  let saving = Promise.resolve();
  const persist = () => (saving = saving.then(async () => {
    const sessions = manager.list().map(({ id, kind, cwd, name, layout, model, command, branch, worktree, project }) => ({ id, kind, cwd, name, layout, model, command, branch, worktree, project, resumeId: manager.getResumeId(id), transcripts: manager.getTranscripts(id) }));
    await saveState(stateFile, { sessions, order, recents }).catch((e) => console.error('No se pudo guardar el estado:', e));
  }));
  const schedule = () => {
    timer ??= setTimeout(() => {
      timer = null;
      void persist();
    }, 300);
  };

  manager.on('session', (session) => {
    if (!order.includes(session.id)) order = [...order, session.id];
    broadcast({ type: 'session', session });
    schedule();
  });
  manager.on('reset', (id) => broadcast({ type: 'replay', id, data: '' }));
  manager.on('output', (id, data) => broadcast({ type: 'output', id, data }));
  manager.on('removed', (id) => {
    order = order.filter((x) => x !== id);
    broadcast({ type: 'removed', id });
    schedule();
  });

  // Tokens: una lectura a la vez por sesión y, como mucho, cada 2 s; lo que llegue en medio se junta en la siguiente.
  interface UsageJob { reader: UsageReader; busy: boolean; again: boolean; last?: SessionUsage | null }
  const usageJobs = new Map<string, UsageJob>();
  const refreshUsage = (id: string) => {
    const kind = manager.list().find((s) => s.id === id)?.kind;
    if ((kind !== 'claude' && kind !== 'agy') || !manager.getTranscripts(id).length) return;
    let job = usageJobs.get(id);
    if (!job) usageJobs.set(id, (job = { reader: new UsageReader(kind), busy: false, again: false }));
    if (job.busy) {
      job.again = true;
      return;
    }
    const mine = job;
    const alive = () => usageJobs.get(id) === mine; // false si se quitó la sesión o se cerró el servidor
    mine.busy = true;
    void (async () => {
      await sleep(USAGE_WAIT, undefined, { ref: false });
      if (!alive()) return;
      mine.again = false;
      const usage = await mine.reader.read(manager.getTranscripts(id)).catch(() => null);
      if (!alive()) return;
      mine.last = usage;
      broadcast({ type: 'usage', id, usage });
      await sleep(USAGE_EVERY - USAGE_WAIT, undefined, { ref: false });
      mine.busy = false;
      if (mine.again && alive()) refreshUsage(id);
    })();
  };

  let quota: Quota[] = [];
  let quotaAt = -Infinity;
  const refreshQuota = async () => {
    if (!opts.readQuota || Date.now() - quotaAt < QUOTA_EVERY) return;
    quotaAt = Date.now();
    const next = await opts.readQuota().catch(() => []);
    if (!next.length) return;
    quota = next;
    broadcast({ type: 'quota', quota });
  };

  manager.on('activity', (id, event) => {
    refreshUsage(id);
    if (event === 'Stop' && manager.list().find((s) => s.id === id)?.kind === 'agy') void refreshQuota();
  });
  manager.on('removed', (id) => usageJobs.delete(id));
  // "Hoy" cambia a medianoche aunque nadie escriba. Cada minuto y no un solo temporizador: el equipo puede estar suspendido a esa hora.
  let day = new Date().toDateString();
  const newDay = setInterval(() => {
    const now = new Date().toDateString();
    if (now === day) return;
    day = now;
    for (const s of manager.list()) refreshUsage(s.id);
  }, 60_000);
  newDay.unref();

  // Un solo escritor: dos sesiones que recuerdan a la vez no se pisan la misma nota.
  let notesQueue: Promise<unknown> = Promise.resolve();
  const withNotes = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = notesQueue.then(fn);
    notesQueue = run.catch(() => {});
    return run;
  };
  const broadcastNotes = async () => broadcast({ type: 'notes', notes: await loadNotes(memoryDir) });

  // El proceso puede tardar en morir y bloquear la carpeta en Windows: reintenta salvo que haya cambios.
  async function dropWorktree(dir: string) {
    const repo = await mainRepo(dir);
    for (let i = 1; ; i++) {
      try {
        return await removeWorktree(repo, dir);
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        if (reason === 'El worktree tiene cambios sin guardar' || i === 5) throw new Error(`${reason}. La carpeta quedó en ${dir}`);
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }

  function handle(ws: WebSocket, msg: ClientMessage) {
    const fail = (e: unknown) => send(ws, { type: 'error', message: e instanceof Error ? e.message : String(e) });
    try {
      switch (msg.type) {
        case 'create': {
          const text = (x: unknown) => x === undefined || typeof x === 'string';
          const iso = msg.isolate;
          if (!SESSION_KINDS.includes(msg.kind) || typeof msg.cwd !== 'string' || !text(msg.model) || !text(msg.command)
            || (iso !== undefined && (typeof iso !== 'object' || iso === null || !text(iso.branch)))) throw new Error('Solicitud no válida');
          if (msg.layout !== undefined && !isLayout(msg.layout)) throw new Error('Solicitud no válida');
          const { kind, cwd, layout, model, command } = msg;
          void (async () => {
            let extra: { branch?: string; worktree?: string } = {};
            let dir = cwd;
            // "Abrir de nuevo" en un worktree llega solo con su ruta: sigue siendo del repo de donde salió
            const twin = manager.list().find((s) => s.worktree === cwd);
            const repo = iso && await repoRoot(cwd);
            if (iso && !repo && !iso.auto) throw new Error('Esta carpeta no usa git. Desmarca «Aislar en su propia rama» para abrirla así.');
            const project = twin ? twin.project ?? await mainRepo(cwd).catch(() => undefined) : repo ? cwd : undefined;
            if (iso && repo) {
              // rama vacía = la siguiente colmena/<agente>-<n> que git no tenga todavía
              const branch = iso.branch?.trim() || await nextBranch(repo, kind);
              dir = await addWorktree(repo, branch);
              extra = { branch, worktree: dir };
            }
            try {
              manager.create(kind, dir, { layout, model, command, project, ...extra });
            } catch (e) {
              // el worktree recién creado no tiene cambios: se quita para no dejar una carpeta huérfana (la rama queda)
              if (extra.worktree) await dropWorktree(extra.worktree).catch(() => {});
              throw e;
            }
            recents = addRecent(recents, project ?? cwd);
            broadcast(snapshot());
            schedule();
          })().catch(fail);
          break;
        }
        case 'resume': manager.resume(msg.id); break;
        case 'close': manager.close(msg.id); break;
        case 'remove': {
          const worktree = msg.deleteWorktree ? manager.list().find((x) => x.id === msg.id)?.worktree : undefined;
          manager.remove(msg.id);
          if (worktree) void dropWorktree(worktree).catch(fail);
          break;
        }
        case 'input': manager.write(msg.id, msg.data); break;
        case 'resize': manager.resize(msg.id, msg.cols, msg.rows); break;
        case 'layout':
          if (!isLayout(msg.layout)) throw new Error('Solicitud no válida');
          manager.setLayout(msg.id, msg.layout);
          break;
        case 'rename':
          if (typeof msg.name !== 'string') throw new Error('Solicitud no válida');
          manager.rename(msg.id, msg.name);
          break;
        case 'reorder': {
          if (!Array.isArray(msg.ids)) throw new Error('Solicitud no válida');
          const known = new Set(manager.list().map((s) => s.id));
          const wanted = msg.ids.filter((id) => known.has(id));
          // las sesiones que el cliente no mandó van al final, para no perder ningún panel
          order = [...wanted, ...[...known].filter((id) => !wanted.includes(id))];
          broadcast(snapshot());
          schedule();
          break;
        }
        case 'deleteNote': {
          if (typeof msg.name !== 'string') throw new Error('Solicitud no válida');
          withNotes(async () => {
            await deleteNote(memoryDir, msg.name);
            await broadcastNotes();
          }).catch((e) => send(ws, { type: 'error', message: e instanceof Error ? e.message : String(e) }));
          break;
        }
      }
    } catch (e) {
      fail(e);
    }
  }

  wss.on('connection', (ws) => {
    send(ws, snapshot());
    for (const s of manager.list()) send(ws, { type: 'replay', id: s.id, data: manager.replay(s.id) });
    void loadNotes(memoryDir).then((notes) => send(ws, { type: 'notes', notes }));
    if (quota.length) send(ws, { type: 'quota', quota });
    for (const s of manager.list()) {
      const last = usageJobs.get(s.id)?.last;
      if (last !== undefined) send(ws, { type: 'usage', id: s.id, usage: last });
      refreshUsage(s.id); // las restauradas aún no se han leído, y "hoy" cambia a medianoche
    }
    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg && typeof msg === 'object') handle(ws, msg);
    });
  });

  async function serveStatic(url: string, res: ServerResponse) {
    if (!staticDir) return end(res, 404);
    const root = resolve(staticDir);
    let path: string;
    try {
      path = decodeURIComponent(new URL(url, 'http://x').pathname);
    } catch {
      return end(res, 400);
    }
    let file = resolve(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) return end(res, 403);
    let data: Buffer;
    try {
      data = await readFile(file);
    } catch {
      file = join(root, 'index.html');
      try {
        data = await readFile(file);
      } catch {
        return end(res, 404);
      }
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(data);
  }

  function end(res: ServerResponse, code: number) {
    res.writeHead(code).end();
  }

  // Lee un cuerpo JSON con token, hasta 64 KB. undefined = JSON roto; ya respondió si devuelve null.
  function readJson(req: IncomingMessage, res: ServerResponse, cb: (body: unknown) => void) {
    if (!sameToken(req.headers['x-colmena-token'], token)) {
      req.resume();
      return end(res, 401);
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > 65536) tooBig = true;
      else chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return end(res, 413);
      let body: unknown;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString());
      } catch {}
      cb(body);
    });
  }

  function hook(req: IncomingMessage, res: ServerResponse) {
    readJson(req, res, (body) => {
      const parsed = parseHookPayload(body);
      const colmenaId = String(req.headers['x-colmena-session'] ?? '');
      if (!parsed || !colmenaId) return end(res, 400);
      end(res, manager.applyHook(colmenaId, parsed.event, parsed.sessionId, parsed.transcript) ? 204 : 404);
    });
  }

  function json(res: ServerResponse, code: number, body: object) {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));
  }

  // El MCP de cada sesión de Claude (memory-mcp.cjs) llega aquí con el mismo token y cabecera que los hooks.
  function memory(req: IncomingMessage, res: ServerResponse) {
    readJson(req, res, (body) => {
      const session = manager.list().find((s) => s.id === req.headers['x-colmena-session']);
      if (!session) return json(res, 404, { error: 'Sesión desconocida para Colmena' });
      if (typeof body !== 'object' || body === null) return json(res, 400, { error: 'Solicitud no válida' });
      const b = body as Record<string, unknown>;
      const author = session.name ?? session.cwd.split(/[\\/]/).filter(Boolean).pop() ?? session.cwd;
      withNotes(async () => {
        if (b.accion === 'indice') return instructionsFor(await loadNotes(memoryDir), session.cwd);
        if (b.accion === 'buscar') return formatResults(searchNotes(await loadNotes(memoryDir), String(b.consulta ?? '')));
        if (b.accion === 'recordar') {
          const n = await recordNote(memoryDir, b, { folder: session.cwd, author });
          await broadcastNotes();
          return `Guardada la nota "${n.name}". Las demás sesiones de Colmena ya pueden verla.`;
        }
        throw new Error('Acción desconocida');
      }).then(
        (texto) => json(res, 200, { texto }),
        (e) => json(res, 400, { error: e instanceof Error ? e.message : String(e) }),
      );
    });
  }

  const server = createHttp((req, res) => {
    if (!isAllowedHost(req.headers.host, port)) return end(res, 403);
    if (req.method === 'POST' && req.url === '/hook') return hook(req, res);
    if (req.method === 'POST' && req.url === '/memoria') return memory(req, res);
    if (req.method === 'GET') return void serveStatic(req.url ?? '/', res);
    end(res, 404);
  });

  server.on('upgrade', (req, socket, head) => {
    const ok =
      req.url === '/ws' &&
      isAllowedHost(req.headers.host, port) &&
      isAllowedOrigin(req.headers.origin, port, devPort);
    if (!ok) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  await new Promise<void>((res, rej) => {
    server.once('error', rej);
    server.listen(opts.port, '127.0.0.1', res);
  });
  port = (server.address() as AddressInfo).port;
  void refreshQuota();

  return {
    port,
    async close() {
      if (timer) clearTimeout(timer);
      timer = null;
      usageJobs.clear();
      clearInterval(newDay);
      await persist();
      wss.clients.forEach((c) => c.terminate());
      server.closeAllConnections();
      await new Promise<void>((res) => server.close(() => res()));
    },
  };
}
