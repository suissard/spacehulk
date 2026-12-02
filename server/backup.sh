#!/usr/bin/env bash
# Déclenche une sauvegarde immédiate de PocketBase, la copie avec horodatage
# dans ~/backups/terra-nullius/ et purge au-delà de 14 archives.
#
# Usage :
#   ./server/backup.sh
#
# Variables optionnelles :
#   BACKUP_DEST_DIR  Répertoire de destination (défaut : ~/backups/terra-nullius)
#   BACKUP_KEEP      Nombre max d'archives conservées (défaut : 14)
#   PB_DATA_DIR      Répertoire pb_data source (défaut : server/pb_data ;
#                    production : PB_DATA_DIR=server/pb_data_prod ./server/backup.sh)
set -euo pipefail

SERVER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Exporté : pocketbase.sh sauvegarde la même base (ex. PB_DATA_DIR=server/pb_data_prod).
export PB_DATA_DIR="${PB_DATA_DIR:-$SERVER_DIR/pb_data}"
DEST_DIR="${BACKUP_DEST_DIR:-$HOME/backups/terra-nullius}"
KEEP="${BACKUP_KEEP:-14}"

fail() {
  echo "ERREUR [backup.sh] : $*" >&2
  exit 1
}

if ! [[ "$KEEP" =~ ^[1-9][0-9]*$ ]]; then
  fail "BACKUP_KEEP doit être un entier positif (reçu : '$KEEP')."
fi

if [[ ! -d "$PB_DATA_DIR" || ! -f "$PB_DATA_DIR/data.db" ]]; then
  fail "Base PocketBase introuvable dans '$PB_DATA_DIR'."
fi

if [[ ! -x "$SERVER_DIR/pocketbase.sh" ]]; then
  fail "Lanceur introuvable ou non exécutable : $SERVER_DIR/pocketbase.sh"
fi

STAMP="$(date -u +%Y%m%d_%H%M%S)"
BACKUP_NAME="terranullius_${STAMP}.zip"
SRC_ARCHIVE="$PB_DATA_DIR/backups/$BACKUP_NAME"

# Déclenche une sauvegarde cohérente via PocketBase (VACUUM INTO + zip).
if ! "$SERVER_DIR/pocketbase.sh" backups create "$BACKUP_NAME"; then
  fail "La commande PocketBase 'backups create $BACKUP_NAME' a échoué."
fi

if [[ ! -s "$SRC_ARCHIVE" ]]; then
  fail "Archive attendue absente ou vide : $SRC_ARCHIVE"
fi

# Vérifie l'intégrité de l'archive zip produite.
if command -v unzip >/dev/null 2>&1; then
  unzip -tq "$SRC_ARCHIVE" >/dev/null || fail "Archive zip corrompue : $SRC_ARCHIVE"
elif command -v python3 >/dev/null 2>&1; then
  python3 -c "import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    bad = z.testzip()
    if bad is not None:
        raise SystemExit(f'fichier corrompu: {bad}')
    if 'data.db' not in z.namelist():
        raise SystemExit('data.db absent de l archive')" "$SRC_ARCHIVE" \
    || fail "Archive zip invalide : $SRC_ARCHIVE"
else
  fail "Ni 'unzip' ni 'python3' disponible pour vérifier l'intégrité de l'archive."
fi

mkdir -p "$DEST_DIR" || fail "Impossible de créer '$DEST_DIR'."

DEST_ARCHIVE="$DEST_DIR/$BACKUP_NAME"
TMP_COPY="$DEST_ARCHIVE.tmp.$$"
trap 'rm -f "$TMP_COPY"' EXIT
cp -p "$SRC_ARCHIVE" "$TMP_COPY" || fail "Échec de copie vers '$DEST_ARCHIVE'."
mv -f "$TMP_COPY" "$DEST_ARCHIVE" || fail "Échec de renommage atomique vers '$DEST_ARCHIVE'."
chmod 600 "$DEST_ARCHIVE"

# Purge au-delà de KEEP archives dans DEST_DIR (tri lexicographique = chronologique).
mapfile -t archives < <(find "$DEST_DIR" -maxdepth 1 -type f -name 'terranullius_*.zip' | sort)
total="${#archives[@]}"
if (( total > KEEP )); then
  remove_count=$(( total - KEEP ))
  for (( i = 0; i < remove_count; i++ )); do
    rm -f -- "${archives[$i]}"
  done
fi

size_bytes="$(wc -c < "$DEST_ARCHIVE" | tr -d ' ')"
echo "Sauvegarde réussie : $DEST_ARCHIVE (${size_bytes} octets, conservées : $(( total > KEEP ? KEEP : total ))/${KEEP})"
