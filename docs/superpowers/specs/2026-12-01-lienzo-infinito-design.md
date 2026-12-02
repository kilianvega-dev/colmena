# Lienzo infinito

Fecha: 2026-12-01. Decisiones de Kilian salvo donde dice "decisión de Claude".

## Intención

Hoy los paneles viven en una cuadrícula automática: no se pueden acomodar libremente ni ver muchas sesiones de un vistazo. El lienzo infinito, inspirado en Deska, deja cada panel donde Kilian quiera y permite alejarse para ver todo. Además es la función más visible para el repo antes de postular.

## Qué se construye: "un lienzo con dos alturas"

- **Interruptor "Cuadrícula | Lienzo"** en la barra superior. La cuadrícula actual se queda tal cual, con su arrastre para reordenar. La elección se recuerda por navegador (`localStorage`). *Decisión de Claude:* el modo por defecto es la cuadrícula, para no sorprender a quien ya la usa.
- **Paneles libres en el lienzo:** se mueven arrastrando la cabecera y cambian de tamaño desde la esquina inferior derecha. Tamaño mínimo 360×220 (decisión de Claude, para que una terminal siga siendo usable).
- **Posición y tamaño se guardan** en el servidor (`state.json`), así que todas las pestañas ven lo mismo y sobreviven a un reinicio.
- **Navegar:** arrastrar el fondo o usar la rueda desplaza la vista. Ctrl + rueda (o pellizcar en el trackpad) hace zoom, entre 0,2× y 1×. Los botones − / + / "Ver todo" encuadran todos los paneles.
- **Las terminales solo se usan al 100%.** Con zoom distinto de 1, cada panel muestra su terminal en vivo pero no recibe teclas ni clics: un clic en el panel acerca la vista a ese panel al 100%, lo centra y enfoca su terminal. Así se evita que el mouse apunte mal o que el texto cambie de columnas.
- **Lo que ya existe sigue funcionando en el lienzo:**
  - **Alt+1…9** y el contador "te espera" mueven la vista hasta ese panel (al 100%, centrado) y enfocan su terminal.
  - El borde que respira en `esperando`, renombrar, las acciones de la cabecera y los avisos funcionan igual.
- **Sesiones nuevas** sin posición guardada aparecen en el siguiente hueco libre a la derecha de lo que ya hay, con tamaño 640×400 (decisión de Claude).
- **Fondo:** una trama de hexágonos en contorno muy tenue (`stone-800` sobre el fondo), basada en el Hexagon Background de shadcn.io pero **sin animación ni efecto de mouse**. Se desplaza y escala con la vista.

## Fuera de esta versión

Notas o navegador dentro del lienzo, varios lienzos, minimapa, mover paneles con flechas en el lienzo (la cuadrícula sigue teniendo Alt+Shift+←/→ como alternativa de teclado) y paneles agrupados.

## Qué sería fracasar

- Escribir en una terminal del lienzo mueve el lienzo, o hacer scroll dentro de la terminal hace zoom.
- Texto borroso o columnas que bailan al hacer zoom.
- Perder la posición de los paneles al reiniciar.
- Que la cuadrícula deje de funcionar como antes.

## Enfoques considerados

1. **React Flow (`@xyflow/react` 13) (elegido).** Ya resuelve desplazar, hacer zoom hacia el cursor, gestos del trackpad, `fitView`, arrastrar desde una zona (`dragHandle`) y cambiar tamaño (`NodeResizer`). Las clases `nodrag` y `nowheel` aíslan la terminal de los gestos del lienzo. Va en `devDependencies`, porque se empaqueta en `dist/`.
2. Lienzo propio con `transform`: sin dependencias, pero obliga a reescribir a mano lo que React Flow ya trae probado.
3. tldraw: pesado y su licencia exige una clave en producción.

## Cómo se construye

**Protocolo y servidor**
- `SessionInfo` gana un campo opcional `layout?: { x: number; y: number; w: number; h: number }`, que se guarda en `state.json` junto con la sesión.
- Mensaje nuevo `{ type: 'layout', id, layout }`. El servidor lo valida (cuatro números finitos; `w ≥ 360`, `h ≥ 220`, y si no se cumple los sube a ese mínimo), lo guarda y lo difunde como `session`.

