import { Asterisk, Braces, Sparkle, SquareTerminal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { SessionInfo, SessionKind } from '../server/protocol.ts';

// El miel es de Colmena y de "te espera"; cada agente lleva su propio color (íconos genéricos, no logos).
export const AGENT_UI: Record<SessionKind, { label: string; Icon: LucideIcon; color: string }> = {
  claude: { label: 'Claude Code', Icon: Asterisk, color: '#e07a5f' },
  agy: { label: 'Antigravity', Icon: Sparkle, color: '#7aa2f7' },
  opencode: { label: 'OpenCode', Icon: Braces, color: '#5ec4b6' },
  custom: { label: 'Otro comando', Icon: SquareTerminal, color: '#a8a29e' },
  terminal: { label: 'Terminal', Icon: SquareTerminal, color: '#a8a29e' },
};

// Claude y Antigravity informan su estado por hooks; los demás se ven como abierta/cerrada.
export const hasLiveStatus = (kind: SessionKind) => kind === 'claude' || kind === 'agy';

export const statusLabel = ({ kind, status }: SessionInfo): string =>
  hasLiveStatus(kind) ? status : status === 'cerrado' ? 'cerrada' : 'abierta';

// Color del punto de cada estado; "esperando" es el único con fondo miel.
export const DOT: Record<string, string> = {
  abierta: 'bg-emerald-400',
  terminado: 'bg-emerald-400',
  iniciando: 'bg-sky-400',
  trabajando: 'bg-amber-400 latido',
  esperando: 'bg-primary-foreground',
  cerrado: 'bg-stone-500',
  cerrada: 'bg-stone-500',
};
