import { expect, test } from 'vitest';
import { parseQuota, readQuota } from '../server/quota.ts';

const real = (buckets: unknown) => JSON.stringify({ command: { data: { groups: [{ name: 'Gemini Models', buckets }] } } });

test('lee el cupo de agy usage --json', () => {
  expect(parseQuota(real([{ remaining_fraction: 0.8237, reset_time: '2026-12-29T02:34:17Z' }])))
    .toEqual([{ name: 'Gemini Models', remaining: 0.8237, resetsAt: '2026-12-29T02:34:17Z' }]);
});

test('con varios límites en un grupo manda el más apretado', () => {
  expect(parseQuota(real([{ remaining_fraction: 0.9, reset_time: 'a' }, { remaining_fraction: 0.1, reset_time: 'b' }])))
    .toEqual([{ name: 'Gemini Models', remaining: 0.1, resetsAt: 'b' }]);
});

test('lo que no se entiende da una lista vacía', () => {
  for (const bad of ['', '{}', 'null', real(null), real([{ remaining_fraction: 'x' }]), real([null])]) expect(parseQuota(bad)).toEqual([]);
});

test('un agy que no arranca da una lista vacía', async () => {
  expect(await readQuota('no-existe-este-programa')).toEqual([]);
});
