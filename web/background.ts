import { useEffect, useRef, useState } from 'react';

export interface Background {
  kind: 'panal' | 'abeja' | 'propia';
  opacity: number; // %
  blur: number; // px
  dim: number; // %: cuánto se mezcla con el negro de la app
}

export const MAX = { opacity: 100, blur: 40, dim: 100 };
export const DEFAULT_BACKGROUND: Background = { kind: 'panal', opacity: 100, blur: 0, dim: 15 };

const KEY = 'colmena.fondo';
const OWN = '/fondo-propio'; // nombre dentro de la caché del navegador, no una ruta del servidor

export function parseBackground(raw: string | null): Background {
  try {
    const saved = JSON.parse(raw ?? '{}');
    const value = (key: keyof typeof MAX) =>
      typeof saved[key] === 'number' ? Math.min(MAX[key], Math.max(0, saved[key])) : DEFAULT_BACKGROUND[key];
    return {
      kind: saved.kind === 'abeja' || saved.kind === 'propia' ? saved.kind : 'panal',
      opacity: value('opacity'),
      blur: value('blur'),
      dim: value('dim'),
    };
  } catch {
    return DEFAULT_BACKGROUND;
  }
}

// La imagen se guarda en este navegador, reducida y recortada al tamaño de la pantalla:
// una foto de celular entera ocuparía cerca de 50 MB de memoria.
async function saveOwn(file: File): Promise<string> {
  const photo = await createImageBitmap(file);
  const [maxW, maxH] = [screen.width * devicePixelRatio, screen.height * devicePixelRatio];
  const scale = Math.min(1, Math.max(maxW / photo.width, maxH / photo.height));
  const [w, h] = [photo.width * scale, photo.height * scale];
  const canvas = new OffscreenCanvas(Math.min(w, maxW), Math.min(h, maxH));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  photo.close();
  const image = await canvas.convertToBlob({ type: 'image/webp', quality: 0.85 });
  await (await caches.open('colmena')).put(OWN, new Response(image));
  return URL.createObjectURL(image);
}

async function readOwn(): Promise<string | undefined> {
  const saved = await caches.match(OWN, { cacheName: 'colmena' });
  return saved && URL.createObjectURL(await saved.blob());
}

export function useBackground() {
  const [background, setBackground] = useState(() => {
    try { return parseBackground(localStorage.getItem(KEY)); } catch { return DEFAULT_BACKGROUND; }
  });
  const [own, setOwn] = useState<string>();
  useEffect(() => { readOwn().then(setOwn, () => { /* sin almacenamiento */ }); }, []);

  const latest = useRef(background); // elegir una imagen tarda, y mientras tanto se pueden mover los controles
  const change = (patch: Partial<Background>) => {
    latest.current = { ...latest.current, ...patch };
    setBackground(latest.current);
    try { localStorage.setItem(KEY, JSON.stringify(latest.current)); } catch { /* sin almacenamiento */ }
  };
  const pick = async (file: File) => {
    const url = await saveOwn(file);
    if (own) URL.revokeObjectURL(own);
    setOwn(url);
    change({ kind: 'propia' });
  };
  return { background, own, change, pick };
}
