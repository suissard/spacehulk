import { loadConfigFromFile } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

interface NodeFs {
  mkdtempSync(prefix: string): string;
  writeFileSync(path: string, data: string, encoding: string): void;
  rmSync(path: string, options: { recursive: boolean; force: boolean }): void;
}
interface NodeOs {
  tmpdir(): string;
}
interface NodePath {
  join(...paths: string[]): string;
  resolve(...paths: string[]): string;
}
interface NodeProcessLike {
  env: Record<string, string | undefined>;
  cwd(): string;
  getBuiltinModule(name: string): unknown;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;
const fs = nodeProcess.getBuiltinModule('node:fs') as NodeFs;
const os = nodeProcess.getBuiltinModule('node:os') as NodeOs;
const path = nodeProcess.getBuiltinModule('node:path') as NodePath;

const REPO_ROOT = nodeProcess.cwd();
const VITE_CONFIG_PATH = path.resolve(REPO_ROOT, 'vite.config.ts');

const RAW_VITE_CONFIG = import.meta.glob<string>('/vite.config.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
})['/vite.config.ts'];

const tempDirs: string[] = [];
const originalBaseEnv = nodeProcess.env.VITE_APP_BASE;

function makeTempEnvDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tn-vite-env-'));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content, 'utf8');
  }
  return dir;
}

async function loadViteConfigInDir(dir: string, shellBase?: string) {
  if (shellBase === undefined) {
    delete nodeProcess.env.VITE_APP_BASE;
  } else {
    nodeProcess.env.VITE_APP_BASE = shellBase;
  }
  const cwdSpy = vi.spyOn(nodeProcess, 'cwd').mockReturnValue(dir);
  try {
    const loaded = await loadConfigFromFile(
      { command: 'build', mode: 'production' },
      VITE_CONFIG_PATH,
      dir,
    );
    if (!loaded) throw new Error('vite.config.ts introuvable');
    return loaded.config;
  } finally {
    cwdSpy.mockRestore();
  }
}

afterEach(() => {
  if (originalBaseEnv === undefined) {
    delete nodeProcess.env.VITE_APP_BASE;
  } else {
    nodeProcess.env.VITE_APP_BASE = originalBaseEnv;
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('vite.config.ts — A28 (VITE_APP_BASE après loadEnv)', () => {
  it('prend en compte VITE_APP_BASE défini dans .env.local', async () => {
    const dir = makeTempEnvDir({ '.env.local': 'VITE_APP_BASE=/epave-dev/\n' });
    const config = await loadViteConfigInDir(dir);
    expect(config.base).toBe('/epave-dev/');
  });

  it('prend en compte VITE_APP_BASE=/ défini dans .env', async () => {
    const dir = makeTempEnvDir({ '.env': 'VITE_APP_BASE=/\n' });
    const config = await loadViteConfigInDir(dir);
    expect(config.base).toBe('/');
  });

  it('conserve la priorité de la variable shell pour un sous-préfixe et la racine /', async () => {
    const dir = makeTempEnvDir({ '.env': 'VITE_APP_BASE=/terra-nullius/\n' });
    const devConfig = await loadViteConfigInDir(dir, '/epave-dev/');
    expect(devConfig.base).toBe('/epave-dev/');

    const prodConfig = await loadViteConfigInDir(dir, '/');
    expect(prodConfig.base).toBe('/');
  });

  it('retombe sur /terra-nullius/ quand VITE_APP_BASE est absent', async () => {
    const dir = makeTempEnvDir({});
    const config = await loadViteConfigInDir(dir);
    expect(config.base).toBe('/terra-nullius/');
  });
});

describe('vite.config.ts — A14 (exclusion admin et simWorker du précache SW)', () => {
  it('préfixe admin- uniquement les chunks exclusivement admin sans affecter les chunks joueurs', async () => {
    const dir = makeTempEnvDir({});
    const config = await loadViteConfigInDir(dir);
    const output = config.build?.rollupOptions?.output;
    const chunkFileNames =
      output && !Array.isArray(output) && typeof output.chunkFileNames === 'function'
        ? output.chunkFileNames
        : null;

    expect(chunkFileNames).not.toBeNull();
    const resolveName = (moduleIds: string[], isEntry = false) =>
      chunkFileNames!({
        name: 'chunk',
        isEntry,
        isDynamicEntry: !isEntry,
        isImplicitEntry: false,
        facadeModuleId: moduleIds[0] ?? null,
        moduleIds,
        exports: [],
        type: 'chunk',
      });

    expect(resolveName(['/repo/src/pages/admin/SimulationPage.tsx'])).toBe(
      'assets/admin-[name]-[hash].js',
    );
    expect(
      resolveName(['/repo/src/pages/admin/ExperimentPage.tsx', '/repo/src/game/sim/runMatch.ts']),
    ).toBe('assets/admin-[name]-[hash].js');
    expect(
      resolveName([
        '/repo/src/pages/admin/MapEditorPage.tsx',
        '/repo/src/editor/mapEditor.ts',
        '/repo/src/net/devTools.ts',
      ]),
    ).toBe('assets/admin-[name]-[hash].js');
    expect(resolveName(['/repo/src/hooks/useSimulationRunner.ts'])).toBe(
      'assets/admin-[name]-[hash].js',
    );
    // Un chunk mixte ou joueur ne doit JAMAIS être exclu du précache SW.
    expect(
      resolveName(['/repo/src/pages/admin/SimulationPage.tsx', '/repo/src/game/engine.ts']),
    ).toBe('assets/[name]-[hash].js');
    expect(resolveName(['/repo/src/pages/HomePage.tsx'])).toBe('assets/[name]-[hash].js');
    expect(resolveName(['/repo/src/pages/admin/SimulationPage.tsx'], true)).toBe(
      'assets/[name]-[hash].js',
    );
  });

  it('exclut les chunks admin et simWorker dans workbox.globIgnores', () => {
    expect(RAW_VITE_CONFIG).toContain('**/admin-*.js');
    expect(RAW_VITE_CONFIG).toContain('**/simWorker-*.js');
  });
});
