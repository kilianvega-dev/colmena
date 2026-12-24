import type { ReactNode } from 'react';
import type { SessionKind, SessionUsage, ToolCost } from '../server/protocol.ts';
import { cacheShare, formatTokens, spent, toolLabel } from './usage-format.ts';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const percent = (x: number) => `${Math.round(x * 100)}\u00a0%`;

function Fact({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="py-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <dt className="text-sm font-medium">{label}</dt>
        <dd className="shrink-0 text-base font-semibold tabular-nums">{value}</dd>
      </div>
      <dd className="mt-0.5 text-sm text-muted-foreground">{children}</dd>
    </div>
  );
}

// Barras de un solo tono neutro: el miel queda para "te espera".
function Bars({ title, items }: { title: string; items: ToolCost[] }) {
  const max = Math.max(...items.map((i) => i.tokens));
  return (
    <section className="min-w-0">
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      <ol className="flex flex-col gap-2">
        {items.map(({ name, tokens }, i) => (
          <li key={i} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate" title={name}>{toolLabel(name)}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">{formatTokens(tokens)}</span>
            </div>
            <div className="mt-1 h-1 rounded-r-full bg-stone-500" style={{ width: `${Math.max(1, (tokens / max) * 100)}%` }} aria-hidden />
          </li>
        ))}
      </ol>
    </section>
  );
}

export function UsageDialog({ name, kind, usage, onClose }: { name: string; kind: SessionKind; usage: SessionUsage; onClose: () => void }) {
  const { total, today, subagents, startShare, tools, biggest, byModel } = usage;
  const models = Object.entries(byModel).sort((a, b) => spent(b[1]) - spent(a[1]));
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug break-words">Tokens y contexto de «{name}»</DialogTitle>
          <DialogDescription>Cuánto lleva gastado esta sesión y en qué se fue. Se lee de los archivos de tu equipo; nada sale de aquí.</DialogDescription>
        </DialogHeader>
        {/* enfocable: aquí dentro no hay botones y sin esto el teclado no puede desplazarlo */}
        <div tabIndex={0} role="group" aria-label="Detalle del gasto" className="-mx-2 flex min-h-0 flex-1 flex-col gap-5 overflow-auto rounded-md px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <dl className="divide-y border-y">
            <Fact label="Gastados" value={formatTokens(spent(total))}>
              {formatTokens(total.input)} de entrada nueva{total.cacheWrite > 0 && `, ${formatTokens(total.cacheWrite)} guardados en caché`} y {formatTokens(total.output)} de respuesta. Hoy: {formatTokens(spent(today))}.
            </Fact>
            <Fact label="Releídos de caché" value={formatTokens(total.cacheRead)}>
              {percent(cacheShare(total))} de lo que entró ya estaba en caché, que cuesta mucho menos.
            </Fact>
            <Fact label="Contexto de inicio" value={startShare === null ? 'sin dato' : `aprox. ${percent(startShare)}`}>
              {startShare === null
                ? 'Se calcula a partir de la segunda respuesta.'
                : 'De lo que entra, la parte que ya venía en la primera llamada: instrucciones, memoria y herramientas. Se relee en cada respuesta.'}
            </Fact>
          </dl>
          {kind === 'agy' ? (
            <p className="text-sm text-muted-foreground">Antigravity no detalla esto por herramienta.</p>
          ) : tools.length > 0 && (
            <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
              <Bars title="Por herramienta (aprox.)" items={tools} />
              <Bars title="Resultados más grandes (aprox.)" items={biggest} />
            </div>
          )}
          <section>
            <h3 className="mb-1 text-sm font-medium">Gastados por modelo</h3>
            <dl className="text-sm">
              {models.map(([model, t]) => (
                <div key={model} className="flex justify-between gap-4 py-1">
                  <dt className="truncate font-mono text-xs leading-5" title={model}>{model}</dt>
                  <dd className="shrink-0 text-muted-foreground tabular-nums">{formatTokens(spent(t))}</dd>
                </div>
              ))}
              {spent(subagents) > 0 && (
                <div className="mt-1 flex justify-between gap-4 border-t pt-2">
                  <dt>De ese total, en subagentes</dt>
                  <dd className="shrink-0 text-muted-foreground tabular-nums">{formatTokens(spent(subagents))}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
