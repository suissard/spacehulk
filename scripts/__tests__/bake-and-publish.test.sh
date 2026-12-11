#!/usr/bin/env bash
# ==============================================================================
# Suite de vérifications exécutable pour `scripts/bake-and-publish.sh`.
#
# Couvre :
#   1. `--help` fonctionnel et rejet d'arguments invalides
#   2. Refus si l'arbre Git est sale (dépôt temporaire)
#   3. Refus si la branche courante n'est pas `main` (dépôt temporaire)
#   4. Refus si `main` a divergé de `origin/main` (dépôt temporaire)
#   5. Refus bloquant si `balanceHash` diverge (JSON forgé + flux complet stubé)
#   6. Refus bloquant si `entries` est vide
#   7. Refus bloquant si le catalogue dépasse le budget (< 500 Ko)
#   8. Validation positive et affichage en tableau sur l'échantillon de référence
#   9. Publication locale `--no-push` sur branche dédiée `data/seed-catalog-*`
#  10. Interruption `SIGINT` (Ctrl-C) : code 130 et conservation du `*.partial.json`
#  11. Exécution réelle `--dry-run --count=2 --sims=2` sur le dépôt courant
#      (aucune branche créée, aucun commit, aucun push)
# ==============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/scripts/bake-and-publish.sh"
SAMPLE_CATALOG="$ROOT/docs/calibrage/seed-catalog-exemple.json"

WORK_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/bake-publish-tests-XXXXXX")"
cleanup_all() {
  rm -rf "$WORK_ROOT"
}
trap cleanup_all EXIT

TESTS_RUN=0
TESTS_PASSED=0
TESTS_FAILED=0

pass() {
  TESTS_RUN=$((TESTS_RUN + 1))
  TESTS_PASSED=$((TESTS_PASSED + 1))
  echo "  ✔ PASS: $1"
}

fail() {
  TESTS_RUN=$((TESTS_RUN + 1))
  TESTS_FAILED=$((TESTS_FAILED + 1))
  echo "  ✖ FAIL: $1" >&2
  if [[ -n "${2:-}" ]]; then
    echo "    Détail : $2" >&2
  fi
}

assert_contains() {
  local haystack="$1"
  local needle="$2"
  local label="$3"
  if printf '%s' "$haystack" | grep -qF -- "$needle"; then
    return 0
  fi
  echo "    Attendu '$needle' introuvable dans la sortie ($label)" >&2
  return 1
}

# Construit un gabarit de dépôt Git temporaire (avec remote bare `origin` et branche `main`)
# pour exécuter les tests de pré-vol et de publication en isolation totale.
TEMPLATE_REPO=""
TEMPLATE_ORIGIN=""
init_template_repo() {
  TEMPLATE_ORIGIN="$WORK_ROOT/template-origin.git"
  TEMPLATE_REPO="$WORK_ROOT/template-repo"

  git init --bare "$TEMPLATE_ORIGIN" >/dev/null 2>&1
  git -C "$TEMPLATE_ORIGIN" symbolic-ref HEAD refs/heads/main

  mkdir -p "$TEMPLATE_REPO/scripts" "$TEMPLATE_REPO/public"
  cp -a "$ROOT/src" "$TEMPLATE_REPO/src"
  cp "$SCRIPT" "$TEMPLATE_REPO/scripts/bake-and-publish.sh"
  chmod +x "$TEMPLATE_REPO/scripts/bake-and-publish.sh"

  # Stub rapide de `bake-seeds.mjs` par défaut (copie l'échantillon de référence)
  cat > "$TEMPLATE_REPO/scripts/bake-seeds.mjs" <<'EOF'
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let output = 'public/seed_catalog.json';
for (const a of args) {
  if (a.startsWith('--output=')) output = a.slice('--output='.length);
}
const samplePath = path.resolve(process.cwd(), 'sample-catalog.json');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.copyFileSync(samplePath, output);
console.log('[lot #1 | seeds 1..8] acceptées=42 rejetées=0 | débit lot=10.00 sims/s (moy=10.00 sims/s) | paliers T1:10 T2:4 T3:28 T4:0 T5:0');
EOF
  cp "$SAMPLE_CATALOG" "$TEMPLATE_REPO/sample-catalog.json"

  cat > "$TEMPLATE_REPO/.gitignore" <<'EOF'
node_modules
logs/
*.log
*.partial.json
*.partial.json.*.tmp
EOF

  git -C "$TEMPLATE_REPO" init -b main >/dev/null 2>&1
  git -C "$TEMPLATE_REPO" config user.name "Test Spacehulk"
  git -C "$TEMPLATE_REPO" config user.email "test@spacehulk.local"
  git -C "$TEMPLATE_REPO" add -A >/dev/null 2>&1
  git -C "$TEMPLATE_REPO" commit -m "chore: depot test initial" >/dev/null 2>&1
  git -C "$TEMPLATE_REPO" remote add origin "$TEMPLATE_ORIGIN"
  git -C "$TEMPLATE_REPO" push -u origin main >/dev/null 2>&1

  # Lien symbolique vers node_modules (ignoré par .gitignore)
  ln -s "$ROOT/node_modules" "$TEMPLATE_REPO/node_modules"
}

