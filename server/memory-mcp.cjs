// Servidor MCP mínimo (stdio, JSON-RPC por líneas) que reenvía la memoria compartida al servidor de Colmena.
// Sin dependencias: Claude Code lo lanza con `--mcp-config` y hereda COLMENA_PORT/TOKEN/SESSION de la sesión.
const http = require('node:http');
const readline = require('node:readline');

const out = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const reply = (id, result) => out({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => out({ jsonrpc: '2.0', id, error: { code, message } });

function colmena(body) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body);
    const req = http.request(
      {
        host: '127.0.0.1',
        port: process.env.COLMENA_PORT,
        path: '/memoria',
        method: 'POST',
        timeout: 4000,
        headers: {
          host: `127.0.0.1:${process.env.COLMENA_PORT}`,
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(data),
          'x-colmena-token': process.env.COLMENA_TOKEN || '',
          'x-colmena-session': process.env.COLMENA_SESSION || '',
        },
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (d) => (text += d));
        res.on('end', () => {
          try {
            const j = JSON.parse(text);
            resolve(res.statusCode === 200 ? { ok: true, texto: j.texto } : { ok: false, texto: j.error || `Error ${res.statusCode}` });
          } catch {
            resolve({ ok: false, texto: `Colmena respondió ${res.statusCode}` });
          }
        });
      },
    );
    const down = () => resolve({ ok: false, texto: 'No se pudo hablar con Colmena (¿está abierta?).' });
    req.on('error', down);
    req.on('timeout', () => { req.destroy(); down(); });
    req.end(data);
  });
}

const TOOLS = [
  {
    name: 'recordar',
    description: 'Guarda una nota en la memoria compartida de Colmena para que la vean las demás sesiones. Si ya existe una nota con ese nombre, le agrega una sección fechada.',
    inputSchema: {
      type: 'object',
      properties: {
        nombre: { type: 'string', description: 'Nombre corto en kebab-case, por ejemplo "puerto-del-servidor".' },
        descripcion: { type: 'string', description: 'Una línea que diga de qué trata, para decidir si es relevante.' },
        tipo: { type: 'string', enum: ['feedback', 'project', 'user', 'reference'], description: 'feedback: regla o preferencia del usuario sobre cómo trabajar. project: dato o decisión del proyecto. user: quién es el usuario. reference: dónde encontrar algo.' },
        contenido: { type: 'string', description: 'La nota. Para feedback y project, agrega por qué y cómo aplicarla.' },
      },
      required: ['nombre', 'descripcion', 'tipo', 'contenido'],
    },
  },
  {
    name: 'buscar',
    description: 'Busca en la memoria compartida de Colmena (todas las carpetas) y devuelve las notas más parecidas completas.',
    inputSchema: {
      type: 'object',
      properties: { consulta: { type: 'string', description: 'Palabras clave.' } },
      required: ['consulta'],
    },
  },
];

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notificación: no lleva respuesta
  switch (method) {
    case 'initialize': {
      const r = await colmena({ accion: 'indice' });
      return reply(id, {
        protocolVersion: params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'colmena', version: '1' },
        instructions: r.ok ? r.texto : `Memoria compartida de Colmena no disponible: ${r.texto}`,
      });
    }
    case 'ping':
      return reply(id, {});
    case 'tools/list':
      return reply(id, { tools: TOOLS });
    case 'tools/call': {
      const name = params?.name;
      const args = params?.arguments ?? {};
      if (name !== 'recordar' && name !== 'buscar') return fail(id, -32602, `Herramienta desconocida: ${name}`);
      const r = await colmena({ accion: name, ...args });
      return reply(id, { content: [{ type: 'text', text: r.texto }], ...(!r.ok && { isError: true }) });
    }
    default:
      return fail(id, -32601, `Método no soportado: ${method}`);
  }
}

readline.createInterface({ input: process.stdin }).on('line', (l) => {
  let msg;
  try {
    msg = JSON.parse(l);
  } catch {
    return;
  }
  handle(msg).catch((e) => msg.id != null && fail(msg.id, -32603, String(e)));
});
