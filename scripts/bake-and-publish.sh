#!/usr/bin/env bash
# ==============================================================================
# Script de calcul, validation et publication du catalogue de seeds
# (`public/seed_catalog.json`) pour Terra Nullius.
#
# Destiné à être exécuté depuis un poste personnel rapide pour produire un
# catalogue complet (par défaut : --count=500 --sims=20), le valider contre le
# `balanceHash` courant du jeu, puis le publier sur une branche dédiée
# `data/seed-catalog-<AAAAMMJJ-HHMM>` (jamais sur `main`).
#
# Dépendances : git, node (>= 18), node_modules (esbuild déjà présent).
# ==============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Valeurs par défaut alignées sur `scripts/bake-seeds.mjs`
COUNT=500
SIMS=20
THREADS=""
OUTPUT="public/seed_catalog.json"
OUTPUT_EXPLICIT=0
FRESH=0
NO_PUSH=0
DRY_RUN=0
VALIDATE_ONLY=""

# Limite budgétaire du catalogue servi côté client (< 500 Ko = 512 000 octets)
MAX_CATALOG_BYTES=$((500 * 1024))
# Espace disque minimal requis (en Ko) : 20 Mo pour catalogue + partiels + bundle tmp
MIN_DISK_KB=20480
# Chemin attendu côté client (`src/utils/seedCatalogClient.ts`)
GAME_CATALOG_REL="public/seed_catalog.json"
GITHUB_REPO_URL="https://github.com/suissard/spacehulk"

# État d'exécution pour la gestion propre de Ctrl-C et du nettoyage
BAKE_PID=""
PROGRESS_PID=""
FIFO_PATH=""
DRY_RUN_DIR=""
DRY_RUN_TMP=""
INTERRUPTED=0
LOGGING_ACTIVE=0

info() { echo "▸ $*"; }
ok() { echo "✔ $*"; }
warn() { echo "⚠ $*" >&2; }
die() {
  echo "✖ $*" >&2
  exit 1
}

print_help() {
  cat <<'EOF'
Usage : ./scripts/bake-and-publish.sh [options]

Enchaîne le pré-vol Git/Node, le calcul du catalogue de seeds (`bake-seeds.mjs`),
sa validation bloquante (`balanceHash`, schéma, budget < 500 Ko, tableau), puis
le commit et le push sur une branche dédiée `data/seed-catalog-<AAAAMMJJ-HHMM>`.

Options :
  --count <N>        Nombre cible de seeds acceptées par type (défaut : 500)
  --sims <K>         Simulations headless par seed (défaut : 20)
  --threads <T>      Nombre de workers Node (défaut : min(4, CPUs))
  --output <file>    Fichier catalogue intermédiaire/cible (défaut : public/seed_catalog.json)
  --fresh            Ignore les fichiers partiels/existants et repart de zéro
  --no-push          Crée la branche et commite localement sans exécuter git push
  --dry-run          Exécute le calcul sur un échantillon (--count=2) et affiche
                     les commandes de publication sans créer de branche, commiter ni pousser
  --validate-only <file>
                     Valide uniquement un fichier JSON existant (schéma, balanceHash,
                     budget < 500 Ko et tableau de répartition) sans calcul ni Git
  -h, --help         Affiche cette aide

Exemples concrets :
  # 1. Production complète sur une machine personnelle à 8 cœurs :
  ./scripts/bake-and-publish.sh --count=500 --sims=20 --threads=8

  # 2. Essai complet en simulation locale (échantillon réduit, sans commit ni push) :
  ./scripts/bake-and-publish.sh --dry-run --count=2 --sims=2

  # 3. Validation locale avec commit sur branche dédiée mais sans push :
  ./scripts/bake-and-publish.sh --no-push --count=10 --sims=5
EOF
}

