import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { Gauge, GitBranch, Play, RotateCcw, Square, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ClientMessage, SessionInfo, SessionUsage } from '../server/protocol.ts';
import { AGENT_UI, DOT, statusLabel } from './agents-ui.ts';
import { UsageDialog } from './UsageDialog.tsx';
import { formatTokens, spent } from './usage-format.ts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label={label} onClick={onClick} className="nodrag text-muted-foreground hover:text-foreground">
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

interface Props {
  session: SessionInfo;
  usage?: SessionUsage | null;
  position: number; // 1-based; Alt+position lo enfoca (hasta 9)
  onMove: (id: string, to: number) => void; // `to` es base 0
  send: (m: ClientMessage) => void;
  reopen: (id: string, cwd: string) => void;
  subscribe: (id: string, cb: (data: string, replay: boolean) => void) => () => void;
  // Solo en el lienzo: con zoom distinto de 100% la terminal no recibe teclas; un clic la acerca.
  mode?: 'grid' | 'canvas';
  interactive?: boolean;
  onReveal?: () => void;
  onZoomWheel?: (e: React.WheelEvent) => void;
}

Terminal.strings.promptLabel = 'Entrada de la terminal'; // lo leen los lectores de pantalla

const DRAG_TYPE = 'application/x-colmena-panel';

