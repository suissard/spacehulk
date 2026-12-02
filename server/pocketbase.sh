#!/usr/bin/env bash
# Lance le serveur PocketBase de Terra Nullius (téléchargé au premier lancement).
#
#   ./server/pocketbase.sh                 # serve sur http://127.0.0.1:8091
#   ./server/pocketbase.sh superuser upsert admin@example.com 'motdepasse'
#
# Variables :
#   PB_VERSION  (défaut 0.40.6)
#   PB_HTTP     (défaut 127.0.0.1:8091)
#   PB_ORIGINS  Origines CORS autorisées, séparées par virgules — plus de `*` implicite
#               (défaut local : `npm run dev` sur 5173 et `npm run preview` sur 4173)
#   PB_DATA_DIR Base de données (défaut server/pb_data ; prod : server/pb_data_prod)
#   PB_PUBLIC_DIR Dossier statique servi par PocketBase (prod : front buildé) — optionnel
#   PB_HOOKS_WATCH Redémarre sur modification des hooks (défaut true ; prod : false)
#   PB_TRUSTED_PROXY_HEADERS, PB_APP_URL, PB_SMTP_* : voir docs/backend-pocketbase.md
set -euo pipefail

PB_VERSION="${PB_VERSION:-0.40.6}"
PB_HTTP="${PB_HTTP:-127.0.0.1:8091}"
PB_ORIGINS="${PB_ORIGINS:-http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173}"
# Plafond mémoire Go adapté à une cible prod modeste (458 Mio RAM / 1 vCPU)
export GOMEMLIMIT="${GOMEMLIMIT:-320MiB}"
SERVER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="$SERVER_DIR/bin"
BIN="$BIN_DIR/pocketbase-$PB_VERSION"

if [[ ! -x "$BIN" ]]; then
  case "$(uname -s)" in
    Linux) os=linux ;;
    Darwin) os=darwin ;;
    *) echo "OS non supporté par ce script : $(uname -s)" >&2; exit 1 ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64) arch=amd64 ;;
    aarch64 | arm64) arch=arm64 ;;
    *) echo "Architecture non supportée : $(uname -m)" >&2; exit 1 ;;
  esac
  zip="pocketbase_${PB_VERSION}_${os}_${arch}.zip"
  url="https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/${zip}"
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  echo "Téléchargement de PocketBase v$PB_VERSION ($os/$arch)…"
  curl -fsSL -o "$tmp/$zip" "$url"
  curl -fsSL -o "$tmp/checksums.txt" \
    "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/checksums.txt"
  (cd "$tmp" && grep " $zip\$" checksums.txt | sha256sum -c -)
  mkdir -p "$BIN_DIR"
  unzip -q -o "$tmp/$zip" pocketbase -d "$tmp/out"
  mv "$tmp/out/pocketbase" "$BIN"
  chmod +x "$BIN"
fi

PB_DATA_DIR="${PB_DATA_DIR:-$SERVER_DIR/pb_data}"
PB_HOOKS_WATCH="${PB_HOOKS_WATCH:-true}"

common=(
  --dir "$PB_DATA_DIR"
  --migrationsDir "$SERVER_DIR/pb_migrations"
  --hooksDir "$SERVER_DIR/pb_hooks"
  "--hooksWatch=$PB_HOOKS_WATCH"
)

if [[ $# -eq 0 ]]; then
  serve_args=(--http "$PB_HTTP" --origins "$PB_ORIGINS")
  if [[ -n "${PB_PUBLIC_DIR:-}" ]]; then
    serve_args+=(--publicDir "$PB_PUBLIC_DIR" --indexFallback)
  fi
  exec "$BIN" serve "${serve_args[@]}" "${common[@]}"
fi
exec "$BIN" "$@" "${common[@]}"
