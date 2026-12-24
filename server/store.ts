import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { SESSION_KINDS } from './protocol.ts';
import type { Layout, SessionInfo } from './protocol.ts';

export interface SavedState {
  sessions: (Omit<SessionInfo, 'status' | 'exitCode'> & { resumeId?: string; transcripts?: string[] })[];
  order: string[];
  recents: string[];
}

const empty = (): SavedState => ({ sessions: [], order: [], recents: [] });

const OPTIONAL_TEXT = ['model', 'command', 'branch', 'worktree', 'project'] as const;
const isStr = (x: unknown): x is string => typeof x === 'string';
// Un archivo editado a mano no debe tumbar el arranque: se descartan solo las entradas inválidas.
const validSession = (s: any): s is SavedState['sessions'][number] =>
  !!s && isStr(s.id) && isStr(s.cwd) && SESSION_KINDS.includes(s.kind)
  && (s.name === undefined || isStr(s.name)) && (s.resumeId === undefined || isStr(s.resumeId));

export const isLayout = (l: any): l is Layout =>
  !!l && ['x', 'y', 'w', 'h'].every((k) => typeof l[k] === 'number' && Number.isFinite(l[k]));

// Un layout roto se descarta solo a él: la sesión se conserva y vuelve a ubicarse en el lienzo.
// Lo mismo con model/command/branch/worktree/project (si no son texto) y transcripts (si no es una lista de textos).
const clean = ({ layout, ...s }: SavedState['sessions'][number]) => {
  const out: SavedState['sessions'][number] = isLayout(layout) ? { ...s, layout } : s;
  for (const k of OPTIONAL_TEXT) if (out[k] !== undefined && !isStr(out[k])) delete out[k];
  if (out.transcripts !== undefined && !(Array.isArray(out.transcripts) && out.transcripts.every(isStr))) delete out.transcripts;
  return out;
};

export async function loadState(file: string): Promise<SavedState> {
  let raw: string;
  try {
    raw = await readFile(file, 'utf8');
  } catch {
    return empty();
  }
  try {
    const s = JSON.parse(raw);
    if (Array.isArray(s?.sessions) && Array.isArray(s.order) && Array.isArray(s.recents)) {
      return { sessions: s.sessions.filter(validSession).map(clean), order: s.order.filter(isStr), recents: s.recents.filter(isStr) };
    }
  } catch {}
  await copyFile(file, file + '.bak');
  return empty();
}

export async function saveState(file: string, s: SavedState): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file + '.tmp', JSON.stringify(s, null, 2));
  await rename(file + '.tmp', file);
}

export function addRecent(recents: string[], cwd: string): string[] {
  const k = cwd.toLowerCase();
  return [cwd, ...recents.filter((r) => r.toLowerCase() !== k)].slice(0, 10);
}
