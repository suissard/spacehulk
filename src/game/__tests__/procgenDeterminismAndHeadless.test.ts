import { afterEach, describe, expect, it, vi } from 'vitest';
import { getProceduralMission } from '../missions';
import { generateSegmentMission } from '../generator';
import { createRng } from '../rng';
import { SALVAGER_AI_PROFILES } from '../salvagerAi';
import { DUEL_MODIFIER_PRESETS, instantiateModifierPreset } from '../sim/duelModifiers';
import { runDuel } from '../sim/duel';
import {
  createMatchStepper,
  runMatch,
  runMatchDetailed,
  type MatchConfig,
} from '../sim/runMatch';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

interface NodeFs {
  readdirSync(path: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
  readFileSync(path: string, encoding: string): string;
  existsSync(path: string): boolean;
}
interface NodePath {
  dirname(p: string): string;
  join(...paths: string[]): string;
  relative(from: string, to: string): string;
  resolve(...paths: string[]): string;
}
interface NodeProcessLike {
  cwd(): string;
  getBuiltinModule(name: string): unknown;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;
const fs = nodeProcess.getBuiltinModule('node:fs') as NodeFs;
const path = nodeProcess.getBuiltinModule('node:path') as NodePath;

const REPO_ROOT = nodeProcess.cwd();
const SRC_ROOT = path.resolve(REPO_ROOT, 'src');

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === '__fixtures__') continue;
      out.push(...collectTsFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

function extractModuleSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const fromRe = /\b(?:import|export)\s+(?:type\s+)?[\s\S]*?\bfrom\s+['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(fromRe)) {
    specs.push(match[1]);
  }
  const sideEffectRe = /^\s*import\s+['"]([^'"]+)['"]\s*;/gm;
  for (const match of source.matchAll(sideEffectRe)) {
    specs.push(match[1]);
  }
  return specs;
}

function resolveRelativeTsModule(fromFile: string, specifier: string): string | null {
  const cleanSpec = specifier.split('?')[0];
  if (!cleanSpec.startsWith('.')) return null;
  if (cleanSpec.endsWith('.svg')) return null;
  const base = path.resolve(path.dirname(fromFile), cleanSpec);
  const candidates = [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), base];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function stripCommentsAndStrings(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Jalon 1 — Déterminisme complet de la simulation', () => {
  it('deux exécutions identiques produisent un GameState final et une liste d’événements identiques sur les 4 types de contrat', () => {
    const configs: MatchConfig[] = [
      {
        mission: getProceduralMission(1), // PURGE_ROOM
        seed: 101,
        policy: SALVAGER_AI_PROFILES.prudent,
        reactions: true,
      },
      {
        mission: getProceduralMission(2), // KILL_COUNT
        seed: 202,
        policy: SALVAGER_AI_PROFILES.offensif,
        reactions: false,
      },
      {
        mission: getProceduralMission(3), // BOX_RETRIEVAL
        seed: 303,
        policy: SALVAGER_AI_PROFILES.prudent,
        reactions: true,
        squad: { N: 'CEM_OPERATOR' },
        squadArmors: { L: 'HEAVY' },
      },
      {
        mission: getProceduralMission(4), // SURVIVE_TURNS
        seed: 404,
        policy: SALVAGER_AI_PROFILES.prudent,
        reactions: true,
      },
      {
        mission: generateSegmentMission({ seed: 77, level: 4 }),
        seed: 505,
        policy: SALVAGER_AI_PROFILES.offensif,
        reactions: true,
      },
    ];

    for (const cfg of configs) {
      const a = runMatchDetailed(cfg);
      const b = runMatchDetailed(cfg);
      expect(b.finalState).toEqual(a.finalState);
      expect(b.events).toEqual(a.events);
      expect(b.result).toEqual(a.result);
      expect(runMatch(cfg)).toEqual(a.result);
      expect(a.events.length).toBeGreaterThan(0);
    }
  }, 60_000);

  it('le mode pas-à-pas (createMatchStepper) produit exactement le même GameState final que runMatchDetailed', () => {
    const cfg: MatchConfig = {
      mission: REFERENCE_MISSIONS[1],
      seed: 19,
      policy: SALVAGER_AI_PROFILES.prudent,
      reactions: true,
    };
    const detailed = runMatchDetailed(cfg);
    const stepper = createMatchStepper(cfg);
    let lastState = stepper.initial.state;
    for (let i = 0; i < 100_000; i++) {
      const frame = stepper.next();
      if (!frame) break;
      lastState = frame.state;
    }
    expect(lastState).toEqual(detailed.finalState);
  });

  it('n’invoque jamais Math.random ni Date.now pendant la génération ni pendant runMatchDetailed / runDuel', () => {
    const randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random appelé pendant la simulation déterministe');
    });
    const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('Date.now appelé pendant la simulation déterministe');
    });

    const mission = generateSegmentMission({ seed: 14, level: 3 });
    const a = runMatchDetailed({ mission, seed: 42, turnLimit: 20 });
    const b = runMatchDetailed({ mission, seed: 42, turnLimit: 20 });
    expect(b.finalState).toEqual(a.finalState);
    expect(b.events).toEqual(a.events);

    const duelA = runDuel({ distance: 6, monstrosity: 'spored', seed: 11 });
    const duelB = runDuel({ distance: 6, monstrosity: 'spored', seed: 11 });
    expect(duelB).toEqual(duelA);

    expect(randomSpy).not.toHaveBeenCalled();
    expect(dateNowSpy).not.toHaveBeenCalled();
  }, 30_000);

  it('instantiateModifierPreset accepte un RNG injecté déterministe et garde son défaut fonctionnel', () => {
    const preset = DUEL_MODIFIER_PRESETS[0];
    const rngA = createRng(777);
    const rngB = createRng(777);
    const rngC = createRng(778);

    const a = instantiateModifierPreset(preset, preset.id, () => rngA.next());
    const b = instantiateModifierPreset(preset, preset.id, () => rngB.next());
    const c = instantiateModifierPreset(preset, preset.id, () => rngC.next());
    const def = instantiateModifierPreset(preset);

    expect(b).toEqual(a);
    expect(c).not.toEqual(a);
    expect(def).toHaveLength(preset.modifiers.length);
    for (const mod of def) {
      expect(mod.id.startsWith(`${preset.id}_`)).toBe(true);
    }
  });
});

