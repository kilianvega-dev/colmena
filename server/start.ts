import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer as createProbe } from 'node:net';
import { join } from 'node:path';
import * as pty from 'node-pty';
import { SessionManager } from './sessions.ts';
import type { Spawn } from './sessions.ts';
import { writeAgyDir, writeHooksFile, writeMcpFile } from './hooks.ts';
import { detectAgents } from './agents.ts';
import { loadState } from './store.ts';
import { createServer } from './server.ts';
import { readQuota } from './quota.ts';

export interface Colmena {
  port: number;
  live(): number; // sesiones con proceso vivo
  close(): Promise<void>;
}

// node-pty en Windows no resuelve el PATH: hay que darle la ruta completa.
export function resolveOnPath(name: string): string | null {
  try {
    // windowsHide: la app de escritorio no tiene consola y cada where.exe abriría una por un instante
    const lines = execFileSync(process.platform === 'win32' ? 'where.exe' : 'which', [name], { encoding: 'utf8', windowsHide: true })
      .split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    // npm deja junto al .cmd un script de sh sin extensión, que where.exe lista primero y Windows no puede ejecutar
    const found = lines.find((l) => /\.exe$/i.test(l)) ?? lines.find((l) => /\.(cmd|bat)$/i.test(l)) ?? lines[0];
    if (found) return found;
  } catch { /* no está en el PATH */ }
  return null;
}

// Lanza EADDRINUSE si otro proceso ya escucha ahí.
async function assertPortFree(port: number): Promise<void> {
  const probe = createProbe();
  await new Promise<void>((res, rej) => {
    probe.once('error', rej);
    probe.listen(port, '127.0.0.1', res);
  });
  await new Promise((res) => probe.close(res));
}

export async function start({ port, dataDir }: { port: number; dataDir: string }): Promise<Colmena> {
  // Antes de escribir nada: si hay otra Colmena abierta, está usando los archivos de dataDir.
  await assertPortFree(port);

  const stateFile = join(dataDir, 'state.json');
  const token = randomBytes(24).toString('hex');

  const claudeBin = process.env.COLMENA_CLAUDE ?? resolveOnPath('claude');
  if (!claudeBin) console.error('No se encontró claude en el PATH. Instala Claude Code o define COLMENA_CLAUDE.');
  const desktopOpencode = join(process.env.LOCALAPPDATA ?? '', 'Programs', 'ai.opencode.desktop', 'resources', 'opencode-cli.exe');
  const opencodeBin = (process.env.LOCALAPPDATA && existsSync(desktopOpencode) ? desktopOpencode : null) ?? resolveOnPath('opencode');
  const agyBin = resolveOnPath('agy');
  const agents = detectAgents({ claudeBin, opencodeBin, agyBin });

  const spawn: Spawn = (file, args, { cwd, env, cols, rows }) =>
    pty.spawn(file, args, { name: 'xterm-256color', cwd, env, cols, rows, useConpty: true });

  const hooksPath = await writeHooksFile(dataDir);
  const mcpPath = await writeMcpFile(dataDir);
  const agyDir = await writeAgyDir(dataDir);
  const state = await loadState(stateFile);
  const manager = new SessionManager({
    spawn,
    hooksPath,
    mcpPath,
    port,
    token,
    claudeBin: claudeBin ?? 'claude',
    opencodeBin,
    agyBin,
    agyDir,
    shell: process.platform === 'win32' ? 'powershell.exe' : (process.env.SHELL ?? 'sh'),
  });
  manager.restore(state.sessions);

  const staticDir = join(import.meta.dirname, '..', 'dist');
  const srv = await createServer({
    manager,
    port,
    token,
    staticDir: existsSync(staticDir) ? staticDir : null,
    devPort: process.env.COLMENA_DEV === '1' ? 5173 : undefined,
    stateFile,
    recents: state.recents,
    order: state.order,
    memoryDir: join(dataDir, 'memoria'),
    agents,
    readQuota: agyBin ? () => readQuota(agyBin) : undefined,
  });

  return {
    port: srv.port,
    live: () => manager.list().filter((s) => s.status !== 'cerrado').length,
    async close() {
      await manager.killAll();
      await srv.close(); // también guarda el estado
    },
  };
}