parse_pos_int() {
  local name="$1"
  local val="$2"
  [[ "$val" =~ ^[1-9][0-9]*$ ]] || die "Option $name invalide : '$val' (entier >= 1 attendu)."
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      -h | --help)
        print_help
        exit 0
        ;;
      --fresh)
        FRESH=1
        shift
        ;;
      --no-push)
        NO_PUSH=1
        shift
        ;;
      --dry-run)
        DRY_RUN=1
        shift
        ;;
      --count)
        [[ $# -ge 2 ]] || die "Option --count requiert une valeur."
        parse_pos_int "--count" "$2"
        COUNT="$2"
        shift 2
        ;;
      --count=*)
        local v="${1#*=}"
        parse_pos_int "--count" "$v"
        COUNT="$v"
        shift
        ;;
      --sims)
        [[ $# -ge 2 ]] || die "Option --sims requiert une valeur."
        parse_pos_int "--sims" "$2"
        SIMS="$2"
        shift 2
        ;;
      --sims=*)
        local v="${1#*=}"
        parse_pos_int "--sims" "$v"
        SIMS="$v"
        shift
        ;;
      --threads)
        [[ $# -ge 2 ]] || die "Option --threads requiert une valeur."
        parse_pos_int "--threads" "$2"
        THREADS="$2"
        shift 2
        ;;
      --threads=*)
        local v="${1#*=}"
        parse_pos_int "--threads" "$v"
        THREADS="$v"
        shift
        ;;
      --output)
        [[ $# -ge 2 ]] || die "Option --output requiert un chemin."
        [[ -n "$2" ]] || die "Option --output ne peut pas être vide."
        OUTPUT="$2"
        OUTPUT_EXPLICIT=1
        shift 2
        ;;
      --output=*)
        local v="${1#*=}"
        [[ -n "$v" ]] || die "Option --output ne peut pas être vide."
        OUTPUT="$v"
        OUTPUT_EXPLICIT=1
        shift
        ;;
      --validate-only)
        [[ $# -ge 2 ]] || die "Option --validate-only requiert un chemin."
        [[ -n "$2" ]] || die "Option --validate-only ne peut pas être vide."
        VALIDATE_ONLY="$2"
        shift 2
        ;;
      --validate-only=*)
        local v="${1#*=}"
        [[ -n "$v" ]] || die "Option --validate-only ne peut pas être vide."
        VALIDATE_ONLY="$v"
        shift
        ;;
      *)
        die "Option inconnue : $1 (utilisez --help pour voir les options disponibles)."
        ;;
    esac
  done
}

