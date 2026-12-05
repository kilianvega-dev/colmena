import { useState } from 'react';
import { Brain, Trash2 } from 'lucide-react';
import type { ClientMessage, Note, NoteType } from '../server/protocol.ts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  notes: Note[];
  send: (m: ClientMessage) => void;
  onClose: () => void;
}

const TYPE_LABEL: Record<NoteType, string> = { feedback: 'Regla', project: 'Proyecto', user: 'Usuario', reference: 'Referencia' };
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const folderName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export function ago(iso: string, now = Date.now()): string {
  const min = Math.round((now - Date.parse(iso)) / 60000);
  if (!Number.isFinite(min)) return '';
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

export function MemoryDialog({ notes, send, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const q = plain(query.trim());
  const shown = q ? notes.filter((n) => plain(`${n.name} ${n.description} ${n.body} ${n.author}`).includes(q)) : notes;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Brain className="size-4 text-honey" aria-hidden /> Memoria compartida</DialogTitle>
          <DialogDescription>
            Lo que tus sesiones de Claude anotan con <code className="text-foreground">recordar</code>. Cada sesión nueva ve las notas de su carpeta y las reglas generales.
          </DialogDescription>
        </DialogHeader>
        {notes.length > 0 && (
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar notas"
            aria-label="Filtrar notas"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        )}
        <div className="-mx-2 min-h-0 flex-1 overflow-auto px-2">
          {notes.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Brain className="size-8 text-muted-foreground" aria-hidden />
              <p className="font-medium">Todavía no hay notas</p>
              <p className="max-w-sm text-sm text-muted-foreground">Cuando una sesión aprenda algo que valga la pena guardar, aparecerá aquí y las demás sesiones podrán usarlo. También puedes pedírselo: «recuerda que…».</p>
            </div>
          ) : shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Ninguna nota coincide con «{query}».</p>
          ) : (
            <ul className="flex flex-col gap-2" aria-label="Notas">
              {shown.map((n) => (
                <li key={n.name} className="rounded-md border bg-card">
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-start gap-3 rounded-md px-3 py-2.5 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring">
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">{n.name}</span>
                          <Badge variant={n.type === 'feedback' ? 'default' : 'secondary'}>{TYPE_LABEL[n.type]}</Badge>
                        </span>
                        <span className="mt-0.5 block text-sm text-muted-foreground">{n.description}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {n.author || 'sesión'} · {folderName(n.folder) !== n.author && <><span title={n.folder}>{folderName(n.folder)}</span> · </>}<time dateTime={n.updated} title={n.updated}>{ago(n.updated)}</time>
                        </span>
                      </span>
                      {confirming === n.name ? (
                        <span className="flex shrink-0 items-center gap-1" onClick={(e) => e.preventDefault()}>
                          <Button size="xs" variant="destructive" onClick={() => { send({ type: 'deleteNote', name: n.name }); setConfirming(null); }}>Borrar</Button>
                          <Button size="xs" variant="ghost" onClick={() => setConfirming(null)}>Cancelar</Button>
                        </span>
                      ) : (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={`Borrar la nota ${n.name}`}
                          className="shrink-0 text-muted-foreground"
                          onClick={(e) => { e.preventDefault(); setConfirming(n.name); }}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </summary>
                    <pre className="border-t px-3 py-2.5 font-sans text-sm whitespace-pre-wrap">{n.body}</pre>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
