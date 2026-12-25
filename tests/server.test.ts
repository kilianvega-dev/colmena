import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { request } from 'node:http';
import WebSocket from 'ws';
import { SessionManager } from '../server/sessions.ts';
import type { PtyLike, Spawn } from '../server/sessions.ts';
import { createServer } from '../server/server.ts';
import { loadState } from '../server/store.ts';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const TOKEN = 'tok';
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function setup(extra: Partial<Parameters<typeof createServer>[0]> = {}) {
  const ptys: (PtyLike & { emitData(d: string): void; write: any })[] = [];
  const spawn: Spawn = () => {
    let data: (d: string) => void = () => {};
    const p = {
      onData: (cb: any) => (data = cb),
      onExit: () => {},
      write: vi.fn(),
      resize: vi.fn(),
      kill: vi.fn(),
      emitData: (d: string) => data(d),
    };
    ptys.push(p);
    return p;
  };
  const manager = new SessionManager({ spawn, hooksPath: 'h.json', mcpPath: 'm.json', port: 0, token: TOKEN, claudeBin: 'claude', opencodeBin: null, agyBin: null, agyDir: 'agy', shell: 'sh' });
  const tmp = mkdtempSync(join(tmpdir(), 'colmena-srv-'));
  const srv = await createServer({ manager, port: 0, token: TOKEN, staticDir: null, memoryDir: join(tmp, 'mem'), stateFile: join(tmp, 's.json'), recents: [], agents: [], ...extra });
  cleanups.push(srv.close);
  return { manager, ptys, tmp, srv };
}

function http(port: number, method: string, path: string, headers: Record<string, string> = {}, body?: string) {
  return new Promise<number>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode!));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function client(port: number, origin = `http://127.0.0.1:${port}`) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin });
  const msgs: any[] = [];
  ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
  await new Promise((res, rej) => {
    ws.once('open', res);
    ws.once('error', rej);
    ws.once('unexpected-response', () => rej(new Error('rechazado')));
  });
  cleanups.push(async () => ws.close());
  const waitFor = async (pred: (m: any) => boolean) => {
    // git worktree add puede tardar varios segundos con el equipo cargado
    for (const end = Date.now() + 10_000; Date.now() < end; ) {
      const m = msgs.find(pred);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('timeout esperando mensaje');
  };
  return { ws, msgs, waitFor };
}

test('POST /hook: 401, 400, 404, 204 y el servidor sigue vivo', async () => {
  const { manager, srv, tmp } = await setup();
  const info = manager.create('claude', tmp);
  const h = { 'x-colmena-token': TOKEN, 'x-colmena-session': info.id };
  const hn = { 'x-colmena-token': TOKEN, 'x-colmena-session': 'nada' };
  expect(await http(srv.port, 'POST', '/hook', {}, '{}')).toBe(401);
  expect(await http(srv.port, 'POST', '/hook', h, '{roto')).toBe(400);
  expect(await http(srv.port, 'POST', '/hook', hn, JSON.stringify({ session_id: 'nada', hook_event_name: 'Stop' }))).toBe(404);
  expect(await http(srv.port, 'POST', '/hook', { 'x-colmena-token': TOKEN }, JSON.stringify({ session_id: info.id, hook_event_name: 'Stop' }))).toBe(400);
  // /clear: Claude reporta otro session_id, la sesión se identifica por la cabecera
  expect(await http(srv.port, 'POST', '/hook', h, JSON.stringify({ session_id: 'otro', hook_event_name: 'UserPromptSubmit' }))).toBe(204);
  expect(manager.list()[0].status).toBe('trabajando');
  expect(await http(srv.port, 'POST', '/hook', h, JSON.stringify({ session_id: info.id, hook_event_name: 'Stop' }))).toBe(204);
  expect(manager.list()[0].status).toBe('terminado');
  expect(await http(srv.port, 'GET', '/')).toBe(404);
});

test('Host y Origin ajenos se rechazan', async () => {
  const { srv } = await setup();
  expect(await http(srv.port, 'GET', '/', { host: 'evil.com' })).toBe(403);
  await expect(client(srv.port, 'https://evil.com')).rejects.toThrow();
});

