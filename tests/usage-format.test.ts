import { expect, test } from 'vitest';
import { cacheShare, formatTokens, spent, toolLabel } from '../web/usage-format.ts';

test('toolLabel hace legibles las herramientas MCP', () => {
  expect(['Bash', 'mcp__Claude_Browser__read_page'].map(toolLabel)).toEqual(['Bash', 'Claude_Browser · read_page']);
});

const t = { input: 10, cacheWrite: 20, cacheRead: 70, output: 5 };

test('spent no cuenta la caché releída', () => {
  expect(spent(t)).toBe(35);
});

test('cacheShare es la parte de la entrada que salió de la caché', () => {
  expect(cacheShare(t)).toBe(0.7);
  expect(cacheShare({ input: 0, cacheWrite: 0, cacheRead: 0, output: 5 })).toBe(0);
});

test('formatTokens acorta con coma decimal', () => {
  expect([0, 950, 12_400, 3_400_000, 999_950].map(formatTokens)).toEqual(['0', '950', '12,4\u00a0k', '3,4\u00a0M', '1\u00a0M']);
});
