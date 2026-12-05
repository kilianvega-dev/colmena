import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deleteNote, instructionsFor, loadNotes, parseNote, recordNote, searchNotes, slug } from '../server/memory.ts';

const dir = () => join(mkdtempSync(join(tmpdir(), 'colmena-mem-')), 'memoria');
const origin = { folder: 'C:\\proy\\a', author: 'api' };

test('slug: sin acentos, sin rutas y con tope', () => {
  expect(slug('Puerto del Servidor')).toBe('puerto-del-servidor');
  expect(slug('Configuración ñandú')).toBe('configuracion-nandu');
  expect(slug('../../etc/passwd')).toBe('etc-passwd');
  expect(slug('***')).toBe('');
  expect(slug('a'.repeat(100)).length).toBe(60);
});

test('recordar crea la nota y loadNotes la lee igual', async () => {
  const d = dir();
  const n = await recordNote(d, { nombre: 'Puerto', descripcion: 'El puerto\nes 4777', tipo: 'project', contenido: 'Usa 4777.' }, origin, new Date('2026-12-04T10:00:00Z'));
  expect(n).toMatchObject({ name: 'puerto', description: 'El puerto es 4777', type: 'project', folder: 'C:\\proy\\a', author: 'api', body: 'Usa 4777.' });
  expect(readdirSync(d)).toEqual(['puerto.md']);
  expect(await loadNotes(d)).toEqual([n]);
  expect(parseNote(readFileSync(join(d, 'puerto.md'), 'utf8'))).toEqual(n);
});

test('recordar sobre una nota existente agrega una sección en vez de borrarla', async () => {
  const d = dir();
  await recordNote(d, { nombre: 'puerto', descripcion: 'v1', tipo: 'project', contenido: 'Primero.' }, origin);
  const n = await recordNote(d, { nombre: 'puerto', descripcion: 'v2', tipo: 'project', contenido: 'Después.' }, { folder: 'C:\\otra', author: 'web' }, new Date('2026-12-05T00:00:00Z'));
  expect(n.description).toBe('v2');
  expect(n.folder).toBe('C:\\proy\\a'); // la carpeta es la de quien la creó
  expect(n.body).toBe('Primero.\n\n## 2026-12-05 · web\n\nDespués.');
});

test('recordar valida la entrada', async () => {
  const d = dir();
  await expect(recordNote(d, { nombre: '!!!', descripcion: 'x', contenido: 'y' }, origin)).rejects.toThrow();
  await expect(recordNote(d, { nombre: 'a', descripcion: ' ', contenido: 'y' }, origin)).rejects.toThrow();
  await expect(recordNote(d, { nombre: 'a', descripcion: 'x' }, origin)).rejects.toThrow();
  const n = await recordNote(d, { nombre: 'a', descripcion: 'x', tipo: 'raro', contenido: 'y' }, origin);
  expect(n.type).toBe('project');
});

test('borrar quita la nota y rechaza nombres que no son slug', async () => {
  const d = dir();
  await recordNote(d, { nombre: 'a', descripcion: 'x', contenido: 'y' }, origin);
  await deleteNote(d, 'a');
  await deleteNote(d, 'a'); // ya no está: no falla
  expect(await loadNotes(d)).toEqual([]);
  await expect(deleteNote(d, '../x')).rejects.toThrow();
});

test('buscar ignora acentos y prefiere coincidencias en nombre o descripción', async () => {
  const d = dir();
  await recordNote(d, { nombre: 'estilo', descripcion: 'Preferencias de diseño', contenido: 'Nada de morado.' }, origin);
  await recordNote(d, { nombre: 'deploy', descripcion: 'Cómo publicar', contenido: 'El diseno se revisa antes.' }, origin);
  const r = searchNotes(await loadNotes(d), 'DISENO');
  expect(r.map((n) => n.name)).toEqual(['estilo', 'deploy']);
  expect(searchNotes(await loadNotes(d), 'zzz')).toEqual([]);
});

test('el índice muestra las notas de la carpeta y las globales', async () => {
  const d = dir();
  await recordNote(d, { nombre: 'aqui', descripcion: 'de a', contenido: '.' }, origin);
  await recordNote(d, { nombre: 'regla', descripcion: 'global', tipo: 'feedback', contenido: '.' }, { folder: 'C:\\otra', author: 'x' });
  await recordNote(d, { nombre: 'lejos', descripcion: 'de otra', contenido: '.' }, { folder: 'C:\\otra', author: 'x' });
  const t = instructionsFor(await loadNotes(d), 'c:/proy/a/');
  expect(t).toContain('- aqui (project): de a');
  expect(t).toContain('- regla (feedback): global');
  expect(t).not.toContain('lejos');
  expect(t).toContain('Hay 1 nota más');
});