test('dos clientes: snapshot inicial, session, output e input', async () => {
  const { srv, ptys, tmp } = await setup();
  const a = await client(srv.port);
  const b = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  expect(a.msgs[0].type).toBe('snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp }));
  const sa = await a.waitFor((m) => m.type === 'session');
  await b.waitFor((m) => m.type === 'session');
  ptys[0].emitData('hola');
  await a.waitFor((m) => m.type === 'output' && m.data === 'hola');
  await b.waitFor((m) => m.type === 'output' && m.data === 'hola');
  b.ws.send(JSON.stringify({ type: 'input', id: sa.session.id, data: 'ls' }));
  await vi.waitFor(() => expect(ptys[0].write).toHaveBeenCalledWith('ls'));
});

test('create con carpeta inexistente: error solo a ese cliente', async () => {
  const { srv } = await setup();
  const a = await client(srv.port);
  const b = await client(srv.port);
  await b.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: join(tmpdir(), 'no-existe-xyz') }));
  await a.waitFor((m) => m.type === 'error');
  await new Promise((r) => setTimeout(r, 50));
  expect(b.msgs.some((m) => m.type === 'error')).toBe(false);
});

test('el orden guardado se respeta, filtra fantasmas y añade faltantes', async () => {
  const { manager, tmp } = await setup();
  const m2 = new SessionManager({ spawn: (() => { throw new Error('x'); }) as Spawn, hooksPath: 'h', mcpPath: 'm', port: 0, token: TOKEN, claudeBin: 'c', opencodeBin: null, agyBin: null, agyDir: 'agy', shell: 's' });
  m2.restore([{ id: 'A', kind: 'terminal', cwd: tmp }, { id: 'B', kind: 'terminal', cwd: tmp }, { id: 'C', kind: 'terminal', cwd: tmp }]);
  const srv = await createServer({ manager: m2, port: 0, token: TOKEN, staticDir: null, memoryDir: join(tmp, 'mem'), stateFile: join(tmp, 'o.json'), recents: [], order: ['B', 'A', 'ghost'], agents: [] });
  cleanups.push(srv.close);
  const c = await client(srv.port);
  const snap = await c.waitFor((m) => m.type === 'snapshot');
  expect(snap.order).toEqual(['B', 'A', 'C']);
  void manager;
});

test('upgrade con Host ajeno se rechaza', async () => {
  const { srv } = await setup();
  const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`, { origin: `http://127.0.0.1:${srv.port}`, headers: { host: `evil.com:${srv.port}` } });
  await new Promise<void>((res, rej) => {
    ws.once('open', () => rej(new Error('abierto')));
    ws.once('error', () => res());
  });
});

test('POST /hook con cuerpo > 64 KB da 413', async () => {
  const { srv } = await setup();
  expect(await http(srv.port, 'POST', '/hook', { 'x-colmena-token': TOKEN }, 'x'.repeat(70_000))).toBe(413);
});

test('create con kind o cwd inválidos da Solicitud no válida', async () => {
  const { srv } = await setup();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'x', cwd: tmpdir() }));
  const e = await a.waitFor((m) => m.type === 'error');
  expect(e.message).toBe('Solicitud no válida');
});

test('rename difunde el nombre a todos y lo guarda', async () => {
  const { srv, tmp } = await setup();
  const a = await client(srv.port);
  const b = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp }));
  const sa = await a.waitFor((m) => m.type === 'session');
  b.ws.send(JSON.stringify({ type: 'rename', id: sa.session.id, name: 'api' }));
  await a.waitFor((m) => m.type === 'session' && m.session.name === 'api');
  await vi.waitFor(() => expect(readFileSync(join(tmp, 's.json'), 'utf8')).toContain('"name": "api"'), { timeout: 2000 });
});

test('rename con name que no es texto se rechaza', async () => {
  const { srv, tmp } = await setup();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp }));
  const sa = await a.waitFor((m) => m.type === 'session');
  a.ws.send(JSON.stringify({ type: 'rename', id: sa.session.id, name: 42 }));
  await a.waitFor((m) => m.type === 'error');
});

