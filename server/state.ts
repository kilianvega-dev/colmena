import type { SessionStatus } from './protocol.ts';

const porEvento = new Map<string, SessionStatus>([
  ['SessionStart', 'iniciando'],
  ['UserPromptSubmit', 'trabajando'],
  ['PreInvocation', 'trabajando'], // agy: antes de cada llamada al modelo
  ['PreToolUse', 'trabajando'],
  ['Notification', 'esperando'],
  ['Stop', 'terminado'],
  ['PostToolUse', 'trabajando'],
]);

// cerrado lo pone solo la salida del pty (no SessionEnd: /clear lo dispara con Claude vivo); solo sale con "reanudar" (Tarea 6), así que los hooks no lo cambian
export function nextStatus(current: SessionStatus, hookEvent: string): SessionStatus {
  if (current === 'cerrado') return 'cerrado';
  return porEvento.get(hookEvent) ?? current;
}
