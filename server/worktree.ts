import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const run = promisify(execFile);
const git = async (cwd: string, args: string[]) => (await run('git', args, { cwd, windowsHide: true })).stdout;

export async function repoRoot(cwd: string): Promise<string | null> {
  try {
    return path.resolve((await git(cwd, ['rev-parse', '--show-toplevel'])).trim());
  } catch {
    return null;
  }
}

// Repo principal a partir de cualquiera de sus worktrees (o del propio repo).
export async function mainRepo(dir: string): Promise<string> {
  return path.dirname(path.resolve(dir, (await git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim()));
}

export async function nextBranch(repo: string, agent: string): Promise<string> {
  for (let n = 1; ; n++) {
    const name = `colmena/${agent}-${n}`;
    if (!(await git(repo, ['branch', '--list', name])).trim()) return name;
  }
}

export async function assertBranchName(name: string): Promise<void> {
  try {
    if (name.startsWith('-')) throw new Error('empieza con guion');
    await run('git', ['check-ref-format', '--branch', name], { windowsHide: true });
  } catch {
    throw new Error(`Nombre de rama no válido: ${name}`);
  }
}

export function worktreePath(repo: string, branch: string): string {
  return path.join(path.dirname(repo), path.basename(repo) + '-colmena', branch.replaceAll('/', '-'));
}

export async function addWorktree(repo: string, branch: string): Promise<string> {
  await assertBranchName(branch);
  const dest = worktreePath(repo, branch);
  await mkdir(path.dirname(dest), { recursive: true });
  await git(repo, ['worktree', 'add', '-b', branch, dest, 'HEAD']);
  return dest;
}

export async function isDirty(dir: string): Promise<boolean> {
  return (await git(dir, ['status', '--porcelain'])).trim() !== '';
}

export async function removeWorktree(repo: string, dir: string): Promise<void> {
  if (await isDirty(dir)) throw new Error('El worktree tiene cambios sin guardar');
  await git(repo, ['worktree', 'remove', dir]);
}
