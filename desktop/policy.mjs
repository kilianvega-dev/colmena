// Qué puede hacer la ventana. Sin importar electron, para poder probarlo con Vitest.
const parse = (url) => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};

export const isOwn = (url, port) => parse(url)?.origin === new URL(`http://127.0.0.1:${port}`).origin;

export const isExternal = (url) => ['http:', 'https:'].includes(parse(url)?.protocol);

export const allowPermission = (name) => ['notifications', 'clipboard-read', 'clipboard-sanitized-write'].includes(name);

// 16 px de margen: Windows cuenta el borde invisible, y una ventana acoplada queda unos píxeles por fuera.
export const fitsScreen = (b, areas) =>
  ['x', 'y', 'width', 'height'].every((k) => Number.isInteger(b?.[k])) &&
  areas.some((a) =>
    b.x >= a.x - 16 && b.y >= a.y - 16 &&
    b.x + b.width <= a.x + a.width + 16 && b.y + b.height <= a.y + a.height + 16);
