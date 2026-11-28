# Pulido visual "Panal de noche"

Fecha: 2026-11-28. Decisiones de Kilian salvo donde dice "decisión de Claude".

## Intención

Colmena funciona, pero se ve gris y genérica. Antes de postular, la primera impresión (la captura del README y quien la abra con `npx claude-colmena`) tiene que transmitir que es una herramienta cuidada y propia.

## Dirección aprobada: "Panal de noche"

Oscura y cálida. No compite con las terminales. Tiene un único acento, el **miel** `#F5A524`, reservado para lo que pide atención.

- **Fondo:** piedra oscura cálida (escala `stone` de Tailwind) en vez de `neutral`.
- **Estados** (píldora con punto **y** texto, nunca solo color):
  - `trabajando`: ámbar, el punto late.
  - `esperando`: miel brillante, el borde del panel respira.
  - `terminado`: verde apagado.
  - `iniciando`: azul.
  - `cerrado` / `cerrada`: gris.
  - `abierta` (terminal): verde apagado.
- **Cabecera de panel:** número del atajo (`kbd`), ícono del tipo (✦ Claude, `>_` terminal), nombre en negrita y estado. Las acciones (Reanudar, Abrir de nuevo, Cerrar, Quitar) van como botones de ícono con tooltip y `aria-label` con su texto.
- **Barra superior:** hexágono como logo, la palabra "Colmena", el contador "N te esperan" (solo si N > 0; al hacer clic enfoca el primer panel en `esperando`) y el botón miel "Nueva sesión" con tooltip "Alt+N".
- **Estado vacío:** Fluid Orb miel, el texto "Abre tu primera sesión", el botón y la pista `Alt+N`.
- **Tipografía:** Inter (del sistema, con respaldo `system-ui`) para la interfaz. Cascadia Mono para xterm, con respaldo `Consolas, monospace`.
- **Movimiento:** solo el latido de `trabajando` y la respiración de `esperando`. Ambos se desactivan con `prefers-reduced-motion`.
- **Tema de xterm:** fondo igual al del panel y cursor miel.

## Enfoques considerados

1. **Base de shadcn/ui + Fluid Orb en el estado vacío (elegido).** Componentes accesibles de fábrica, en línea con las librerías favoritas de Kilian. El efecto WebGL solo aparece cuando no hay terminales.
2. Solo Tailwind propio: diff más chico, pero obliga a reinventar a mano un tooltip y un diálogo accesibles.
3. Efectos de Aceternity en toda la app: impresionan en la captura, pero distraen de las terminales y pesan más.

## Cómo se construye

- `npx shadcn@latest init` con alias `@/` → `web/` (en `tsconfig.json` y `vite.config.ts`).
- Componentes de shadcn: `button`, `dialog`, `tooltip`, `badge` y `kbd`. Íconos: `lucide-react`.
- `npx shadcn@latest add swamimalode07/rare-ui/fluid-orb`.
- `NewSessionDialog` pasa al `Dialog` de shadcn, pero conserva su comportamiento actual: foco en la ruta, Enter crea, Escape cierra y el error del servidor se ve dentro del diálogo.
- **Crédito de Rare UI** (obligatorio por su licencia): una línea en el README con enlace a https://rareui.com.

## Metas y límites

- Sin cambios de comportamiento. Las 74 pruebas siguen pasando y los atajos, renombrar, arrastrar y los avisos funcionan igual.
- Contraste AA en todo el texto. Los estados se distinguen sin depender del color.
- **Anti-meta:** nada animado ni brillante mientras hay terminales, salvo `esperando`.
- Las dependencias nuevas de interfaz van como `devDependencies`, porque se empaquetan en `dist/`. El paquete de npm no debe crecer en dependencias de ejecución.

## A criterio del constructor

- Los tonos exactos de `stone` y el color de cada estado, siempre que cumplan AA.
- El tamaño del orb y el espaciado.
- El SVG del hexágono del logo.
