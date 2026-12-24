import { mkdtemp, readFile, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadState, saveState, addRecent } from '../server/store.ts';

const tmp = async () => join(await mkdtemp(join(tmpdir(), 'colmena-')), 'sub', 'state.json');

describe('store', () => {
  it('guarda y carga lo mismo', async () => {
    const f = await tmp();
    const s = { sessions: [{ id: 'a', kind: 'claude' as const, cwd: 'C:\\a' }], order: ['a'], recents: ['C:\\a'] };
    await saveState(f, s);
    expect(await loadState(f)).toEqual(s);
  });
  it('archivo ausente da estado vacío sin .bak', async () => {
    const f = await tmp();
    expect(await loadState(f)).toEqual({ sessions: [], order: [], recents: [] });
    await expect(access(f + '.bak')).rejects.toThrow();
  });
  it('archivo roto da estado vacío y deja .bak', async () => {
    const f = await tmp();
    await saveState(f, { sessions: [], order: [], recents: [] });
    await writeFile(f, '{roto');
    expect(await loadState(f)).toEqual({ sessions: [], order: [], recents: [] });
    expect(await readFile(f + '.bak', 'utf8')).toBe('{roto');
  });
  it('forma incorrecta se trata como roto', async () => {
    const f = await tmp();
    await saveState(f, { sessions: [], order: [], recents: [] });
    await writeFile(f, '{"sessions":1}');
    expect(await loadState(f)).toEqual({ sessions: [], order: [], recents: [] });
    expect(await readFile(f + '.bak', 'utf8')).toBe('{"sessions":1}');
  });
  it('descarta sesiones mal formadas y conserva las buenas', async () => {
    const f = await tmp();
    await saveState(f, { sessions: [], order: [], recents: [] });
    const good = { id: 'a', kind: 'claude', cwd: 'C:\\a', name: 'api', resumeId: 'r' };
    await writeFile(f, JSON.stringify({
      sessions: [good, { kind: 'claude', cwd: 'C:\\b' }, { id: 'c', kind: 'otro', cwd: 'C:\\c' }, { id: 'd', kind: 'terminal', cwd: 5 }, null],
      order: ['a', 3],
      recents: ['C:\\a', {}],
    }));
    expect(await loadState(f)).toEqual({ sessions: [good], order: ['a'], recents: ['C:\\a'] });
  });
  it('addRecent', () => {
    expect(addRecent(['C:\\a', 'C:\\B'], 'c:\\b')).toEqual(['c:\\b', 'C:\\a']);
    const r = Array.from({ length: 11 }, (_, i) => 'C:\\d' + i).reduce<string[]>((a, c) => addRecent(a, c), []);
    expect(r).toHaveLength(10);
  });
});

describe('layout guardado', () => {
  it('conserva un layout válido y descarta uno inválido sin perder la sesión', async () => {
    const f = await tmp();
    await saveState(f, { sessions: [], order: [], recents: [] });
    const ok = { id: 'a', kind: 'claude', cwd: 'C:\a', layout: { x: 10, y: 20, w: 640, h: 400 } };
    await writeFile(f, JSON.stringify({
      sessions: [ok, { id: 'b', kind: 'terminal', cwd: 'C:\b', layout: { x: 'a', y: 0, w: 1, h: 1 } }],
      order: [], recents: [],
    }));
    const s = await loadState(f);
    expect(s.sessions[0]).toEqual(ok);
    expect(s.sessions[1]).toEqual({ id: 'b', kind: 'terminal', cwd: 'C:\b' });
  });
});

describe('campos multiagente', () => {
  it('un estado viejo carga; opencode con branch se conserva; kind desconocido se descarta; campos no texto se limpian', async () => {
    const f = await tmp();
    await saveState(f, { sessions: [], order: [], recents: [] });
    const old = { id: 'a', kind: 'claude', cwd: 'C:\\a' };
    const oc = { id: 'b', kind: 'opencode', cwd: 'C:\\b', branch: 'colmena/opencode-1', worktree: 'C:\\w', model: 'm', command: 'x' };
    await writeFile(f, JSON.stringify({
      sessions: [old, oc, { id: 'c', kind: 'gemini', cwd: 'C:\\c' }, { id: 'd', kind: 'custom', cwd: 'C:\\d', branch: 5 }],
      order: [], recents: [],
    }));
    expect((await loadState(f)).sessions).toEqual([old, oc, { id: 'd', kind: 'custom', cwd: 'C:\\d' }]);
  });
});

it('transcripts que no sea un arreglo de textos se descarta sin perder la sesión', async () => {
  const f = await tmp();
  await saveState(f, { sessions: [], order: [], recents: [] });
  const s = (id: string, transcripts: unknown) => ({ id, kind: 'claude', cwd: 'C:\\a', ...(transcripts !== undefined && { transcripts }) });
  await writeFile(f, JSON.stringify({ sessions: [s('a', ['C:\\t.jsonl']), s('b', 'C:\\t.jsonl'), s('c', [5]), s('d', undefined)], order: [], recents: [] }));
  expect((await loadState(f)).sessions).toEqual([s('a', ['C:\\t.jsonl']), s('b', undefined), s('c', undefined), s('d', undefined)]);
});

test('project: se conserva si es texto; si no, se descarta sin perder la sesión', async () => {
  const f = await tmp();
  await saveState(f, { sessions: [], order: [], recents: [] });
  const ok = { id: 'a', kind: 'claude', cwd: 'C:\\r-colmena\\x', worktree: 'C:\\r-colmena\\x', project: 'C:\\r' };
  await writeFile(f, JSON.stringify({ sessions: [ok, { id: 'b', kind: 'terminal', cwd: 'C:\\b', project: 7 }], order: [], recents: [] }));
  expect((await loadState(f)).sessions).toEqual([ok, { id: 'b', kind: 'terminal', cwd: 'C:\\b' }]);
});
