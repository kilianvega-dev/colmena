import { groupByProject, isolates, projectKey, projectPath, validFocus, visibleIds } from '../web/projects.ts';
import type { SessionInfo } from '../server/protocol.ts';

const ses = (id: string, cwd: string, extra: Partial<SessionInfo> = {}): SessionInfo =>
  ({ id, kind: 'claude', cwd, status: 'terminado', exitCode: null, ...extra });

describe('projectPath', () => {
  const worktree = 'C:\\r\\app-colmena\\colmena-agy-1';
  it('usa project si la sesión lo trae', () => {
    expect(projectPath(ses('a', worktree, { worktree, project: 'C:\\otra' }))).toBe('C:\\otra');
  });
  it('una aislada de antes, sin project, sale del worktree', () => {
    expect(projectPath(ses('a', worktree, { worktree }))).toBe('C:\\r\\app');
  });
  it('sin nada es cwd, aunque la carpeta se parezca a un worktree', () => {
    expect(projectPath(ses('a', 'C:\\r\\app'))).toBe('C:\\r\\app');
    expect(projectPath(ses('a', 'C:\\r\\panel-colmena\\web'))).toBe('C:\\r\\panel-colmena\\web');
  });
  it('un worktree con otra forma no se recorta', () => {
    expect(projectPath(ses('a', 'C:\\w', { worktree: 'C:\\w' }))).toBe('C:\\w');
  });
});

test('projectKey iguala barras, barra final y mayúsculas', () => {
  for (const p of ['C:\\Repo', 'c:\\repo\\', 'C:/Repo', 'C:/Repo/']) expect(projectKey(p)).toBe('c:\\repo');
});

describe('groupByProject', () => {
  it('la misma carpeta escrita de tres formas es un solo proyecto', () => {
    const g = groupByProject([ses('a', 'C:\\Repo'), ses('b', 'c:\\repo\\'), ses('c', 'C:/Repo')], ['a', 'b', 'c'], []);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ key: 'c:\\repo', path: 'C:\\Repo', name: 'Repo' });
  });
  it('proyectos y sesiones siguen el orden de ids', () => {
    const g = groupByProject([ses('a', 'C:\\x'), ses('b', 'C:\\y'), ses('c', 'C:\\x')], ['b', 'c', 'a'], []);
    expect(g.map((p) => [p.name, p.sessions.map((s) => s.id)])).toEqual([['y', ['b']], ['x', ['c', 'a']]]);
  });
  it('la aislada va bajo su repo, junto a las que no lo están', () => {
    const worktree = 'C:\\r\\app-colmena\\colmena-claude-1';
    const g = groupByProject([ses('a', 'C:\\r\\app'), ses('b', worktree, { worktree })], ['a', 'b'], []);
    expect(g.map((p) => p.sessions.length)).toEqual([2]);
  });
  it('las recientes sin sesiones van al final; la que ya tiene no se repite', () => {
    const g = groupByProject([ses('a', 'C:\\x')], ['a'], ['C:\\nueva', 'c:/x/']);
    expect(g.map((p) => [p.name, p.sessions.length])).toEqual([['x', 1], ['nueva', 0]]);
  });
  it('el worktree de una sesión abierta no aparece como carpeta reciente aparte', () => {
    const worktree = 'C:\\r\\app-colmena\\colmena-terminal-1';
    const g = groupByProject([ses('a', worktree, { worktree, project: 'C:\\r\\app' })], ['a'], [worktree]);
    expect(g.map((p) => p.name)).toEqual(['app']);
  });
  it('dos carpetas con el mismo nombre se distinguen por la carpeta padre', () => {
    const g = groupByProject([ses('a', 'C:\\clientes\\web'), ses('b', 'C:\\api')], ['a', 'b'], ['C:\\mios\\Web']);
    expect(g.map((p) => p.name)).toEqual(['clientes\\web', 'api', 'mios\\Web']);
  });
  it('si la carpeta padre también se repite, sube otro nivel', () => {
    expect(groupByProject([], [], ['C:\\a\\clientes\\web', 'C:\\b\\clientes\\web']).map((p) => p.name))
      .toEqual(['a\\clientes\\web', 'b\\clientes\\web']);
  });
});

describe('isolates', () => {
  const sessions = [ses('a', 'C:\\Repo'), ses('b', 'C:\\vieja', { status: 'cerrado' })];
  it('un agente se aísla solo si ya hay otra sesión abierta en esa carpeta', () => {
    expect(isolates('claude', null, ' c:/repo/ ', sessions)).toBe(true);
    expect(isolates('claude', null, 'C:\\vieja', sessions)).toBe(false);
    expect(isolates('claude', null, '', sessions)).toBe(false);
  });
  it('lo que elige la persona manda', () => {
    expect(isolates('agy', false, 'C:\\Repo', sessions)).toBe(false);
    expect(isolates('agy', true, 'C:\\otra', sessions)).toBe(true);
  });
  it('una terminal nunca se aísla: no hay casilla para quitarlo', () => {
    expect(isolates('terminal', null, 'C:\\Repo', sessions)).toBe(false);
    expect(isolates('terminal', true, 'C:\\Repo', sessions)).toBe(false);
  });
});

describe('qué se ve', () => {
  const worktree = 'C:\\x-colmena\\colmena-claude-1';
  const sessions = [ses('a', 'C:\\x'), ses('b', 'C:\\y'), ses('c', worktree, { worktree })];
  const ids = ['c', 'b', 'a'];
  const x = { type: 'project', key: 'c:\\x' } as const;

  it('visibleIds: todas, las de un proyecto (con sus aisladas) o una sola, en el orden de ids', () => {
    expect(visibleIds({ type: 'all' }, ids, sessions)).toEqual(['c', 'b', 'a']);
    expect(visibleIds(x, ids, sessions)).toEqual(['c', 'a']);
    expect(visibleIds({ type: 'session', id: 'b' }, ids, sessions)).toEqual(['b']);
  });
  it('validFocus conserva lo que existe, también un proyecto sin sesiones', () => {
    const projects = groupByProject(sessions, ids, ['C:\\vacio']);
    const empty = { type: 'project', key: 'c:\\vacio' } as const;
    expect(validFocus(x, sessions, projects)).toEqual(x);
    expect(validFocus({ type: 'session', id: 'b' }, sessions, projects)).toEqual({ type: 'session', id: 'b' });
    expect(validFocus(empty, sessions, projects)).toEqual(empty);
    expect(visibleIds(empty, ids, sessions)).toEqual([]);
  });
  it('validFocus vuelve a todas si la sesión se quitó o el proyecto ya no está', () => {
    expect(validFocus({ type: 'session', id: 'z' }, sessions, [])).toEqual({ type: 'all' });
    expect(validFocus(x, [], [])).toEqual({ type: 'all' });
  });
  it('validFocus aguanta lo que haya en localStorage', () => {
    for (const roto of [null, 5, 'x', {}, { type: 'otro' }]) expect(validFocus(roto as never, sessions, [])).toEqual({ type: 'all' });
  });
});
