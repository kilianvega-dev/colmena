import { useEffect, useRef, useState } from 'react';
import { Folder, Sparkles, SquareTerminal } from 'lucide-react';
import type { ClientMessage, SessionKind } from '../server/protocol.ts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  recents: string[];
  send: (m: ClientMessage) => void;
  error: string | null;
  sessionCount: number;
  onClose: () => void;
}

const folderName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export function NewSessionDialog({ recents, send, error, sessionCount, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<SessionKind>('claude');
  const [cwd, setCwd] = useState('');
  const initialCount = useRef(sessionCount);

  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
  }, []);

  // Si el servidor responde error el diálogo sigue abierto; si crea, la lista de sesiones crece y se cierra.
  useEffect(() => { if (sessionCount > initialCount.current) onClose(); }, [sessionCount, onClose]);

  const submit = (path: string) => {
    if (path.trim()) send({ type: 'create', kind, cwd: path.trim() });
  };

  const kindOption = (k: SessionKind, label: string, icon: React.ReactNode) => (
    <Button
      type="button"
      variant={kind === k ? 'secondary' : 'ghost'}
      size="sm"
      aria-pressed={kind === k}
      className={kind === k ? 'ring-1 ring-ring/60' : 'text-muted-foreground'}
      onClick={() => setKind(k)}
    >
      {icon}
      {label}
    </Button>
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="sm:max-w-lg"
        // Radix enfoca el primer control (el botón Claude); la ruta es lo que se escribe primero.
        onOpenAutoFocus={(e) => { e.preventDefault(); input.current?.focus(); }}
      >
        <form onSubmit={(e) => { e.preventDefault(); submit(cwd); }} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Nueva sesión</DialogTitle>
            <DialogDescription>Elige qué abrir y en qué carpeta.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2" role="group" aria-label="Tipo de sesión">
            {kindOption('claude', 'Claude', <Sparkles className="text-honey" />)}
            {kindOption('terminal', 'Terminal', <SquareTerminal />)}
          </div>
          <input
            ref={input}
            value={cwd}
            onChange={(e) => setCwd(e.target.value)}
            placeholder="Pega la ruta de la carpeta"
            aria-label="Ruta de la carpeta"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
          {recents.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted-foreground">Recientes</p>
              <ul className="flex max-h-48 flex-col gap-0.5 overflow-auto">
                {recents.map((r) => (
                  <li key={r}>
                    <button
                      type="button"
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
