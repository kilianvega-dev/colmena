import type { Layout } from '../server/protocol.ts';

const GAP = 40;
const COLS = 3;

const overlaps = (a: Layout, b: Layout) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Rectángulo que encierra todos los paneles (al menos uno).
export function boundsOf(layouts: Layout[]): { x: number; y: number; width: number; height: number } {
  const x = Math.min(...layouts.map((l) => l.x));
  const y = Math.min(...layouts.map((l) => l.y));
  return { x, y, width: Math.max(...layouts.map((l) => l.x + l.w)) - x, height: Math.max(...layouts.map((l) => l.y + l.h)) - y };
}

// Recorre huecos de w×h en filas de 3 y devuelve el primero que no tapa ningún panel.
export function nextFreeSpot(layouts: Layout[], w = 640, h = 400): Layout {
  for (let i = 0; ; i++) {
    const spot = { x: (i % COLS) * (w + GAP), y: Math.floor(i / COLS) * (h + GAP), w, h };
    if (!layouts.some((l) => overlaps(spot, l))) return spot;
  }
}
