import type { AgentInfo, SessionKind } from './protocol.ts';

export interface LaunchCtx {
  id: string; resuming: boolean; resumeId?: string; model?: string; command?: string;
  hooksPath: string; mcpPath: string; agyDir: string; bins: { claude: string; opencode: string | null; agy: string | null }; shell: string;
}

export function detectAgents(env: { claudeBin: string | null; opencodeBin: string | null; agyBin: string | null }): AgentInfo[] {
  return [
    { kind: 'claude', label: 'Claude Code', available: env.claudeBin !== null, live: true, models: ['opus', 'sonnet', 'haiku'] },
    // shortcut: modelos de `agy models` al 2026-12-23, consultarlos al arrancar si cambian seguido (el campo es libre)
    { kind: 'agy', label: 'Antigravity', available: env.agyBin !== null, live: true, models: ['gemini-helium-high', 'gemini-helium-medium', 'gemini-4-hydrogen-high', 'gemini-4-hydrogen-low'] },
    { kind: 'opencode', label: 'OpenCode', available: env.opencodeBin !== null, live: false, models: [] },
    { kind: 'custom', label: 'Otro comando', available: true, live: false, models: [] },
    { kind: 'terminal', label: 'Terminal', available: true, live: false, models: [] },
  ];
}

export function buildLaunch(kind: SessionKind, ctx: LaunchCtx): { file: string; args: string[] } {
  switch (kind) {
    case 'claude': {
      const args = [ctx.resuming ? '--resume' : '--session-id', ctx.resuming ? (ctx.resumeId ?? ctx.id) : ctx.id,
        '--settings', ctx.hooksPath, '--mcp-config', ctx.mcpPath];
      if (ctx.model) args.push('--model', ctx.model);
      return { file: ctx.bins.claude, args };
    }
    case 'agy': {
      if (!ctx.bins.agy) throw new Error('Antigravity CLI (agy) no está instalado');
      // --no-server: cada panel con su propio proceso, para que los hooks hereden su COLMENA_SESSION.
      // --add-dir: agy lee los hooks de la carpeta de Colmena, sin escribir en el repo ni en ~/.gemini.
      const args = ['--no-server', '--add-dir', ctx.agyDir];
      if (ctx.resuming && ctx.resumeId) args.push('--conversation', ctx.resumeId);
      if (ctx.model) args.push('--model', ctx.model);
      return { file: ctx.bins.agy, args };
    }
    case 'opencode':
      if (!ctx.bins.opencode) throw new Error('OpenCode no está instalado');
      // OpenCode exige ids que empiecen con "ses"; el mismo id sirve para crear y para reanudar.
      return { file: ctx.bins.opencode, args: ['-s', `ses_${ctx.id.replaceAll('-', '')}`] };
    case 'custom':
      if (!ctx.command?.trim()) throw new Error('Falta el comando');
      return { file: ctx.shell, args: ['-NoLogo', '-Command', ctx.command] };
    default:
      return { file: ctx.shell, args: [] };
  }
}
