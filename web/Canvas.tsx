import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  NodeResizer,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  useViewportStore,
} from '@xyflow/react';
import type { Node, NodeChangeset, NodeProps, Viewport } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Maximize, Minus, Plus } from 'lucide-react';
import type { ClientMessage, Layout, SessionInfo, SessionUsage } from '../server/protocol.ts';
import { boundsOf, nextFreeSpot } from './canvas-layout.ts';
import { Panel } from './Panel.tsx';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export interface CanvasApi { reveal(id: string): boolean } // false: el panel todavía no tiene lugar

interface Props {
  sessions: SessionInfo[]; // solo las que deja ver la barra lateral
  usage: Record<string, SessionUsage | null>;
  ids: string[]; // orden de la cuadrícula: da el número de Alt+1…9
  taken: Layout[]; // lugares ocupados, también los de las sesiones ocultas
  frame: string; // qué se está viendo: al cambiar, la vista encuadra esos paneles
  send: (m: ClientMessage) => void;
  reopen: (id: string, cwd: string) => void;
  subscribe: (id: string, cb: (data: string, replay: boolean) => void) => () => void;
  apiRef: RefObject<CanvasApi | null>;
}

type PanelData = {
  session: SessionInfo;
  usage?: SessionUsage | null;
  position: number;
  interactive: boolean;
  send: Props['send'];
  reopen: Props['reopen'];
  subscribe: Props['subscribe'];
  reveal: (id: string) => void;
  zoomWheel: (e: React.WheelEvent) => void;
  layoutEnd: (id: string, l: Layout) => void;
};

const VIEWPORT_KEY = 'colmena.viewport';
const MIN_W = 360;
const MIN_H = 220;
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Un panel que estaba oculto por el filtro tarda unos cuadros en montarse.
const focusTerminal = (id: string, tries = 10) => {
  const el = document.querySelector<HTMLElement>(`[data-panel-id="${id}"] .xterm-helper-textarea`);
  if (el) el.focus();
  else if (tries > 0) requestAnimationFrame(() => focusTerminal(id, tries - 1));
};

function readViewport(): Viewport | null {
  try {
    const v = JSON.parse(localStorage.getItem(VIEWPORT_KEY) ?? 'null');
    return v && [v.x, v.y, v.zoom].every(Number.isFinite) ? v : null;
  } catch {
    return null;
  }
}

const PanelNode = memo(function PanelNode({ data, id }: NodeProps<Node<PanelData>>) {
  return (
    <>
      <NodeResizer
        minWidth={MIN_W}
        minHeight={MIN_H}
        lineClassName="!border-transparent"
        handleClassName="!size-2.5 !rounded-sm !border-honey !bg-card"
        onResizeEnd={(_, p) => data.layoutEnd(id, { x: p.x, y: p.y, w: p.width, h: p.height })}
      />
      <div className="h-full w-full">
        <Panel
          session={data.session}
          usage={data.usage}
          position={data.position}
          onMove={() => {}}
          send={data.send}
          reopen={data.reopen}
          subscribe={data.subscribe}
          mode="canvas"
          interactive={data.interactive}
          onReveal={() => data.reveal(id)}
          onZoomWheel={data.zoomWheel}
        />
      </div>
    </>
  );
});

const nodeTypes = { panel: PanelNode };

// Panal en contorno, sin animación: se desplaza y escala con la vista.
function Honeycomb() {
  const { x, y, zoom } = useViewport();
  const s = 0.5 * zoom; // la baldosa de 56×100 queda en hexágonos de ~28 px a zoom 1
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <pattern id="colmena-panal" width="56" height="100" patternUnits="userSpaceOnUse" patternTransform={`translate(${x} ${y}) scale(${s})`}>
          <path
            d="M28 66L0 50L0 16L28 0L56 16L56 50L28 66L28 100M28 0L28 34L0 50L0 84L28 100L56 84L56 50L28 34"
            fill="none"
            stroke="rgb(245 165 36 / 0.11)"
            strokeWidth={1.2 / s}
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#colmena-panal)" />
    </svg>
  );
}

