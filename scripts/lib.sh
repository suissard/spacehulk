# Fonctions communes aux scripts de lancement (sourcé par dev.sh et prod.sh).

if [[ -t 1 ]]; then
  _c_info=$'\e[36m' _c_ok=$'\e[32m' _c_err=$'\e[31m' _c_off=$'\e[0m'
else
  _c_info='' _c_ok='' _c_err='' _c_off=''
fi

info() { echo "${_c_info}▸${_c_off} $*"; }
ok() { echo "${_c_ok}✔${_c_off} $*"; }
die() {
  echo "${_c_err}✖ $*${_c_off}" >&2
  exit 1
}

require_tools() {
  local tool
  for tool in node npm curl; do
    command -v "$tool" >/dev/null 2>&1 || die "Outil manquant : $tool"
  done
}

# Installe les dépendances si absentes ou si package-lock.json a changé depuis.
ensure_node_modules() {
  local stamp="node_modules/.package-lock.json"
  if [[ ! -d node_modules || ! -f "$stamp" || package-lock.json -nt "$stamp" ]]; then
    info "Installation des dépendances (npm ci)…"
    npm ci --no-audit --no-fund
  fi
}

pb_healthy() {
  curl -sf -m 2 "$1/api/health" >/dev/null 2>&1
}

# Vrai si rien n'écoute sur le port TCP local.
port_free() {
  ! (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

# Attend que PocketBase réponde (30 s max) ou échoue si le processus meurt.
wait_for_pb() {
  local url="$1" pid="$2" i
  for i in $(seq 1 120); do
    if pb_healthy "$url"; then return 0; fi
    kill -0 "$pid" 2>/dev/null || die "PocketBase s'est arrêté au démarrage (voir les logs [pocketbase] ci-dessus)."
    sleep 0.25
  done
  die "PocketBase ne répond pas sur $url après 30 s."
}
