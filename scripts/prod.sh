#!/usr/bin/env bash
# Lance Terra Nullius en PRODUCTION locale, en une commande :
#   1. build optimisé du front (PWA, base « / », API sur la même origine) ;
#   2. copie du build dans server/pb_public ;
#   3. PocketBase sert À LA FOIS le jeu et l'API : http://127.0.0.1:8092/
#      (un seul processus, un seul port, aucun CORS).
#
#   npm run prod                 # build + lancement
#   npm run prod -- --no-build   # relance sans reconstruire le front
#   SUPERUSER_PASSWORD='…' npm run prod -- --superuser-email admin@exemple.fr
#
# Les identifiants du superuser PocketBase sont demandés à chaque lancement
# (variables SUPERUSER_EMAIL / SUPERUSER_PASSWORD, --superuser-email ou saisie masquée)
# puis appliqués : compte créé s'il manque, mot de passe remis à jour sinon.
#
# La production a SA PROPRE base (server/pb_data_prod), distincte de la base de
# développement (server/pb_data) : les essais de dev ne touchent pas aux comptes.
# Sauvegarde : PB_DATA_DIR=server/pb_data_prod ./server/backup.sh
#
# Variables :
#   PROD_HTTP    Adresse d'écoute (défaut 127.0.0.1:8092 ; 0.0.0.0:8092 = accessible
#                depuis le réseau local, ex. téléphone sur le même Wi-Fi)
#   PB_DATA_DIR  Base de données (défaut server/pb_data_prod)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
# shellcheck source=scripts/lib.sh
source "$ROOT/scripts/lib.sh"

BUILD=1
parse_superuser_args "$@"
for arg in "${REST_ARGS[@]}"; do
  case "$arg" in
    --no-build) BUILD=0 ;;
    -h | --help)
      sed -n '2,23p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) die "Option inconnue : $arg (voir --help)" ;;
  esac
done

PROD_HTTP="${PROD_HTTP:-127.0.0.1:8092}"
PROD_PORT="${PROD_HTTP##*:}"
PB_DATA_DIR="${PB_DATA_DIR:-$ROOT/server/pb_data_prod}"
PUBLIC_DIR="$ROOT/server/pb_public"
# Adresse à ouvrir dans le navigateur (0.0.0.0 n'est pas une adresse de destination).
PUBLIC_HOST="${PROD_HTTP%:*}"
[[ "$PUBLIC_HOST" == "0.0.0.0" ]] && PUBLIC_HOST="127.0.0.1"
APP_URL="http://$PUBLIC_HOST:$PROD_PORT"

require_tools
port_free "$PROD_PORT" || die "Le port $PROD_PORT est déjà utilisé (production déjà lancée ?). Arrêtez-la ou définissez PROD_HTTP."
require_superuser_creds

if (( BUILD == 1 )); then
  ensure_node_modules
  info "Build de production du front…"
  # Front et API sur la même origine : VITE_PB_URL="/" (prioritaire sur .env.local).
  VITE_APP_BASE=/ \
    VITE_PB_URL=/ \
    GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo local)" \
    npm run build

  # Remplacement atomique du dossier servi.
  staging="$PUBLIC_DIR.new"
  rm -rf "$staging"
  cp -a "$ROOT/dist" "$staging"
  rm -rf "$PUBLIC_DIR.old"
  [[ -d "$PUBLIC_DIR" ]] && mv "$PUBLIC_DIR" "$PUBLIC_DIR.old"
  mv "$staging" "$PUBLIC_DIR"
  rm -rf "$PUBLIC_DIR.old"
  ok "Front installé dans server/pb_public."
elif [[ ! -f "$PUBLIC_DIR/index.html" ]]; then
  die "Aucun front dans server/pb_public : lancez d'abord « npm run prod » sans --no-build."
fi

[[ -f "$PB_DATA_DIR/data.db" ]] || info "Première exécution : nouvelle base de production dans $PB_DATA_DIR."
PB_DATA_DIR="$PB_DATA_DIR" ensure_superuser

ok "Production prête."
info "Jeu       : $APP_URL/"
info "Admin PB  : $APP_URL/_/   (connexion : $SUPERUSER_EMAIL)"
info "Ctrl+C pour arrêter."
echo

export PB_HTTP="$PROD_HTTP"
export PB_DATA_DIR
export PB_PUBLIC_DIR="$PUBLIC_DIR"
export PB_HOOKS_WATCH=false
export PB_ORIGINS="${PB_ORIGINS:-$APP_URL}"
export PB_APP_URL="${PB_APP_URL:-$APP_URL}"
export GOMEMLIMIT="${GOMEMLIMIT:-320MiB}"
exec "$ROOT/server/pocketbase.sh"
