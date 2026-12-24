import { renderToStaticMarkup } from 'react-dom/server';
import type { SessionInfo, SessionUsage } from '../server/protocol.ts';
import { groupByProject } from '../web/projects.ts';
import type { Focus } from '../web/projects.ts';
import { Sidebar } from '../web/Sidebar.tsx';

const ses = (id: string, cwd: string, extra: Partial<SessionInfo> = {}): SessionInfo =>
  ({ id, kind: 'claude', cwd, status: 'trabajando', exitCode: null, ...extra });
const usage = (output: number): SessionUsage => {
  const t = { input: 0, cacheWrite: 0, cacheRead: 9_000_000, output };
  const zero = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  return { total: { ...t, output: output * 10 }, today: t, byModel: {}, subagents: zero, startShare: null, tools: [], biggest: [] };
};
const sessions = [
  ses('a', 'C:\\r\\app', { name: 'api', model: 'opus' }),
  ses('b', 'C:\\r\\app', { name: 'revisión', status: 'esperando' }),
  ses('c', 'C:\\r\\app', { name: 'consola', kind: 'terminal', status: 'iniciando' }),
];
const render = (focus: Focus = { type: 'all' }, use: Record<string, SessionUsage | null> = {}) =>
  renderToStaticMarkup(
    <Sidebar projects={groupByProject(sessions, ['a', 'b', 'c'], ['C:\\nueva'])} focus={focus} usage={use} onFocus={() => {}} onNew={() => {}} />,
  );
const count = (html: string, s: string) => html.split(s).length - 1;

afterEach(() => { vi.unstubAllGlobals(); });

test('proyectos con sus sesiones, su estado en texto y un botón para crear en cada uno', () => {
  const html = render();
  expect(html).toContain('<nav aria-label="Proyectos"');
  expect(html).toContain('title="C:\\r\\app"');
  for (const t of ['api', 'opus', 'trabajando', 'esperando', 'abierta', 'Claude Code']) expect(html).toContain(t);
  expect(html).toContain('aria-label="Nueva sesión en app"');
  expect(html).toContain('aria-label="Nueva sesión en nueva"');
  expect(count(html, 'aria-expanded="true"')).toBe(1); // la carpeta sin sesiones no tiene nada que plegar
});

test('solo lo que se está viendo lleva aria-current', () => {
  const pressed = (html: string) => /<button[^>]*aria-current="true"[^>]*>.*?<\/button>/.exec(html)?.[0] ?? '';
  for (const [focus, text] of [
    [{ type: 'all' }, 'Todas las sesiones'],
    [{ type: 'project', key: 'c:\\r\\app' }, 'app'],
    [{ type: 'session', id: 'b' }, 'revisión'],
  ] as [Focus, string][]) {
    const html = render(focus);
    expect(count(html, 'aria-current')).toBe(1);
    expect(pressed(html)).toContain(text);
  }
});

test('plegado: esconde las sesiones pero no que una te espera', () => {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(['c:\\r\\app']) });
  const html = render();
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain('revisión');
  expect(html).toContain('1 te espera');
});

test('sin datos de uso no habla de tokens; con datos suma los de hoy sin la caché releída', () => {
  expect(render()).not.toContain('tokens');
  expect(render({ type: 'all' }, { a: null })).not.toContain('tokens');
  const html = render({ type: 'all' }, { a: usage(1500), b: usage(500) });
  expect(html).toMatch(/2\s?k/); // el proyecto y el pie
  expect(html).toMatch(/1,5\s?k/);
  expect(html).toContain('hoy, sumando las sesiones de esta lista');
});
