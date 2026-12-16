import type { SessionInfo, SessionKind } from '../server/protocol.ts';

// Rama propuesta: colmena/<agente>-<n>, con el siguiente n que no usa ninguna sesión abierta (git valida el resto).
export function suggestBranch(kind: SessionKind, sessions: SessionInfo[]): string {
  const prefix = `colmena/${kind}-`;
  const used = sessions.map((s) => s.branch ?? '').filter((b) => b.startsWith(prefix)).map((b) => Number(b.slice(prefix.length)) || 0);
  return `${prefix}${Math.max(0, ...used) + 1}`;
}
