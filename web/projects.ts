import type { SessionInfo } from '../server/protocol.ts';

export interface Project { key: string; path: string; name: string; sessions: SessionInfo[] }

const parts = (path: string) => path.split(/[\\/]/).filter(Boolean);
export const folderName = (path: string): string => parts(path).pop() ?? path;

// Las aisladas de antes no guardaban `project`: su worktree es siempre <repo>-colmena\<rama>.
export function projectPath(s: SessionInfo): string {
  return s.project ?? s.worktree?.match(/^(.+)-colmena[\\/][^\\/]+[\\/]?$/)?.[1] ?? s.cwd;
}

export function projectKey(path: string): string {
  return path.replaceAll('/', '\\').replace(/\\+$/, '').toLowerCase();
}

export function groupByProject(sessions: SessionInfo[], ids: string[], recents: string[]): Project[] {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const projects = new Map<string, Project>();
  const add = (path: string): Project => {
    const key = projectKey(path);
    let p = projects.get(key);
    if (!p) projects.set(key, (p = { key, path, name: folderName(path), sessions: [] }));
    return p;
  };
  for (const id of ids) {
    const s = byId.get(id);
    if (s) add(projectPath(s)).sessions.push(s);
  }
  // el worktree de una sesión pudo quedar en las recientes: ya se ve bajo su repo
  const worktrees = new Set(sessions.map((s) => projectKey(s.cwd)));
  for (const r of recents) if (!worktrees.has(projectKey(r))) add(r);

  const list = [...projects.values()];
  const tail = (p: Project, n: number) => parts(p.key).slice(-n).join('\\');
  for (const p of list) {
    let n = 1;
    while (n < parts(p.path).length && list.some((o) => o !== p && tail(o, n) === tail(p, n))) n++;
    if (n > 1) p.name = parts(p.path).slice(-n).join('\\');
  }
  return list;
}

export type Focus = { type: 'all' } | { type: 'project'; key: string } | { type: 'session'; id: string };

export function visibleIds(focus: Focus, ids: string[], sessions: SessionInfo[]): string[] {
  if (focus.type === 'all') return ids;
  if (focus.type === 'session') return ids.filter((id) => id === focus.id);
  const mine = new Set(sessions.filter((s) => projectKey(projectPath(s)) === focus.key).map((s) => s.id));
  return ids.filter((id) => mine.has(id));
}

// `focus` viene de localStorage: cualquier cosa que ya no exista (o que no se entienda) es "todas".
export function validFocus(focus: Focus, sessions: SessionInfo[], projects: Project[]): Focus {
  if (focus?.type === 'session' && sessions.some((s) => s.id === focus.id)) return focus;
  if (focus?.type === 'project' && projects.some((p) => p.key === focus.key)) return focus;
  return { type: 'all' };
}
