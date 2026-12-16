import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm, writeFile, access, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  repoRoot, mainRepo, nextBranch, assertBranchName, worktreePath, addWorktree, removeWorktree,
} from '../server/worktree.ts';

const run = promisify(execFile);
const git = (cwd: string, ...args: string[]) => run('git', args, { cwd });
const exists = (p: string) => access(p).then(() => true, () => false);

let base: string;
let repo: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'colmena-wt-'))); // nombre largo: en el CI tmpdir() trae RUNNER~1 y git no
  repo = join(base, 'repo');
  await mkdir(repo);
  await git(repo, 'init');
  await git(repo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '--allow-empty', '-m', 'init');
});
afterEach(async () => {
  await rm(base, { recursive: true, force: true, maxRetries: 3 });
});

describe('worktree', () => {
  it('repoRoot de una carpeta sin git da null', async () => {
    expect(await repoRoot(base)).toBeNull();
  });
  it('repoRoot de un repo da su raíz', async () => {
    const r = await repoRoot(repo);
    expect(r?.toLowerCase()).toBe(resolve(repo).toLowerCase());
  });
  it('nextBranch salta las ramas que ya existen', async () => {
    expect(await nextBranch(repo, 'gemini')).toBe('colmena/gemini-1');
    await git(repo, 'branch', 'colmena/gemini-1');
    expect(await nextBranch(repo, 'gemini')).toBe('colmena/gemini-2');
  });
  it('assertBranchName rechaza nombres malos', async () => {
    for (const n of ['../x', 'a b', '--force']) {
      await expect(assertBranchName(n)).rejects.toThrow('Nombre de rama no válido');
    }
    await expect(assertBranchName('colmena/ok-1')).resolves.toBeUndefined();
  });
  it('addWorktree crea la carpeta y la rama', async () => {
    const p = await addWorktree(repo, 'colmena/gemini-1');
    expect(p).toBe(worktreePath(repo, 'colmena/gemini-1'));
    expect(await exists(p)).toBe(true);
    expect((await git(repo, 'branch', '--list', 'colmena/gemini-1')).stdout).toContain('colmena/gemini-1');
  });
  it('removeWorktree con cambios sin commit lanza y deja la carpeta', async () => {
    const p = await addWorktree(repo, 'colmena/gemini-1');
    await writeFile(join(p, 'nuevo.txt'), 'x');
    await expect(removeWorktree(repo, p)).rejects.toThrow('El worktree tiene cambios sin guardar');
    expect(await exists(p)).toBe(true);
  });
  it('removeWorktree limpio borra la carpeta y conserva la rama', async () => {
    const p = await addWorktree(repo, 'colmena/gemini-1');
    await removeWorktree(repo, p);
    expect(await exists(p)).toBe(false);
    expect((await git(repo, 'branch', '--list', 'colmena/gemini-1')).stdout).toContain('colmena/gemini-1');
  });
});

describe('mainRepo', () => {
  it('desde un worktree devuelve el repo principal', async () => {
    const p = await addWorktree(repo, 'colmena/claude-1');
    expect((await mainRepo(p)).toLowerCase()).toBe(resolve(repo).toLowerCase());
  });
});
