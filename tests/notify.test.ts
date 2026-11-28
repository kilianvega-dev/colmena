import { describe, expect, it } from 'vitest';
import { firstWaiting, titleFor, waitingCount } from '../web/notify.ts';
import type { SessionInfo } from '../server/protocol.ts';

const s = (id: string, status: SessionInfo['status']): SessionInfo => ({ id, kind: 'claude', cwd: 'C:/x', status, exitCode: null });

describe('notify', () => {
  it('titleFor', () => {
    expect(titleFor(0)).toBe('Colmena');
    expect(titleFor(2)).toBe('(2) Colmena');
  });
  it('waitingCount cuenta solo esperando', () => {
    expect(waitingCount([s('a', 'esperando'), s('b', 'trabajando'), s('c', 'esperando')])).toBe(2);
  });
});

test('firstWaiting: el primero que espera según el orden de la cuadrícula', () => {
  const s = (id: string, status: string) => ({ id, kind: 'claude', cwd: 'x', status, exitCode: null }) as any;
  const sessions = [s('c', 'esperando'), s('a', 'trabajando'), s('b', 'esperando')];
  expect(firstWaiting(sessions, ['a', 'b', 'c'])).toBe('b');
  expect(firstWaiting([s('a', 'terminado')], ['a'])).toBeNull();
});
