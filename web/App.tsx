import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Group, Panel as ResizablePanel, Separator } from 'react-resizable-panels';
import { NewSessionDialog } from './NewSessionDialog.tsx';
import { Brain, LayoutGrid, PanelLeft, Plus, Waypoints, X } from 'lucide-react';
import { Dialog as Sheet } from 'radix-ui';
import { MemoryDialog } from './MemoryDialog.tsx';
import { firstWaiting, notifyWaiting, titleFor, waitingCount } from './notify.ts';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import FluidOrb from '@/components/ui/fluid-orb';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Panel } from './Panel.tsx';
import { Canvas } from './Canvas.tsx';
import type { CanvasApi } from './Canvas.tsx';
import { Sidebar } from './Sidebar.tsx';
import { UpdateNotice } from './UpdateNotice.tsx';
import { Backdrop } from './Backdrop.tsx';
import { BackgroundMenu } from './BackgroundMenu.tsx';
import { useBackground } from './background.ts';
import { folderName, groupByProject, validFocus, visibleIds } from './projects.ts';
import type { Focus } from './projects.ts';
import { movedVisible, shortcutFor } from './shortcuts.ts';
import { useColmena } from './useColmena.ts';

// 1 -> 1x1, 2 -> 2x1, 3-4 -> 2x2, 5-6 -> 3x2, más -> 3 columnas (2 si la ventana es muy angosta).
function rowsOf<T>(items: T[], max: number): T[][] {
  const cols = items.length <= 1 ? 1 : items.length <= 4 ? 2 : max;
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return rows;
}

const NARROW = '(max-width: 899.98px)'; // aquí la barra no cabe al lado y se abre encima
const TINY = '(max-width: 639.98px)'; // aquí tres columnas no dejan leer ni el nombre

