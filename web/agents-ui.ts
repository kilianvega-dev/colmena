import { Asterisk, Braces, Sparkle, SquareTerminal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { SessionKind } from '../server/protocol.ts';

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
