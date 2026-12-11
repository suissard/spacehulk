#!/usr/bin/env node
/**
 * CLI de baking parallélisé et reprenable pour `seed_catalog.json` (Jalon 5).
 *
 * Réutilise la technique `esbuild` + plugin `.svg?raw` de `scripts/calibrate-d100.mjs`
 * afin d'importer les catalogues et le moteur pur sous Node.js, puis exécute les
 * simulations sur un pool de `node:worker_threads` sans état partagé mutable.
 *
 * Exemples :
 *   node scripts/bake-seeds.mjs --count=3 --sims=2 --threads=2 --output=docs/calibrage/seed-catalog-exemple.json
 *   node scripts/bake-seeds.mjs --seed-start=1 --seed-end=10 --sims=2 --output=tmp-catalog.json
 *   node scripts/bake-seeds.mjs --count=500 --sims=20 --threads=4 --output=public/seed_catalog.json
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import esbuild from 'esbuild';

const rawSvgPlugin = {
  name: 'raw-svg-stub',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: args.path.replace(/\?raw$/, ''),
      namespace: 'raw-stub',
    }));
    build.onLoad({ filter: /.*/, namespace: 'raw-stub' }, () => ({
      contents: 'export default "";',
      loader: 'js',
    }));
  },
};

function printUsage() {
  console.log(`Usage : node scripts/bake-seeds.mjs [options]

Options :
  --count <N>        Nombre cible de seeds acceptées par type de mission (défaut : 500 si --seed-end omis)
  --sims <K>         Simulations headless par seed (défaut : 20)
  --threads <T>      Nombre de workers node:worker_threads (défaut : min(4, CPUs))
  --output <file>    Fichier de destination JSON (défaut : public/seed_catalog.json)
  --seed-start <S>   Première graine à évaluer (défaut : 1)
  --seed-end <E>     Dernière graine à évaluer (inclusive ; optionnel)
  --batch-size <B>   Taille de lot entre deux sauvegardes partielles (défaut : max(threads * 2, 4))
  --policy <id>      Politique IA escouade : prudent | offensive (défaut : prudent)
  --loot-ratio <r>   Ratio de tentatives de butin ∈ [0, 1] (défaut : 0.5)
  --max-seeds <M>    Plafond de sécurité de graines testées si --seed-end est omis
  --fresh            Ignore les fichiers partiels/existants et repart de zéro
  --no-write         Exécute sans écrire le catalogue final
  -h, --help         Affiche cette aide
`);
}

function parseArgs(argv) {
  const defaultThreads = Math.max(1, Math.min(4, os.cpus().length || 1));
  const opts = {
    count: null,
    sims: 20,
    threads: defaultThreads,
    output: 'public/seed_catalog.json',
    seedStart: 1,
    seedEnd: null,
    batchSize: null,
    policy: 'prudent',
    lootRatio: 0.5,
    maxSeeds: null,
    fresh: false,
    write: true,
    help: false,
  };

  const readValue = (i, prefix) => {
    const arg = argv[i];
    if (arg.startsWith(`${prefix}=`)) {
      return { value: arg.slice(prefix.length + 1), nextIndex: i };
    }
    if (arg === prefix) {
      if (i + 1 >= argv.length) throw new Error(`Option ${prefix} requiert une valeur.`);
      return { value: argv[i + 1], nextIndex: i + 1 };
    }
    return null;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
      continue;
    }
    if (arg === '--fresh') {
      opts.fresh = true;
      continue;
    }
    if (arg === '--no-write') {
      opts.write = false;
      continue;
    }

    let match;
    if ((match = readValue(i, '--count'))) {
      opts.count = Number(match.value);
      i = match.nextIndex;
    } else if ((match = readValue(i, '--sims'))) {
      opts.sims = Number(match.value);
      i = match.nextIndex;
    } else if ((match = readValue(i, '--threads'))) {
      opts.threads = Number(match.value);
      i = match.nextIndex;
    } else if ((match = readValue(i, '--output'))) {
      opts.output = match.value;
      i = match.nextIndex;
    } else if ((match = readValue(i, '--seed-start'))) {
      opts.seedStart = Number(match.value);
      i = match.nextIndex;
    } else if ((match = readValue(i, '--seed-end'))) {
      opts.seedEnd = Number(match.value);
      i = match.nextIndex;
    } else if ((match = readValue(i, '--batch-size'))) {
      opts.batchSize = Number(match.value);
      i = match.nextIndex;
    } else if ((match = readValue(i, '--policy'))) {
      opts.policy = match.value;
      i = match.nextIndex;
    } else if ((match = readValue(i, '--loot-ratio'))) {
      opts.lootRatio = Number(match.value);
      i = match.nextIndex;
    } else if ((match = readValue(i, '--max-seeds'))) {
      opts.maxSeeds = Number(match.value);
      i = match.nextIndex;
    } else {
      throw new Error(`Argument inconnu : ${arg}`);
    }
  }

  const assertPosInt = (name, value) => {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(`Argument ${name} invalide : "${value}" (entier >= 1 attendu).`);
    }
  };
  if (opts.count !== null) assertPosInt('--count', opts.count);
  assertPosInt('--sims', opts.sims);
  assertPosInt('--threads', opts.threads);
  assertPosInt('--seed-start', opts.seedStart);
  if (opts.seedEnd !== null) {
    assertPosInt('--seed-end', opts.seedEnd);
    if (opts.seedEnd < opts.seedStart) {
      throw new Error(`--seed-end (${opts.seedEnd}) doit être >= --seed-start (${opts.seedStart}).`);
    }
  }
  if (opts.batchSize !== null) assertPosInt('--batch-size', opts.batchSize);
  if (opts.maxSeeds !== null) assertPosInt('--max-seeds', opts.maxSeeds);
  if (!Number.isFinite(opts.lootRatio) || opts.lootRatio < 0 || opts.lootRatio > 1) {
    throw new Error(`Argument --loot-ratio invalide : "${opts.lootRatio}".`);
  }
  return opts;
}