test('reorder difunde el orden nuevo a todos los clientes', async () => {
  const { srv, tmp } = await setup();
  const a = await client(srv.port);
  const b = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp }));
  const s1 = await a.waitFor((m) => m.type === 'session');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp }));
  const s2 = await a.waitFor((m) => m.type === 'session' && m.session.id !== s1.session.id);
  const want = [s2.session.id, s1.session.id];
  a.ws.send(JSON.stringify({ type: 'reorder', ids: want }));
  await b.waitFor((m) => m.type === 'snapshot' && m.order.join() === want.join());
});

test('reorder con ids que no son lista se rechaza', async () => {
  const { srv } = await setup();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'reorder', ids: 'x' }));
  await a.waitFor((m) => m.type === 'error');
});

function get(port: number, path: string) {
  return new Promise<{ status: number; type?: string; body: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, headers: { host: `127.0.0.1:${port}` } }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode!, type: res.headers['content-type'], body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('los estáticos no dejan salir de su carpeta (path traversal)', async () => {
  const root = mkdtempSync(join(tmpdir(), 'colmena-static-'));
  const site = join(root, 'dist');
  mkdirSync(site);
  writeFileSync(join(site, 'index.html'), '<p>colmena</p>');
  writeFileSync(join(site, 'abeja.webp'), 'RIFF');
  writeFileSync(join(root, 'secreto.txt'), 'NO-DEBE-SALIR');
  const manager = new SessionManager({ spawn: (() => { throw new Error('sin spawn'); }) as any, hooksPath: 'h.json', mcpPath: 'm.json', port: 0, token: TOKEN, claudeBin: 'c', opencodeBin: null, agyBin: null, agyDir: 'agy', shell: 's' });
  const srv = await createServer({ manager, port: 0, token: TOKEN, staticDir: site, memoryDir: join(root, 'mem'), stateFile: join(root, 's.json'), recents: [], agents: [] });
  cleanups.push(srv.close);
  expect((await get(srv.port, '/')).body).toContain('colmena');
  expect((await get(srv.port, '/abeja.webp')).type).toBe('image/webp');
  for (const path of ['/../secreto.txt', '/%2e%2e/secreto.txt', '/..%5csecreto.txt', '/%2e%2e%2fsecreto.txt']) {
    const res = await get(srv.port, path);
    expect(res.body, path).not.toContain('NO-DEBE-SALIR');
  }
});

test('el origen de Vite solo se acepta en modo desarrollo', async () => {
  const { srv } = await setup();
  await expect(client(srv.port, 'http://localhost:5173')).rejects.toThrow();
  const tmp = mkdtempSync(join(tmpdir(), 'colmena-dev-'));
  const manager = new SessionManager({ spawn: (() => { throw new Error('sin spawn'); }) as any, hooksPath: 'h.json', mcpPath: 'm.json', port: 0, token: TOKEN, claudeBin: 'c', opencodeBin: null, agyBin: null, agyDir: 'agy', shell: 's' });
  const dev = await createServer({ manager, port: 0, token: TOKEN, staticDir: null, devPort: 5173, memoryDir: join(tmp, 'mem'), stateFile: join(tmp, 's.json'), recents: [], agents: [] });
  cleanups.push(dev.close);
  const c = await client(dev.port, 'http://localhost:5173');
  await c.waitFor((m) => m.type === 'snapshot');
});

test('layout se difunde, se guarda y respeta el mínimo de 360×220', async () => {
  const { srv, tmp } = await setup();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp }));
  const s = await a.waitFor((m) => m.type === 'session');
  a.ws.send(JSON.stringify({ type: 'layout', id: s.session.id, layout: { x: 5, y: 6, w: 100, h: 50 } }));
  const got = await a.waitFor((m) => m.type === 'session' && m.session.layout);
  expect(got.session.layout).toEqual({ x: 5, y: 6, w: 360, h: 220 });
  await vi.waitFor(() => expect(readFileSync(join(tmp, 's.json'), 'utf8')).toContain('"layout"'), { timeout: 2000 });
});

test('layout con valores no numéricos se rechaza', async () => {
  const { srv, tmp } = await setup();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp }));
  const s = await a.waitFor((m) => m.type === 'session');
  a.ws.send(JSON.stringify({ type: 'layout', id: s.session.id, layout: { x: 'a', y: 0, w: 400, h: 300 } }));
  await a.waitFor((m) => m.type === 'error');
});

