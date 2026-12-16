// Verificación manual (Tarea 1 del plan multiagente): ¿Gemini CLI carga hooks desde un archivo
// propio vía GEMINI_CLI_SYSTEM_DEFAULTS_PATH, sin tocar ~/.gemini/settings.json? ¿Qué manda en cada hook?
// Uso: node spike/gemini-hooks-check.mjs   (gasta una consulta corta de la cuota de Gemini)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const dir = mkdtempSync(join(tmpdir(), 'gemini-hooks-'));
const proj = join(dir, 'proj');
mkdirSync(proj);
const log = join(dir, 'events.log').replaceAll('\\', '/');
const hook = join(dir, 'log-hook.cjs');
writeFileSync(hook, `let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{let j={};try{j=JSON.parse(d)}catch{};require('fs').appendFileSync(${JSON.stringify(log)},JSON.stringify({ev:j.hook_event_name,sid:j.session_id,keys:Object.keys(j).join(','),colmena:process.env.COLMENA_SESSION||'-'})+'\\n')});`);
const cmd = `node "${hook.replaceAll('\\', '/')}"`;
const entry = [{ matcher: '*', hooks: [{ type: 'command', name: 'colmena', command: cmd }] }];
const events = ['SessionStart', 'BeforeAgent', 'AfterAgent', 'BeforeTool', 'AfterTool', 'Notification', 'SessionEnd'];
const defaults = join(dir, 'defaults.json');
writeFileSync(defaults, JSON.stringify({ hooks: Object.fromEntries(events.map((e) => [e, entry])) }, null, 1));

const userSettings = join(process.env.USERPROFILE ?? '', '.gemini', 'settings.json');
const before = existsSync(userSettings) ? readFileSync(userSettings, 'utf8') : null;
const id = randomUUID();
let out = '';
try {
  // gemini en Windows es un .cmd; sin shell se lanza su archivo de entrada con Node (los argumentos no se parten)
  const bin = join(process.env.APPDATA ?? '', 'npm', 'node_modules', '@google', 'gemini-cli', 'bundle', 'gemini.js');
  out = execFileSync(process.execPath, [bin, '-p', 'responde solo: hola', '-m', 'gemini-3.1-flash-lite', '--session-id', id, '--skip-trust'], {
    cwd: proj,
    env: { ...process.env, GEMINI_CLI_SYSTEM_DEFAULTS_PATH: defaults, COLMENA_SESSION: 'abc' },
    encoding: 'utf8',
    timeout: 120000,
  });
} catch (e) {
  out = String(e.stdout ?? '') + String(e.stderr ?? e.message);
}
const after = existsSync(userSettings) ? readFileSync(userSettings, 'utf8') : null;
console.log('respuesta:', out.trim().split('\n').slice(-2).join(' | '));
console.log('uuid pedido:', id);
console.log('eventos:\n' + (existsSync(log) ? readFileSync(log, 'utf8') : 'SIN EVENTOS'));
console.log('~/.gemini/settings.json intacto:', before === after);