function CanvasInner({ sessions, usage, ids, taken, frame, send, reopen, subscribe, apiRef }: Props) {
  const rf = useReactFlow();
  // Solo cambia al cruzar el umbral del 100%: así no se rehacen los nodos en cada cuadro del zoom.
  const interactive = useViewportStore((s) => Math.abs(s.transform[2] - 1) < 0.05);
  const [nodes, setNodes] = useState<Node<PanelData>[]>([]);
  const initialViewport = useMemo(readViewport, []);
  const placing = useRef(new Set<string>());

  const reveal = useCallback((id: string) => {
    const l = sessions.find((s) => s.id === id)?.layout;
    if (!l) return false;
    const duration = reduceMotion() ? 0 : 250;
    void rf.setCenter(l.x + l.w / 2, l.y + l.h / 2, { zoom: 1, duration }).then(() => focusTerminal(id));
    return true;
  }, [rf, sessions]);

  const zoomWheel = useCallback((e: React.WheelEvent) => {
    const { x, y, zoom } = rf.getViewport();
    // ~18% por paso de rueda (deltaY ≈ 100); el pellizco del trackpad manda deltas chicos y queda suave
    const next = Math.min(1, Math.max(0.2, zoom * Math.exp(-e.deltaY * 0.002)));
    const rect = (e.currentTarget.closest('.react-flow') as HTMLElement).getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    // zoom hacia el puntero: el punto bajo el mouse queda quieto
    void rf.setViewport({ x: px - ((px - x) * next) / zoom, y: py - ((py - y) * next) / zoom, zoom: next });
  }, [rf]);

  const layoutEnd = useCallback((id: string, l: Layout) => send({ type: 'layout', id, layout: l }), [send]);

  useEffect(() => { apiRef.current = { reveal }; }, [apiRef, reveal]);

  // Sesiones sin posición (las que existían antes del lienzo, o nuevas): se ubican en el orden de la cuadrícula.
  useEffect(() => {
    const placed = [...taken];
    for (const id of ids) {
      const s = sessions.find((x) => x.id === id);
      if (!s || s.layout || placing.current.has(id)) continue;
      const spot = nextFreeSpot(placed);
      placed.push(spot);
      placing.current.add(id);
      send({ type: 'layout', id, layout: spot });
    }
  }, [sessions, ids, taken, send]);

  // Al filtrar, los paneles pueden estar lejos de donde quedó la vista. Espera a que todos tengan lugar.
  const framed = useRef('all');
  useEffect(() => {
    if (framed.current === frame || sessions.some((s) => !s.layout)) return;
    framed.current = frame;
    void rf.fitBounds(boundsOf(sessions.map((s) => s.layout!)), { padding: '6%', duration: reduceMotion() ? 0 : 250 });
  }, [frame, sessions, rf]);

  useEffect(() => {
    setNodes((prev) =>
      sessions.filter((s) => s.layout).map((s) => {
        const l = s.layout!;
        const old = prev.find((n) => n.id === s.id);
        return {
          id: s.id,
          type: 'panel',
          // mientras se arrastra manda la posición local; al soltar llega la del servidor
          position: old?.dragging ? old.position : { x: l.x, y: l.y },
          width: l.w,
          height: l.h,
          dragHandle: '.colmena-drag',
          data: {
            session: s,
            usage: usage[s.id],
            position: ids.indexOf(s.id) + 1,
            interactive,
            send,
            reopen,
            subscribe,
            reveal,
            zoomWheel,
            layoutEnd,
          },
        };
      }),
    );
  }, [sessions, usage, ids, interactive, send, reopen, subscribe, reveal, zoomWheel, layoutEnd]);

  const onNodesChange = useCallback(
    (changes: NodeChangeset<Node<PanelData>>) => setNodes((ns) => changes.applyTo(ns)),
    [],
  );

  const onMoveEnd = useCallback((_: unknown, vp: Viewport) => {
    if (vp.zoom !== 1 && Math.abs(vp.zoom - 1) < 0.05) {
      void rf.zoomTo(1);
      return;
    }
    try { localStorage.setItem(VIEWPORT_KEY, JSON.stringify(vp)); } catch { /* sin almacenamiento */ }
  }, [rf]);

  const fitAll = () => void rf.fitView({ padding: '6%', maxZoom: 1, duration: reduceMotion() ? 0 : 250 });

  return (
    <div className="relative min-h-0 flex-1">
      <ReactFlow
        nodes={nodes}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={(_, n) => layoutEnd(n.id, { x: n.position.x, y: n.position.y, w: n.width ?? 640, h: n.height ?? 400 })}
        onMoveEnd={onMoveEnd}
        defaultViewport={initialViewport ?? undefined}
        fitView={!initialViewport}
        fitViewOptions={{ padding: '6%', maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={1}
        panOnScroll
        zoomOnScroll={false}
        zoomOnPinch
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        nodesConnectable={false}
        elementsSelectable={false}
        className="dark"
      >
        <Honeycomb />
      </ReactFlow>
      <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border bg-card p-1 shadow-lg">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Alejar" onClick={() => void rf.zoomOut()}><Minus /></Button>
          </TooltipTrigger>
          <TooltipContent>Alejar (Ctrl + rueda)</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Acercar" onClick={() => void rf.zoomIn()}><Plus /></Button>
          </TooltipTrigger>
          <TooltipContent>Acercar (Ctrl + rueda)</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Ver todo" onClick={fitAll}><Maximize /></Button>
          </TooltipTrigger>
          <TooltipContent>Ver todo</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}

export function Canvas(props: Props) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}
