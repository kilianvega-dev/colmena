import { useEffect, useState } from 'react';
import { CircleArrowUp, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// Solo aparece en la app de escritorio, cuando la versión nueva ya está descargada. Va en gris: el miel es de quien te espera.
export function UpdateNotice() {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => { void window.colmenaApp?.updateReady().then(setVersion); }, []);

  return (
    <>
      <span className="sr-only" aria-live="polite">{version && 'Hay una versión nueva de Colmena'}</span>
      {version && (
        <div className="flex shrink-0 items-center rounded-md border">
          <span className="pr-1 pl-2 text-xs text-muted-foreground max-xl:hidden" aria-hidden>Hay una versión nueva</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="xs" onClick={() => window.colmenaApp?.update()}>
                {/* por debajo de este ancho no cabe junto a «N te esperan» y el cupo */}
                <CircleArrowUp /> <span className="max-[820px]:sr-only">Reiniciar y actualizar</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Cierra Colmena, instala la versión {version} y la vuelve a abrir</TooltipContent>
          </Tooltip>
          <Button variant="ghost" size="icon-xs" aria-label="Cerrar aviso de versión nueva" className="text-muted-foreground max-[660px]:hidden" onClick={() => setVersion(null)}><X /></Button>
        </div>
      )}
    </>
  );
}
