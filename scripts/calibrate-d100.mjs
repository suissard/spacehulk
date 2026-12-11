#!/usr/bin/env node
/**
 * Harnais CLI local (sans navigateur) pour mesurer le modèle d100 et le comparer
 * à la référence figée (`docs/calibrage/corpus-v2-d100.json` par défaut, ou
 * `docs/calibrage/corpus-v1-d6.json` via `--ref=v1`).
 *
 * Usage :
 *   node scripts/calibrate-d100.mjs
 *   node scripts/calibrate-d100.mjs --ref=v1
 *   node scripts/calibrate-d100.mjs --ref=docs/calibrage/corpus-v1-d6.json
 *   node scripts/calibrate-d100.mjs --seeds=10 --no-write
 *   node scripts/calibrate-d100.mjs --write-ref
 *
 * Les fichiers JSON écrits dans `docs/calibrage/` excluent `timing` afin de rester
 * 100 % déterministes d'une machine ou exécution à l'autre.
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
    seeds: null,
    outDir: 'docs/calibrage',
    outFile: null,
    refFile: null,
    write: true,
    writeRef: false,
    date: null,
    reason: null,
  };
  for (const arg of argv) {
    if (arg.startsWith('--seeds=')) opts.seeds = Number(arg.slice('--seeds='.length));
    else if (arg.startsWith('--out-dir=')) opts.outDir = arg.slice('--out-dir='.length);
    else if (arg.startsWith('--out=')) opts.outFile = arg.slice('--out='.length);
    else if (arg.startsWith('--ref=')) opts.refFile = arg.slice('--ref='.length);
    else if (arg.startsWith('--date=')) opts.date = arg.slice('--date='.length);
    else if (arg.startsWith('--reason=')) opts.reason = arg.slice('--reason='.length);
    else if (arg === '--no-write') opts.write = false;
    else if (arg === '--write-ref') opts.writeRef = true;
  }
  if (opts.seeds !== null && (!Number.isInteger(opts.seeds) || opts.seeds < 1)) {
    throw new Error(`Argument --seeds invalide : "${opts.seeds}".`);
  }
  return opts;
}

function resolveRefPath(outDir, refArg, corpusVersion) {
  if (!refArg || refArg === 'v2') {
    return path.join(outDir, `${corpusVersion}-d100.json`);
  }
  if (refArg === 'v1') {
    return path.join(outDir, 'corpus-v1-d6.json');
  }
  return path.resolve(process.cwd(), refArg);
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
  if (opts.writeRef || opts.outFile) {
    await fs.mkdir(outDir, { recursive: true });
  }

  const refDate = opts.date ?? (opts.writeRef ? new Date().toISOString().slice(0, 10) : undefined);
  const refReason =
    opts.reason ??
    (opts.writeRef
      ? "Re-baselining sur l'IA actuelle (purge multi-secteurs jalon 3b + repli post-objectif), règles de combat inchangées."
      : undefined);

  console.log(`\n=== Mesure D100 (${mod.CALIBRATION_CORPUS_VERSION}, ${seeds.length} graines/contrat) ===`);
  const d100Report = mod.runCalibrationBenchmark({
    seeds,
    ...(refDate ? { date: refDate } : {}),
    ...(refReason ? { reason: refReason } : {}),
    now: () => performance.now(),
    onContractDone: (c, idx, total) => {
      console.log(
        `[${idx + 1}/${total}] ${c.key.padEnd(10)} victoire=${(c.win.rate * 100).toFixed(1)}% (${c.victories}/${c.games}) tours=${c.avgTurns.toFixed(2)} avg=${c.timing.avgMsPerMatch.toFixed(1)}ms`,
      );
    },
  });

  if (opts.write && opts.writeRef) {
    const outPath = path.join(outDir, `${mod.CALIBRATION_CORPUS_VERSION}-d100.json`);
    const stable = mod.stripCalibrationTiming(d100Report);
    await fs.writeFile(outPath, `${JSON.stringify(stable, null, 2)}\n`, 'utf8');
    console.log(`\nRéférence figée écrite (sans timing machine) : ${path.relative(process.cwd(), outPath)}`);
  } else if (opts.write && opts.outFile) {
    const outPath = path.resolve(process.cwd(), opts.outFile);
    const stable = mod.stripCalibrationTiming(d100Report);
    await fs.writeFile(outPath, `${JSON.stringify(stable, null, 2)}\n`, 'utf8');
    console.log(`\nArtefact écrit (sans timing machine) : ${path.relative(process.cwd(), outPath)}`);
  } else {
    console.log('\nRéférences figées conservées intactes (utiliser --write-ref pour re-baseliner ou --out=<fichier>).');
  }
  console.log(`\n${mod.formatCalibrationMarkdown(d100Report)}\n`);

  const refPath = resolveRefPath(outDir, opts.refFile, mod.CALIBRATION_CORPUS_VERSION);
  const refReport = await readJsonIfExists(refPath);
  if (!refReport) {
    throw new Error(`Référence figée introuvable : ${path.relative(process.cwd(), refPath)}`);
  }

  console.log(`Comparaison contre la référence : ${path.relative(process.cwd(), refPath)} (${refReport.corpusVersion})`);
  const cmp = mod.compareCalibrationReports(refReport, d100Report);
  console.log(`\n${mod.formatComparisonMarkdown(cmp)}\n`);
  if (!cmp.criteria.allPassed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
