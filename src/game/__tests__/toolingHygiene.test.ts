import { describe, expect, it } from 'vitest';

interface NodeChildProcess {
  execFileSync(file: string, args: string[], options?: { encoding?: string }): string;
  spawnSync(
    file: string,
    args: string[],
    options?: { encoding?: string },
  ): { status: number | null; stdout: string; stderr: string };
}
interface NodeFs {
  readFileSync(path: string, encoding: string): string;
}
interface NodePath {
  resolve(...paths: string[]): string;
}
interface NodeProcessLike {
  cwd(): string;
  getBuiltinModule(name: string): unknown;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;
const childProcess = nodeProcess.getBuiltinModule('node:child_process') as NodeChildProcess;
const fs = nodeProcess.getBuiltinModule('node:fs') as NodeFs;
const path = nodeProcess.getBuiltinModule('node:path') as NodePath;

const readRepoFile = (rel: string) => fs.readFileSync(path.resolve(nodeProcess.cwd(), rel), 'utf8');

describe('E5 — dette d’outillage (A29, A30) et code mort (A5)', () => {
  it('A29 : les scripts refusent --superuser-password et prod.sh --help n’affiche pas de code bash', () => {
    for (const rel of ['scripts/lib.sh', 'scripts/dev.sh', 'scripts/prod.sh']) {
      const src = readRepoFile(rel);
      expect(src).not.toMatch(/SUPERUSER_PASSWORD="\$2"/);
      expect(src).not.toMatch(/SUPERUSER_PASSWORD="\$\{1#\*=\}"/);
    }

    const helpRes = childProcess.spawnSync('bash', ['scripts/prod.sh', '--help'], {
      encoding: 'utf8',
    });
    expect(helpRes.status).toBe(0);
    expect(helpRes.stdout).not.toContain('set -euo pipefail');
    expect(helpRes.stdout).not.toContain('ROOT=');

    for (const script of ['scripts/dev.sh', 'scripts/prod.sh']) {
      const rejectEq = childProcess.spawnSync(
        'bash',
        [script, '--superuser-password=secret-ne-pas-fuiter'],
        { encoding: 'utf8' },
      );
      expect(rejectEq.status).not.toBe(0);
      expect(rejectEq.stderr).not.toContain('secret-ne-pas-fuiter');

      const rejectArg = childProcess.spawnSync(
        'bash',
        [script, '--superuser-password', 'secret-ne-pas-fuiter'],
        { encoding: 'utf8' },
      );
      expect(rejectArg.status).not.toBe(0);
      expect(rejectArg.stderr).not.toContain('secret-ne-pas-fuiter');
    }
  });

  it('A30 : eslint.config.js couvre server/pb_migrations/*.js', () => {
    const eslintCfg = readRepoFile('eslint.config.js');
    expect(eslintCfg).not.toContain("'server/pb_migrations'");
    expect(eslintCfg).toContain('server/pb_migrations/*.js');
  });

  it('A5 : supprime bfsPath, les styles .tac-btn et le cycle de types types.ts <-> shotFx.ts', () => {
    const typesSrc = readRepoFile('src/game/types.ts');
    const pathfindingSrc = readRepoFile('src/game/pathfinding.ts');
    const controlsCss = readRepoFile('src/styles/controls.css');

    expect(typesSrc).not.toContain("from './shotFx'");
    expect(pathfindingSrc).not.toMatch(/\bexport function bfsPath\b/);
    expect(controlsCss).not.toContain('.tac-btn');
    expect(controlsCss).toContain('@keyframes pulseWarn');
  });
});
