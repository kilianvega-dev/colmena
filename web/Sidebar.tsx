import { useState } from 'react';
import { ChevronRight, Folder, Layers, Plus } from 'lucide-react';
import type { SessionInfo, SessionUsage } from '../server/protocol.ts';
import { AGENT_UI, DOT, statusLabel } from './agents-ui.ts';
import { waitingCount } from './notify.ts';
import { folderName } from './projects.ts';
import type { Focus, Project } from './projects.ts';
import { formatTokens, spent } from './usage-format.ts';

interface Props {
  projects: Project[];
  focus: Focus;
  usage: Record<string, SessionUsage | null>;
  onFocus: (f: Focus) => void;
  onNew: (path: string) => void;
}

const ring = 'focus-visible:outline-2 focus-visible:outline-ring';
const rowBg = (active: boolean) => (active ? 'bg-input/60' : 'hover:bg-secondary/50');
const current = (active: boolean) => (active ? 'true' as const : undefined);

function TokenCount({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span title="Tokens gastados hoy" className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">
      {formatTokens(n)}<span className="sr-only"> tokens hoy</span>
    </span>
  );
}

export function Sidebar({ projects, focus, usage, onFocus, onNew }: Props) {
  const [folded, setFolded] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('colmena.plegados') ?? '[]');
      return Array.isArray(v) ? v : [];
    } catch { return []; }
  });
  const toggle = (key: string) => {
    const next = folded.includes(key) ? folded.filter((k) => k !== key) : [...folded, key];
    setFolded(next);
    try { localStorage.setItem('colmena.plegados', JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  };
  const today = (list: SessionInfo[]) => list.reduce((n, s) => n + (usage[s.id] ? spent(usage[s.id]!.today) : 0), 0);
  const all = projects.flatMap((p) => p.sessions);
  const total = today(all);

  return (
    <nav aria-label="Proyectos" className="flex h-full flex-col bg-card text-sm">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        <button
          aria-current={current(focus.type === 'all')}
          onClick={() => onFocus({ type: 'all' })}
          className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-left font-medium pointer-coarse:h-11 ${ring} ${rowBg(focus.type === 'all')}`}
        >
          <Layers className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="flex-1">Todas las sesiones</span>
          <span className="text-xs font-normal text-muted-foreground tabular-nums">{all.length}</span>
        </button>
        <ul className="mt-3 flex flex-col gap-1">
          {projects.map((p) => {
            const open = !folded.includes(p.key);
            const active = focus.type === 'project' && focus.key === p.key;
            const waiting = waitingCount(p.sessions);
            return (
              <li key={p.key}>
                <div className={`flex items-center rounded-md ${rowBg(active)}`}>
                  {p.sessions.length > 0 ? (
                    <button
                      aria-expanded={open}
                      aria-label={`Sesiones de ${p.name}`}
                      onClick={() => toggle(p.key)}
                      className={`grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground pointer-coarse:size-11 ${ring}`}
                    >
                      <ChevronRight className={`size-3.5 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} aria-hidden />
                    </button>
                  ) : (
                    <span className="grid size-8 shrink-0 place-items-center text-muted-foreground pointer-coarse:size-11" aria-hidden><Folder className="size-3.5" /></span>
                  )}
                  <button
                    title={p.path}
                    aria-current={current(active)}
                    onClick={() => onFocus({ type: 'project', key: p.key })}
                    className={`-ml-1 flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md pl-1 text-left pointer-coarse:h-11 ${ring} ${p.sessions.length ? 'font-medium' : 'text-muted-foreground hover:text-foreground'}`}
                  >
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    {/* plegado, el aviso no puede quedar escondido con la sesión */}
                    {!open && waiting > 0 && (
                      <>
                        <span className="size-1.5 shrink-0 rounded-full bg-honey" aria-hidden />
                        <span className="sr-only">{waiting === 1 ? '1 te espera' : `${waiting} te esperan`}</span>
                      </>
                    )}
                    <TokenCount n={today(p.sessions)} />
                  </button>
                  <button
                    title={`Nueva sesión en ${p.name}`}
                    aria-label={`Nueva sesión en ${p.name}`}
                    onClick={() => onNew(p.path)}
                    className={`grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground pointer-coarse:size-11 ${ring}`}
                  >
                    <Plus className="size-3.5" aria-hidden />
                  </button>
                </div>
                {open && p.sessions.length > 0 && (
                  <ul className="flex flex-col gap-0.5 pt-0.5 pb-2 pl-6">
                    {p.sessions.map((s) => {
                      const { Icon, color, label: agent } = AGENT_UI[s.kind];
                      const here = focus.type === 'session' && focus.id === s.id;
                      const label = statusLabel(s);
                      const name = s.name ?? folderName(s.cwd);
                      return (
                        <li key={s.id}>
                          <button
                            title={`${name}\n${s.cwd}`}
                            aria-current={current(here)}
                            onClick={() => onFocus({ type: 'session', id: s.id })}
                            className={`flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left ${ring} ${rowBg(here)}`}
                          >
                            <Icon className="mt-0.5 size-4 shrink-0" style={{ color }} aria-hidden />
                            <span className="sr-only">{agent}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline gap-2">
                                <span className="min-w-0 flex-1 truncate">{name}</span>
                                <TokenCount n={today([s])} />
                              </span>
                              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                                <span className={`inline-flex shrink-0 items-center gap-1.5 ${s.status === 'esperando' ? 'rounded-full bg-primary px-1.5 font-medium text-primary-foreground' : ''}`}>
                                  <span className={`size-1.5 rounded-full ${DOT[label]}`} aria-hidden />
                                  {label}
                                </span>
                                {s.model && <span className="truncate font-mono" title={s.model}>{s.model}</span>}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {total > 0 && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">{formatTokens(total)}</span> tokens hoy, sumando las sesiones de esta lista
        </p>
      )}
    </nav>
  );
}
