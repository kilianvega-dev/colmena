import { useEffect, useMemo, useRef, useState } from 'react';
import { Folder, GitBranch } from 'lucide-react';
import type { AgentInfo, ClientMessage, SessionInfo, SessionKind } from '../server/protocol.ts';
import { AGENT_UI } from './agents-ui.ts';
import { folderName, isolates } from './projects.ts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  recents: string[];
  agents: AgentInfo[];
  sessions: SessionInfo[];
  send: (m: ClientMessage) => void;
  error: string | null;
  sessionCount: number;
  initialCwd?: string;
  onClose: () => void;
}

const field = 'h-9 rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring';

export function NewSessionDialog({ recents, agents, sessions, send, error, sessionCount, initialCwd = '', onClose }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const available = agents.length ? agents.filter((a) => a.available) : [{ kind: 'claude', label: 'Claude Code', available: true, live: true, models: [] } as AgentInfo];
  const [kind, setKind] = useState<SessionKind>(available[0]?.kind ?? 'claude');
  const [cwd, setCwd] = useState(initialCwd);
  const [model, setModel] = useState('');
  const [command, setCommand] = useState('');
  const [isolateChoice, setIsolateChoice] = useState<boolean | null>(null); // null = lo decide Colmena
  const [branch, setBranch] = useState(''); // vacío = el servidor elige la siguiente rama libre
  const initialCount = useRef(sessionCount);

  const agent = available.find((a) => a.kind === kind);
  const isolate = isolates(kind, isolateChoice, cwd, sessions);
  const auto = isolate && isolateChoice === null;
  const modelsId = useMemo(() => `modelos-${kind}`, [kind]);

  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
  }, []);

  // Si el servidor responde error el diálogo sigue abierto; si crea, la lista de sesiones crece y se cierra.
  useEffect(() => { if (sessionCount > initialCount.current) onClose(); }, [sessionCount, onClose]);

  const submit = (path: string) => {
    if (!path.trim() || (kind === 'custom' && !command.trim())) return;
    send({
      type: 'create',
      kind,
      cwd: path.trim(),
      ...(model.trim() && !!agent?.models.length && { model: model.trim() }),
      ...(kind === 'custom' && { command: command.trim() }),
      ...(isolate && { isolate: { branch: branch.trim(), ...(auto && { auto }) } }),
    });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="sm:max-w-lg"
        // Radix enfoca el primer control (un agente); la ruta es lo que se escribe primero.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          // si llega con una carpeta puesta, que se vea marcada en Recientes
          (e.currentTarget as HTMLElement).querySelector('li [aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
          input.current?.focus();
        }}
      >
        <form onSubmit={(e) => { e.preventDefault(); submit(cwd); }} className="flex min-w-0 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Nueva sesión</DialogTitle>
            <DialogDescription>Elige el agente, la carpeta y, si quieres, una rama propia.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Agente">
            {available.map((a) => {
              const { Icon, color, label } = AGENT_UI[a.kind];
              return (
                <Button
                  key={a.kind}
                  type="button"
                  variant={kind === a.kind ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={kind === a.kind}
                  className={kind === a.kind ? 'ring-1 ring-ring/60' : 'text-muted-foreground'}
                  onClick={() => { setKind(a.kind); setModel(''); }}
                >
                  <Icon style={{ color }} aria-hidden />
                  {label}
                </Button>
              );
            })}
          </div>
          <input
            ref={input}
            value={cwd}
            onChange={(e) => setCwd(e.target.value)}
            placeholder="Pega la ruta de la carpeta"
            aria-label="Ruta de la carpeta"
            className={field}
          />
          {!!agent?.models.length && (
            <>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                list={modelsId}
                placeholder={`Modelo (opcional): ${agent.models.slice(0, 3).join(', ')}…`}
                aria-label="Modelo"
                className={field}
              />
              <datalist id={modelsId}>{agent.models.map((m) => <option key={m} value={m} />)}</datalist>
            </>
          )}
          {kind === 'custom' && (
            <input
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="Comando, por ejemplo: copilot"
              aria-label="Comando"
              className={field}
            />
          )}
          {kind !== 'terminal' && (
            <div className="flex flex-col gap-2 rounded-md border border-border p-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={isolate} onChange={(e) => setIsolateChoice(e.target.checked)} className="size-4 accent-[var(--primary)]" />
                <GitBranch className="size-4 text-muted-foreground" aria-hidden />
                Aislar en su propia rama
              </label>
              {auto && (
                <p className="text-xs text-muted-foreground">Ya hay otra sesión en esta carpeta: se aísla para que no se pisen. Si la carpeta no usa git, se abre sin aislar.</p>
              )}
              {isolate && (
                <input
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder={`colmena/${kind}-N (automática)`}
                  aria-label="Nombre de la rama"
                  className={`${field} font-mono`}
                />
              )}
            </div>
          )}
          {recents.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted-foreground">Recientes</p>
              <ul className="flex max-h-40 flex-col gap-0.5 overflow-auto">
                {recents.map((r) => (
                  <li key={r}>
                    <button
                      type="button"
                      aria-pressed={cwd === r}
                      className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring ${cwd === r ? 'bg-accent' : ''}`}
                      onClick={() => setCwd(r)}
                    >
                      <Folder className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{folderName(r)}</span>
                        <span className="block truncate text-xs text-muted-foreground">{r}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit">Crear</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