export function Panel({ session, usage, position, onMove, send, reopen, subscribe, mode = 'grid', interactive = true, onReveal, onZoomWheel }: Props) {
  const canvas = mode === 'canvas';
  const [dropTarget, setDropTarget] = useState(false);
  const { id, kind, cwd, status } = session;
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = new Terminal({
      fontSize: 13,
      fontFamily: '"Cascadia Mono", Consolas, monospace',
      theme: { background: '#100e0d', foreground: '#e7e5e4', cursor: '#f5a524', cursorAccent: '#100e0d', selectionBackground: '#44403c' },
      // El de xterm abre primero una ventana vacía, y la app de escritorio la bloquea. Se confirma porque el texto puede esconder otra dirección.
      linkHandler: { activate: (_e, uri) => { if (confirm(`¿Abrir ${uri} en el navegador?`)) window.open(uri, '_blank', 'noopener'); } },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(box.current!);
    fit.fit(); // antes de escribir el historial: el servidor no repinta si el tamaño no cambió
    const unsub = subscribe(id, (data, replay) => {
      if (replay) term.reset();
      term.write(data);
    });
    const onData = term.onData((data) => send({ type: 'input', id, data }));
    let cols = 0, rows = 0;
    const ro = new ResizeObserver(() => {
      try {
        fit.fit();
        if (term.cols === cols && term.rows === rows) return;
        ({ cols, rows } = term);
        send({ type: 'resize', id, cols, rows });
      } catch { /* panel sin tamaño todavía */ }
    });
    ro.observe(box.current!);
    return () => { ro.disconnect(); onData.dispose(); unsub(); term.dispose(); };
  }, [id, send, subscribe]);

  const folder = cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd;
  const name = session.name ?? folder;
  const [editing, setEditing] = useState(false);
  const commit = (value: string) => {
    setEditing(false);
    const v = value.trim();
    if (v !== name) send({ type: 'rename', id, name: v === folder ? '' : v });
  };
  const label = statusLabel(session);
  const waiting = status === 'esperando';
  const agent = AGENT_UI[kind];
  const [usageOpen, setUsageOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  // Un panel aislado tiene su worktree: antes de quitarlo se pregunta qué hacer con la carpeta.
  const remove = (deleteWorktree?: boolean) => {
    setConfirmRemove(false);
    send({ type: 'remove', id, ...(deleteWorktree && { deleteWorktree: true }) });
  };

  return (
    <div
      data-panel-id={id}
      // en el lienzo el panel flota sobre el fondo de cera: borde más claro y sombra
      className={`@container flex h-full flex-col overflow-hidden rounded-lg border bg-panel ${canvas ? 'shadow-[0_14px_40px_-10px_rgb(0_0_0/0.7)]' : ''} ${dropTarget ? 'border-sky-400' : waiting ? 'waiting border-transparent' : canvas ? 'border-input' : 'border-border'}`}
      onDragOver={(e) => {
        if (canvas || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDropTarget(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(false);
      }}
      onDrop={(e) => {
        setDropTarget(false);
        const dragged = e.dataTransfer.getData(DRAG_TYPE);
        if (canvas || !dragged || dragged === id) return;
        e.preventDefault();
        onMove(dragged, position - 1);
      }}
    >
      <div
        // en el lienzo arrastra React Flow (dragHandle .colmena-drag), no el arrastre HTML5 de la cuadrícula
        draggable={!editing && !canvas}
        title={canvas ? 'Arrastra para mover el panel' : 'Arrastra para mover el panel (o Alt+Shift+←/→)'}
        className={`flex items-center gap-2 border-b bg-card px-2 py-1 text-sm @max-3xs:gap-1 ${canvas ? 'colmena-drag' : ''} ${editing ? '' : 'cursor-grab active:cursor-grabbing'}`}
        onDragStart={(e) => {
          if (canvas) return;
          e.dataTransfer.setData(DRAG_TYPE, id);
          e.dataTransfer.effectAllowed = 'move';
        }}
      >
        {position <= 9 && (
          <Kbd className="nodrag hidden @sm:inline-flex" title={`Alt+${position} enfoca este panel`}>{position}</Kbd>
        )}
        <agent.Icon className="size-4 shrink-0" style={{ color: agent.color }} aria-hidden />
        {editing ? (
          <input
            autoFocus
            defaultValue={name}
            maxLength={60}
            aria-label="Nombre del panel"
            className="nodrag w-48 rounded border border-input bg-background px-1 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => commit(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') setEditing(false);
            }}
          />
        ) : (
          <button
            className="nodrag truncate rounded font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            title={[cwd, session.model && `Modelo ${session.model}`, session.branch && `Rama ${session.branch}`, 'Doble clic o F2 para renombrar'].filter(Boolean).join('\n')}
            aria-label={`${name}, renombrar panel`}
            onDoubleClick={() => setEditing(true)}
            onKeyDown={(e) => { if (e.key === 'F2' || e.key === 'Enter') setEditing(true); }}
          >
            {name}
          </button>
        )}
        <span className="sr-only">{agent.label}</span>
        <span
          title={label}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${waiting ? 'bg-primary text-primary-foreground @max-3xs:px-1' : 'bg-secondary text-secondary-foreground @max-3xs:bg-transparent @max-3xs:px-0'}`}
        >
          <span className={`size-1.5 rounded-full ${DOT[label]}`} aria-hidden />
          <span className="@max-3xs:sr-only">{label}</span>
        </span>
        {/* panel angosto: primero caben el nombre, el estado y los botones; modelo y rama siguen en el título del nombre */}
        {session.model && <span className="hidden min-w-0 truncate font-mono text-xs text-muted-foreground @lg:inline" title="Modelo">{session.model}</span>}
        {usage && (
          <button
            className="nodrag hidden shrink-0 items-center gap-1 rounded px-1 py-1 text-xs text-muted-foreground tabular-nums @[14rem]:inline-flex hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            title={`Tokens gastados desde que empezó la sesión (hoy: ${formatTokens(spent(usage.today))}). Clic para ver en qué se fueron`}
            aria-label={`Tokens de la sesión: ${formatTokens(spent(usage.total))}`}
            aria-haspopup="dialog"
            onClick={() => setUsageOpen(true)}
          >
            <Gauge className="hidden size-3.5 @sm:block" aria-hidden />
            {formatTokens(spent(usage.total))}
          </button>
        )}
        {session.branch && (
          <span className="hidden min-w-0 items-center gap-1 font-mono text-xs text-muted-foreground @xl:inline-flex" title={`Rama ${session.branch}\n${session.worktree ?? ''}`}>
            <GitBranch className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{session.branch}</span>
          </span>
        )}
        <span className="flex-1" />
        {status === 'cerrado' && (kind === 'claude' || kind === 'agy' || kind === 'opencode') && (
          <IconAction label="Reanudar" onClick={() => send({ type: 'resume', id })}><Play /></IconAction>
        )}
        {status === 'cerrado' && kind === 'terminal' && (
          <IconAction label="Abrir de nuevo" onClick={() => reopen(id, cwd)}><RotateCcw /></IconAction>
        )}
        {status !== 'cerrado' && <IconAction label="Cerrar" onClick={() => send({ type: 'close', id })}><Square /></IconAction>}
        <IconAction label="Quitar" onClick={() => (session.worktree ? setConfirmRemove(true) : remove())}><X /></IconAction>
      </div>
      {usageOpen && usage && <UsageDialog name={name} kind={kind} usage={usage} onClose={() => setUsageOpen(false)} />}
      {confirmRemove && (
        <Dialog open onOpenChange={(open) => { if (!open) setConfirmRemove(false); }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Quitar «{name}»</DialogTitle>
              <DialogDescription>
                Este panel trabaja en su propia carpeta (worktree). ¿Borrar también la carpeta? La rama <span className="font-mono">{session.branch}</span> se conserva siempre, y si la carpeta tiene cambios sin guardar no se borra.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setConfirmRemove(false)}>Cancelar</Button>
              <Button variant="secondary" onClick={() => remove(true)}>Borrar carpeta</Button>
              <Button autoFocus onClick={() => remove()}>Conservar carpeta</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      <div
        className={`relative min-h-0 min-w-0 flex-1 bg-panel ${canvas ? 'nodrag nowheel' : ''}`}
        // Ctrl + rueda (y pellizcar) hace zoom del lienzo aunque el puntero esté sobre la terminal
        onWheelCapture={canvas ? (e) => { if (e.ctrlKey) { e.stopPropagation(); onZoomWheel?.(e); } } : undefined}
      >
        <div ref={box} className="absolute inset-0" />
        {canvas && !interactive && (
          <button
            className="absolute inset-0 z-10 cursor-zoom-in bg-transparent"
            aria-label={`Acercar a ${name}`}
            onClick={onReveal}
          />
        )}
      </div>
    </div>
  );
}
