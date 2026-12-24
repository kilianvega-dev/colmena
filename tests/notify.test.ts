import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstWaiting, notifyWaiting, titleFor, waitingCount } from '../web/notify.ts';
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

describe('clic en la notificación', () => {
  const click = (win: object) => {
    const made: any[] = [];
    vi.stubGlobal('Notification', class { static permission = 'granted'; onclick?: () => void; close = vi.fn(); constructor() { made.push(this); } });
    vi.stubGlobal('window', win);
    const onOpen = vi.fn();
    notifyWaiting(s('a', 'esperando'), onOpen);
    expect(onOpen).not.toHaveBeenCalled();
    made[0].onclick();
    expect(made[0].close).toHaveBeenCalled();
    expect(onOpen).toHaveBeenCalledWith('a');
  };
  afterEach(() => vi.unstubAllGlobals());

  it('en el navegador trae la pestaña y lleva a la sesión', () => {
    const win = { focus: vi.fn() };
    click(win);
    expect(win.focus).toHaveBeenCalled();
  });
  it('en la app de escritorio pide mostrar la ventana, que puede estar minimizada', () => {
    const win = { focus: vi.fn(), colmenaApp: { show: vi.fn() } };
    click(win);
    expect(win.colmenaApp.show).toHaveBeenCalled();
  });
});

test('firstWaiting:el primero que espera según el orden de la cuadrícula', () => {
  const s = (id: string, status: string) => ({ id, kind: 'claude', cwd: 'x', status, exitCode: null }) as any;
  const sessions = [s('c', 'esperando'), s('a', 'trabajando'), s('b', 'esperando')];
  expect(firstWaiting(sessions, ['a', 'b', 'c'])).toBe('b');
  expect(firstWaiting([s('a', 'terminado')], ['a'])).toBeNull();
});