test('memoria: el MCP de una sesión recuerda, busca y el panel lo ve en vivo', async () => {
  const { spawn: spawnProc } = await import('node:child_process');
  const { manager, srv, tmp } = await setup();
  const info = manager.create('claude', tmp);
  const c = await client(srv.port);
  await c.waitFor((m) => m.type === 'notes' && m.notes.length === 0);

  // sin token ni sesión conocida no hay memoria
  expect(await http(srv.port, 'POST', '/memoria', {}, '{}')).toBe(401);
  expect(await http(srv.port, 'POST', '/memoria', { 'x-colmena-token': TOKEN, 'x-colmena-session': 'nada' }, '{"accion":"indice"}')).toBe(404);

  const mcp = spawnProc(process.execPath, [join(import.meta.dirname, '..', 'server', 'memory-mcp.cjs')], {
    env: { ...process.env, COLMENA_PORT: String(srv.port), COLMENA_TOKEN: TOKEN, COLMENA_SESSION: info.id },
  });
  cleanups.push(async () => void mcp.kill());
  const replies = new Map<number, any>();
  let buf = '';
  mcp.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      replies.set(m.id, m);
    }
  });
  let next = 1;
  const rpc = async (method: string, params?: object) => {
    const id = next++;
    mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    await vi.waitFor(() => expect(replies.has(id)).toBe(true), { timeout: 3000 });
    return replies.get(id);
  };

  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  expect(init.result.instructions).toContain('Todavía no hay notas');
  mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  expect((await rpc('tools/list')).result.tools.map((t: any) => t.name)).toEqual(['recordar', 'buscar']);

  const saved = await rpc('tools/call', { name: 'recordar', arguments: { nombre: 'Puerto', descripcion: 'El puerto de Colmena', tipo: 'project', contenido: '4777 por defecto.' } });
  expect(saved.result.isError).toBeUndefined();
  const live = await c.waitFor((m) => m.type === 'notes' && m.notes.length === 1);
  expect(live.notes[0]).toMatchObject({ name: 'puerto', folder: tmp, author: basename(tmp) });

  const found = await rpc('tools/call', { name: 'buscar', arguments: { consulta: 'puerto' } });
  expect(found.result.content[0].text).toContain('4777 por defecto.');
  const bad = await rpc('tools/call', { name: 'recordar', arguments: { nombre: '!!!' } });
  expect(bad.result.isError).toBe(true);
  expect((await rpc('nada/raro')).error.code).toBe(-32601);

  c.ws.send(JSON.stringify({ type: 'deleteNote', name: 'puerto' }));
  await c.waitFor((m) => m.type === 'notes' && m.notes.length === 0 && c.msgs.indexOf(m) > c.msgs.indexOf(live));
});

function gitRepo() {
  const repo = mkdtempSync(join(tmpdir(), 'colmena-git-'));
  execFileSync('git', ['init'], { cwd: repo });
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '--allow-empty', '-m', 'init'], { cwd: repo });
  return repo;
}

test('create con isolate crea el worktree y la sesión corre ahí; el snapshot trae agents', async () => {
  const { srv } = await setup();
  const repo = gitRepo();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: repo, isolate: { branch: 'colmena/claude-1' } }));
  const s = await a.waitFor((m) => m.type === 'session');
  expect(s.session.branch).toBe('colmena/claude-1');
  expect(s.session.worktree).not.toBe(repo);
  expect(s.session.cwd).toBe(s.session.worktree);
  expect(existsSync(s.session.worktree)).toBe(true);
  expect((await a.waitFor((m) => m.type === 'snapshot' && m.sessions.length === 1)).recents[0]).toBe(repo);
});

test('isolate con rama vacía elige la siguiente que git no tiene', async () => {
  const { srv } = await setup();
  const repo = gitRepo();
  execFileSync('git', ['branch', 'colmena/terminal-1'], { cwd: repo }); // rama que quedó de un panel quitado
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: repo, isolate: { branch: '' } }));
  expect((await a.waitFor((m) => m.type === 'session')).session.branch).toBe('colmena/terminal-2');
});

