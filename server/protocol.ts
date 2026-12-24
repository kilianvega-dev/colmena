export const SESSION_KINDS = ['claude', 'agy', 'opencode', 'custom', 'terminal'] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];
export interface AgentInfo { kind: SessionKind; label: string; available: boolean; live: boolean; models: string[] }
export type SessionStatus = 'iniciando' | 'trabajando' | 'esperando' | 'terminado' | 'cerrado';
export interface Layout { x: number; y: number; w: number; h: number } // posición y tamaño en el lienzo
export type NoteType = 'feedback' | 'project' | 'user' | 'reference';
// Nota de la memoria compartida; folder y author son de la sesión que la escribió primero.
export interface Note { name: string; description: string; type: NoteType; folder: string; author: string; updated: string; body: string }
export interface Tokens { input: number; cacheWrite: number; cacheRead: number; output: number }
export interface ToolCost { name: string; tokens: number } // aprox.: caracteres / 4, sin imágenes
export interface SessionUsage {
  total: Tokens; today: Tokens; // incluyen subagentes; "hoy" = día local
  byModel: Record<string, Tokens>;
  subagents: Tokens;
  startShare: number | null; // 0..1, aprox.: parte de la entrada que ya venía en la primera llamada
  tools: ToolCost[]; // suma por herramienta, 5 mayores
  biggest: ToolCost[]; // resultados sueltos, 5 mayores
}
export interface Quota { name: string; remaining: number; resetsAt: string } // remaining 0..1
export interface SessionInfo { id: string; kind: SessionKind; cwd: string; status: SessionStatus; exitCode: number | null; name?: string; layout?: Layout; model?: string; command?: string; branch?: string; worktree?: string; project?: string; } // project: carpeta de origen, solo si no es cwd (aisladas)

export type ClientMessage =
  | { type: 'create'; kind: SessionKind; cwd: string; layout?: Layout; model?: string; command?: string; isolate?: { branch: string; auto?: boolean } } // layout: "Abrir de nuevo" hereda el lugar · auto: lo decidió Colmena, no la persona
  | { type: 'resume'; id: string }
  | { type: 'close'; id: string }      // mata el proceso, conserva el panel
  | { type: 'remove'; id: string; deleteWorktree?: boolean }   // quita el panel (mata si vive)
  | { type: 'input'; id: string; data: string }
  | { type: 'resize'; id: string; cols: number; rows: number }
  | { type: 'reorder'; ids: string[] }
  | { type: 'rename'; id: string; name: string } // nombre vacío = volver al de la carpeta
  | { type: 'layout'; id: string; layout: Layout }
  | { type: 'deleteNote'; name: string };

export type ServerMessage =
  | { type: 'snapshot'; sessions: SessionInfo[]; order: string[]; recents: string[]; agents: AgentInfo[] }
  | { type: 'session'; session: SessionInfo }
  | { type: 'output'; id: string; data: string }
  | { type: 'replay'; id: string; data: string }
  | { type: 'removed'; id: string }
  | { type: 'notes'; notes: Note[] }
  | { type: 'usage'; id: string; usage: SessionUsage | null }
  | { type: 'quota'; quota: Quota[] }
  | { type: 'error'; message: string };
