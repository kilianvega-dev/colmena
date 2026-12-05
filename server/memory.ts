import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Note, NoteType } from './protocol.ts';

export const NOTE_TYPES: readonly NoteType[] = ['feedback', 'project', 'user', 'reference'];

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const oneLine = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);
const sameFolder = (a: string, b: string) => plain(a.replaceAll('\\', '/').replace(/\/+$/, '')) === plain(b.replaceAll('\\', '/').replace(/\/+$/, ''));

// El slug es también el nombre del archivo: solo a-z0-9-, así que no puede salir de la carpeta.
export function slug(name: string): string {
  return plain(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

function serialize(n: Note): string {
  return [
    '---',
    `name: ${n.name}`,
    `description: ${n.description}`,
    'metadata:',
    `  type: ${n.type}`,
    `  carpeta: ${n.folder}`,
    `  autor: ${n.author}`,
    `  actualizada: ${n.updated}`,
    '---',
    '',
    n.body,
    '',
  ].join('\n');
}

export function parseNote(text: string): Note | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const f: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^\s*([a-zA-Z_]+):\s?(.*)$/.exec(line);
    if (kv) f[kv[1]] = kv[2].trim().replace(/^"(.*)"$/, '$1');
  }
  const type = (NOTE_TYPES as string[]).includes(f.type) ? (f.type as NoteType) : 'project';
  if (!f.name || slug(f.name) !== f.name) return null;
  return { name: f.name, description: f.description ?? '', type, folder: f.carpeta ?? '', author: f.autor ?? '', updated: f.actualizada ?? '', body: m[2].trim() };
}

export async function loadNotes(dir: string): Promise<Note[]> {
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('.md'));
  } catch {
    return [];
  }
  const notes: Note[] = [];
  for (const f of files) {
    try {
      const n = parseNote(await readFile(join(dir, f), 'utf8'));
      if (n && `${n.name}.md` === f) notes.push(n);
    } catch { /* archivo ilegible: se ignora */ }
  }
  return notes.sort((a, b) => b.updated.localeCompare(a.updated));
}

export interface NoteInput { nombre?: unknown; descripcion?: unknown; tipo?: unknown; contenido?: unknown }

// Si la nota ya existe se le agrega una sección fechada: una sesión no borra lo que anotó otra.
export async function recordNote(dir: string, input: NoteInput, origin: { folder: string; author: string }, now = new Date()): Promise<Note> {
  const { nombre, descripcion, tipo, contenido } = input;
  if (typeof nombre !== 'string' || typeof descripcion !== 'string' || typeof contenido !== 'string') throw new Error('Faltan nombre, descripcion o contenido');
  const name = slug(nombre);
  if (!name) throw new Error('El nombre necesita letras o números');
  const description = oneLine(descripcion, 200);
  const body = contenido.trim().slice(0, 8000);
  if (!description || !body) throw new Error('La descripción y el contenido no pueden estar vacíos');
  const type = (NOTE_TYPES as unknown[]).includes(tipo) ? (tipo as NoteType) : 'project';
  const updated = now.toISOString();
  const author = oneLine(origin.author, 80);
  const file = join(dir, `${name}.md`);
  let previous: Note | null = null;
  try {
    previous = parseNote(await readFile(file, 'utf8'));
  } catch { /* nota nueva */ }
  const note: Note = previous
    ? { ...previous, description, type, updated, body: `${previous.body}\n\n## ${updated.slice(0, 10)} · ${author}\n\n${body}` }
    : { name, description, type, folder: oneLine(origin.folder, 300), author, updated, body };
  await mkdir(dir, { recursive: true });
  await writeFile(file + '.tmp', serialize(note));
  await rename(file + '.tmp', file);
  return note;
}

export async function deleteNote(dir: string, name: string): Promise<void> {
  if (slug(name) !== name || !name) throw new Error('Nota no válida');
  try {
    await unlink(join(dir, `${name}.md`));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
}

// Cuenta cuántas palabras de la consulta aparecen; las del nombre o la descripción valen el doble.
export function searchNotes(notes: Note[], query: string, limit = 8): Note[] {
  const terms = plain(query).split(/[^a-z0-9]+/).filter((t) => t.length > 1);
  if (!terms.length) return notes.slice(0, limit);
  return notes
    .map((n) => {
      const head = plain(`${n.name} ${n.description}`);
      const all = `${head} ${plain(n.body)}`;
      const score = terms.reduce((s, t) => s + (head.includes(t) ? 2 : all.includes(t) ? 1 : 0), 0);
      return { n, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.n);
}

const line = (n: Note) => `- ${n.name} (${n.type}): ${n.description}`;

export function formatResults(notes: Note[]): string {
  if (!notes.length) return 'No hay notas que coincidan.';
  return notes.map((n) => `## ${n.name} (${n.type})\n${n.description}\nEscrita por ${n.author || '?'} en ${n.folder || '?'} · ${n.updated.slice(0, 10)}\n\n${n.body.slice(0, 2000)}`).join('\n\n---\n\n');
}

// Lo que el MCP entrega al iniciar: las notas de esta carpeta y las de tipo user/feedback, que valen en todas.
export function instructionsFor(notes: Note[], folder: string): string {
  const mine = notes.filter((n) => n.type === 'user' || n.type === 'feedback' || sameFolder(n.folder, folder)).slice(0, 40);
  const others = notes.length - mine.length;
  return [
    'Memoria compartida de Colmena: las sesiones de Claude abiertas en Colmena comparten estas notas.',
    'Usa `buscar` antes de investigar algo que otra sesión pudo haber resuelto. Usa `recordar` cuando aprendas algo que sirva más allá de esta conversación: una decisión, una regla del usuario, un dato del proyecto que no está en el código. Escribe notas cortas; no guardes secretos ni lo que ya está en el repositorio.',
    mine.length ? `Notas que aplican aquí:\n${mine.map(line).join('\n')}` : 'Todavía no hay notas para esta carpeta.',
    others === 1 ? 'Hay 1 nota más de otra carpeta; búscala con `buscar`.' : others > 1 ? `Hay ${others} notas más de otras carpetas; búscalas con \`buscar\`.` : '',
  ].filter(Boolean).join('\n\n');
}
