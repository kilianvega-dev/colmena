// @ts-expect-error: .mjs sin tipos
import { allowPermission, fitsScreen, isExternal, isOwn } from '../desktop/policy.mjs';

test('isOwn: solo el origen exacto de Colmena', () => {
  expect(isOwn('http://127.0.0.1:4777/x', 4777)).toBe(true);
  expect(isOwn('http://127.0.0.1:80/', 80)).toBe(true);
  for (const url of [
    'http://127.0.0.1:4778',
    'http://127.0.0.1.evil.com:4777',
    'http://127.0.0.1:4777@evil.com/',
    'https://127.0.0.1:4777',
    'http://localhost:4777',
    'file:///C:/Windows',
    'about:blank',
    '',
  ]) expect(isOwn(url, 4777), url).toBe(false);
});

test('isExternal: solo http y https van al navegador', () => {
  expect(isExternal('https://example.com')).toBe(true);
  expect(isExternal('http://localhost:5173/')).toBe(true);
  for (const url of ['file:///C:/Windows/System32/calc.exe', 'javascript:alert(1)', 'ms-settings:privacy', 'about:blank', 'no es una url'])
    expect(isExternal(url), url).toBe(false);
});

test('allowPermission: notificaciones y portapapeles, nada más', () => {
  for (const p of ['notifications', 'clipboard-read', 'clipboard-sanitized-write']) expect(allowPermission(p), p).toBe(true);
  for (const p of ['media', 'geolocation', 'openExternal', 'fullscreen']) expect(allowPermission(p), p).toBe(false);
});

test('fitsScreen: descarta la ventana guardada que ya no cabe', () => {
  const laptop = { x: 0, y: 0, width: 1920, height: 1032 };
  const second = { x: 1920, y: 0, width: 2560, height: 1392 };
  const size = { width: 1200, height: 800 };
  expect(fitsScreen({ x: 100, y: 100, ...size }, [laptop])).toBe(true);
  expect(fitsScreen({ x: -7, y: 0, width: 974, height: 1039 }, [laptop])).toBe(true); // acoplada a la mitad: Windows suma 7 px de borde
  expect(fitsScreen({ x: 2500, y: 100, ...size }, [laptop, second])).toBe(true);
  expect(fitsScreen({ x: 2500, y: 100, ...size }, [laptop])).toBe(false); // desconectó el segundo monitor
  expect(fitsScreen({ x: 0, y: 0, width: 2560, height: 1392 }, [laptop])).toBe(false);
  for (const bad of [null, {}, 'x', { x: '1', y: 1, ...size }, { x: 1, y: 1, width: null, height: 5 }]) expect(fitsScreen(bad, [laptop])).toBe(false);
});