**Interfaz**
- `web/Canvas.tsx` monta `ReactFlow`. Un nodo por sesión, de tipo `panel`, que renderiza el `Panel` actual.
- `dragHandle` apunta a la cabecera del panel y el área de la terminal lleva `nodrag nowheel`. Al soltar un arrastre o un cambio de tamaño se manda `layout`.
- Con zoom ≠ 1, una capa transparente cubre la terminal: captura el clic y llama a `setCenter(...)` con zoom 1 y enfoca la terminal.
- El fondo de panal es un componente dentro de `ReactFlow` que lee la vista (`useViewport`) y dibuja un patrón SVG (`<pattern>` con `patternTransform` según el desplazamiento y el zoom).
- `App.tsx` elige `Canvas` o la cuadrícula según el modo. Alt+1…9 y el contador usan una función `revealPanel(id)` que en el lienzo mueve la vista antes de enfocar.

**Pruebas**
- Pruebas de servidor: `layout` válido se difunde y se guarda; valores no numéricos dan error; tamaños bajo el mínimo se suben al mínimo.
- Prueba pura de `nextFreeSpot(layouts)`: el hueco libre para una sesión nueva.
- En el navegador: mover, cambiar tamaño, recargar y que la posición siga igual; zoom, clic para acercar y escribir; Alt+1 hasta un panel fuera de pantalla; que el scroll dentro de la terminal no haga zoom; que la cuadrícula siga igual.

## Decisiones tras la revisión del constructor (decisiones de Claude)

- **Vista inicial:** la última posición y el último zoom del lienzo se guardan por navegador en `localStorage`. La primera vez, o si no hay vista guardada, se hace "Ver todo".
- **Sesiones sin `layout`** (todas las existentes al actualizar): al entrar al lienzo se ubican con `nextFreeSpot`, en el orden de la cuadrícula (`order`). `nextFreeSpot(layouts, w=640, h=400)` recorre una rejilla de huecos de 640×400 con 40 px de separación, en filas de 3 columnas que crecen hacia abajo, y devuelve el primero que no se superpone con ningún `layout` existente. Se manda `layout` para cada una.
- **`store.ts` valida `layout`:** cuatro números finitos. Si no lo son, se descarta solo el `layout` y la sesión se conserva.
- **"Reanudar"** mantiene el mismo id, así que conserva su `layout`. **"Abrir de nuevo"** crea una sesión nueva que hereda el `layout` del panel viejo, igual que ya hereda su nombre y su lugar.
- **Umbral del 100%:** el zoom cuenta como 100% si está entre 0,95 y 1,05, y al soltar un zoom dentro de ese rango se ajusta a 1 exacto. Así una terminal "al 100%" nunca queda bloqueada.
- **Ctrl + rueda (y pellizcar) siempre hace zoom del lienzo**, también con el puntero sobre una terminal. La rueda sola sobre una terminal hace scroll de la terminal (`nowheel`).
- **`Panel` recibe `mode: 'grid' | 'canvas'`.** En el lienzo, la cabecera no usa el arrastre HTML5 ni el soltar para reordenar. Botones, campo de nombre y `Kbd` llevan `nodrag` para que los clics no muevan el nodo.
- **Alt+1…9 sigue el orden de la cuadrícula**, que es el número que muestra cada panel en su cabecera.
- `onlyRenderVisibleElements` queda **apagado**: las terminales fuera de pantalla siguen montadas y no pierden su salida ni su estado.
- **`layout` solo se manda al terminar** de mover o de cambiar tamaño, no en cada cuadro. El `resize` de la terminal ya solo se manda cuando cambian columnas o filas.
- **Nitidez:** al 100% el texto es nítido y las columnas no cambian. Alejado, el texto puede verse más suave porque el navegador lo escala, lo cual se acepta: esa vista es para orientarse, no para leer.
- Verificado el 2026-12-01: `@xyflow/react` 13.0.3 incluye `NodeResizer`, `dragHandle`, `useViewport`, `setCenter`, `fitView`, `onlyRenderVisibleElements`, `noDragClassName` y `noWheelClassName`.

## A criterio del constructor

- La separación entre hexágonos (alrededor de 28 px a zoom 1) y su opacidad, siempre que no compita con los paneles.
- La ubicación y el estilo de los controles de zoom, dentro del lenguaje "Panal de noche".
- Cómo se anima el acercamiento al hacer clic (duración corta, y sin animación con `prefers-reduced-motion`).