clone_fixture() {
  local name="$1"
  local bare="$WORK_ROOT/${name}-origin.git"
  local repo="$WORK_ROOT/${name}-repo"
  cp -a "$TEMPLATE_ORIGIN" "$bare"
  cp -a "$TEMPLATE_REPO" "$repo"
  git -C "$repo" remote set-url origin "$bare"
  printf '%s\n' "$repo"
}

echo "=== Suite de tests : scripts/bake-and-publish.sh ==="
init_template_repo

# ------------------------------------------------------------------------------
# 1. --help fonctionnel et options invalides
# ------------------------------------------------------------------------------
out_help="$("$SCRIPT" --help 2>&1)" && rc=0 || rc=$?
if (( rc == 0 )) \
  && assert_contains "$out_help" "--count" "--help" \
  && assert_contains "$out_help" "--sims" "--help" \
  && assert_contains "$out_help" "--threads" "--help" \
  && assert_contains "$out_help" "--fresh" "--help" \
  && assert_contains "$out_help" "--no-push" "--help" \
  && assert_contains "$out_help" "--dry-run" "--help" \
  && assert_contains "$out_help" "--output" "--help" \
  && assert_contains "$out_help" "Exemples concrets" "--help"; then
  pass "--help affiche toutes les options et un exemple concret"
else
  fail "--help" "rc=$rc"
fi

out_bad="$("$SCRIPT" --count=0 2>&1)" && rc=0 || rc=$?
if (( rc != 0 )) && assert_contains "$out_bad" "invalide" "option invalide"; then
  pass "Rejet explicite d'une option numérique invalide (--count=0)"
else
  fail "Rejet --count=0" "rc=$rc"
fi

# ------------------------------------------------------------------------------
# 2. Refus si l'arbre Git est sale (simulé dans un dépôt temporaire)
# ------------------------------------------------------------------------------
repo_dirty="$(clone_fixture "dirty")"
echo "modification non commitee" > "$repo_dirty/brouillon.txt"
out_dirty="$("$repo_dirty/scripts/bake-and-publish.sh" --no-push --count=2 --sims=2 2>&1)" && rc=0 || rc=$?
if (( rc != 0 )) && assert_contains "$out_dirty" "Arbre Git non propre" "arbre sale"; then
  pass "Refus si l'arbre Git est sale (fichier non suivi dans dépôt temporaire)"
else
  fail "Refus arbre sale" "rc=$rc | $out_dirty"
fi

# ------------------------------------------------------------------------------
# 3. Refus si la branche courante n'est pas `main`
# ------------------------------------------------------------------------------
repo_branch="$(clone_fixture "branch")"
git -C "$repo_branch" checkout -b feat/non-main >/dev/null 2>&1
out_branch="$("$repo_branch/scripts/bake-and-publish.sh" --no-push --count=2 --sims=2 2>&1)" && rc=0 || rc=$?
if (( rc != 0 )) && assert_contains "$out_branch" "vous devez être sur 'main'" "branche != main"; then
  pass "Refus si la branche courante n'est pas main"
else
  fail "Refus branche != main" "rc=$rc | $out_branch"
fi

# ------------------------------------------------------------------------------
# 4. Refus si `main` a divergé de `origin/main`
# ------------------------------------------------------------------------------
repo_div="$(clone_fixture "diverged")"
bare_div="$WORK_ROOT/diverged-origin.git"
peer_div="$WORK_ROOT/diverged-peer"
git clone -b main "$bare_div" "$peer_div" >/dev/null 2>&1
git -C "$peer_div" config user.name "Peer"
git -C "$peer_div" config user.email "peer@spacehulk.local"
echo "remote change" > "$peer_div/remote.txt"
git -C "$peer_div" add remote.txt >/dev/null 2>&1
git -C "$peer_div" commit -m "remote commit" >/dev/null 2>&1
git -C "$peer_div" push origin main >/dev/null 2>&1

