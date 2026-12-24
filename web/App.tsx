import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Group, Panel as ResizablePanel, Separator } from 'react-resizable-panels';
import { NewSessionDialog } from './NewSessionDialog.tsx';
import { Brain, LayoutGrid, Plus, Waypoints, X } from 'lucide-react';
import { MemoryDialog } from './MemoryDialog.tsx';
import { firstWaiting, notifyWaiting, titleFor, waitingCount } from './notify.ts';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import FluidOrb from '@/components/ui/fluid-orb';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Panel } from './Panel.tsx';
import { Canvas } from './Canvas.tsx';
import type { CanvasApi } from './Canvas.tsx';
import { moved, shortcutFor } from './shortcuts.ts';
import { useColmena } from './useColmena.ts';

// 1 -> 1x1, 2 -> 2x1, 3-4 -> 2x2, 5-6 -> 3x2, más -> 3 columnas.
function rowsOf<T>(items: T[]): T[][] {
  const cols = items.length <= 1 ? 1 : items.length <= 4 ? 2 : 3;
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return rows;
}

export function App() {
  const { sessions, order, recents, notes, agents, usage, quota, connected, send, reopen, subscribe, lastError, dismissError } = useColmena();

  const [dialogOpen, setDialogOpen] = useState(false);
  const closeDialog = useCallback(() => setDialogOpen(false), []);
  const [memoryOpen, setMemoryOpen] = useState(false);
  // Punto miel en «Memoria» cuando llegó una nota después de la última vez que se abrió.
  const [memorySeen, setMemorySeen] = useState(() => {
    try { return localStorage.getItem('colmena.memoriaVista') ?? ''; } catch { return ''; }
  });
  const newestNote = notes.reduce((m, n) => (n.updated > m ? n.updated : m), '');
  const hasNewNotes = newestNote > memorySeen;
  const closeMemory = useCallback(() => {
    setMemoryOpen(false);
    setMemorySeen(newestNote);
    try { localStorage.setItem('colmena.memoriaVista', newestNote); } catch { /* sin almacenamiento */ }
  }, [newestNote]);
  const [view, setView] = useState<'grid' | 'canvas'>(() => {
    try { return localStorage.getItem('colmena.vista') === 'canvas' ? 'canvas' : 'grid'; } catch { return 'grid'; }
  });
  const chooseView = (v: 'grid' | 'canvas') => {
    setView(v);
    try { localStorage.setItem('colmena.vista', v); } catch { /* sin almacenamiento */ }
  };
  const canvasApi = useRef<CanvasApi | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  // En el lienzo el panel puede estar fuera de pantalla: primero se lleva la vista hasta él.
  const revealPanel = useCallback((id: string) => {
    if (viewRef.current === 'canvas' && canvasApi.current) canvasApi.current.reveal(id);
    else document.querySelector<HTMLElement>(`[data-panel-id="${id}"] .xterm-helper-textarea`)?.focus();
  }, []);
  const prev = useRef<Map<string, string> | null>(null);

  useEffect(() => { document.title = titleFor(waitingCount(sessions)); }, [sessions]);

  // Solo suena al pasar a esperando; la primera carga (prev null) o una sesión nueva ya esperando no cuenta.
  useEffect(() => {
    const before = prev.current;
    if (before) for (const s of sessions) if (s.status === 'esperando' && before.get(s.id) !== undefined && before.get(s.id) !== 'esperando') notifyWaiting(s);
    if (connected || sessions.length) prev.current = new Map(sessions.map((s) => [s.id, s.status]));
  }, [sessions, connected]);

  const byId = new Map(sessions.map((s) => [s.id, s]));
  const ids = [...order.filter((id) => byId.has(id)), ...sessions.map((s) => s.id).filter((id) => !order.includes(id))];

  const idsRef = useRef(ids);
  idsRef.current = ids;
  // Mover un panel de fila lo vuelve a montar y pierde el foco: se recupera cuando llega el orden nuevo.
  const refocus = useRef<string | null>(null);
  const move = useCallback((id: string, to: number) => {
    const next = moved(idsRef.current, id, to);
    if (next.join() === idsRef.current.join()) return;
    send({ type: 'reorder', ids: next });
  }, [send]);
  useEffect(() => {
    if (!refocus.current) return;
    document.querySelector<HTMLElement>(`[data-panel-id="${refocus.current}"] .xterm-helper-textarea`)?.focus();
    refocus.current = null;
  });
  useEffect(() => {
    // captura: corre antes que xterm, que se quedaría con la tecla
    const onKey = (e: KeyboardEvent) => {
      const sc = shortcutFor(e);
      if (!sc) return;
      if (sc.type === 'focus' && sc.index >= idsRef.current.length) return;
      const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-panel-id]')?.dataset.panelId;
      if (sc.type === 'move' && (!focused || viewRef.current === 'canvas')) return; // reordenar es de la cuadrícula
      e.preventDefault();
      e.stopPropagation();
      if (sc.type === 'new') {
        dismissError();
        setDialogOpen(true);
      } else if (sc.type === 'move') {
        refocus.current = focused!;
        move(focused!, idsRef.current.indexOf(focused!) + sc.delta);
      } else {
        revealPanel(idsRef.current[sc.index]);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dismissError, move, revealPanel]);
  const rows = rowsOf(ids.map((id) => byId.get(id)!));
  const sep = 'bg-border hover:bg-input';
  const waitingN = waitingCount(sessions);
  const openDialog = () => { dismissError(); setDialogOpen(true); };

  return (
    <TooltipProvider delayDuration={300}>
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b bg-card px-3 py-1.5">
        <svg viewBox="0 0 24 24" className="size-5 text-honey" aria-hidden>
          <path d="M12 2.5 20.5 7.25v9.5L12 21.5 3.5 16.75v-9.5Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="M12 8.5 15.25 10.25v3.5L12 15.5 8.75 13.75v-3.5Z" fill="currentColor" />
        </svg>
        <h1 className="flex-1 text-sm font-semibold tracking-tight">Colmena</h1>
        <div role="group" aria-label="Vista" className="flex rounded-md border p-0.5">
          {(['grid', 'canvas'] as const).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => chooseView(v)}
              className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring ${view === v ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {v === 'grid' ? <LayoutGrid className="size-3.5" aria-hidden /> : <Waypoints className="size-3.5" aria-hidden />}
              {v === 'grid' ? 'Cuadrícula' : 'Lienzo'}
            </button>
          ))}
        </div>
        {/* El contador aparece y desaparece; esta región fija es la que anuncian los lectores de pantalla. */}
        <span className="sr-only" aria-live="polite">
          {waitingN === 0 ? '' : waitingN === 1 ? 'Una sesión te espera' : `${waitingN} sesiones te esperan`}
        </span>
        {waitingN > 0 && (
          <button
            className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-honey hover:bg-primary/25 focus-visible:outline-2 focus-visible:outline-ring"
            onClick={() => {
              const id = firstWaiting(sessions, ids);
              if (id) revealPanel(id);
            }}
          >
            <span className="size-1.5 rounded-full bg-honey" aria-hidden />
            {waitingN === 1 ? '1 te espera' : `${waitingN} te esperan`}
          </button>
        )}
        {quota.map((q) => {
          const name = q.name.replace(/ models$/i, '');
          const left = `${Math.round(q.remaining * 100)} %`;
          const resets = new Date(q.resetsAt).toLocaleString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
          return (
            <Tooltip key={q.name}>
              <TooltipTrigger
                aria-label={`Cupo semanal de ${name}: queda ${left}`}
                className="rounded px-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums focus-visible:outline-2 focus-visible:outline-ring"
              >
                {name} {left}
              </TooltipTrigger>
              <TooltipContent>Te queda el {left} del cupo semanal. Se renueva el {resets}.</TooltipContent>
            </Tooltip>
          );
        })}
        <Button
          size="sm"
          variant="ghost"
          className="relative"
          aria-label={`Memoria compartida: ${notes.length === 1 ? '1 nota' : `${notes.length} notas`}${hasNewNotes ? ', hay notas nuevas' : ''}`}
          onClick={() => setMemoryOpen(true)}
        >
          <Brain className={hasNewNotes ? 'text-honey' : undefined} /> Memoria
          {notes.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{notes.length}</span>}
          {hasNewNotes && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-honey" aria-hidden />}
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="sm" aria-keyshortcuts="Alt+N" onClick={openDialog}>
              <Plus /> Nueva sesión
            </Button>
          </TooltipTrigger>
          <TooltipContent>Alt+N</TooltipContent>
        </Tooltip>
      </header>
      {memoryOpen && <MemoryDialog notes={notes} send={send} onClose={closeMemory} />}
      {dialogOpen && (
        <NewSessionDialog recents={recents} agents={agents} sessions={sessions} send={send} error={lastError} sessionCount={sessions.length} onClose={closeDialog} />
      )}
      {/* con el diálogo abierto el error ya se muestra (y se anuncia) dentro de él */}
      {(!connected || (lastError && !dialogOpen)) && (
        <div role="alert" className="flex items-center gap-2 border-b border-red-900/60 bg-red-950/70 px-3 py-1 text-sm text-red-200">
          <span className="flex-1">{!connected ? 'Sin conexión con el servidor, reintentando…' : lastError}</span>
          {connected && (
            <Button variant="ghost" size="icon-xs" aria-label="Cerrar aviso" onClick={dismissError}><X /></Button>
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <FluidOrb size={180} color="#F5A524" className="mb-2" aria-hidden />
          <p className="text-lg font-semibold">Abre tu primera sesión</p>
          <p className="max-w-sm text-sm text-muted-foreground">Claude Code, Antigravity, OpenCode o una terminal, cada una en su panel y, si quieres, en su propia rama. Colmena te avisa cuando alguna te espera.</p>
          <Button onClick={openDialog}><Plus /> Nueva sesión</Button>
          <p className="text-xs text-muted-foreground">o pulsa <Kbd>Alt</Kbd> + <Kbd>N</Kbd></p>
        </div>
      ) : view === 'canvas' ? (
        <Canvas sessions={sessions} usage={usage} ids={ids} send={send} reopen={reopen} subscribe={subscribe} apiRef={canvasApi} />
      ) : (
        // key por forma de la cuadrícula: al cambiar filas/columnas se reinician los tamaños
        <Group key={rows.map((r) => r.length).join('-')} orientation="vertical" className="min-h-0 flex-1 p-1">
          {rows.map((row, i) => (
            <Fragment key={`row-${i}`}>
              {i > 0 && <Separator className={`h-1 ${sep}`} />}
              <ResizablePanel id={`row-${i}`} minSize="10%">
                <Group orientation="horizontal">
                  {row.map((s, j) => (
                    <Fragment key={s.id}>
                      {j > 0 && <Separator className={`w-1 ${sep}`} />}
                      <ResizablePanel id={s.id} minSize="10%">
                        <Panel session={s} usage={usage[s.id]} position={ids.indexOf(s.id) + 1} onMove={move} send={send} reopen={reopen} subscribe={subscribe} />
                      </ResizablePanel>
                    </Fragment>
                  ))}
                </Group>
              </ResizablePanel>
            </Fragment>
          ))}
        </Group>
      )}
    </div>
    </TooltipProvider>
  );
}
