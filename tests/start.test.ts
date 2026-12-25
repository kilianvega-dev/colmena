import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import WebSocket from 'ws';
import { resolveOnPath, start } from '../server/start.ts';
import type { Colmena } from '../server/start.ts';

const open: Colmena[] = [];
afterEach(async () => {
  while (open.length) await open.pop()!.close();
});

const tmp = () => mkdtempSync(join(tmpdir(), 'colmena-start-'));
async function run(port: number, dataDir: string) {
  const c = await start({ port, dataDir });
  open.push(c);
  return c;
}

test('sirve la página y solo cuenta las sesiones con proceso vivo', async () => {
  const dir = tmp();
  const saved = { id: 'a', kind: 'terminal', cwd: dir };
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ sessions: [saved], order: ['a'], recents: [] }));
  const c = await run(0, dir);
  const res = await fetch(`http://127.0.0.1:${c.port}/`);
  expect(res.status).toBe(existsSync(join(import.meta.dirname, '..', 'dist')) ? 200 : 404);
  expect(c.live()).toBe(0); // la guardada está cerrada

  const origin = `http://127.0.0.1:${c.port}`;
  const ws = new WebSocket(`ws://127.0.0.1:${c.port}/ws`, { origin });
  await new Promise((r) => ws.once('open', r));
  ws.send(JSON.stringify({ type: 'create', kind: 'terminal', cwd: dir }));
  await vi.waitFor(() => expect(c.live()).toBe(1), 5000);
  await open.pop()!.close();
  expect(c.live()).toBe(0);
}, 20_000);

test('con el puerto ocupado falla sin tocar los archivos de la Colmena abierta', async () => {
  const dir = tmp();
  const first = await run(0, dir);
  const files = ['state.json', 'hooks.json', 'mcp.json'].map((f) => join(dir, f));
  for (const f of files) writeFileSync(f, 'de la otra');
  await expect(start({ port: first.port, dataDir: dir })).rejects.toMatchObject({ code: 'EADDRINUSE' });
  await new Promise((r) => setTimeout(r, 400)); // el guardado espera 300 ms
  expect(files.map((f) => readFileSync(f, 'utf8'))).toEqual(['de la otra', 'de la otra', 'de la otra']);
  expect(existsSync(join(dir, 'state.json.bak'))).toBe(false);
}, 20_000);

test('con otra Colmena abierta, npx no aconseja cambiar el puerto: dos a la vez se pisan los datos', async () => {
  const dir = tmp();
  const { port } = await run(0, dir);
  const r = spawnSync(process.execPath, ['server/index.ts'], {
    cwd: join(import.meta.dirname, '..'), encoding: 'utf8', env: { ...process.env, APPDATA: dir, COLMENA_PORT: String(port) },
  });
  expect(r.status).toBe(1);
  expect(r.stderr).toContain(`Colmena ya está abierta en http://127.0.0.1:${port}`);
  expect(r.stderr).not.toContain('Cambia COLMENA_PORT.');
}, 20_000);

test('close() deja libre el puerto', async () => {
  const dir = tmp();
  const { port } = await run(0, dir);
  await open.pop()!.close();
  expect((await run(port, dir)).port).toBe(port);
}, 20_000);

test('resolveOnPath da la ruta completa o null', () => {
  expect(existsSync(resolveOnPath('node')!)).toBe(true);
  expect(resolveOnPath('colmena-no-existe')).toBeNull();
});

test.runIf(process.platform === 'win32')('resolveOnPath elige el .cmd de un programa instalado con npm, no su script de sh', () => {
  const dir = tmp();
  for (const f of ['colmena-npm', 'colmena-npm.cmd', 'colmena-npm.ps1']) writeFileSync(join(dir, f), '');
  vi.stubEnv('PATH', `${dir};${process.env.PATH}`);
  // solo el nombre: where.exe devuelve la ruta larga aunque el PATH traiga la corta (RUNNER~1)
  expect(basename(resolveOnPath('colmena-npm')!)).toBe('colmena-npm.cmd');
  vi.unstubAllEnvs();
});
