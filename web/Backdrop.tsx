import abeja from './abeja.webp';
import type { Background } from './background.ts';

interface Props {
  background: Background;
  own?: string;
}

// Capa quieta detrás de la cuadrícula y del lienzo. Con el panal no existe: el lienzo pinta su propia cera.
export function Backdrop({ background: { kind, opacity, blur, dim }, own }: Props) {
  if (kind === 'panal') return null;
  const [image, x] = kind === 'abeja' ? [abeja, '80%'] : [own, '50%']; // la cara de la abeja está a la derecha
  const shade = `rgb(12 10 9 / ${dim}%)`;
  return (
    <div className="fondo cera absolute inset-0 -z-10 overflow-hidden" aria-hidden>
      {image && (
        <div
          className="absolute"
          style={{
            inset: -2 * blur, // desenfocar aclara los bordes: la imagen sobresale y se recorta
            opacity: opacity / 100,
            filter: blur ? `blur(${blur}px)` : undefined,
            background: `linear-gradient(${shade}, ${shade}), url("${image}") ${x} / cover`,
          }}
        />
      )}
    </div>
  );
}
