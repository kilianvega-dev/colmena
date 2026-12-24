import { execFile } from 'node:child_process';
import type { Quota } from './protocol.ts';

export function parseQuota(stdout: string): Quota[] {
  try {
    return JSON.parse(stdout).command.data.groups.flatMap((g: any) => {
      const buckets = g.buckets.filter((b: any) => typeof b.remaining_fraction === 'number' && typeof b.reset_time === 'string');
      // si un grupo trae varios límites, el que frena primero es el más bajo
      const b = buckets.sort((x: any, y: any) => x.remaining_fraction - y.remaining_fraction)[0];
      return b && typeof g.name === 'string' ? [{ name: g.name, remaining: b.remaining_fraction, resetsAt: b.reset_time }] : [];
    });
  } catch {
    return []; // sin sesión iniciada, sin red o con otro formato
  }
}

// `agy usage` solo consulta: no llama a ningún modelo ni gasta cupo.
export function readQuota(agyBin: string): Promise<Quota[]> {
  return new Promise((resolve) => {
    const child = execFile(agyBin, ['usage', '--json'], { timeout: 15_000, windowsHide: true }, (_, stdout) => resolve(parseQuota(stdout ?? '')));
    child.stdin?.end(); // que nunca se quede esperando una respuesta
  });
}
