import { EventEmitter } from 'node:events';
// @ts-expect-error: .mjs sin tipos
import { updateReady } from '../desktop/updates.mjs';

const HOUR = 3_600_000;
const fake = (check: () => Promise<unknown>) =>
  Object.assign(new EventEmitter(), { autoInstallOnAppQuit: true, checkForUpdates: vi.fn(check) });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test('busca al abrir, avisa con la versión ya descargada y deja de buscar', async () => {
  const updater = fake(async () => ({ downloadPromise: Promise.resolve() }));
  const ready = updateReady(updater);
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
  updater.emit('update-downloaded', { version: '0.7.0', downloadedFile: 'C:/x/nueva.exe', releaseNotes: '' });
  await expect(ready).resolves.toEqual({ version: '0.7.0', downloadedFile: 'C:/x/nueva.exe' });
  await vi.advanceTimersByTimeAsync(24 * HOUR);
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
});

test('nunca instala por su cuenta al cerrar la app', () => {
  const updater = fake(async () => null);
  void updateReady(updater);
  expect(updater.autoInstallOnAppQuit).toBe(false);
});

test('sin internet, o si la descarga se corta, calla y vuelve a intentar', async () => {
  const offline = new Error('net::ERR_INTERNET_DISCONNECTED');
  const updater = fake(async () => { updater.emit('error', offline); throw offline; }); // así falla electron-updater: evento y promesa
  const seen = vi.fn();
  void updateReady(updater).then(seen);
  await vi.advanceTimersByTimeAsync(4 * HOUR);
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  updater.checkForUpdates.mockImplementation(async () => ({ downloadPromise: Promise.reject(offline) }));
  await vi.advanceTimersByTimeAsync(4 * HOUR);
  expect(updater.checkForUpdates).toHaveBeenCalledTimes(3);
  expect(seen).not.toHaveBeenCalled();
});
