import { boundsOf, nextFreeSpot } from '../web/canvas-layout.ts';

const L = (x: number, y: number, w = 640, h = 400) => ({ x, y, w, h });

test('sin paneles, el primer hueco es el origen', () => {
  expect(nextFreeSpot([])).toEqual(L(0, 0));
});

test('salta al siguiente hueco de la fila (640 + 40 de separación)', () => {
  expect(nextFreeSpot([L(0, 0)])).toEqual(L(680, 0));
});

test('con la fila de 3 llena, baja a la siguiente', () => {
  expect(nextFreeSpot([L(0, 0), L(680, 0), L(1360, 0)])).toEqual(L(0, 440));
});

test('un panel movido a mano que tapa un hueco hace que se salte ese hueco', () => {
  expect(nextFreeSpot([L(0, 0), L(700, 50, 400, 300)])).toEqual(L(1360, 0));
});

test('usa el tamaño pedido', () => {
  expect(nextFreeSpot([], 400, 300)).toEqual(L(0, 0, 400, 300));
});

test('boundsOf encierra todos los paneles, también con posiciones negativas', () => {
  expect(boundsOf([L(-100, 50), L(680, 440, 400, 300)])).toEqual({ x: -100, y: 50, width: 1180, height: 690 });
});