# Résout un chemin (absolu conservé tel quel, relatif résolu depuis $ROOT).
resolve_path() {
  local p="$1"
  if [[ "$p" = /* ]]; then
    printf '%s\n' "$p"
  else
    printf '%s\n' "$ROOT/$p"
  fi
}

# Initialise la journalisation double (écran + logs/bake-<date>.log).
setup_logging() {
  mkdir -p "$ROOT/logs"
  local ts
  ts="$(date +%Y%m%d-%H%M%S)"
  LOG_FILE="$ROOT/logs/bake-${ts}.log"
  : > "$LOG_FILE"
  exec 3>&1 4>&2
  exec > >(tee -i -a "$LOG_FILE") 2>&1
  LOGGING_ACTIVE=1
  info "Journal de session : logs/bake-${ts}.log"
}

cleanup() {
  # Supprime uniquement le FIFO et le fichier temporaire dry-run ;
  # ne supprime JAMAIS les fichiers `*.partial.json` de reprise !
  if [[ -n "$FIFO_PATH" && -p "$FIFO_PATH" ]]; then
    rm -f "$FIFO_PATH" || true
  fi
  if [[ -n "$DRY_RUN_DIR" && -d "$DRY_RUN_DIR" ]]; then
    rm -rf "$DRY_RUN_DIR" || true
  fi
  if (( LOGGING_ACTIVE == 1 )); then
    exec 1>&3 2>&4 3>&- 4>&- || true
    wait 2>/dev/null || true
    LOGGING_ACTIVE=0
  fi
}

on_interrupt() {
  if (( INTERRUPTED == 1 )); then
    exit 130
  fi
  INTERRUPTED=1
  echo "" >&2
  warn "Interruption demandée (Ctrl-C / signal) : arrêt propre du calcul…"
  if [[ -n "$BAKE_PID" ]] && kill -0 "$BAKE_PID" 2>/dev/null; then
    # Forward SIGTERM car les jobs lancés en `&` ignorent SIGINT par défaut en shell non interactif.
    kill -TERM "$BAKE_PID" 2>/dev/null || true
    wait "$BAKE_PID" 2>/dev/null || true
  fi
  if [[ -n "$PROGRESS_PID" ]] && kill -0 "$PROGRESS_PID" 2>/dev/null; then
    wait "$PROGRESS_PID" 2>/dev/null || true
  fi
  if [[ -n "${PARTIAL_PATH:-}" && -f "$PARTIAL_PATH" ]]; then
    ok "Fichier partiel conservé : $PARTIAL_PATH"
    info "Pour reprendre exactement où le calcul s'est arrêté, relancez la même commande sans --fresh."
  elif (( DRY_RUN == 0 )); then
    info "Si un fichier *.partial.json existe, il est conservé pour permettre la reprise sans --fresh."
  fi
  exit 130
}

# ==============================================================================
# ÉTAPE 1 : PRÉ-VOL RIGOUREUX
# ==============================================================================
preflight_checks() {
  info "Étape 1/4 — Contrôles de pré-vol…"

  command -v git >/dev/null 2>&1 || die "Outil manquant : git."
  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Ce répertoire n'est pas un dépôt Git : $ROOT"

  # Vérifie que l'arbre de travail est strictement propre
  local dirty
  dirty="$(git status --porcelain)"
  if [[ -n "$dirty" ]]; then
    echo "$dirty" >&2
    die "Arbre Git non propre : commitez ou remisez vos modifications avant de baker le catalogue."
  fi
  ok "Dépôt Git détecté et arbre propre."

  # Vérifie la branche courante et la synchronisation avec origin/main
  local current_branch
  current_branch="$(git symbolic-ref --short HEAD 2>/dev/null || true)"
  [[ -n "$current_branch" ]] || die "HEAD détaché détecté : basculez sur 'main' avant de lancer le script."

  if (( DRY_RUN == 1 )); then
    if [[ "$current_branch" != "main" ]]; then
      warn "[dry-run] Branche courante '$current_branch' ≠ 'main' (toléré en --dry-run ; refusé en exécution réelle)."
    else
      ok "Branche courante : main."
    fi
    info "[dry-run] Commande ignorée : git pull --ff-only origin main"
  else
    [[ "$current_branch" == "main" ]] || die "Branche courante invalide ('$current_branch') : vous devez être sur 'main'."
    git remote get-url origin >/dev/null 2>&1 || die "Dépôt distant 'origin' introuvable."
    info "Mise à jour de 'main' (git pull --ff-only origin main)…"
    if ! git pull --ff-only origin main; then
      die "Impossible de mettre à jour 'main' en avance rapide (--ff-only). Résolvez la divergence manuellement avant de relancer."
    fi
    ok "Branche 'main' à jour."
  fi

  # Vérifie Node.js et les dépendances installées
  command -v node >/dev/null 2>&1 || die "Outil manquant : node."
  local node_major
  node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
  (( node_major >= 18 )) || die "Node.js >= 18 requis (version détectée : $(node -v))."
  [[ -d "$ROOT/node_modules" && -d "$ROOT/node_modules/esbuild" ]] || \
    die "Dépendances absentes (node_modules ou esbuild introuvable). Exécutez 'npm ci' puis relancez."
  ok "Node.js $(node -v) et node_modules présents."

  # Vérifie la présence des scripts et de la cible attendue côté jeu
  [[ -f "$ROOT/scripts/bake-seeds.mjs" ]] || die "Script introuvable : scripts/bake-seeds.mjs"
  [[ -f "$ROOT/src/utils/seedCatalogClient.ts" ]] || die "Fichier jeu introuvable : src/utils/seedCatalogClient.ts"
  if ! grep -q "seed_catalog\.json" "$ROOT/src/utils/seedCatalogClient.ts"; then
    die "Incohérence : src/utils/seedCatalogClient.ts ne référence plus seed_catalog.json."
  fi

  # Vérifie l'espace disque disponible pour le catalogue et les partiels
  local out_dir avail_kb tmp_kb
  out_dir="$(dirname "$1")"
  mkdir -p "$out_dir"
  avail_kb="$(df -Pk "$out_dir" | awk 'NR==2 {print $4}')"
  tmp_kb="$(df -Pk "${TMPDIR:-/tmp}" | awk 'NR==2 {print $4}')"
  [[ -n "$avail_kb" && "$avail_kb" =~ ^[0-9]+$ ]] || die "Impossible de mesurer l'espace disque sur $out_dir."
  (( avail_kb >= MIN_DISK_KB )) || die "Espace disque insuffisant sur $out_dir (${avail_kb} Ko disponibles < ${MIN_DISK_KB} Ko requis)."
  (( tmp_kb >= MIN_DISK_KB )) || die "Espace disque insuffisant sur ${TMPDIR:-/tmp} (${tmp_kb} Ko disponibles < ${MIN_DISK_KB} Ko requis)."
  ok "Espace disque suffisant ($((avail_kb / 1024)) Mo libres sur la destination)."
}

# ==============================================================================
# ÉTAPE 2 : CALCUL AVEC DURÉE, DÉBIT ET ESTIMATION DU TEMPS RESTANT
# ==============================================================================
run_baking_with_monitor() {
  local bake_output="$1"
  local bake_count="$2"
  PARTIAL_PATH="${bake_output}.partial.json"

  local cmd=(
    node "$ROOT/scripts/bake-seeds.mjs"
    --count="$bake_count"
    --sims="$SIMS"
    --output="$bake_output"
  )
  if [[ -n "$THREADS" ]]; then
    cmd+=(--threads="$THREADS")
  fi
  if (( FRESH == 1 )); then
    cmd+=(--fresh)
  fi

  info "Étape 2/4 — Calcul du catalogue : ${cmd[*]}"
  if [[ -f "$PARTIAL_PATH" && "$FRESH" -eq 0 ]]; then
    info "Fichier partiel détecté : reprise automatique depuis $PARTIAL_PATH"
  fi

  FIFO_PATH="$(mktemp -u "${TMPDIR:-/tmp}/terra-nullius-bake-pipe-XXXXXX")"
  mkfifo "$FIFO_PATH"

  local start_ms
  start_ms="$(node -p 'Date.now()')"

  local monitor_js
  monitor_js='
import fs from "node:fs";
import readline from "node:readline";

process.on("SIGINT", () => {});
process.on("SIGTERM", () => {});

const targetCount = Number(process.argv[1]);
const simsPerSeed = Number(process.argv[2]);
const partialPath = process.argv[3];
const startMs = Number(process.argv[4]);
const MISSION_TYPES = [
  "PURGE_ROOM",
  "KILL_COUNT",
  "BOX_RETRIEVAL",
  "DEFEND",
  "ASSASSINATION",
  "SECURE",
];

function fmtDuration(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "?";
  const s = Math.round(sec);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  if (m < 60) return `${m}m${String(remS).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h${String(remM).padStart(2, "0")}m`;
}

function estimateRemainingSec(accepted, rejected, avgRate) {
  if (!(avgRate > 0)) return null;
  const evaluated = accepted + rejected;
  let remSeeds = null;
  try {
    const raw = fs.readFileSync(partialPath, "utf8");
    const partial = JSON.parse(raw);
    if (partial && Array.isArray(partial.entries) && evaluated > 0) {
      const counts = Object.fromEntries(MISSION_TYPES.map((t) => [t, 0]));
      for (const e of partial.entries) {
        if (e && typeof e.missionType === "string" && e.missionType in counts) {
          counts[e.missionType] += 1;
        }
      }
      let maxRem = 0;
      for (const t of MISSION_TYPES) {
        const c = counts[t];
        if (c >= targetCount) continue;
        const est = c > 0 ? (evaluated * (targetCount - c)) / c : evaluated * targetCount;
        if (est > maxRem) maxRem = est;
      }
      remSeeds = Math.max(0, Math.round(maxRem));
    }
  } catch {
    // Repli si le partiel nest pas encore lisible
  }
  if (remSeeds === null) {
    const accRate = evaluated > 0 ? Math.max(0.25, accepted / evaluated) : 0.5;
    remSeeds = Math.max(0, Math.round((MISSION_TYPES.length * targetCount - accepted) / accRate));
  }
  return (remSeeds * simsPerSeed) / avgRate;
}

const lotRe = /^\[lot #(\d+)\s*\|\s*seeds\s+(\d+)\.\.(\d+)\]\s*acceptées=(\d+)\s+rejetées=(\d+)\s*\|\s*débit lot=([\d.]+)\s*sims\/s\s*\(moy=([\d.]+)\s*sims\/s\)/;
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let lastAvgRate = null;

rl.on("line", (line) => {
  const m = lotRe.exec(line);
  if (!m) {
    console.log(line);
    return;
  }
  const accepted = Number(m[4]);
  const rejected = Number(m[5]);
  const avgRate = Number(m[7]);
  lastAvgRate = avgRate;
  const elapsedSec = (Date.now() - startMs) / 1000;
  const etaSec = estimateRemainingSec(accepted, rejected, avgRate);
  const etaLabel = etaSec === null ? "calcul…" : `~${fmtDuration(etaSec)}`;
  console.log(`${line} | durée=${fmtDuration(elapsedSec)} | restant est.=${etaLabel}`);
});

rl.on("close", () => {
  const totalSec = (Date.now() - startMs) / 1000;
  if (lastAvgRate !== null) {
    console.log(`▸ Bilan calcul : durée=${fmtDuration(totalSec)} (${totalSec.toFixed(2)}s) | débit moyen=${lastAvgRate.toFixed(2)} sims/s`);
  }
});
'

  node --input-type=module -e "$monitor_js" -- "$bake_count" "$SIMS" "$PARTIAL_PATH" "$start_ms" < "$FIFO_PATH" &
  PROGRESS_PID=$!

  "${cmd[@]}" > "$FIFO_PATH" 2>&1 &
  BAKE_PID=$!

  local bake_rc=0
  set +e
  wait "$BAKE_PID"
  bake_rc=$?
  set -e
  BAKE_PID=""

  wait "$PROGRESS_PID" 2>/dev/null || true
  PROGRESS_PID=""
  rm -f "$FIFO_PATH" || true
  FIFO_PATH=""

  if (( bake_rc != 0 )); then
    die "Échec du baking (code $bake_rc). Le fichier partiel éventuel ($PARTIAL_PATH) a été conservé."
  fi
  ok "Calcul terminé."
}

# ==============================================================================
# ÉTAPE 3 : VALIDATION BLOQUANTE DU RÉSULTAT
# ==============================================================================
validate_catalog() {
  local catalog_file="$1"
  info "Étape 3/4 — Validation du catalogue : $catalog_file"

  [[ -f "$catalog_file" ]] || die "Catalogue introuvable : $catalog_file"
  [[ -r "$catalog_file" ]] || die "Catalogue illisible : $catalog_file"

  local validator_js
  validator_js='
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.argv[1];
const catalogPath = process.argv[2];
const maxBytes = Number(process.argv[3]);

const esbuildUrl = pathToFileURL(path.join(rootDir, "node_modules/esbuild/lib/main.js")).href;
const { default: esbuild } = await import(esbuildUrl);

const rawSvgPlugin = {
  name: "raw-svg-stub",
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: args.path.replace(/\?raw$/, ""),
      namespace: "raw-stub",
    }));
    build.onLoad({ filter: /.*/, namespace: "raw-stub" }, () => ({
      contents: "export default \"\";",
      loader: "js",
    }));
  },
};