echo "local change" > "$repo_div/local.txt"
git -C "$repo_div" add local.txt >/dev/null 2>&1
git -C "$repo_div" commit -m "local commit" >/dev/null 2>&1

out_div="$("$repo_div/scripts/bake-and-publish.sh" --no-push --count=2 --sims=2 2>&1)" && rc=0 || rc=$?
if (( rc != 0 )) && assert_contains "$out_div" "ff-only" "main divergé"; then
  pass "Refus si main a divergé d'origin/main (git pull --ff-only échoue)"
else
  fail "Refus divergence main" "rc=$rc | $out_div"
fi

# ------------------------------------------------------------------------------
# 5. Refus si `balanceHash` diverge (JSON forgé + flux complet stubé)
# ------------------------------------------------------------------------------
forged_json="$WORK_ROOT/forged-hash.json"
node -e '
  const fs = require("node:fs");
  const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  data.balanceHash = "0000000000000000";
  fs.writeFileSync(process.argv[2], JSON.stringify(data, null, 2));
' "$SAMPLE_CATALOG" "$forged_json"

out_forged="$("$SCRIPT" --validate-only "$forged_json" 2>&1)" && rc=0 || rc=$?
if (( rc != 0 )) && assert_contains "$out_forged" "balanceHash divergent" "balanceHash forgé"; then
  pass "Refus bloquant si balanceHash diverge (--validate-only sur JSON forgé)"
else
  fail "Refus balanceHash forgé (--validate-only)" "rc=$rc | $out_forged"
fi

# Vérifie également dans le flux complet d'un dépôt temporaire qu'aucun commit/branche n'est créé
repo_forged="$(clone_fixture "forged-flow")"
cp "$forged_json" "$repo_forged/sample-catalog.json"
git -C "$repo_forged" add sample-catalog.json >/dev/null 2>&1
git -C "$repo_forged" commit -m "test: catalogue forge" >/dev/null 2>&1
git -C "$repo_forged" push origin main >/dev/null 2>&1
head_before="$(git -C "$repo_forged" rev-parse HEAD)"

out_forged_flow="$("$repo_forged/scripts/bake-and-publish.sh" --no-push --count=2 --sims=2 2>&1)" && rc=0 || rc=$?
head_after="$(git -C "$repo_forged" rev-parse HEAD)"
branch_after="$(git -C "$repo_forged" branch --list 'data/seed-catalog-*')"
if (( rc != 0 )) && [[ "$head_before" == "$head_after" ]] && [[ -z "$branch_after" ]] && assert_contains "$out_forged_flow" "balanceHash divergent" "flux forgé"; then
  pass "Flux complet : refus bloquant sur balanceHash forgé sans créer de branche ni commit"
else
  fail "Flux forgé" "rc=$rc head_eq=$([[ "$head_before" == "$head_after" ]] && echo yes || echo no) branch='$branch_after'"
fi

# ------------------------------------------------------------------------------
# 6. Refus si `entries` est vide
# ------------------------------------------------------------------------------
empty_json="$WORK_ROOT/empty-entries.json"
node -e '
  const fs = require("node:fs");
  const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  data.entries = [];
  fs.writeFileSync(process.argv[2], JSON.stringify(data, null, 2));
' "$SAMPLE_CATALOG" "$empty_json"

out_empty="$("$SCRIPT" --validate-only "$empty_json" 2>&1)" && rc=0 || rc=$?
if (( rc != 0 )) && assert_contains "$out_empty" "entries vide" "entries vide"; then
  pass "Refus bloquant si le tableau entries est vide"
else
  fail "Refus entries vide" "rc=$rc | $out_empty"
fi

# ------------------------------------------------------------------------------
# 7. Refus si le catalogue dépasse le budget (< 500 Ko = 512 000 octets)
# ------------------------------------------------------------------------------
oversize_json="$WORK_ROOT/oversize-catalog.json"
node -e '
  const fs = require("node:fs");
  const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const baseEntries = data.entries;
  const inflated = [];
  let seedCounter = 1;
  // Conserve le tri par dangerScore croissant et des seeds entières uniques
  for (const e of baseEntries) {
    for (let k = 0; k < 75; k += 1) {
      inflated.push({ ...e, seed: seedCounter++ });
    }
  }
  data.entries = inflated;
  const serialized = JSON.stringify(data, null, 2) + "\n";
  if (Buffer.byteLength(serialized, "utf8") < 500 * 1024) {
    throw new Error("Fixture oversize trop petite");
  }
  fs.writeFileSync(process.argv[2], serialized);
