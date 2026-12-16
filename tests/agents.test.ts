import { describe, it, expect } from 'vitest';
import { buildLaunch, detectAgents } from '../server/agents.ts';

const ctx = {
  id: 'abc', resuming: false, hooksPath: 'H', mcpPath: 'M', shell: 'pwsh',
  bins: { claude: 'claude', opencode: 'opencode' as string | null },
};

describe('buildLaunch', () => {
  it('claude con modelo', () => {
    const { file, args } = buildLaunch('claude', { ...ctx, model: 'sonnet' });
    expect(file).toBe('claude');
    expect(args).toEqual(expect.arrayContaining(['--model', 'sonnet', '--settings', 'H', '--mcp-config', 'M', '--session-id', 'abc']));
  });
  it('claude reanudando usa resumeId', () => {
    const { args } = buildLaunch('claude', { ...ctx, resuming: true, resumeId: 'r' });
    expect(args).toEqual(expect.arrayContaining(['--resume', 'r']));
  });
  it('opencode usa -s con un id que empieza con ses', () => {
    expect(buildLaunch('opencode', ctx)).toEqual({ file: 'opencode', args: ['-s', 'ses_abc'] });
  });
  it('opencode sin binario lanza', () => {
    expect(() => buildLaunch('opencode', { ...ctx, bins: { claude: 'claude', opencode: null } })).toThrow('OpenCode no está instalado');
  });
  it('custom corre el comando en el shell', () => {
    expect(buildLaunch('custom', { ...ctx, command: 'copilot' })).toEqual({ file: 'pwsh', args: ['-NoLogo', '-Command', 'copilot'] });
  });
  it('custom vacío lanza', () => {
    expect(() => buildLaunch('custom', { ...ctx, command: '' })).toThrow('Falta el comando');
  });
  it('terminal abre el shell', () => {
    expect(buildLaunch('terminal', ctx)).toEqual({ file: 'pwsh', args: [] });
  });
});

describe('detectAgents', () => {
  it('claude ausente no disponible; custom y terminal siempre', () => {
    const a = detectAgents({ claudeBin: null, opencodeBin: 'x' });
    const get = (k: string) => a.find((x) => x.kind === k)!;
    expect(get('claude').available).toBe(false);
    expect(get('opencode').available).toBe(true);
    expect(get('custom').available).toBe(true);
    expect(get('terminal').available).toBe(true);
  });
});
