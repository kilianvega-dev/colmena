import { suggestBranch } from '../web/NewSessionDialog.tsx';

const s = (branch?: string) => ({ id: 'x', kind: 'claude', cwd: 'C:/r', status: 'iniciando', exitCode: null, branch }) as any;

test('propone colmena/<agente>-1 si no hay ramas de ese agente', () => {
  expect(suggestBranch('claude', [s(), s('colmena/opencode-1')])).toBe('colmena/claude-1');
});

test('propone el siguiente número libre entre las sesiones abiertas', () => {
  expect(suggestBranch('claude', [s('colmena/claude-1'), s('colmena/claude-3')])).toBe('colmena/claude-4');
});