describe('Jalon 1 — Isolation headless (zéro DOM, zéro rendu, zéro audio, zéro UI)', () => {
  it('runMatchDetailed s’exécute sans window, document ni localStorage', () => {
    expect(typeof (globalThis as { window?: unknown }).window).toBe('undefined');
    expect(typeof (globalThis as { document?: unknown }).document).toBe('undefined');
    expect(typeof (globalThis as { localStorage?: unknown }).localStorage).toBe('undefined');

    const res = runMatchDetailed({ mission: REFERENCE_MISSIONS[0], seed: 33 });
    expect(['VICTORY', 'FAILED_EXTRACTED', 'DEFEAT', 'ABORTED']).toContain(res.result.outcome);
    expect(res.finalState.started).toBe(true);
  });

  it('la chaîne de simulation src/game/sim/ n’importe aucun module de rendu, d’audio ou d’UI et n’accède à aucune API navigateur', () => {
    const simDir = path.join(SRC_ROOT, 'game', 'sim');
    const queue = collectTsFiles(simDir);
    const visited = new Set<string>();
    const forbiddenLayerViolations: string[] = [];
    const forbiddenPackageViolations: string[] = [];
    const forbiddenBrowserApiViolations: string[] = [];
    const forbiddenUninjectedRandom: string[] = [];

    const FORBIDDEN_DIRS = [
      'render/',
      'audio/',
      'components/',
      'hooks/',
      'pages/',
      'storage/',
      'utils/',
      'router/',
      'pwa/',
      'editor/',
      'net/',
    ];
    const FORBIDDEN_PACKAGES = new Set(['react', 'react-dom', 'react-router-dom', 'tone', 'pocketbase']);
    const BROWSER_API_RE = /\b(?:window|document|localStorage|sessionStorage|HTMLElement|HTMLCanvasElement|AudioContext|requestAnimationFrame)\b/;

    while (queue.length > 0) {
      const file = queue.shift()!;
      if (visited.has(file)) continue;
      visited.add(file);

      const rel = path.relative(SRC_ROOT, file).replace(/\\/g, '/');
      if (FORBIDDEN_DIRS.some((prefix) => rel.startsWith(prefix))) {
        forbiddenLayerViolations.push(rel);
      }

      const content = fs.readFileSync(file, 'utf8');
      for (const spec of extractModuleSpecifiers(content)) {
        if (!spec.startsWith('.')) {
          const pkgRoot = spec.split('/')[0];
          if (FORBIDDEN_PACKAGES.has(pkgRoot)) {
            forbiddenPackageViolations.push(`${rel} -> ${spec}`);
          }
          continue;
        }
        const resolved = resolveRelativeTsModule(file, spec);
        if (resolved && !visited.has(resolved)) {
          queue.push(resolved);
        }
      }

      const stripped = stripCommentsAndStrings(content);
      if (BROWSER_API_RE.test(stripped)) {
        forbiddenBrowserApiViolations.push(rel);
      }

      // Dans src/game/sim/, aucun appel direct à Math.random() n'est permis hors valeur par défaut injectable (`= Math.random`).
      if (rel.startsWith('game/sim/')) {
        const lines = stripped.split(/\r?\n/);
        lines.forEach((line, idx) => {
          if (/\bMath\.random\b/.test(line) && !/=\s*Math\.random\b/.test(line)) {
            forbiddenUninjectedRandom.push(`${rel}:${idx + 1}`);
          }
        });
      }
    }

    expect(visited.size).toBeGreaterThan(10);
    expect(forbiddenLayerViolations).toEqual([]);
    expect(forbiddenPackageViolations).toEqual([]);
    expect(forbiddenBrowserApiViolations).toEqual([]);
    expect(forbiddenUninjectedRandom).toEqual([]);
  });
});
