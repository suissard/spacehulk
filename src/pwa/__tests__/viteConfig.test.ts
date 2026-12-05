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
    const dir = makeTempEnvDir({ '.env.local': 'VITE_APP_BASE=/spacehulk/\n' });
    const config = await loadViteConfigInDir(dir);
    expect(config.base).toBe('/spacehulk/');
  });

  it('prend en compte VITE_APP_BASE=/ défini dans .env', async () => {
    const dir = makeTempEnvDir({ '.env': 'VITE_APP_BASE=/\n' });
    const config = await loadViteConfigInDir(dir);
    expect(config.base).toBe('/');
  });

  it('conserve la priorité de la variable shell pour /spacehulk/ et /', async () => {
    const dir = makeTempEnvDir({ '.env': 'VITE_APP_BASE=/terra-nullius/\n' });
    const devConfig = await loadViteConfigInDir(dir, '/spacehulk/');
    expect(devConfig.base).toBe('/spacehulk/');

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
  it('regroupe les modules exclusivement admin dans des chunks préfixés admin-', async () => {
    const dir = makeTempEnvDir({});
    const config = await loadViteConfigInDir(dir);
    const output = config.build?.rollupOptions?.output;
    const manualChunks =
      output && !Array.isArray(output) && typeof output.manualChunks === 'function'
        ? output.manualChunks
        : null;

    expect(manualChunks).not.toBeNull();
    const callChunk = (id: string) =>
      manualChunks!(id, {
        getModuleInfo: () => null,
        getModuleIds: () => [][Symbol.iterator](),
      });

    expect(callChunk('/repo/src/pages/admin/SimulationPage.tsx')).toMatch(/^admin-/);
    expect(callChunk('/repo/src/pages/admin/ExperimentPage.tsx')).toMatch(/^admin-/);
    expect(callChunk('/repo/src/pages/admin/MapEditorPage.tsx')).toMatch(/^admin-/);
    expect(callChunk('/repo/src/pages/admin/adminFormat.ts')).toMatch(/^admin-/);
    expect(callChunk('/repo/src/hooks/useSimulationRunner.ts')).toMatch(/^admin-/);
    expect(callChunk('/repo/src/game/sim/runMatch.ts')).toMatch(/^admin-/);
    expect(callChunk('/repo/src/net/devTools.ts')).toMatch(/^admin-/);
    expect(callChunk('/repo/src/pages/HomePage.tsx')).toBeUndefined();
  });

  it('exclut les chunks admin et simWorker dans workbox.globIgnores', () => {
    expect(RAW_VITE_CONFIG).toContain('**/admin-*.js');
    expect(RAW_VITE_CONFIG).toContain('**/simWorker-*.js');
  });
});
