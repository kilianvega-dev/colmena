#!/usr/bin/env node
import { homedir } from 'node:os';
import { join } from 'node:path';
import { start } from './start.ts';
import type { Colmena } from './start.ts';

const dataDir = join(process.env.APPDATA ?? homedir(), 'colmena');
const port = Number(process.env.COLMENA_PORT ?? 4777);
// 0 elegiría un puerto al azar que los hooks no conocerían; NaN o fuera de rango rompe el listen.
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`COLMENA_PORT debe ser un número entre 1 y 65535 (recibido: "${process.env.COLMENA_PORT}").`);
  process.exit(1);
}

let colmena: Colmena;
try {
  colmena = await start({ port, dataDir });
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
  console.error(`Colmena ya está abierta en http://127.0.0.1:${port}, o ese puerto lo usa otro programa.
Si es Colmena, úsala ahí o ciérrala antes: dos a la vez se pisan las sesiones guardadas. Si es otro programa, define COLMENA_PORT con otro puerto.`);
  process.exit(1);
}
console.log(`Colmena en http://127.0.0.1:${colmena.port}`);

let closing = false;
const shutdown = async () => {
  if (closing) return;
  closing = true;
  await colmena.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGHUP', shutdown);
