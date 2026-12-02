#!/usr/bin/env bash
# Restaure une archive de sauvegarde PocketBase (.zip) vers un répertoire de test
# (/tmp/restore-essai par défaut). Refuse d'écraser la base live sans --force
# ET confirmation interactive explicite.
#
# Usage :
#   ./server/restore.sh <archive.zip> [--target <dir>] [--force]
#
# Exemples :
#   ./server/restore.sh ~/backups/terra-nullius/terranullius_20261201_030000.zip
#   ./server/restore.sh archive.zip --target /tmp/mon-essai --force
set -euo pipefail

SERVER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Bases live protégées : dev (pb_data), prod (pb_data_prod) et PB_DATA_DIR éventuel.
LIVE_DIRS=(
  "$(readlink -m "$SERVER_DIR/pb_data")"
  "$(readlink -m "$SERVER_DIR/pb_data_prod")"
)
if [[ -n "${PB_DATA_DIR:-}" ]]; then
  LIVE_DIRS+=("$(readlink -m "$PB_DATA_DIR")")
fi
LIVE_DIR=""
TARGET_DIR="/tmp/restore-essai"
FORCE=0
ARCHIVE=""

usage() {
  cat >&2 <<'EOF'
Usage : ./server/restore.sh <archive.zip> [--target <dir>] [--force]

  <archive.zip>    Chemin de l'archive de sauvegarde PocketBase à restaurer
  --target <dir>   Répertoire de destination (défaut : /tmp/restore-essai)
  --force          Autorise l'écrasement d'un répertoire non vide (obligatoire
                   + confirmation interactive pour une base live : server/pb_data
                   ou server/pb_data_prod)
EOF
}

fail() {
  echo "ERREUR [restore.sh] : $*" >&2
  exit 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target)
      [[ $# -ge 2 ]] || fail "Option --target requiert un argument."
      TARGET_DIR="$2"
      shift 2
      ;;
    --target=*)
      TARGET_DIR="${1#*=}"
      shift
      ;;
    --force)
      FORCE=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      usage
      fail "Option inconnue : $1"
      ;;
    *)
      if [[ -z "$ARCHIVE" ]]; then
        ARCHIVE="$1"
      else
        usage
        fail "Argument inattendu : $1"
      fi
      shift
      ;;
  esac
done

if [[ -z "$ARCHIVE" ]]; then
  usage
  fail "Chemin de l'archive manquant."
fi

if [[ ! -f "$ARCHIVE" || ! -r "$ARCHIVE" ]]; then
  fail "Archive introuvable ou illisible : $ARCHIVE"
fi

RESOLVED_TARGET="$(readlink -m "$TARGET_DIR")"
if [[ -z "$RESOLVED_TARGET" || "$RESOLVED_TARGET" == "/" ]]; then
  fail "Répertoire cible interdit : '$TARGET_DIR'."
fi

# Vérifie que l'archive est un zip sain contenant data.db (et sans traversée de chemin).
if command -v python3 >/dev/null 2>&1; then
  python3 -c "import os, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    bad = z.testzip()
    if bad is not None:
        raise SystemExit(f'fichier corrompu dans l archive : {bad}')
    names = z.namelist()
    for n in names:
        if n.startswith('/') or '..' in n.split('/'):
            raise SystemExit(f'chemin dangereux dans l archive : {n}')
    if 'data.db' not in names:
        raise SystemExit('data.db introuvable à la racine de l archive')" "$ARCHIVE" \
    || fail "Archive invalide : $ARCHIVE"
elif command -v unzip >/dev/null 2>&1; then
  unzip -tq "$ARCHIVE" >/dev/null || fail "Archive zip corrompue : $ARCHIVE"
  unzip -Z1 "$ARCHIVE" | grep -qx 'data.db' || fail "data.db absent de l'archive : $ARCHIVE"
else
  fail "Ni 'python3' ni 'unzip' disponible pour vérifier/extraire l'archive."
fi

