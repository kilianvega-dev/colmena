import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { UsageReader } from '../server/usage.ts';

let dir: string;
let file: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'colmena-uso-'));
  file = join(dir, 's.jsonl');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const line = (o: unknown) => JSON.stringify(o) + '\n';
// [entrada, escritura de caché, lectura de caché, salida]
const msg = (id: string, [input, write, read, output]: number[], extra: { model?: string; timestamp?: string; content?: unknown[] } = {}) => line({
  type: 'assistant',
  timestamp: extra.timestamp ?? '2026-12-23T15:00:00.000Z',
  message: {
    id, model: extra.model ?? 'claude-opus-5-6', content: extra.content ?? [],
    usage: { input_tokens: input, cache_creation_input_tokens: write, cache_read_input_tokens: read, output_tokens: output },
  },
});
const result = (id: string, content: unknown) => line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });
const use = (id: string, name: string) => ({ type: 'tool_use', id, name });

test('cuenta una sola vez un message.id repetido', async () => {
  const m1 = msg('m1', [2, 100, 50, 10]);
  await writeFile(file, m1 + m1 + m1 + msg('m2', [2, 0, 150, 5]));
  const u = await new UsageReader('claude').read([file]);
  expect(u?.total).toEqual({ input: 4, cacheWrite: 100, cacheRead: 200, output: 15 });
  expect(u?.byModel).toEqual({ 'claude-opus-5-6': u?.total });
});

test('un mensaje copiado en dos transcripts de la misma sesión cuenta una vez', async () => {
  const other = join(dir, 't.jsonl');
  await writeFile(file, msg('m1', [1, 0, 0, 1]));
  await writeFile(other, msg('m1', [1, 0, 0, 1]) + msg('m2', [1, 0, 0, 1]));
  expect((await new UsageReader('claude').read([file, other]))?.total.input).toBe(2);
});

test('ignora <synthetic> y las líneas que no son JSON', async () => {
  await writeFile(file, 'esto no es json\nnull\n5\n' + msg('s', [9, 9, 9, 9], { model: '<synthetic>' }) + msg('m1', [1, 0, 0, 1]));
  expect((await new UsageReader('claude').read([file]))?.total).toEqual({ input: 1, cacheWrite: 0, cacheRead: 0, output: 1 });
});

test('lee solo lo nuevo y espera a que la línea se complete', async () => {
  const reader = new UsageReader('claude');
  // la ñ ocupa dos bytes: el corte cae justo en la mitad
  const second = Buffer.from(msg('m2', [1, 0, 0, 1], { content: [{ type: 'text', text: 'ñ' }] }));
  const cut = second.indexOf(0xc3) + 1;
  await writeFile(file, Buffer.concat([Buffer.from(msg('m1', [1, 0, 0, 1])), second.subarray(0, cut)]));
  expect((await reader.read([file]))?.total.input).toBe(1);
  await appendFile(file, second.subarray(cut));
  expect((await reader.read([file]))?.total.input).toBe(2);
  expect((await reader.read([file]))?.total.input).toBe(2);
});

test('si el archivo se achica, empieza de nuevo', async () => {
  const reader = new UsageReader('claude');
  await writeFile(file, msg('m1', [1, 0, 0, 1]) + msg('m2', [1, 0, 0, 1]));
  await reader.read([file]);
  await writeFile(file, msg('m3', [7, 0, 0, 1]));
  expect((await reader.read([file]))?.total.input).toBe(7);
});

test('suma los subagentes en total y aparte', async () => {
  await mkdir(join(dir, 's', 'subagents'), { recursive: true });
  await writeFile(file, msg('m1', [1, 0, 0, 1]));
  await writeFile(join(dir, 's', 'subagents', 'agent-1.jsonl'), msg('a1', [10, 0, 0, 5]));
  const u = await new UsageReader('claude').read([file]);
  expect(u?.total).toEqual({ input: 11, cacheWrite: 0, cacheRead: 0, output: 6 });
  expect(u?.subagents).toEqual({ input: 10, cacheWrite: 0, cacheRead: 0, output: 5 });
});

test('hoy solo cuenta mensajes del día local de now', async () => {
  const now = new Date(2026, 11, 23, 12);
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
  await writeFile(file, msg('ayer', [1, 0, 0, 0], { timestamp: at(22, 23) }) + msg('hoy', [2, 0, 0, 0], { timestamp: at(23, 0) }) + msg('sin', [4, 0, 0, 0], { timestamp: 'nada' }));
  const u = await new UsageReader('claude').read([file], now);
  expect(u?.total.input).toBe(7);
  expect(u?.today.input).toBe(2);
});

test('no cuenta imágenes en el tamaño de los resultados', async () => {
  await writeFile(file,
    msg('m1', [1, 0, 0, 1], { content: [use('t1', 'Read'), use('t2', 'Bash')] })
    + result('t1', [{ type: 'image', source: { data: 'x'.repeat(10_000) } }, { type: 'text', text: 'y'.repeat(400) }])
    + result('t2', 'z'.repeat(80)));
  const u = await new UsageReader('claude').read([file]);
  expect(u?.biggest[0]).toEqual({ name: 'Read', tokens: 100 });
  expect(u?.tools).toEqual([{ name: 'Read', tokens: 100 }, { name: 'Bash', tokens: 20 }]);
});

test('startShare: parte de la entrada que ya venía en la primera llamada', async () => {
  const reader = new UsageReader('claude');
  await writeFile(file, msg('m1', [40, 30, 30, 1]));
  expect((await reader.read([file]))?.startShare).toBeNull();
  await appendFile(file, msg('m2', [100, 0, 200, 1]));
  expect((await reader.read([file]))?.startShare).toBe(0.5);
});

test('lee agy', async () => {
  const row = (step_index: number, input_tokens: number, cache_read_tokens: number, output_tokens: number) =>
    line({ step_index, model: 'gemini-4-hydrogen-low', created_at: '2026-12-23T15:00:00Z', input_tokens, cache_read_tokens, output_tokens });
  await writeFile(file, line({ step_index: 0, type: 'USER_INPUT' }) + row(1, 15836, 0, 104) + row(2, 2351, 13626, 64));
  const u = await new UsageReader('agy').read([file]);
  expect(u?.total).toEqual({ input: 18187, cacheWrite: 0, cacheRead: 13626, output: 168 });
  expect(u?.tools).toEqual([]);
  expect(Object.keys(u?.byModel ?? {})).toEqual(['gemini-4-hydrogen-low']);
});

test('ruta inexistente devuelve null; una buena y una inexistente devuelve la buena', async () => {
  const missing = join(dir, 'no.jsonl');
  const reader = new UsageReader('claude');
  expect(await reader.read([missing])).toBeNull();
  await writeFile(file, msg('m1', [3, 0, 0, 1]));
  expect((await reader.read([missing, file]))?.total.input).toBe(3);
  await rm(file);
  expect(await reader.read([file])).toBeNull();
});
