#!/usr/bin/env node
/**
 * Harnais CLI local (sans navigateur) pour mesurer les modèles de combat D6 et d100.
 *
 * Usage :
 *   node scripts/calibrate-d100.mjs --model=d6
 *   node scripts/calibrate-d100.mjs --model=d100
 *   node scripts/calibrate-d100.mjs --model=both
 *   node scripts/calibrate-d100.mjs --model=both --no-write
 *
 * Les fichiers JSON écrits dans `docs/calibrage/` excluent `timing` afin de rester
 * 100 % déterministes d'une machine ou exécution à l'autre (les temps restent
 * affichés en console et évalués dans le comparatif en mémoire).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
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

function parseArgs(argv) {
  const opts = {
    model: 'both',
    seeds: null,
    outDir: 'docs/calibrage',
    write: true,
  };
  for (const arg of argv) {
    if (arg.startsWith('--model=')) opts.model = arg.slice('--model='.length);
    else if (arg.startsWith('--seeds=')) opts.seeds = Number(arg.slice('--seeds='.length));
    else if (arg.startsWith('--out-dir=')) opts.outDir = arg.slice('--out-dir='.length);
    else if (arg === '--no-write') opts.write = false;
  }
  if (!['d6', 'd100', 'both'].includes(opts.model)) {
    throw new Error(`Argument --model invalide : "${opts.model}" (attendu : d6 | d100 | both).`);
  }
  if (opts.seeds !== null && (!Number.isInteger(opts.seeds) || opts.seeds < 1)) {
    throw new Error(`Argument --seeds invalide : "${opts.seeds}".`);
  }
  return opts;
}

async function loadCalibrationModule() {
  const entryPath = path.resolve(process.cwd(), 'src/game/sim/calibration.ts');
  const bundle = await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    plugins: [rawSvgPlugin],
  });
  const code = bundle.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

async function readJsonIfExists(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const mod = await loadCalibrationModule();
  const seeds =
    opts.seeds !== null
      ? Array.from({ length: opts.seeds }, (_, i) => i + 1)
      : mod.CALIBRATION_SEEDS;

  const outDir = path.resolve(process.cwd(), opts.outDir);
  if (opts.write) {
    await fs.mkdir(outDir, { recursive: true });
  }

  const models = opts.model === 'both' ? ['d6', 'd100'] : [opts.model];
  const reports = {};

  for (const model of models) {
    console.log(`\n=== Mesure ${model.toUpperCase()} (${mod.CALIBRATION_CORPUS_VERSION}, ${seeds.length} graines/contrat) ===`);
    const report = mod.runCalibrationBenchmark({
      model,
      seeds,
      now: () => performance.now(),
      onContractDone: (c, idx, total) => {
        console.log(
          `[${idx + 1}/${total}] ${c.key.padEnd(10)} victoire=${(c.win.rate * 100).toFixed(1)}% (${c.victories}/${c.games}) tours=${c.avgTurns.toFixed(2)} avg=${c.timing.avgMsPerMatch.toFixed(1)}ms`,
        );
      },
    });
    reports[model] = report;
    if (opts.write) {
      const outPath = path.join(outDir, `${mod.CALIBRATION_CORPUS_VERSION}-${model}.json`);
      const stable = mod.stripCalibrationTiming(report);
      await fs.writeFile(outPath, `${JSON.stringify(stable, null, 2)}\n`, 'utf8');
      console.log(`\nArtefact écrit (sans timing machine) : ${path.relative(process.cwd(), outPath)}`);
    } else {
      console.log('\nMode --no-write : aucun fichier écrit.');
    }
    console.log(`\n${mod.formatCalibrationMarkdown(report)}\n`);
  }

  const d6Report =
    reports.d6 ??
    (await readJsonIfExists(path.join(outDir, `${mod.CALIBRATION_CORPUS_VERSION}-d6.json`)));
  const d100Report =
    reports.d100 ??
    (await readJsonIfExists(path.join(outDir, `${mod.CALIBRATION_CORPUS_VERSION}-d100.json`)));

  if (d6Report && d100Report) {
    const cmp = mod.compareCalibrationReports(d6Report, d100Report);
    console.log(`\n${mod.formatComparisonMarkdown(cmp)}\n`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
