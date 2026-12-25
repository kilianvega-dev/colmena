import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_BACKGROUND, parseBackground } from '../web/background.ts';
import type { Background } from '../web/background.ts';
import { Backdrop } from '../web/Backdrop.tsx';

const backdrop = (background: Background, own?: string) => renderToStaticMarkup(<Backdrop background={background} own={own} />);

test('sin nada guardado, o con algo roto, queda el panal de siempre', () => {
  for (const raw of [null, '', 'no es json', 'null', '7', '[]', '{"kind":"otra"}']) {
    expect(parseBackground(raw), String(raw)).toEqual(DEFAULT_BACKGROUND);
  }
  expect(DEFAULT_BACKGROUND.kind).toBe('panal');
});

test('lo guardado vuelve igual', () => {
  const saved: Background = { kind: 'abeja', opacity: 60, blur: 12, dim: 35 };
  expect(parseBackground(JSON.stringify(saved))).toEqual(saved);
});

test('un valor fuera de rango se recorta y uno que no es número vuelve al de fábrica', () => {
  expect(parseBackground('{"kind":"propia","opacity":900,"blur":-3,"dim":"mucho"}'))
    .toEqual({ kind: 'propia', opacity: 100, blur: 0, dim: DEFAULT_BACKGROUND.dim });
});

test('con el panal no se agrega ninguna capa', () => {
  expect(backdrop(DEFAULT_BACKGROUND, 'blob:mia')).toBe('');
});

test('la capa lleva la imagen elegida con su opacidad, desenfoque y oscurecimiento', () => {
  const html = backdrop({ kind: 'propia', opacity: 60, blur: 12, dim: 35 }, 'blob:mia');
  for (const css of ['blob:mia', 'opacity:0.6', 'blur(12px)', '35%']) expect(html).toContain(css);
  expect(backdrop({ kind: 'abeja', opacity: 100, blur: 0, dim: 15 })).toContain('abeja');
});

test('si la imagen propia ya no está, queda la cera sin romper nada', () => {
  expect(backdrop({ ...DEFAULT_BACKGROUND, kind: 'propia' })).not.toContain('url(');
});
