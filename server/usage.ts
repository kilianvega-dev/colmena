import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { SessionUsage, Tokens, ToolCost } from './protocol.ts';

interface Call { model: string; time: number; tokens: Tokens }
interface FileState {
  offset: number;
  rest: Buffer; // última línea sin terminar; en bytes, porque puede cortar un carácter por la mitad
  calls: Map<string, Call>;
  toolNames: Map<string, string>;
  results: Map<string, number>; // tool_use_id → caracteres
}

const CHUNK = 4 * 1024 * 1024;
const TOP = 5;
const fresh = (): FileState => ({ offset: 0, rest: Buffer.alloc(0), calls: new Map(), toolNames: new Map(), results: new Map() });
const zero = (): Tokens => ({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);
const entering = (t: Tokens) => t.input + t.cacheWrite + t.cacheRead;
const add = (a: Tokens, b: Tokens) => {
  a.input += b.input; a.cacheWrite += b.cacheWrite; a.cacheRead += b.cacheRead; a.output += b.output;
};
const approx = (chars: number) => Math.round(chars / 4);
const top = (list: ToolCost[]) => list.filter((t) => t.tokens > 0).sort((a, b) => b.tokens - a.tokens).slice(0, TOP);

// Las imágenes van en base64 y no cuestan por carácter: solo se mide el texto.
function textLength(content: unknown): number {
  if (typeof content === 'string') return content.length;
  if (!Array.isArray(content)) return 0;
  return content.reduce((n, b) => n + (typeof b?.text === 'string' ? b.text.length : 0), 0);
}

function readClaude(row: any, st: FileState) {
  const m = row.message;
  if (typeof m !== 'object' || m === null) return;
  const blocks = Array.isArray(m.content) ? m.content : [];
  if (row.type === 'user') {
    for (const b of blocks) if (b?.type === 'tool_result' && typeof b.tool_use_id === 'string') st.results.set(b.tool_use_id, textLength(b.content));
    return;
  }
  if (row.type !== 'assistant' || m.model === '<synthetic>') return;
  for (const b of blocks) if (b?.type === 'tool_use' && typeof b.id === 'string') st.toolNames.set(b.id, String(b.name));
  if (typeof m.id !== 'string' || !m.usage) return;
  // el mismo mensaje se escribe en varias filas con el mismo gasto: el mapa lo deja una vez
  st.calls.set(m.id, {
    model: String(m.model),
    time: Date.parse(row.timestamp),
    tokens: {
      input: num(m.usage.input_tokens), cacheWrite: num(m.usage.cache_creation_input_tokens),
      cacheRead: num(m.usage.cache_read_input_tokens), output: num(m.usage.output_tokens),
    },
  });
}

function readAgy(row: any, st: FileState) {
  if (typeof row.input_tokens !== 'number') return;
  st.calls.set(String(row.step_index), {
    model: String(row.model),
    time: Date.parse(row.created_at),
    tokens: { input: num(row.input_tokens), cacheWrite: 0, cacheRead: num(row.cache_read_tokens), output: num(row.output_tokens) },
  });
}

export class UsageReader {
  private files = new Map<string, FileState>();
  private kind: 'claude' | 'agy';

  constructor(kind: 'claude' | 'agy') {
    this.kind = kind;
  }

  async read(paths: string[], now = new Date()): Promise<SessionUsage | null> {
    const main: FileState[] = [];
    const subs: FileState[] = [];
    for (const path of paths) {
      const st = await this.load(path);
      if (st) main.push(st);
      if (this.kind !== 'claude') continue;
      const dir = join(path.replace(/\.jsonl$/, ''), 'subagents');
      for (const name of await readdir(dir).catch(() => [])) {
        const sub = name.endsWith('.jsonl') ? await this.load(join(dir, name)) : null;
        if (sub) subs.push(sub);
      }
    }
    return this.sum(main, subs, now);
  }

  // Lee desde donde quedó. null = el archivo ya no está o no se puede abrir.
  private async load(path: string): Promise<FileState | null> {
    const file = await open(path, 'r').catch(() => null);
    if (!file) {
      this.files.delete(path);
      return null;
    }
    try {
      const { size } = await file.stat();
      let st = this.files.get(path);
      // shortcut: un transcript reescrito con más bytes de los ya leídos no se nota; comparar su inicio si algún agente llega a reescribirlos
      if (!st || size < st.offset) this.files.set(path, (st = fresh()));
      while (st.offset < size) {
        const chunk = Buffer.allocUnsafe(Math.min(CHUNK, size - st.offset));
        const { bytesRead } = await file.read(chunk, 0, chunk.length, st.offset);
        if (!bytesRead) break;
        st.offset += bytesRead;
        this.consume(st, chunk.subarray(0, bytesRead));
      }
      return st;
    } finally {
      await file.close();
    }
  }

  private consume(st: FileState, chunk: Buffer) {
    const data = st.rest.length ? Buffer.concat([st.rest, chunk]) : chunk;
    let from = 0;
    for (let nl = data.indexOf(10); nl !== -1; nl = data.indexOf(10, from)) {
      const text = data.toString('utf8', from, nl);
      from = nl + 1;
      let row: unknown;
      try {
        row = JSON.parse(text);
      } catch {
        continue;
      }
      if (typeof row === 'object' && row !== null) (this.kind === 'claude' ? readClaude : readAgy)(row, st);
    }
    st.rest = Buffer.from(data.subarray(from)); // copia: no retiene el bloque completo
  }

  private sum(main: FileState[], subs: FileState[], now: Date): SessionUsage | null {
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const total = zero(), today = zero(), subagents = zero();
    const byModel = new Map<string, Tokens>();
    const seen = new Set<string>();
    let calls = 0, startInput = 0, mainInput = 0;
    const count = (st: FileState, isMain: boolean) => {
      let first: number | null = null, n = 0;
      for (const [id, { model, time, tokens }] of st.calls) {
        // los ids de Claude son únicos: reanudar puede copiar mensajes a otro archivo de la misma sesión
        if (this.kind === 'claude') {
          if (seen.has(id)) continue;
          seen.add(id);
        }
        add(total, tokens);
        if (time >= dayStart && time < dayEnd) add(today, tokens);
        if (!byModel.has(model)) byModel.set(model, zero());
        add(byModel.get(model)!, tokens);
        if (!isMain) {
          add(subagents, tokens);
          continue;
        }
        first ??= entering(tokens);
        n++;
        mainInput += entering(tokens);
      }
      calls += n;
      startInput += (first ?? 0) * n;
    };
    for (const st of main) count(st, true);
    for (const st of subs) count(st, false);
    if (!byModel.size) return null;

    const results = new Map<string, ToolCost>();
    for (const st of [...main, ...subs]) {
      for (const [id, chars] of st.results) results.set(id, { name: st.toolNames.get(id) ?? 'otra', tokens: approx(chars) });
    }
    const perTool = new Map<string, number>();
    for (const { name, tokens } of results.values()) perTool.set(name, (perTool.get(name) ?? 0) + tokens);
    return {
      total, today, subagents,
      byModel: Object.fromEntries(byModel),
      startShare: calls < 2 || !mainInput ? null : Math.min(1, startInput / mainInput),
      tools: top([...perTool].map(([name, tokens]) => ({ name, tokens }))),
      biggest: top([...results.values()]),
    };
  }
}
