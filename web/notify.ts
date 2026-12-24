import type { SessionInfo } from '../server/protocol.ts';

export const waitingCount = (sessions: SessionInfo[]): number =>
  sessions.filter((s) => s.status === 'esperando').length;

export const titleFor = (count: number): string => (count > 0 ? `(${count}) Colmena` : 'Colmena');

declare global {
  // solo en la app de escritorio: desktop/preload.cjs
  interface Window { colmenaApp?: { show(): void; updateReady(): Promise<string>; update(): void } }
}

// Los globals del navegador solo se tocan dentro de la función, para poder importar el archivo en Vitest.
export function notifyWaiting(s: SessionInfo, onOpen: (id: string) => void): void {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    osc.onended = () => void ctx.close();
  } catch { /* sin audio disponible */ }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const name = s.name ?? s.cwd.split(/[\\/]/).filter(Boolean).pop() ?? s.cwd;
    const n = new Notification('Colmena', { body: `${name} está esperando` });
    n.onclick = () => {
      n.close();
      window.focus();
      window.colmenaApp?.show(); // en la app, focus() no restaura una ventana minimizada
      onOpen(s.id);
    };
  }
}

// El primer panel que espera, en el orden de la cuadrícula: a ese salta el contador "N te esperan".
export function firstWaiting(sessions: SessionInfo[], ids: string[]): string | null {
  const waiting = new Set(sessions.filter((s) => s.status === 'esperando').map((s) => s.id));
  return ids.find((id) => waiting.has(id)) ?? null;
}