' "$SAMPLE_CATALOG" "$oversize_json"

out_over="$("$SCRIPT" --validate-only "$oversize_json" 2>&1)" && rc=0 || rc=$?
if (( rc != 0 )) && assert_contains "$out_over" "hors budget" "budget > 500 Ko"; then
  pass "Refus bloquant si le catalogue dépasse le budget (< 500 Ko)"
else
  fail "Refus budget > 500 Ko" "rc=$rc | $out_over"
fi

# ------------------------------------------------------------------------------
# 8. Validation positive et tableau de répartition sur l'échantillon de référence
# ------------------------------------------------------------------------------
out_valid="$("$SCRIPT" --validate-only "$SAMPLE_CATALOG" 2>&1)" && rc=0 || rc=$?
if (( rc == 0 )) \
  && assert_contains "$out_valid" "Validation OK" "validation positive" \
  && assert_contains "$out_valid" "Type de mission" "tableau en-tête" \
  && assert_contains "$out_valid" "PURGE_ROOM" "tableau PURGE_ROOM" \
  && assert_contains "$out_valid" "T5" "tableau T5"; then
  pass "Validation positive et tableau par palier/type sur seed-catalog-exemple.json"
else
  fail "Validation positive" "rc=$rc | $out_valid"
fi

# ------------------------------------------------------------------------------
# 9. Publication locale --no-push sur branche dédiée `data/seed-catalog-*`
# ------------------------------------------------------------------------------
repo_pub="$(clone_fixture "publish-nopush")"
bare_pub="$WORK_ROOT/publish-nopush-origin.git"
main_sha_before="$(git -C "$repo_pub" rev-parse main)"

out_pub="$("$repo_pub/scripts/bake-and-publish.sh" --no-push --count=2 --sims=2 2>&1)" && rc=0 || rc=$?
pub_branch="$(git -C "$repo_pub" symbolic-ref --short HEAD)"
main_sha_after="$(git -C "$repo_pub" rev-parse main)"
committed_files="$(git -C "$repo_pub" diff-tree --no-commit-id --name-only -r HEAD)"
remote_branches="$(git -C "$bare_pub" branch --list 'data/*')"

if (( rc == 0 )) \
  && [[ "$pub_branch" == data/seed-catalog-* ]] \
  && [[ "$pub_branch" != "main" ]] \
  && [[ "$main_sha_before" == "$main_sha_after" ]] \
  && [[ "$committed_files" == "public/seed_catalog.json" ]] \
  && [[ -z "$remote_branches" ]] \
  && assert_contains "$out_pub" "https://github.com/suissard/spacehulk/compare/main...$pub_branch" "URL compare"; then
  pass "Flux complet --no-push : branche dédiée '$pub_branch', seul public/seed_catalog.json commité, main inchangée"
else
  fail "Flux --no-push" "rc=$rc branch='$pub_branch' files='$committed_files' remote='$remote_branches'"
fi

# ------------------------------------------------------------------------------
# 10. Interruption Ctrl-C (SIGINT) : code 130 et conservation du fichier partiel
# ------------------------------------------------------------------------------
repo_sig="$(clone_fixture "sigint")"
cat > "$repo_sig/scripts/bake-seeds.mjs" <<'EOF'
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let output = 'public/seed_catalog.json';
for (const a of args) {
  if (a.startsWith('--output=')) output = a.slice('--output='.length);
}
const partialPath = `${output}.partial.json`;
fs.mkdirSync(path.dirname(partialPath), { recursive: true });
fs.writeFileSync(partialPath, JSON.stringify({ entries: [], lastEvaluatedSeed: 8 }) + '\n');

const onSig = () => {
  console.warn('Sauvegarde partielle préservée.');
  process.exit(130);
};
process.on('SIGINT', onSig);
process.on('SIGTERM', onSig);
setInterval(() => {}, 1000);
EOF
git -C "$repo_sig" add scripts/bake-seeds.mjs >/dev/null 2>&1
git -C "$repo_sig" commit -m "test: stub sigint" >/dev/null 2>&1
git -C "$repo_sig" push origin main >/dev/null 2>&1

