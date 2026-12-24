import { mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

export const HOOK_EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'Notification',
  'Stop',
  'SessionEnd',
] as const;

const relayCommand = () => `node "${join(import.meta.dirname, 'hook-relay.cjs').replaceAll('\\', '/')}"`;

export async function writeHooksFile(dataDir: string): Promise<string> {
  const command = relayCommand();
  const hooks = Object.fromEntries(
    HOOK_EVENTS.map((e) => [e, [{ hooks: [{ type: 'command', command }] }]]),
  );
  await mkdir(dataDir, { recursive: true });
  const file = join(dataDir, 'hooks.json');
  await writeFile(file, JSON.stringify({ hooks }, null, 2));
  return file;
}

// Carpeta propia con los hooks de Antigravity CLI: se le pasa con --add-dir y no se toca ~/.gemini ni el repo.
export async function writeAgyDir(dataDir: string): Promise<string> {
  const dir = join(dataDir, 'agy');
  const handlers = [{ type: 'command', command: relayCommand() }];
  const forTools = [{ matcher: '', hooks: handlers }];
  await mkdir(join(dir, '.agents'), { recursive: true });
  await writeFile(join(dir, '.agents', 'hooks.json'), JSON.stringify({
    colmena: { SessionStart: handlers, PreInvocation: handlers, PreToolUse: forTools, PostToolUse: forTools, Stop: handlers },
  }, null, 2));
  return dir;
}

// Le da a cada sesión de Claude el MCP de la memoria compartida; hereda COLMENA_* del entorno de la sesión.
export async function writeMcpFile(dataDir: string): Promise<string> {
  const relay = join(import.meta.dirname, 'memory-mcp.cjs').replaceAll('\\', '/');
  await mkdir(dataDir, { recursive: true });
  const file = join(dataDir, 'mcp.json');
  await writeFile(file, JSON.stringify({ mcpServers: { colmena: { type: 'stdio', command: 'node', args: [relay] } } }, null, 2));
  return file;
}

interface HookPayload { sessionId: string; event: string; transcript?: string }

const withTranscript = (p: HookPayload, path: unknown): HookPayload =>
  typeof path === 'string' && path.endsWith('.jsonl') && isAbsolute(path) ? { ...p, transcript: path } : p;

export function parseHookPayload(body: unknown): HookPayload | null {
  if (typeof body !== 'object' || body === null) return null;
  const { session_id, hook_event_name, transcript_path } = body as Record<string, unknown>;
  if (session_id === undefined) return parseAgyPayload(body as Record<string, unknown>);
  if (typeof session_id !== 'string' || typeof hook_event_name !== 'string') return null;
  return withTranscript({ sessionId: session_id, event: hook_event_name }, transcript_path);
}

// Antigravity CLI manda otros nombres (camelCase) y no avisa cuando espera un permiso; sí cuando hace una pregunta.
function parseAgyPayload(b: Record<string, unknown>): HookPayload | null {
  if (typeof b.conversationId !== 'string' || typeof b.hookEventName !== 'string') return null;
  const root = typeof b.rootConversationId === 'string' && b.rootConversationId ? b.rootConversationId : b.conversationId;
  const tool = (b.toolCall as { name?: unknown } | null | undefined)?.name;
  let event = b.hookEventName;
  if (event === 'PreToolUse' && tool === 'ask_question') event = 'Notification';
  // que termine un subagente no termina el turno
  if (event === 'Stop' && root !== b.conversationId) event = 'SubagentStop';
  return withTranscript({ sessionId: root, event }, root === b.conversationId ? b.transcriptPath : undefined);
}