# Protection stricte des bases live (server/pb_data, server/pb_data_prod).
IS_LIVE=0
for candidate in "${LIVE_DIRS[@]}"; do
  if [[ "$RESOLVED_TARGET" == "$candidate" || "$RESOLVED_TARGET" == "$candidate"/* ]]; then
    IS_LIVE=1
    LIVE_DIR="$candidate"
  fi
done

if (( IS_LIVE == 1 )); then
  if (( FORCE != 1 )); then
    fail "Refus d'écraser la base live ($LIVE_DIR) sans le flag explicite --force. Pour un essai, omettez --target (défaut : /tmp/restore-essai)."
  fi
  if [[ ! -t 0 ]]; then
    fail "Restauration vers la base live ($LIVE_DIR) refusée sans terminal interactif pour confirmation."
  fi
  echo "ATTENTION : vous êtes sur le point d'ÉCRASER la base live : $RESOLVED_TARGET" >&2
  echo "Assurez-vous que le service PocketBase est ARRÊTÉ avant de continuer." >&2
  printf "Tapez exactement RESTAURER pour confirmer : " >&2
  read -r confirm
  if [[ "$confirm" != "RESTAURER" ]]; then
    fail "Confirmation annulée."
  fi
fi

# Refuse d'écraser silencieusement un répertoire non vide sans --force.
if [[ -d "$RESOLVED_TARGET" ]] && [[ -n "$(ls -A "$RESOLVED_TARGET" 2>/dev/null)" ]]; then
  if (( FORCE != 1 )); then
    fail "Le répertoire cible '$RESOLVED_TARGET' n'est pas vide. Utilisez --force pour remplacer son contenu."
  fi
  rm -f "$RESOLVED_TARGET/data.db" "$RESOLVED_TARGET/data.db-wal" "$RESOLVED_TARGET/data.db-shm" \
        "$RESOLVED_TARGET/auxiliary.db" "$RESOLVED_TARGET/auxiliary.db-wal" "$RESOLVED_TARGET/auxiliary.db-shm"
fi

mkdir -p "$RESOLVED_TARGET"

if command -v unzip >/dev/null 2>&1; then
  unzip -oq "$ARCHIVE" -d "$RESOLVED_TARGET"
else
  python3 -c "import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    z.extractall(sys.argv[2])" "$ARCHIVE" "$RESOLVED_TARGET"
fi

if [[ ! -f "$RESOLVED_TARGET/data.db" ]]; then
  fail "data.db introuvable après extraction dans '$RESOLVED_TARGET'."
fi

# Contrôle d'intégrité SQLite et résumé lisible.
if command -v python3 >/dev/null 2>&1; then
  python3 - "$RESOLVED_TARGET/data.db" <<'PYEOF'
import sqlite3, sys
db = sys.argv[1]
conn = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
integrity = conn.execute("PRAGMA integrity_check").fetchone()[0]
if integrity != "ok":
    print(f"ERREUR [restore.sh] : PRAGMA integrity_check = {integrity}", file=sys.stderr)
    sys.exit(1)
cols = [r[0] for r in conn.execute("SELECT name FROM _collections ORDER BY name").fetchall()]
migs = conn.execute("SELECT COUNT(*) FROM _migrations").fetchone()[0]
counts = {}
for t in ("users", "wallets", "inventory", "ledger", "mission_runs"):
    try:
        counts[t] = conn.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0]
    except Exception:
        pass
print(f"Intégrité SQLite : {integrity}")
print(f"Migrations appliquées : {migs}")
print(f"Collections ({len(cols)}) : {', '.join(cols)}")
print("Enregistrements :", ", ".join(f"{k}={v}" for k, v in counts.items()))
PYEOF
elif command -v sqlite3 >/dev/null 2>&1; then
  res="$(sqlite3 "$RESOLVED_TARGET/data.db" "PRAGMA integrity_check;")"
  [[ "$res" == "ok" ]] || fail "PRAGMA integrity_check a échoué : $res"
  echo "Intégrité SQLite : $res"
fi

echo "Restauration vérifiée dans : $RESOLVED_TARGET"