function useMedia(query: string): boolean {
  return useSyncExternalStore((onChange) => {
    const mq = window.matchMedia(query);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, () => window.matchMedia(query).matches);
}

export function App() {
  const { sessions, order, recents, notes, agents, usage, quota, connected, send, reopen, subscribe, lastError, dismissError } = useColmena();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogCwd, setDialogCwd] = useState<string>();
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
  const backdrop = useBackground();
  const picture = backdrop.background.kind !== 'panal';
  const canvasApi = useRef<CanvasApi | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const narrow = useMedia(NARROW);
  const tiny = useMedia(TINY);
  const [docked, setDocked] = useState(() => {
    try { return localStorage.getItem('colmena.barra') !== 'oculta'; } catch { return true; }
  });
  const [sheetOpen, setSheetOpen] = useState(false);
  const barButton = useRef<HTMLButtonElement>(null);
  useEffect(() => setSheetOpen(false), [narrow]);
  const toggleBar = () => {
    if (narrow) return setSheetOpen(true);
    setDocked(!docked);
    try { localStorage.setItem('colmena.barra', docked ? 'oculta' : 'visible'); } catch { /* sin almacenamiento */ }
  };

  // Lo elegido puede dejar de existir: para pintar se usa siempre `focus`, ya revisado con validFocus.
  const [picked, setPicked] = useState<Focus>(() => {
    try { return JSON.parse(localStorage.getItem('colmena.foco') ?? 'null'); } catch { return { type: 'all' }; }
  });
  const visibleRef = useRef<string[]>([]);
  // Panel que recibe el foco en cuanto esté montado: filtrar o moverlo de fila lo vuelve a montar y lo pierde.
  const refocus = useRef<string | null>(null);
  const chooseFocus = useCallback((f: Focus) => {
    setPicked(f);
    setSheetOpen(false);
    if (f.type === 'session') refocus.current = f.id;
    try { localStorage.setItem('colmena.foco', JSON.stringify(f)); } catch { /* sin almacenamiento */ }
  }, []);
  // En el lienzo el panel puede estar fuera de pantalla: primero se lleva la vista hasta él.
  const revealPanel = useCallback((id: string) => {
    if (!visibleRef.current.includes(id)) chooseFocus({ type: 'session', id });
    else if (viewRef.current === 'canvas' && canvasApi.current) canvasApi.current.reveal(id);
    else document.querySelector<HTMLElement>(`[data-panel-id="${id}"] .xterm-helper-textarea`)?.focus();
  }, [chooseFocus]);
  const reopening = useRef(false);
  const openAgain = useCallback((id: string, cwd: string) => { reopening.current = true; reopen(id, cwd); }, [reopen]);
  const prev = useRef<Map<string, string> | null>(null);

  useEffect(() => { document.title = titleFor(waitingCount(sessions)); }, [sessions]);

  // Solo suena al pasar a esperando; la primera carga (prev null) o una sesión nueva ya esperando no cuenta.
  useEffect(() => {
    const before = prev.current;
    if (before) for (const s of sessions) if (s.status === 'esperando' && before.get(s.id) !== undefined && before.get(s.id) !== 'esperando') notifyWaiting(s, revealPanel);
    // Una sesión creada desde aquí no puede nacer escondida por el filtro, y se crea para escribir en ella.
    const fresh = before && (dialogOpen || reopening.current) ? sessions.find((s) => !before.has(s.id)) : undefined;
    if (fresh) {
      reopening.current = false;
      if (visibleRef.current.includes(fresh.id)) refocus.current = fresh.id;
      else chooseFocus({ type: 'session', id: fresh.id });
    }
    if (connected || sessions.length) prev.current = new Map(sessions.map((s) => [s.id, s.status]));
  }, [sessions, connected, dialogOpen, chooseFocus, revealPanel]);

  const byId = new Map(sessions.map((s) => [s.id, s]));
  const ids = [...order.filter((id) => byId.has(id)), ...sessions.map((s) => s.id).filter((id) => !order.includes(id))];
  const projects = groupByProject(sessions, ids, recents);
  const focus = validFocus(picked, sessions, projects);
  const visible = visibleIds(focus, ids, sessions);
  const shown = visible.map((id) => byId.get(id)!);
  const project = focus.type === 'project' ? projects.find((p) => p.key === focus.key) : undefined;
  const frame = focus.type === 'project' ? focus.key : focus.type === 'session' ? focus.id : 'all';
  visibleRef.current = visible;
  const only = project?.name ?? (focus.type === 'session' ? shown[0].name ?? folderName(shown[0].cwd) : '');
  const projectPath = useRef<string>(undefined);
  projectPath.current = project?.path;

  const idsRef = useRef(ids);
  idsRef.current = ids;
  const move = useCallback((id: string, to: number) => {
    const next = movedVisible(idsRef.current, visibleRef.current, id, to);
    if (next.join() === idsRef.current.join()) return;
    send({ type: 'reorder', ids: next });
  }, [send]);
  useEffect(() => {
    if (!refocus.current || dialogOpen) return; // un diálogo abierto no suelta el foco
    if (view === 'canvas') {
      if (canvasApi.current?.reveal(refocus.current)) refocus.current = null;
      return;
    }
    const el = document.querySelector<HTMLElement>(`[data-panel-id="${refocus.current}"] .xterm-helper-textarea`);
    if (!el) return;
    el.focus();
    refocus.current = null;
  });
  const openDialog = useCallback((cwd = projectPath.current) => {
    dismissError();
    setSheetOpen(false);
    setDialogCwd(cwd);
    setDialogOpen(true);
  }, [dismissError]);
  useEffect(() => {
    // captura: corre antes que xterm, que se quedaría con la tecla
    const onKey = (e: KeyboardEvent) => {
      const sc = shortcutFor(e);
      if (!sc) return;
      if (sc.type === 'focus' && sc.index >= visibleRef.current.length) return;
      const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-panel-id]')?.dataset.panelId;
      if (sc.type === 'move' && (!focused || viewRef.current === 'canvas')) return; // reordenar es de la cuadrícula
      e.preventDefault();
      e.stopPropagation();
      if (sc.type === 'new') {
        openDialog();
      } else if (sc.type === 'move') {
        refocus.current = focused!;
        move(focused!, visibleRef.current.indexOf(focused!) + sc.delta);
      } else {
        revealPanel(visibleRef.current[sc.index]);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [openDialog, move, revealPanel]);
  const rows = rowsOf(shown, tiny ? 2 : 3);
  // Con imagen de fondo los paneles se separan para dejarla ver, y los textos sueltos van sobre una placa.
  const gap = picture
    ? { pad: 'p-4', row: 'h-4 py-[7px]', col: 'w-4 px-[7px]', line: 'bg-clip-content hover:bg-input' }
    : { pad: 'p-1', row: 'h-1', col: 'w-1', line: 'bg-border hover:bg-input' };
  const empty = `flex flex-col items-center gap-4 text-center ${picture ? 'm-auto max-h-[calc(100%-2rem)] max-w-[calc(100%-2rem)] overflow-y-auto rounded-lg border bg-card p-8 *:shrink-0' : 'flex-1 justify-center'}`;
  const waitingN = waitingCount(sessions);
  const barOpen = narrow ? sheetOpen : docked;
  const sidebar = <Sidebar projects={projects} focus={focus} usage={usage} onFocus={chooseFocus} onNew={openDialog} />;

  return (
    <TooltipProvider delayDuration={300}>
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b bg-card px-3 py-1.5 max-sm:gap-2 max-sm:px-2">
        {projects.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button ref={barButton} variant="ghost" size="icon-sm" aria-label="Proyectos" aria-expanded={barOpen} onClick={toggleBar} className="text-muted-foreground hover:text-foreground">
                <PanelLeft />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{barOpen ? 'Ocultar proyectos' : 'Mostrar proyectos'}</TooltipContent>
          </Tooltip>
        )}
        <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-honey" aria-hidden>
          <path d="M12 2.5 20.5 7.25v9.5L12 21.5 3.5 16.75v-9.5Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="M12 8.5 15.25 10.25v3.5L12 15.5 8.75 13.75v-3.5Z" fill="currentColor" />
        </svg>
        <h1 className="text-sm font-semibold tracking-tight"><span className="max-sm:sr-only">Colmena</span></h1>
        {/* aquí y no en una franja aparte: una franja encogería las terminales a mitad de trabajo */}
        <div className="flex flex-1"><UpdateNotice /></div>
        <div role="group" aria-label="Vista" className="flex rounded-md border p-0.5">
          {(['grid', 'canvas'] as const).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => chooseView(v)}
              className={`inline-flex h-6 items-center gap-1.5 rounded px-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring ${view === v ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {v === 'grid' ? <LayoutGrid className="size-3.5" aria-hidden /> : <Waypoints className="size-3.5" aria-hidden />}
              <span className="max-lg:sr-only">{v === 'grid' ? 'Cuadrícula' : 'Lienzo'}</span>
            </button>
          ))}
        </div>
        <BackgroundMenu {...backdrop} />
        {/* El contador aparece y desaparece; esta región fija es la que anuncian los lectores de pantalla. */}
        <span className="sr-only" aria-live="polite">
          {waitingN === 0 ? '' : waitingN === 1 ? 'Una sesión te espera' : `${waitingN} sesiones te esperan`}
        </span>
        {waitingN > 0 && (
          <button
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-honey hover:bg-primary/25 focus-visible:outline-2 focus-visible:outline-ring"
            onClick={() => {
              const id = firstWaiting(sessions, [...visible, ...ids]); // primero uno que ya se ve; si no hay, uno oculto
              if (id) revealPanel(id);
            }}
          >
            <span className="size-1.5 rounded-full bg-honey" aria-hidden />
            {waitingN === 1 ? '1 te espera' : `${waitingN} te esperan`}
          </button>
        )}
        {quota.filter((q) => !(Date.parse(q.resetsAt) <= Date.now())).map((q) => {
          const name = q.name.replace(/ models$/i, '');
          const left = `${Math.round(q.remaining * 100)} %`;
          const resets = new Date(q.resetsAt).toLocaleString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
          return (
            <Tooltip key={q.name}>
              <TooltipTrigger
                aria-label={`Cupo de ${name}: queda ${left}`}
                className="rounded px-1 py-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums max-sm:hidden focus-visible:outline-2 focus-visible:outline-ring"
              >
                {name}<span className="max-lg:hidden">: queda</span> {left}
              </TooltipTrigger>
              <TooltipContent>Te queda el {left} del cupo de {name}. Se renueva el {resets}</TooltipContent>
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
          <Brain className={hasNewNotes ? 'text-honey' : undefined} /> <span className="max-lg:hidden">Memoria</span>
          {notes.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{notes.length}</span>}
          {hasNewNotes && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-honey" aria-hidden />}
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="sm" aria-keyshortcuts="Alt+N" onClick={() => openDialog()}>
              <Plus /> <span className="max-sm:sr-only">Nueva sesión</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Alt+N</TooltipContent>
        </Tooltip>
      </header>
      {memoryOpen && <MemoryDialog notes={notes} send={send} onClose={closeMemory} />}
      {dialogOpen && (
        <NewSessionDialog recents={recents} agents={agents} sessions={sessions} send={send} error={lastError} sessionCount={sessions.length} initialCwd={dialogCwd} onClose={closeDialog} />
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
      <Sheet.Root open={narrow && sheetOpen} onOpenChange={setSheetOpen}>
        <Sheet.Portal>
          <Sheet.Overlay className="fixed inset-0 z-50 bg-black/50 motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0" />
          <Sheet.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 w-[260px] max-w-[85vw] border-r shadow-lg duration-200 outline-none motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:slide-out-to-left motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:slide-in-from-left"
            // al elegir una sesión el foco ya está en su terminal; en los demás casos vuelve al botón
            onCloseAutoFocus={(e) => { e.preventDefault(); if (document.activeElement === document.body) barButton.current?.focus(); }}
          >
            <Sheet.Title className="sr-only">Proyectos</Sheet.Title>
            {sidebar}
          </Sheet.Content>
        </Sheet.Portal>
      </Sheet.Root>
      <div className="flex min-h-0 flex-1">
      {!narrow && docked && projects.length > 0 && <div className="w-[260px] shrink-0 border-r">{sidebar}</div>}
      <main className="relative isolate flex min-w-0 flex-1 flex-col">
      <Backdrop background={backdrop.background} own={backdrop.own} />
      {/* con la barra a la vista ya se nota qué está elegido; sin ella, faltarían paneles sin explicación */}
      {(narrow || !docked) && visible.length > 0 && visible.length < sessions.length && (
        <div className="flex items-center gap-2 border-b bg-card px-3 py-1 text-xs text-muted-foreground">
          <span className="min-w-0 truncate" title={only}>Solo <span className="font-medium text-foreground">{only}</span></span>
          <span className="shrink-0 tabular-nums">{visible.length} de {sessions.length}</span>
          <Button variant="ghost" size="xs" className="ml-auto" onClick={() => chooseFocus({ type: 'all' })}>Ver todas</Button>
        </div>
      )}
      {project && rows.length === 0 ? (
        <div className={picture ? empty : `${empty} p-4`}>
          <p className="text-lg font-semibold text-balance">Aún no hay sesiones en {project.name}</p>
          <p className="max-w-full font-mono text-xs break-all text-muted-foreground">{project.path}</p>
          <Button onClick={() => openDialog(project.path)}><Plus /> Nueva sesión</Button>
          {sessions.length > 0 && <Button variant="ghost" size="sm" onClick={() => chooseFocus({ type: 'all' })}>Ver todas las sesiones</Button>}
        </div>
      ) : rows.length === 0 ? (
        <div className={empty}>
          <FluidOrb size={180} color="#F5A524" className="mb-2" aria-hidden />
          <p className="text-lg font-semibold">Abre tu primera sesión</p>
          <p className="max-w-sm text-sm text-muted-foreground">Claude Code, Antigravity, OpenCode o una terminal, cada una en su panel y, si quieres, en su propia rama. Colmena te avisa cuando alguna te espera.</p>
          <Button onClick={() => openDialog()}><Plus /> Nueva sesión</Button>
          <p className="text-xs text-muted-foreground">o pulsa <Kbd>Alt</Kbd> + <Kbd>N</Kbd></p>
        </div>
      ) : view === 'canvas' ? (
        <Canvas sessions={shown} usage={usage} ids={visible} taken={sessions.flatMap((s) => (s.layout ? [s.layout] : []))} frame={frame} send={send} reopen={openAgain} subscribe={subscribe} apiRef={canvasApi} />
      ) : (
        // key por lo que se ve y la forma de la cuadrícula: al cambiar filas/columnas se reinician los tamaños
        <Group key={`${frame}:${rows.map((r) => r.length).join('-')}`} orientation="vertical" className={`min-h-0 flex-1 ${gap.pad}`}>
          {rows.map((row, i) => (
            <Fragment key={`row-${i}`}>
              {i > 0 && <Separator className={`${gap.row} ${gap.line}`} />}
              <ResizablePanel id={`row-${i}`} minSize="10%">
                <Group orientation="horizontal">
                  {row.map((s, j) => (
                    <Fragment key={s.id}>
                      {j > 0 && <Separator className={`${gap.col} ${gap.line}`} />}
                      <ResizablePanel id={s.id} minSize={150}>
                        <Panel session={s} usage={usage[s.id]} position={visible.indexOf(s.id) + 1} onMove={move} send={send} reopen={openAgain} subscribe={subscribe} />
                      </ResizablePanel>
                    </Fragment>
                  ))}
                </Group>
              </ResizablePanel>
            </Fragment>
          ))}
        </Group>
      )}
      </main>
      </div>
    </div>
    </TooltipProvider>
  );
}