async function bundleBakingWorker() {
  const tmpFile = path.join(
    os.tmpdir(),
    `terra-nullius-bake-worker-${process.pid}-${Date.now()}.mjs`,
  );
  const entrySource = `
import { isMainThread, parentPort } from 'node:worker_threads';
import { computeBalanceHash } from './src/game/balanceHash';
import { ALL_PROCEDURAL_WIN_TYPES, GENERATOR_VERSION } from './src/game/generator';
import {
  countEntriesByMissionType,
  countEntriesByTier,
  createEmptyRejectionReport,
  recordEvaluationOutcome,
  serializeSeedCatalog,
  sortSeedCatalogEntries,
  validateSeedCatalog,
} from './src/game/seedCatalog';
import {
  DEFAULT_BAKE_SIMULATIONS,
  evaluateSeedForCatalog,
  hasReachedMissionTypeQuota,
  mergeUniqueEntries,
  resolveSeedCatalogParams,
} from './src/game/sim/baking';

export {
  ALL_PROCEDURAL_WIN_TYPES,
  DEFAULT_BAKE_SIMULATIONS,
  GENERATOR_VERSION,
  computeBalanceHash,
  countEntriesByMissionType,
  countEntriesByTier,
  createEmptyRejectionReport,
  evaluateSeedForCatalog,
  hasReachedMissionTypeQuota,
  mergeUniqueEntries,
  recordEvaluationOutcome,
  resolveSeedCatalogParams,
  serializeSeedCatalog,
  sortSeedCatalogEntries,
  validateSeedCatalog,
};

if (!isMainThread && parentPort) {
  parentPort.on('message', (msg) => {
    if (!msg || msg.type !== 'EVAL_SEED') return;
    try {
      const outcome = evaluateSeedForCatalog(msg.seed, msg.options);
      parentPort.postMessage({ type: 'RESULT', id: msg.id, outcome });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      parentPort.postMessage({ type: 'ERROR', id: msg.id, seed: msg.seed, error: message });
    }
  });
}
`;
  await esbuild.build({
    stdin: {
      contents: entrySource,
      resolveDir: process.cwd(),
      loader: 'ts',
      sourcefile: 'bake-worker-virtual.ts',
    },
    bundle: true,
    write: true,
    outfile: tmpFile,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    plugins: [rawSvgPlugin],
    logLevel: 'warning',
  });
  return tmpFile;
}

