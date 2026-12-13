import { describe, expect, it } from 'vitest';
import { fetchSeedCatalog } from '../../utils/seedCatalogClient';
import { computeBalanceHash } from '../balanceHash';
import { GENERATOR_VERSION } from '../generator';
import { MissionSelector, resolveTierFromProgression, type StorageLike } from '../missionSelector';
import { getProceduralMission } from '../missions';
import {
  DIFFICULTY_TIER_BOUNDS,
  SEED_CATALOG_MAX_BYTES_2000,
  classifyDifficultyTier,
  containsForbiddenGeometryData,
  createEmptyRejectionReport,
  recordEvaluationOutcome,
  serializeSeedCatalog,
  sortSeedCatalogEntries,
  validateSeedCatalog,
  type PartialSeedCatalog,
  type SeedCatalog,
  type SeedCatalogEntry,
} from '../seedCatalog';
import {
  bakeSeedRangeSequential,
  evaluateSeedForCatalog,
  resolveSeedCatalogParams,
} from '../sim/baking';
import { summarizeDangerResults } from '../sim/aggregate';
import type { MatchResult } from '../sim/runMatch';

interface NodeChildProcess {
  execFile(
    file: string,
    args: string[],
    options: { cwd?: string },
    cb: (err: Error | null, stdout: string, stderr: string) => void,
  ): void;
}
interface NodeFsPromises {
  mkdtemp(prefix: string): Promise<string>;
  readFile(path: string, encoding: string): Promise<string>;
  writeFile(path: string, data: string, encoding: string): Promise<void>;
  access(path: string): Promise<void>;
  rm(path: string, options: { recursive?: boolean; force?: boolean }): Promise<void>;
}
interface NodeOs {
  tmpdir(): string;
}
interface NodePath {
  join(...paths: string[]): string;
}
interface NodeProcessLike {
  execPath: string;
  cwd(): string;
  getBuiltinModule(name: string): unknown;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;
const childProcess = nodeProcess.getBuiltinModule('node:child_process') as NodeChildProcess;
const fs = (nodeProcess.getBuiltinModule('node:fs') as { promises: NodeFsPromises }).promises;
const os = nodeProcess.getBuiltinModule('node:os') as NodeOs;
const path = nodeProcess.getBuiltinModule('node:path') as NodePath;

function execFileAsync(file: string, args: string[], options: { cwd?: string }): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    childProcess.execFile(file, args, options, (err, stdout, stderr) => {
      if (err) reject(err);
      else resolve({ stdout, stderr });
    });
  });
}

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, val) => {
      map.set(key, val);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function makeSampleEntry(overrides: Partial<SeedCatalogEntry> = {}): SeedCatalogEntry {
  const dangerScore = overrides.dangerScore ?? 34.5;
  const tier = classifyDifficultyTier(dangerScore) ?? 2;
  return {
    seed: 12,
    missionType: 'PURGE_ROOM',
    isExtractionAtEntry: true,
    dangerScore,
    difficultyTier: tier,
    estimatedTurns: 9.5,
    winRate: 0.75,
    rewardCount: 2,
    parActionPoints: 36,
    ...overrides,
  };
}

function makeSampleCatalog(entries: SeedCatalogEntry[], overrides: Partial<SeedCatalog> = {}): SeedCatalog {
  return {
    generatorVersion: GENERATOR_VERSION,
    balanceHash: computeBalanceHash(),
    generatedAt: '2026-12-12T00:00:00.000Z',
    params: resolveSeedCatalogParams({ sims: 2 }),
    entries: sortSeedCatalogEntries(entries),
    ...overrides,
  };
}

function makeSyntheticMatch(overrides: Partial<MatchResult> = {}): MatchResult {
  return {
    missionId: 'syn-1',
    missionLabel: 'Synthétique',
    winType: 'KILL_COUNT',
    generator: 'segments',
    mapSeed: 1,
    seed: 1,
    policy: 'prudent',
    outcome: 'VICTORY',
    endMessage: 'Victoire',
    turns: 6,
    kills: 4,
    salvagersLost: 0,
    salvagersTotal: 5,
    refusals: 0,
    forcedEnds: 0,
    salvagers: [],
    lossCauses: [],
    enemies: [],
    lootTaken: 0,
    lootValue: 0,
    lootAttempted: false,
    turnLimit: 40,
    ...overrides,
  };
}

describe('Jalon 5 — Catalogue de seeds, CLI bake-seeds et MissionSelector', () => {
  it('1. Schéma : valide la structure, le tri croissant par dangerScore et les paliers sur 3 seeds', () => {
    // Classification des 5 paliers et bornes hors-catalogue
    expect(classifyDifficultyTier(14.99)).toBeNull();
    expect(classifyDifficultyTier(15)).toBe(1);
    expect(classifyDifficultyTier(29.99)).toBe(1);
    expect(classifyDifficultyTier(30)).toBe(2);
    expect(classifyDifficultyTier(44.99)).toBe(2);
    expect(classifyDifficultyTier(45)).toBe(3);
    expect(classifyDifficultyTier(61.99)).toBe(3);
    expect(classifyDifficultyTier(62)).toBe(4);
    expect(classifyDifficultyTier(77.99)).toBe(4);
    expect(classifyDifficultyTier(78)).toBe(5);
    expect(classifyDifficultyTier(90)).toBe(5);
    expect(classifyDifficultyTier(90.01)).toBeNull();
    expect(DIFFICULTY_TIER_BOUNDS).toHaveLength(5);

    // Baking réel sur 3 seeds (#10..#12)
    const baked = bakeSeedRangeSequential({
      seedStart: 10,
      seedEnd: 12,
      sims: 2,
      generatedAt: '2026-12-12T00:00:00.000Z',
    });
    expect(baked.rejections.totalEvaluated).toBe(3);
    expect(baked.catalog.generatorVersion).toBe(GENERATOR_VERSION);
    expect(baked.catalog.balanceHash).toBe(computeBalanceHash());
    expect(baked.catalog.params.sims).toBe(2);
    expect(baked.catalog.entries.length).toBeGreaterThan(0);

    const check = validateSeedCatalog(baked.catalog);
    expect(check).toEqual({
      valid: true,
      stale: false,
      reason: 'OK',
      message: 'Catalogue valide.',
    });
    expect(containsForbiddenGeometryData(baked.catalog)).toBe(false);

    // Vérifie le rejet de toute donnée géométrique ou d'un tri non croissant
    const unsorted = makeSampleCatalog([
      makeSampleEntry({ seed: 1, dangerScore: 22, difficultyTier: 1 }),
      makeSampleEntry({ seed: 2, dangerScore: 55, difficultyTier: 3 }),
    ]);
    unsorted.entries = [unsorted.entries[1], unsorted.entries[0]];
    expect(validateSeedCatalog(unsorted).reason).toBe('INVALID_SCHEMA');

    const withGeometry = { ...unsorted, entries: [{ ...makeSampleEntry(), map: [[1]] }] };
    expect(validateSeedCatalog(withGeometry).reason).toBe('INVALID_SCHEMA');
  }, 60_000);

  it('2. Déterminisme : deux bakes de la même plage produisent exactement les mêmes entrées (et parité CLI multi-threads)', async () => {
    const runA = bakeSeedRangeSequential({
      seedStart: 7,
      seedEnd: 8,
      sims: 2,
      generatedAt: '2026-12-12T00:00:00.000Z',
    });
    const runB = bakeSeedRangeSequential({
      seedStart: 7,
      seedEnd: 8,
      sims: 2,
      generatedAt: '2026-12-12T00:00:00.000Z',
    });
    expect(runB.catalog).toEqual(runA.catalog);
    expect(runB.rejections).toEqual(runA.rejections);

    // Parité avec le CLI réel (esbuild + node:worker_threads --threads=2)
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tn-bake-det-'));
    const outPath = path.join(tmpDir, 'catalog.json');
    try {
      await execFileAsync(
        nodeProcess.execPath,
        [
          'scripts/bake-seeds.mjs',
          '--seed-start=7',
          '--seed-end=8',
          '--sims=2',
          '--threads=2',
          `--output=${outPath}`,
        ],
        { cwd: nodeProcess.cwd() },
      );
      const cliCatalog = JSON.parse(await fs.readFile(outPath, 'utf8')) as SeedCatalog;
      expect(cliCatalog.generatorVersion).toBe(runA.catalog.generatorVersion);
      expect(cliCatalog.balanceHash).toBe(runA.catalog.balanceHash);
      expect(cliCatalog.params).toEqual(runA.catalog.params);
      expect(cliCatalog.entries).toEqual(runA.catalog.entries);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 60_000);

  it('3. Reprise : interrompre après N seeds puis reprendre via fichier partiel produit le même résultat qu’un bake complet', async () => {
    const full = bakeSeedRangeSequential({
      seedStart: 7,
      seedEnd: 9,
      sims: 2,
      generatedAt: '2026-12-12T00:00:00.000Z',
    });

    // Partie 1 : uniquement seed 7..8
    const part1 = bakeSeedRangeSequential({
      seedStart: 7,
      seedEnd: 8,
      sims: 2,
      generatedAt: '2026-12-12T00:00:00.000Z',
    });
    const partialState: PartialSeedCatalog = {
      version: 1,
      generatorVersion: part1.catalog.generatorVersion,
      balanceHash: part1.catalog.balanceHash,
      generatedAt: part1.catalog.generatedAt,
      params: part1.catalog.params,
      seedStart: 7,
      lastEvaluatedSeed: part1.lastEvaluatedSeed,
      entries: part1.catalog.entries,
      rejections: part1.rejections,
    };

    const resumed = bakeSeedRangeSequential({
      seedStart: 7,
      seedEnd: 9,
      sims: 2,
      generatedAt: '2026-12-12T00:00:00.000Z',
      resumeFrom: partialState,
    });
    expect(resumed.evaluatedInThisRun).toBe(1);
    expect(resumed.catalog.entries).toEqual(full.catalog.entries);
    expect(resumed.rejections).toEqual(full.rejections);

    // Reprise bout-en-bout du CLI avec un vrai fichier *.partial.json
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tn-bake-resume-'));
    const outPath = path.join(tmpDir, 'seed_catalog.json');
    const partialPath = `${outPath}.partial.json`;
    try {
      await fs.writeFile(partialPath, `${JSON.stringify(partialState, null, 2)}\n`, 'utf8');
      await execFileAsync(
        nodeProcess.execPath,
        [
          'scripts/bake-seeds.mjs',
          '--seed-start=7',
          '--seed-end=9',
          '--sims=2',
          '--threads=2',
          `--output=${outPath}`,
        ],
        { cwd: nodeProcess.cwd() },
      );
      const finalCatalog = JSON.parse(await fs.readFile(outPath, 'utf8')) as SeedCatalog;
      expect(finalCatalog.entries).toEqual(full.catalog.entries);
      await expect(fs.access(partialPath)).rejects.toThrow();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 60_000);

  it('4. Rejet : écarte et compte les seeds W < 15 %, triviales (W > 98 % et L < 5 %) ou hors bornes [15, 90]', () => {
    // Seed #1 (Initiation) est triviale sur K=2 (W=100%, L<5%) ou D<15
    const seed1Outcome = evaluateSeedForCatalog(1, { sims: 2 });
    expect(seed1Outcome.accepted).toBe(false);
    if (!seed1Outcome.accepted) {
      expect(['TOO_TRIVIAL', 'OUT_OF_RANGE_LOW']).toContain(seed1Outcome.code);
    }

    // Rejet W < 15 % (1 victoire sur 10 -> W = 10 %)
    const punitiveSummary = summarizeDangerResults([
      makeSyntheticMatch({ outcome: 'VICTORY', salvagersLost: 3, turns: 15 }),
      ...Array.from({ length: 9 }, () =>
        makeSyntheticMatch({ outcome: 'DEFEAT', salvagersLost: 5, turns: 20 }),
      ),
    ]);
    expect(punitiveSummary.winRate).toBeLessThan(0.15);
    expect(punitiveSummary.rejected).toBe(true);
    expect(punitiveSummary.rejectCode).toBe('TOO_PUNITIVE');

    // Rejet trivial W > 98 % et L < 5 % (100 % victoires, 0 % pertes)
    const trivialSummary = summarizeDangerResults(
      Array.from({ length: 10 }, () =>
        makeSyntheticMatch({ outcome: 'VICTORY', salvagersLost: 0, turns: 4 }),
      ),
    );
    expect(trivialSummary.winRate).toBeGreaterThan(0.98);
    expect(trivialSummary.lossRate).toBeLessThan(0.05);
    expect(trivialSummary.rejected).toBe(true);
    expect(trivialSummary.rejectCode).toBe('TOO_TRIVIAL');

    // Rejet hors bornes D < 15 et D > 90 via seuil de palier
    expect(classifyDifficultyTier(14.5)).toBeNull();
    expect(classifyDifficultyTier(90.5)).toBeNull();

    // Comptabilisation dans le rapport de rejet
    const report = createEmptyRejectionReport();
    recordEvaluationOutcome(report, {
      accepted: false,
      seed: 101,
      missionType: 'SECURE',
      code: 'TOO_PUNITIVE',
      reason: 'W < 15 %',
      dangerScore: 84,
      winRate: 0.1,
      lossRate: 0.9,
    });
    recordEvaluationOutcome(report, {
      accepted: false,
      seed: 102,
      missionType: 'KILL_COUNT',
      code: 'TOO_TRIVIAL',
      reason: 'W > 98 % && L < 5 %',
      dangerScore: 4,
      winRate: 1,
      lossRate: 0,
    });
    recordEvaluationOutcome(report, {
      accepted: true,
      seed: 103,
      missionType: 'PURGE_ROOM',
      entry: makeSampleEntry({ seed: 103 }),
    });
    expect(report.totalEvaluated).toBe(3);
    expect(report.accepted).toBe(1);
    expect(report.rejected).toBe(2);
    expect(report.byCode.TOO_PUNITIVE).toBe(1);
    expect(report.byCode.TOO_TRIVIAL).toBe(1);
  }, 30_000);

  it('5. Péremption : un balanceHash forgé (ou generatorVersion différent) invalide le catalogue et bloque le CLI sans --fresh', async () => {
    const validCatalog = makeSampleCatalog([makeSampleEntry()]);
    expect(validateSeedCatalog(validCatalog).valid).toBe(true);

    const staleHashCatalog: SeedCatalog = {
      ...validCatalog,
      balanceHash: '0000000000000000',
    };
    const hashCheck = validateSeedCatalog(staleHashCatalog);
    expect(hashCheck.valid).toBe(false);
    expect(hashCheck.stale).toBe(true);
    expect(hashCheck.reason).toBe('STALE_BALANCE_HASH');

    const staleGenCatalog: SeedCatalog = {
      ...validCatalog,
      generatorVersion: '0.0.0-old',
    };
    const genCheck = validateSeedCatalog(staleGenCatalog);
    expect(genCheck.valid).toBe(false);
    expect(genCheck.stale).toBe(true);
    expect(genCheck.reason).toBe('STALE_GENERATOR_VERSION');

    // Le catalogue embarqué public/seed_catalog.json est bien détecté comme périmé par balanceHash
    const publicJson = JSON.parse(
      await fs.readFile(path.join(nodeProcess.cwd(), 'public', 'seed_catalog.json'), 'utf8'),
    ) as SeedCatalog;
    const publicHashCheck = validateSeedCatalog(publicJson, {
      expectedGeneratorVersion: publicJson.generatorVersion,
    });
    expect(publicHashCheck.valid).toBe(false);
    expect(publicHashCheck.stale).toBe(true);
    expect(publicHashCheck.reason).toBe('STALE_BALANCE_HASH');
    expect(publicJson.balanceHash).not.toBe(computeBalanceHash());

    // Le CLI refuse d'écrire/fusionner sur un fichier existant dont le balanceHash est périmé
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tn-bake-stale-'));
    const outPath = path.join(tmpDir, 'stale.json');
    try {
      await fs.writeFile(outPath, serializeSeedCatalog(staleHashCatalog), 'utf8');
      await expect(
        execFileAsync(
          nodeProcess.execPath,
          [
            'scripts/bake-seeds.mjs',
            '--seed-start=10',
            '--seed-end=10',
            '--sims=2',
            `--output=${outPath}`,
          ],
          { cwd: nodeProcess.cwd() },
        ),
      ).rejects.toThrow(/périmé|balanceHash/i);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 30_000);

  it('6. Sélecteur : choisit le bon palier, exclut les seeds jouées et se rabat sur le générateur si absent ou périmé', async () => {
    expect(resolveTierFromProgression(0)).toBe(1);
    expect(resolveTierFromProgression(5)).toBe(2);
    expect(resolveTierFromProgression(10)).toBe(3);
    expect(resolveTierFromProgression(25)).toBe(4);
    expect(resolveTierFromProgression(40)).toBe(5);

    const storage = makeMemoryStorage();
    const catalog = makeSampleCatalog([
      makeSampleEntry({ seed: 11, dangerScore: 20, difficultyTier: 1 }),
      makeSampleEntry({ seed: 12, dangerScore: 26, difficultyTier: 1 }),
      makeSampleEntry({ seed: 15, dangerScore: 48, difficultyTier: 3 }),
      makeSampleEntry({ seed: 19, dangerScore: 69, difficultyTier: 4 }),
    ]);

    const selector = new MissionSelector({ catalog, storage });
    expect(selector.isCatalogAvailable()).toBe(true);

    // Sélectionne palier 3 -> seed 15 reconstruite via getProceduralMission(15)
    const pickT3 = selector.selectMission({ targetTier: 3 });
    expect(pickT3.source).toBe('catalog');
    expect(pickT3.entry?.seed).toBe(15);
    expect(pickT3.mission).toEqual(getProceduralMission(15));

    // Marquer seed 11 comme jouée -> sélection palier 1 choisit seed 12 et persiste en stockage local
    selector.markSeedPlayed(11);
    const selectorReloaded = new MissionSelector({ catalog, storage });
    expect(selectorReloaded.getPlayedSeeds()).toEqual([11]);
    const pickT1 = selectorReloaded.selectMission({ completedContractsCount: 0 });
    expect(pickT1.source).toBe('catalog');
    expect(pickT1.entry?.seed).toBe(12);
    expect(pickT1.mission).toEqual(getProceduralMission(12));

    // Si toutes les seeds du palier 4 sont déjà jouées et allowAdjacentTier=false -> repli générateur
    selectorReloaded.markSeedPlayed(19);
    const exhaustedPick = selectorReloaded.selectMission({
      targetTier: 4,
      allowAdjacentTier: false,
      fallbackSeed: 21,
    });
    expect(exhaustedPick.source).toBe('fallback');
    expect(exhaustedPick.fallbackReason).toBe('NO_MATCHING_ENTRY');
    expect(exhaustedPick.mission).toEqual(getProceduralMission(21));

    // Repli si catalogue absent
    const missingSelector = new MissionSelector({ catalog: null, storage: makeMemoryStorage() });
    const missingPick = missingSelector.selectMission({ targetTier: 2, fallbackSeed: 6 });
    expect(missingPick.source).toBe('fallback');
    expect(missingPick.fallbackReason).toBe('MISSING');
    expect(missingPick.mission).toEqual(getProceduralMission(6));

    // Repli si balanceHash périmé
    const staleSelector = new MissionSelector({
      catalog: { ...catalog, balanceHash: 'deadbeefcafebabe' },
      storage: makeMemoryStorage(),
    });
    const stalePick = staleSelector.selectMission({ targetTier: 2, fallbackSeed: 7 });
    expect(stalePick.source).toBe('fallback');
    expect(stalePick.fallbackReason).toBe('STALE_BALANCE_HASH');
    expect(stalePick.mission).toEqual(getProceduralMission(7));

    // Tolérance réseau du client si 404 ou HTML SPA
    expect(
      await fetchSeedCatalog('/seed_catalog.json', async () => new Response('Not found', { status: 404 })),
    ).toBeNull();
    expect(
      await fetchSeedCatalog('/seed_catalog.json', async () => new Response('<!doctype html>', { status: 200 })),
    ).toBeNull();
  }, 30_000);

  it('7. Taille : 2 000 entrées restent strictement sous le budget de 500 Ko (< 512 000 octets)', () => {
    const entries: SeedCatalogEntry[] = Array.from({ length: 2000 }, (_, i) =>
      makeSampleEntry({
        seed: 100_000 + i,
        missionType: 'BOX_RETRIEVAL',
        isExtractionAtEntry: i % 2 === 0,
        dangerScore: 15 + ((i * 37) % 7500) / 100,
        difficultyTier:
          classifyDifficultyTier(15 + ((i * 37) % 7500) / 100) ?? 2,
        estimatedTurns: 11.45,
        winRate: 0.725,
        rewardCount: (i % 3) + 1,
        parActionPoints: 44,
      }),
    );
    const bigCatalog = makeSampleCatalog(entries);
    const json = serializeSeedCatalog(bigCatalog);
    const bytes = new TextEncoder().encode(json).length;
    expect(bytes).toBeLessThan(SEED_CATALOG_MAX_BYTES_2000);
    expect(containsForbiddenGeometryData(JSON.parse(json))).toBe(false);
  });
});
