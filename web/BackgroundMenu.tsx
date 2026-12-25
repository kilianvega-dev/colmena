import { useRef, useState } from 'react';
import { Popover } from 'radix-ui';
import { Hexagon, ImagePlus, Wallpaper } from 'lucide-react';
import abeja from './abeja.webp';
import { MAX } from './background.ts';
import type { useBackground } from './background.ts';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const NOTES = {
  ready: 'Tu imagen se guarda solo en este equipo.',
  busy: 'Preparando tu imagen…',
  failed: 'No pude usar esa imagen. Prueba con otra en JPG, PNG o WebP.',
};

export function BackgroundMenu({ background, own, change, pick }: ReturnType<typeof useBackground>) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<keyof typeof NOTES>('ready');
  const choose = async (file: File) => {
    setStatus('busy');
    try {
      await pick(file);
      setStatus('ready');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <Popover.Root onOpenChange={() => setStatus((s) => (s === 'failed' ? 'ready' : s))}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Popover.Trigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Fondo" className="text-muted-foreground hover:text-foreground">
              <Wallpaper />
            </Button>
          </Popover.Trigger>
        </TooltipTrigger>
        <TooltipContent>Fondo</TooltipContent>
      </Tooltip>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          aria-labelledby="fondo-titulo"
          onOpenAutoFocus={(e) => {
            e.preventDefault(); // el foco va al fondo elegido, no al primero de la fila
            (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[aria-pressed=true]')?.focus();
          }}
          className="z-50 flex max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-1rem)] flex-col gap-3 overflow-y-auto rounded-lg border bg-popover p-3 shadow-lg outline-none motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0"
        >
          <h2 id="fondo-titulo" className="text-sm font-semibold">Fondo</h2>
          <div className="grid grid-cols-3 gap-2">
            {([['panal', 'Panal', undefined], ['abeja', 'Abeja', abeja], ['propia', 'Tu imagen', own]] as const).map(([kind, label, image]) => (
              <button
                key={kind}
                type="button"
                aria-pressed={background.kind === kind}
                onClick={() => (kind === 'propia' && !own ? input.current?.click() : change({ kind }))}
                className={`rounded-md p-1 pb-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring ${background.kind === kind ? 'bg-secondary text-foreground ring-1 ring-ring/60' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}
              >
                <span
                  className="cera mb-1.5 flex aspect-[8/5] items-center justify-center rounded-sm"
                  style={image ? { background: `url("${image}") center / cover` } : undefined}
                >
                  {!image && (kind === 'panal' ? <Hexagon className="size-5 text-honey/50" aria-hidden /> : <ImagePlus className="size-5" aria-hidden />)}
                </span>
                {label}
              </button>
            ))}
          </div>
          {background.kind !== 'panal' && (
            <div className="flex flex-col gap-1">
              {([['opacity', 'Opacidad', '%'], ['blur', 'Desenfoque', 'px'], ['dim', 'Oscurecimiento', '%']] as const).map(([key, label, unit]) => (
                <label key={key} className="grid h-7 grid-cols-[6.25rem_1fr_2.75rem] items-center gap-2 text-xs">
                  {label}
                  <input
                    type="range"
                    max={MAX[key]}
                    value={background[key]}
                    aria-valuetext={`${background[key]} ${unit}`}
                    onChange={(e) => change({ [key]: e.target.valueAsNumber })}
                    className="min-w-0 rounded-sm accent-[var(--primary)] focus-visible:outline-2 focus-visible:outline-ring"
                  />
                  <span className="text-right text-muted-foreground tabular-nums" aria-hidden>{background[key]} {unit}</span>
                </label>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            <p role="status" className={`flex-1 text-xs text-pretty ${status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}>{NOTES[status]}</p>
            {own && <Button variant="secondary" size="xs" onClick={() => input.current?.click()}>Cambiar imagen</Button>}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ''; // para poder elegir otra vez el mismo archivo
              if (file) void choose(file);
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