test('el snapshot trae los agentes recibidos', async () => {
  const { srv } = await setup();
  const a = await client(srv.port);
  expect((await a.waitFor((m) => m.type === 'snapshot')).agents).toEqual([]);
});

test('isolate en carpeta sin git o con rama inválida da error', async () => {
  const { srv, tmp } = await setup();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp, isolate: { branch: 'colmena/x-1' } }));
  expect((await a.waitFor((m) => m.type === 'error')).message).toBe('Esta carpeta no usa git. Desmarca «Aislar en su propia rama» para abrirla así.');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: gitRepo(), isolate: { branch: '../x' } }));
  await a.waitFor((m) => m.type === 'error' && m.message.startsWith('Nombre de rama no válido'));
});

test('remove con deleteWorktree: sucio conserva la carpeta con error, limpio la borra', async () => {
  const { srv } = await setup();
  const repo = gitRepo();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: repo, isolate: { branch: 'colmena/claude-1' } }));
  const s = (await a.waitFor((m) => m.type === 'session')).session;
  writeFileSync(join(s.worktree, 'nuevo.txt'), 'x');
  a.ws.send(JSON.stringify({ type: 'remove', id: s.id, deleteWorktree: true }));
  const e = await a.waitFor((m) => m.type === 'error');
  expect(e.message).toContain('cambios sin guardar');
  expect(e.message).toContain('La carpeta quedó en');
  expect(existsSync(s.worktree)).toBe(true);

  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: repo, isolate: { branch: 'colmena/claude-2' } }));
  const s2 = (await a.waitFor((m) => m.type === 'session' && m.session.branch === 'colmena/claude-2')).session;
  a.ws.send(JSON.stringify({ type: 'remove', id: s2.id, deleteWorktree: true }));
  await vi.waitFor(() => expect(existsSync(s2.worktree)).toBe(false), { timeout: 10_000 });
  expect(execFileSync('git', ['branch', '--list', 'colmena/claude-2'], { cwd: repo }).toString()).toContain('colmena/claude-2');
});

test('el gasto de tokens llega en vivo, a quien se conecta después, y un transcript borrado no tumba nada', async () => {
  const { manager, srv, tmp } = await setup();
  const { id } = manager.create('claude', tmp);
  const file = join(tmp, 't.jsonl');
  const usage = { input_tokens: 2, cache_creation_input_tokens: 100, cache_read_input_tokens: 50, output_tokens: 10 };
  writeFileSync(file, JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { id: 'm1', model: 'x', content: [], usage } }) + '\n');
  const a = await client(srv.port);
  const h = { 'x-colmena-token': TOKEN, 'x-colmena-session': id };
  expect(await http(srv.port, 'POST', '/hook', h, JSON.stringify({ session_id: 's', hook_event_name: 'Stop', transcript_path: file }))).toBe(204);
  const m = await a.waitFor((x) => x.type === 'usage');
  expect(m.id).toBe(id);
  expect(m.usage.total).toEqual({ input: 2, cacheWrite: 100, cacheRead: 50, output: 10 });
  expect((await (await client(srv.port)).waitFor((x) => x.type === 'usage')).usage.total.output).toBe(10);
  rmSync(file);
  await (await client(srv.port)).waitFor((x) => x.type === 'snapshot');
  expect(await http(srv.port, 'POST', '/hook', h, JSON.stringify({ session_id: 's', hook_event_name: 'Stop', transcript_path: file }))).toBe(204);
});

test('al pasar la medianoche "hoy" vuelve a cero aunque nadie haga nada', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  try {
    const { manager, srv, tmp } = await setup();
    const { id } = manager.create('claude', tmp);
    const file = join(tmp, 't.jsonl');
    const usage = { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 7 };
    writeFileSync(file, JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { id: 'm1', model: 'x', content: [], usage } }) + '\n');
    const a = await client(srv.port);
    manager.applyHook(id, 'Stop', 's', file);
    expect((await a.waitFor((x) => x.type === 'usage')).usage.today.output).toBe(7);
    vi.setSystemTime(Date.now() + 24 * 3600_000);
    vi.advanceTimersByTime(60_000);
    expect((await a.waitFor((x) => x.type === 'usage' && x.usage.today.output === 0)).usage.total.output).toBe(7);
  } finally {
    vi.useRealTimers();
  }
});