const rawText = await fs.readFile(catalogPath, "utf8");
const byteSize = Buffer.byteLength(rawText, "utf8");

let parsed;
try {
  parsed = JSON.parse(rawText);
} catch (err) {
  console.error(`✖ JSON invalide dans ${catalogPath} : ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

const tmpBundle = path.join(os.tmpdir(), `terra-nullius-validate-${process.pid}-${Date.now()}.mjs`);
try {
  const entrySource = `
    export { computeBalanceHash } from "./src/game/balanceHash";
    export { GENERATOR_VERSION } from "./src/game/generator";
    export { ALL_PROCEDURAL_WIN_TYPES } from "./src/game/generator/naming";
    export {
      DIFFICULTY_TIER_BOUNDS,
      countEntriesByTier,
      validateSeedCatalog,
    } from "./src/game/seedCatalog";
  `;
  await esbuild.build({
    stdin: {
      contents: entrySource,
      resolveDir: rootDir,
      loader: "ts",
      sourcefile: "validate-catalog-virtual.ts",
    },
    bundle: true,
    write: true,
    outfile: tmpBundle,
    format: "esm",
    platform: "node",
    target: "node20",
    plugins: [rawSvgPlugin],
    logLevel: "warning",
  });

  const mod = await import(pathToFileURL(tmpBundle).href);
  const expectedBalanceHash = mod.computeBalanceHash();
  const expectedGeneratorVersion = mod.GENERATOR_VERSION;

  const check = mod.validateSeedCatalog(parsed, {
    expectedBalanceHash,
    expectedGeneratorVersion,
  });

  if (!check.valid) {
    if (check.reason === "STALE_BALANCE_HASH") {
      console.error(
        `✖ REFUS BLOQUANT — balanceHash divergent : catalogue="${parsed.balanceHash}" ≠ code courant="${expectedBalanceHash}". Relancez avec --fresh.`,
      );
    } else if (check.reason === "STALE_GENERATOR_VERSION") {
      console.error(
        `✖ REFUS BLOQUANT — generatorVersion divergent : catalogue="${parsed.generatorVersion}" ≠ code courant="${expectedGeneratorVersion}". Relancez avec --fresh.`,
      );
    } else {
      console.error(`✖ REFUS BLOQUANT — Schéma invalide : ${check.message}`);
    }
    process.exit(1);
  }

  if (parsed.entries.length === 0) {
    console.error("✖ REFUS BLOQUANT — Le catalogue ne contient aucune entrée (entries vide).");
    process.exit(1);
  }

  if (byteSize >= maxBytes) {
    console.error(
      `✖ REFUS BLOQUANT — Catalogue hors budget : ${byteSize} octets (${(byteSize / 1024).toFixed(2)} Ko) >= ${(maxBytes / 1024).toFixed(0)} Ko (${maxBytes} octets).`,
    );
    process.exit(1);
  }

  // Construction du tableau croisé (type de mission × palier)
  const types = [...mod.ALL_PROCEDURAL_WIN_TYPES];
  const tiers = [1, 2, 3, 4, 5];
  const matrix = new Map();
  for (const t of types) {
    matrix.set(t, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, total: 0 });
  }
  const tierTotals = mod.countEntriesByTier(parsed.entries);

  for (const e of parsed.entries) {
    if (!matrix.has(e.missionType)) {
      matrix.set(e.missionType, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, total: 0 });
      types.push(e.missionType);
    }
    const row = matrix.get(e.missionType);
    row[e.difficultyTier] += 1;
    row.total += 1;
  }

  const colW = Math.max(15, ...types.map((t) => t.length), "Total".length);
  const padL = (s, w) => String(s).padStart(w, " ");
  const padR = (s, w) => String(s).padEnd(w, " ");
  const hLine = (l, m, r) =>
    `${l}${"─".repeat(colW + 2)}${tiers.map(() => `${m}${"─".repeat(6)}`).join("")}${m}${"─".repeat(7)}${r}`;

  console.log(
    `✔ Validation OK : ${parsed.entries.length} entrées | balanceHash=${parsed.balanceHash} | gen=${parsed.generatorVersion} | taille=${byteSize} octets (${(byteSize / 1024).toFixed(2)} Ko / 500 Ko)`,
  );
  console.log(hLine("┌", "┬", "┐"));
  console.log(
    `│ ${padR("Type de mission", colW)} │ ${tiers.map((t) => padL(`T${t}`, 4)).join(" │ ")} │ ${padL("Total", 5)} │`,
  );
  console.log(hLine("├", "┼", "┤"));
  for (const t of types) {
    const row = matrix.get(t);
    console.log(
      `│ ${padR(t, colW)} │ ${tiers.map((ti) => padL(row[ti], 4)).join(" │ ")} │ ${padL(row.total, 5)} │`,
    );
  }
  console.log(hLine("├", "┼", "┤"));
  console.log(
    `│ ${padR("Total", colW)} │ ${tiers.map((ti) => padL(tierTotals[ti] ?? 0, 4)).join(" │ ")} │ ${padL(parsed.entries.length, 5)} │`,
  );
  console.log(hLine("└", "┴", "┘"));
  console.log(
    `▸ Légende paliers : ${mod.DIFFICULTY_TIER_BOUNDS.map((b) => `T${b.tier}=${b.label}`).join(" | ")}`,
  );
  // Ligne machine-lisible sur stdout pour la suite de la publication
  console.log(`CATALOG_META entries=${parsed.entries.length} balanceHash=${parsed.balanceHash} bytes=${byteSize}`);
} finally {
  await fs.rm(tmpBundle, { force: true }).catch(() => {});
}
'

  local val_out=""
  val_out="$(node --input-type=module -e "$validator_js" -- "$ROOT" "$catalog_file" "$MAX_CATALOG_BYTES")" || \
    die "La validation du catalogue a échoué : aucun commit ne sera effectué."

  # Affiche la sortie de validation sauf la ligne technique CATALOG_META
  printf '%s\n' "$val_out" | grep -v '^CATALOG_META '
  local meta_line
  meta_line="$(printf '%s\n' "$val_out" | grep '^CATALOG_META ' | tail -n 1)"
  VALIDATED_ENTRIES="${meta_line#*entries=}"
  VALIDATED_ENTRIES="${VALIDATED_ENTRIES%% *}"
  VALIDATED_HASH="${meta_line#*balanceHash=}"
  VALIDATED_HASH="${VALIDATED_HASH%% *}"
}

# ==============================================================================
# ÉTAPE 4 : PUBLICATION SUR BRANCHE DÉDIÉE (JAMAIS `main`)
# ==============================================================================
publish_catalog() {
  local source_catalog="$1"
  local target_catalog="$ROOT/$GAME_CATALOG_REL"

  local branch_base branch_name
  branch_base="data/seed-catalog-$(date +%Y%m%d-%H%M)"
  branch_name="$branch_base"
  if git show-ref --verify --quiet "refs/heads/$branch_name"; then
    branch_name="${branch_base}-$(date +%S)"
  fi
  local suffix=2
  while git show-ref --verify --quiet "refs/heads/$branch_name"; do
    branch_name="${branch_base}-${suffix}"
    suffix=$((suffix + 1))
  done

  # Garde-fou absolu : interdiction formelle de commiter/pousser sur `main`
  [[ "$branch_name" != "main" && "$branch_name" != "master" ]] || \
    die "SÉCURITÉ : nom de branche interdit ($branch_name)."
  [[ "$branch_name" == data/seed-catalog-* ]] || \
    die "SÉCURITÉ : la branche de publication doit commencer par data/seed-catalog- ($branch_name)."

  local commit_msg="data(catalogue): publier le catalogue de seeds (${VALIDATED_ENTRIES} entrées, balanceHash=${VALIDATED_HASH})"
  local compare_url="${GITHUB_REPO_URL}/compare/main...${branch_name}"

  info "Étape 4/4 — Publication sur la branche dédiée '$branch_name'…"

  if (( DRY_RUN == 1 )); then
    info "[dry-run] Aucune branche créée, aucun commit ni push effectué. Commandes qui auraient été lancées :"
    if [[ "$source_catalog" != "$target_catalog" ]]; then
      echo "  cp \"$source_catalog\" \"$GAME_CATALOG_REL\""
    fi
    echo "  git checkout -b \"$branch_name\""
    echo "  git add -- \"$GAME_CATALOG_REL\""
    echo "  git commit -m \"$commit_msg\""
    if (( NO_PUSH == 0 )); then
      echo "  git push -u origin \"$branch_name\""
    else
      echo "  # (--no-push actif : git push ignoré)"
    fi
    echo "  URL de comparaison GitHub : $compare_url"
    echo "  Rappel : la fusion dans 'main' reste MANUELLE."
    return 0
  fi

  # Vérifie qu'aucun fichier partiel n'est versionné dans Git
  local tracked_partials
  tracked_partials="$(git ls-files '*.partial.json')"
  [[ -z "$tracked_partials" ]] || \
    die "SÉCURITÉ : fichier(s) partiel(s) versionné(s) détecté(s) : $tracked_partials. Retirez-les de Git avant publication."

  # Copie le catalogue vers `public/seed_catalog.json` si généré ailleurs
  if [[ "$source_catalog" != "$target_catalog" ]]; then
    mkdir -p "$(dirname "$target_catalog")"
    cp "$source_catalog" "$target_catalog"
    ok "Catalogue copié vers $GAME_CATALOG_REL."
  fi

  git checkout -b "$branch_name"

  local active_branch
  active_branch="$(git symbolic-ref --short HEAD 2>/dev/null || true)"
  [[ "$active_branch" == "$branch_name" && "$active_branch" != "main" ]] || \
    die "SÉCURITÉ : branche active inattendue ('$active_branch')."

  git add -- "$GAME_CATALOG_REL"

  # Vérifie que SEUL `public/seed_catalog.json` est indexé pour le commit
  local staged_files
  staged_files="$(git diff --cached --name-only)"
  if [[ -z "$staged_files" ]]; then
    ok "Le catalogue est strictement identique à celui de 'main' : aucun commit nécessaire."
    return 0
  fi
  if [[ "$staged_files" != "$GAME_CATALOG_REL" ]]; then
    git reset --quiet HEAD
    die "SÉCURITÉ : fichiers inattendus dans l'index Git : $staged_files (seul $GAME_CATALOG_REL est autorisé)."
  fi

  git commit -m "$commit_msg"
  ok "Commit créé sur '$branch_name'."

  if (( NO_PUSH == 1 )); then
    warn "Option --no-push active : la branche '$branch_name' n'a pas été poussée."
    info "Pour pousser manuellement : git push -u origin $branch_name"
    info "URL de comparaison GitHub : $compare_url"
    info "Rappel : la fusion vers 'main' est MANUELLE."
    return 0
  fi

  git push -u origin "$branch_name"
  ok "Branche poussée sur origin/$branch_name."
  echo ""
  echo "════════════════════════════════════════════════════════════════════════"
  echo "  Catalogue publié sur la branche : $branch_name"
  echo "  Comparer / créer la PR : $compare_url"
  echo "  IMPORTANT : la fusion vers 'main' est MANUELLE (aucun merge auto)."
  echo "════════════════════════════════════════════════════════════════════════"
}

main() {
  parse_args "$@"

  if [[ -n "$VALIDATE_ONLY" ]]; then
    local val_abs
    val_abs="$(resolve_path "$VALIDATE_ONLY")"
    validate_catalog "$val_abs"
    exit 0
  fi

  trap cleanup EXIT
  trap on_interrupt INT TERM

  setup_logging

  local effective_count="$COUNT"
  local output_abs
  if (( DRY_RUN == 1 )); then
    if (( effective_count > 2 )); then
      info "[dry-run] Échantillon réduit à --count=2 (demandé : --count=$effective_count)."
      effective_count=2
    fi
    if (( OUTPUT_EXPLICIT == 0 )); then
      DRY_RUN_DIR="$(mktemp -d "${TMPDIR:-/tmp}/terra-nullius-dryrun-XXXXXX")"
      DRY_RUN_TMP="$DRY_RUN_DIR/seed_catalog.json"
      output_abs="$DRY_RUN_TMP"
      info "[dry-run] Sortie temporaire isolée : $output_abs (dépôt laissé intact)."
    else
      output_abs="$(resolve_path "$OUTPUT")"
    fi
  else
    output_abs="$(resolve_path "$OUTPUT")"
  fi

  preflight_checks "$output_abs"
  run_baking_with_monitor "$output_abs" "$effective_count"
  validate_catalog "$output_abs"
  publish_catalog "$output_abs"
}

main "$@"
