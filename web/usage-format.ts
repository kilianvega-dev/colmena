import type { Tokens } from '../server/protocol.ts';

// Lo nuevo que procesó el modelo; releer la caché va aparte porque cuesta mucho menos.
export const spent = (t: Tokens): number => t.input + t.cacheWrite + t.output;

export const cacheShare = (t: Tokens): number => {
  const all = t.input + t.cacheWrite + t.cacheRead;
  return all ? t.cacheRead / all : 0;
};

const short = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 1, useGrouping: false });

export function formatTokens(n: number): string {
  if (n < 1000) return String(Math.round(n));
  if (n < 999_950) return `${short(n / 1000)} k`;
  return `${short(n / 1_000_000)} M`;
}