test('el cupo de Gemini llega al conectar y no se consulta más de una vez en 5 minutos', async () => {
  const quota = [{ name: 'Gemini Models', remaining: 0.82, resetsAt: '2026-12-29T02:34:17Z' }];
  const readQuota = vi.fn(async () => quota);
  const { manager, srv, tmp } = await setup({ readQuota });
  const c = await client(srv.port);
  expect((await c.waitFor((x) => x.type === 'quota')).quota).toEqual(quota);
  manager.restore([{ id: 'g', kind: 'agy', cwd: tmp }]);
  for (let i = 0; i < 3; i++) manager.applyHook('g', 'Stop');
  expect(readQuota).toHaveBeenCalledTimes(1);
});

test('sin cupo que mostrar no se manda el mensaje', async () => {
  const { srv } = await setup({ readQuota: async () => [] });
  const c = await client(srv.port);
  await c.waitFor((x) => x.type === 'notes');
  expect(c.msgs.some((x) => x.type === 'quota')).toBe(false);
});

test('una sesión aislada recuerda la carpeta pedida, también al guardar y restaurar', async () => {
  const { srv, tmp } = await setup();
  const repo = gitRepo();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: repo, isolate: { branch: '' } }));
  const s = (await a.waitFor((m) => m.type === 'session')).session;
  expect(s.project).toBe(repo);
  expect(s.cwd).toBe(s.worktree);
  const file = join(tmp, 's.json');
  await vi.waitFor(() => expect(readFileSync(file, 'utf8')).toContain('"project"'), { timeout: 2000 });
  const m2 = new SessionManager({ spawn: (() => { throw new Error('x'); }) as Spawn, hooksPath: 'h', mcpPath: 'm', port: 0, token: TOKEN, claudeBin: 'c', opencodeBin: null, agyBin: null, agyDir: 'agy', shell: 's' });
  m2.restore((await loadState(file)).sessions);
  expect(m2.list()[0]).toMatchObject({ project: repo, cwd: s.worktree });
});

test('si aislar lo decidió Colmena y la carpeta no usa git, se abre sin aislar', async () => {
  const { srv, tmp } = await setup();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp, isolate: { branch: '', auto: true } }));
  const s = (await a.waitFor((m) => m.type === 'session' || m.type === 'error')).session;
  expect(s).toMatchObject({ cwd: tmp });
  expect(s).not.toHaveProperty('worktree');
  expect(s).not.toHaveProperty('project');
});

test('sin aislar no lleva project', async () => {
  const { srv, tmp } = await setup();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: tmp }));
  expect((await a.waitFor((m) => m.type === 'session')).session).not.toHaveProperty('project');
});

// "Abrir de nuevo" crea la terminal en el worktree sin decir de qué repo salió.
test('abrir de nuevo en el worktree de otra sesión conserva el proyecto y no ensucia las recientes', async () => {
  const { manager, srv } = await setup();
  const repo = gitRepo();
  const a = await client(srv.port);
  await a.waitFor((m) => m.type === 'snapshot');
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: repo, isolate: { branch: '' } }));
  const old = (await a.waitFor((m) => m.type === 'session')).session;
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: old.cwd }));
  const again = (await a.waitFor((m) => m.type === 'session' && m.session.id !== old.id)).session;
  expect(again.project).toBe(repo);
  expect((await a.waitFor((m) => m.type === 'snapshot' && m.sessions.length === 2)).recents).toEqual([repo]);

  // una aislada de antes de esta versión no trae project: se lo pregunta a git
  const prev = manager.create('terminal', old.cwd, { worktree: old.cwd });
  manager.remove(old.id);
  manager.remove(again.id);
  a.ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: old.cwd }));
  const third = (await a.waitFor((m) => m.type === 'session' && ![old.id, again.id, prev.id].includes(m.session.id))).session;
  expect(third.project.toLowerCase()).toBe(realpathSync.native(repo).toLowerCase());
});