sig_log="$WORK_ROOT/sigint.log"
partial_target="$repo_sig/public/seed_catalog.json.partial.json"
# Utilise Node spawn (et non `&` bash) afin que SIGINT ne soit pas hérité comme SIG_IGN
sig_rc="$(node -e '
  const fs = require("node:fs");
  const { spawn } = require("node:child_process");
  const script = process.argv[1];
  const partialPath = process.argv[2];
  const logPath = process.argv[3];
  const out = fs.openSync(logPath, "w");
  const child = spawn(script, ["--no-push", "--count=2", "--sims=2"], {
    stdio: ["ignore", out, out],
  });
  let sent = false;
  const timer = setInterval(() => {
    if (!sent && fs.existsSync(partialPath)) {
      sent = true;
      child.kill("SIGINT");
    }
  }, 50);
  const timeout = setTimeout(() => {
    clearInterval(timer);
    child.kill("SIGKILL");
  }, 15000);
  child.on("exit", (code, signal) => {
    clearInterval(timer);
    clearTimeout(timeout);
    fs.closeSync(out);
    console.log(code !== null ? code : `sig:${signal}`);
  });
' "$repo_sig/scripts/bake-and-publish.sh" "$partial_target" "$sig_log")"
sig_out="$(cat "$sig_log")"

if (( sig_rc == 130 )) && [[ -f "$partial_target" ]] && assert_contains "$sig_out" "Fichier partiel conservé" "SIGINT"; then
  pass "Interruption SIGINT (Ctrl-C) : code 130 et fichier partiel conservé pour reprise"
else
  fail "Interruption SIGINT" "rc=$sig_rc partial_exists=$([[ -f "$partial_target" ]] && echo yes || echo no)"
fi

# ------------------------------------------------------------------------------
# 11. --dry-run --count=2 --sims=2 sur le VRAI dépôt, sans commit ni push
# ------------------------------------------------------------------------------
real_branch_before="$(git -C "$ROOT" symbolic-ref --short HEAD)"
real_head_before="$(git -C "$ROOT" rev-parse HEAD)"
real_data_branches_before="$(git -C "$ROOT" branch --list 'data/seed-catalog-*')"
real_status_before="$(git -C "$ROOT" status --porcelain)"
logs_before_count="$(find "$ROOT/logs" -maxdepth 1 -name 'bake-*.log' 2>/dev/null | wc -l)"

out_real_dry="$("$SCRIPT" --dry-run --count=2 --sims=2 2>&1)" && rc=0 || rc=$?

real_branch_after="$(git -C "$ROOT" symbolic-ref --short HEAD)"
real_head_after="$(git -C "$ROOT" rev-parse HEAD)"
real_data_branches_after="$(git -C "$ROOT" branch --list 'data/seed-catalog-*')"
real_status_after="$(git -C "$ROOT" status --porcelain)"
logs_after_count="$(find "$ROOT/logs" -maxdepth 1 -name 'bake-*.log' 2>/dev/null | wc -l)"

if (( rc == 0 )) \
  && [[ "$real_branch_before" == "$real_branch_after" ]] \
  && [[ "$real_head_before" == "$real_head_after" ]] \
  && [[ "$real_data_branches_before" == "$real_data_branches_after" ]] \
  && [[ "$real_status_before" == "$real_status_after" ]] \
  && (( logs_after_count > logs_before_count )) \
  && assert_contains "$out_real_dry" "durée=" "dry-run durée" \
  && assert_contains "$out_real_dry" "restant est.=" "dry-run ETA" \
  && assert_contains "$out_real_dry" "Validation OK" "dry-run validation" \
  && assert_contains "$out_real_dry" "git checkout -b \"data/seed-catalog-" "dry-run commande branche" \
  && assert_contains "$out_real_dry" "git push -u origin \"data/seed-catalog-" "dry-run commande push" \
  && assert_contains "$out_real_dry" "https://github.com/suissard/spacehulk/compare/main...data/seed-catalog-" "dry-run URL compare"; then
  pass "--dry-run --count=2 --sims=2 sur le vrai dépôt : aucune branche/commit/push, arbre intact, log écrit"
else
  fail "--dry-run sur le vrai dépôt" "rc=$rc branch_eq=$([[ "$real_branch_before" == "$real_branch_after" ]] && echo yes || echo no) head_eq=$([[ "$real_head_before" == "$real_head_after" ]] && echo yes || echo no) status_eq=$([[ "$real_status_before" == "$real_status_after" ]] && echo yes || echo no)"
fi

echo ""
echo "=== Résumé : $TESTS_PASSED / $TESTS_RUN vérifications réussies ==="
if (( TESTS_FAILED > 0 )); then
  exit 1
fi
