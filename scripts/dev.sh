#!/usr/bin/env bash
# Lance tout Terra Nullius en local pour le DÉVELOPPEMENT, en une commande :
#   - PocketBase  http://127.0.0.1:8091   (base server/pb_data, hooks rechargés à chaud)
#   - Vite        http://localhost:5173/terra-nullius/   (rechargement à chaud du front)
#
#   npm start                # ou : ./scripts/dev.sh
#   SUPERUSER_PASSWORD='…' npm start -- --superuser-email admin@exemple.fr
#
# Les identifiants du superuser PocketBase sont demandés à chaque lancement
# (variables SUPERUSER_EMAIL / SUPERUSER_PASSWORD, --superuser-email ou saisie masquée)
# puis appliqués : compte créé s'il manque, mot de passe remis à jour sinon.
#
# Ctrl+C arrête Vite ET le PocketBase lancé par ce script. Un PocketBase déjà
# en marche sur le même port est réutilisé tel quel (et laissé en marche).
#
# Variables : PB_PORT (8091), VITE_PORT (5173), PB_DATA_DIR (server/pb_data).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
# shellcheck source=scripts/lib.sh
source "$ROOT/scripts/lib.sh"

parse_superuser_args "$@"
[[ ${#REST_ARGS[@]} -eq 0 ]] || die "Option inconnue : ${REST_ARGS[0]}"

PB_PORT="${PB_PORT:-8091}"
VITE_PORT="${VITE_PORT:-5173}"
PB_ADDR="127.0.0.1:$PB_PORT"
PB_URL="http://$PB_ADDR"

require_tools
ensure_node_modules
port_free "$VITE_PORT" || die "Le port $VITE_PORT est déjà utilisé (un autre « npm run dev » ?). Libérez-le ou définissez VITE_PORT."
require_superuser_creds
ensure_superuser

PB_PID=""
cleanup() {
  if [[ -n "$PB_PID" ]] && kill -0 "$PB_PID" 2>/dev/null; then
    info "Arrêt de PocketBase…"
    kill "$PB_PID" 2>/dev/null || true
    wait "$PB_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

if pb_healthy "$PB_URL"; then
  info "PocketBase déjà en marche sur $PB_URL : réutilisé."
else
  port_free "$PB_PORT" || die "Le port $PB_PORT est occupé par autre chose que PocketBase."
  info "Démarrage de PocketBase sur $PB_URL…"
  PB_HTTP="$PB_ADDR" \
    PB_ORIGINS="http://127.0.0.1:$VITE_PORT,http://localhost:$VITE_PORT" \
    "$ROOT/server/pocketbase.sh" > >(sed -u 's/^/[pocketbase] /') 2>&1 &
  PB_PID=$!
  wait_for_pb "$PB_URL" "$PB_PID"
fi

APP_BASE="${VITE_APP_BASE:-/terra-nullius/}"
[[ "$APP_BASE" == /* ]] || APP_BASE="/$APP_BASE"
[[ "$APP_BASE" == */ ]] || APP_BASE="$APP_BASE/"
ok "Serveur prêt."
info "Jeu       : http://localhost:$VITE_PORT$APP_BASE"
info "Admin PB  : $PB_URL/_/   (connexion : $SUPERUSER_EMAIL)"
info "Ctrl+C pour tout arrêter."
echo

# Variable du shell prioritaire sur .env.local : le front vise toujours ce PocketBase.
VITE_PB_URL="$PB_URL" npx vite --port "$VITE_PORT" --strictPort