async function readJsonIfExists(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

async function writeFileAtomic(filePath, contents) {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(tmp, contents, 'utf8');
  await fs.rename(tmp, filePath);
}

async function evaluateBatchWithWorkers(workerFile, seeds, seedOptions, threadCount, mod) {
  if (threadCount <= 1 || seeds.length <= 1) {
    return seeds.map((seed) => mod.evaluateSeedForCatalog(seed, seedOptions));
  }

  const effectiveThreads = Math.min(threadCount, seeds.length);
  const results = new Array(seeds.length);
  let nextIdx = 0;

  await new Promise((resolve, reject) => {
    const workers = [];
    let completed = 0;
    let settled = false;

    const cleanup = async () => {
      await Promise.allSettled(workers.map((w) => w.terminate()));
    };

    const fail = async (err) => {
      if (settled) return;
      settled = true;
      await cleanup();
      reject(err);
    };

    const dispatchNext = (worker) => {
      if (settled) return;
      if (nextIdx >= seeds.length) return;
      const idx = nextIdx;
      nextIdx += 1;
      worker.postMessage({
        type: 'EVAL_SEED',
        id: idx,
        seed: seeds[idx],
        options: seedOptions,
      });
    };

    for (let t = 0; t < effectiveThreads; t += 1) {
      const worker = new Worker(workerFile);
      workers.push(worker);

      worker.on('message', async (msg) => {
        if (settled) return;
        if (msg?.type === 'ERROR') {
          await fail(new Error(`Worker erreur sur seed #${msg.seed} : ${msg.error}`));
          return;
        }
        if (msg?.type === 'RESULT') {
          results[msg.id] = msg.outcome;
          completed += 1;
          if (completed === seeds.length) {
            settled = true;
            await cleanup();
            resolve();
          } else {
            dispatchNext(worker);
          }
        }
      });

      worker.on('error', (err) => {
        void fail(err);
      });

      worker.on('exit', (code) => {
        if (!settled && code !== 0) {
          void fail(new Error(`Worker terminé prématurément avec le code ${code}.`));
        }
      });

      dispatchNext(worker);
    }
  });

  return results;
}

function assertCompatibleCheckpoint(state, label, expectedGeneratorVersion, expectedBalanceHash, params) {
  if (state.generatorVersion !== expectedGeneratorVersion) {
    throw new Error(
      `${label} périmé (generatorVersion=${state.generatorVersion} ≠ ${expectedGeneratorVersion}). Relancez avec --fresh pour re-baker.`,
    );
  }
  if (state.balanceHash !== expectedBalanceHash) {
    throw new Error(
      `${label} périmé (balanceHash=${state.balanceHash} ≠ ${expectedBalanceHash}). Les tables d'équilibrage ont changé : relancez avec --fresh pour re-baker.`,
    );
  }
  if (state.params && state.params.sims !== params.sims) {
    throw new Error(
      `${label} incompatible : --sims=${params.sims} différent du checkpoint (${state.params.sims}). Utilisez --sims=${state.params.sims} ou --fresh.`,
    );
  }
  if (state.params && state.params.policy !== params.policy) {
    throw new Error(
      `${label} incompatible : --policy=${params.policy} différent du checkpoint (${state.params.policy}). Utilisez --policy=${state.params.policy} ou --fresh.`,
    );
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  const workerFile = await bundleBakingWorker();
  try {
    const mod = await import(pathToFileURL(workerFile).href);
    const activeBalanceHash = mod.computeBalanceHash();
    const generatorVersion = mod.GENERATOR_VERSION;
    const seedOptions = {
      sims: opts.sims,
      policyId: opts.policy,
      lootAttemptRatio: opts.lootRatio,
      balanceHash: activeBalanceHash,
    };
    const params = mod.resolveSeedCatalogParams(seedOptions);

    const outputPath = path.resolve(process.cwd(), opts.output);
    const partialPath = `${outputPath}.partial.json`;

    const hasExplicitEnd = opts.seedEnd !== null;
    const targetCountPerType =
      opts.count !== null ? opts.count : hasExplicitEnd ? Infinity : 500;
    const maxSeedsCap =
      opts.maxSeeds ??
      (hasExplicitEnd
        ? opts.seedEnd
        : opts.seedStart + Math.max(120, targetCountPerType * mod.ALL_PROCEDURAL_WIN_TYPES.length * 25) - 1);
    const effectiveSeedEnd = hasExplicitEnd ? Math.min(opts.seedEnd, maxSeedsCap) : maxSeedsCap;
    const batchSize = opts.batchSize ?? Math.max(opts.threads * 2, 4);

    let entries = [];
    let rejections = mod.createEmptyRejectionReport();
    let nextSeed = opts.seedStart;
    let resumedFrom = null;

    if (!opts.fresh) {
      const existingPartial = await readJsonIfExists(partialPath);
      if (existingPartial) {
        assertCompatibleCheckpoint(
          existingPartial,
          `Fichier partiel (${path.relative(process.cwd(), partialPath)})`,
          generatorVersion,
          activeBalanceHash,
          params,
        );
        entries = Array.isArray(existingPartial.entries) ? existingPartial.entries : [];
        if (existingPartial.rejections) {
          rejections = {
            ...mod.createEmptyRejectionReport(),
            ...existingPartial.rejections,
            byCode: {
              ...mod.createEmptyRejectionReport().byCode,
              ...(existingPartial.rejections.byCode ?? {}),
            },
          };
        }
        nextSeed = Math.max(opts.seedStart, (existingPartial.lastEvaluatedSeed ?? 0) + 1);
        resumedFrom = `partiel (reprise à seed #${nextSeed}, ${entries.length} entrées déjà acquises)`;
      } else {
        const existingFinal = await readJsonIfExists(outputPath);
        if (existingFinal) {
          assertCompatibleCheckpoint(
            existingFinal,
            `Catalogue existant (${path.relative(process.cwd(), outputPath)})`,
            generatorVersion,
            activeBalanceHash,
            params,
          );
          const check = mod.validateSeedCatalog(existingFinal, {
            expectedBalanceHash: activeBalanceHash,
            expectedGeneratorVersion: generatorVersion,
          });
          if (!check.valid) {
            throw new Error(`Catalogue existant invalide : ${check.message}`);
          }
          entries = [...existingFinal.entries];
          if (entries.length > 0 && opts.seedStart === 1) {
            const maxExistingSeed = Math.max(...entries.map((e) => e.seed));
            nextSeed = maxExistingSeed + 1;
          }
          resumedFrom = `catalogue existant (${entries.length} entrées, reprise à seed #${nextSeed})`;
        }
      }
    }

    const seenSeeds = new Set(entries.map((e) => e.seed));
    let lastEvaluatedSeed = nextSeed - 1;
    let interrupted = false;

    const persistPartial = async () => {
      if (!opts.write) return;
      const partialPayload = {
        version: 1,
        generatorVersion,
        balanceHash: activeBalanceHash,
        generatedAt: new Date().toISOString(),
        params,
        seedStart: opts.seedStart,
        lastEvaluatedSeed,
        entries: mod.sortSeedCatalogEntries(entries),
        rejections,
      };
      await writeFileAtomic(partialPath, `${JSON.stringify(partialPayload, null, 2)}\n`);
    };

    const onSignal = (signal) => {
      if (interrupted) return;
      interrupted = true;
      console.warn(`\nSignal ${signal} reçu : arrêt propre après le lot en cours et sauvegarde partielle…`);
    };
    process.on('SIGINT', onSignal);
    process.on('SIGTERM', onSignal);

    console.log(
      `\n=== Baking seed_catalog (gen=${generatorVersion}, balanceHash=${activeBalanceHash}) ===`,
    );
    console.log(
      `Paramètres : sims=${params.sims} | policy=${params.policy} | threads=${opts.threads} | batch=${batchSize} | plage=[${opts.seedStart}..${effectiveSeedEnd}] | cible/type=${Number.isFinite(targetCountPerType) ? targetCountPerType : 'plage complète'}`,
    );
    if (resumedFrom) {
      console.log(`Reprise détectée : ${resumedFrom}`);
    }

    const tStart = performance.now();
    let totalSimsInRun = 0;
    let batchNumber = 0;

    try {
      while (!interrupted && nextSeed <= effectiveSeedEnd) {
        if (
          Number.isFinite(targetCountPerType) &&
          mod.hasReachedMissionTypeQuota(entries, targetCountPerType)
        ) {
          break;
        }

        const batchSeeds = [];
        while (nextSeed <= effectiveSeedEnd && batchSeeds.length < batchSize) {
          if (!seenSeeds.has(nextSeed)) {
            batchSeeds.push(nextSeed);
          } else {
            lastEvaluatedSeed = Math.max(lastEvaluatedSeed, nextSeed);
          }
          nextSeed += 1;
        }
        if (batchSeeds.length === 0) continue;

        batchNumber += 1;
        const batchStartMs = performance.now();
        const outcomes = await evaluateBatchWithWorkers(
          workerFile,
          batchSeeds,
          seedOptions,
          opts.threads,
          mod,
        );
        const batchElapsedSec = Math.max(0.001, (performance.now() - batchStartMs) / 1000);
        totalSimsInRun += batchSeeds.length * params.sims;

        outcomes.sort((a, b) => a.seed - b.seed);
        for (const outcome of outcomes) {
          if (
            Number.isFinite(targetCountPerType) &&
            mod.hasReachedMissionTypeQuota(entries, targetCountPerType)
          ) {
            break;
          }
          lastEvaluatedSeed = Math.max(lastEvaluatedSeed, outcome.seed);
          mod.recordEvaluationOutcome(rejections, outcome);
          if (outcome.accepted && !seenSeeds.has(outcome.seed)) {
            seenSeeds.add(outcome.seed);
            entries.push(outcome.entry);
          }
        }

        await persistPartial();

        const totalElapsedSec = Math.max(0.001, (performance.now() - tStart) / 1000);
        const batchRate = (batchSeeds.length * params.sims) / batchElapsedSec;
        const avgRate = totalSimsInRun / totalElapsedSec;
        const tierCounts = mod.countEntriesByTier(entries);
        console.log(
          `[lot #${batchNumber} | seeds ${batchSeeds[0]}..${batchSeeds[batchSeeds.length - 1]}] acceptées=${entries.length} rejetées=${rejections.rejected} | débit lot=${batchRate.toFixed(2)} sims/s (moy=${avgRate.toFixed(2)} sims/s) | paliers T1:${tierCounts[1]} T2:${tierCounts[2]} T3:${tierCounts[3]} T4:${tierCounts[4]} T5:${tierCounts[5]}`,
        );
      }
    } finally {
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
    }

    if (interrupted) {
      await persistPartial();
      console.error(`Interrompu. Progression sauvegardée dans ${path.relative(process.cwd(), partialPath)}.`);
      process.exitCode = 130;
      return;
    }

    const catalog = {
      generatorVersion,
      balanceHash: activeBalanceHash,
      generatedAt: new Date().toISOString(),
      params,
      entries: mod.sortSeedCatalogEntries(entries),
    };
    const validation = mod.validateSeedCatalog(catalog, {
      expectedBalanceHash: activeBalanceHash,
      expectedGeneratorVersion: generatorVersion,
    });
    if (!validation.valid) {
      throw new Error(`Catalogue produit invalide : ${validation.message}`);
    }

    const serialized = mod.serializeSeedCatalog(catalog);
    const bytes = Buffer.byteLength(serialized, 'utf8');

    if (opts.write) {
      await writeFileAtomic(outputPath, serialized);
      await fs.rm(partialPath, { force: true });
      console.log(
        `\nCatalogue écrit : ${path.relative(process.cwd(), outputPath)} (${bytes} octets / ${(bytes / 1024).toFixed(2)} Ko)`,
      );
    } else {
      console.log(
        `\nMode --no-write : ${catalog.entries.length} entrées (${bytes} octets / ${(bytes / 1024).toFixed(2)} Ko).`,
      );
    }

    const typeCounts = mod.countEntriesByMissionType(catalog.entries);
    const tierCounts = mod.countEntriesByTier(catalog.entries);
    const totalSec = (performance.now() - tStart) / 1000;
    console.log(
      `Terminé en ${totalSec.toFixed(2)}s | acceptées=${catalog.entries.length} | rejetées=${rejections.rejected} (TOO_PUNITIVE=${rejections.byCode.TOO_PUNITIVE}, TOO_TRIVIAL=${rejections.byCode.TOO_TRIVIAL}, OUT_OF_RANGE_LOW=${rejections.byCode.OUT_OF_RANGE_LOW}, OUT_OF_RANGE_HIGH=${rejections.byCode.OUT_OF_RANGE_HIGH})`,
    );
    console.log(
      `Répartition types : ${Object.entries(typeCounts).map(([k, v]) => `${k}=${v}`).join(', ')}`,
    );
    console.log(
      `Répartition paliers : T1=${tierCounts[1]} T2=${tierCounts[2]} T3=${tierCounts[3]} T4=${tierCounts[4]} T5=${tierCounts[5]}`,
    );
  } finally {
    await fs.rm(workerFile, { force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
