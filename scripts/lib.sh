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
  # Liste des sockets en écoute (IPv4 et IPv6 : Vite écoute souvent sur ::1 seul),
  # sans dépendre d'une connexion de test qui peut échouer pour d'autres raisons.
  if command -v ss >/dev/null 2>&1; then
    [[ -z "$(ss -Htln "sport = :$1" 2>/dev/null)" ]]
    return
  fi
  ! (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null && ! (exec 3<>"/dev/tcp/::1/$1") 2>/dev/null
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

# ── Identifiants du superuser PocketBase ─────────────────────────────────────
# Fournis à CHAQUE démarrage (jamais stockés dans un fichier) puis appliqués par
# `superuser upsert` : le compte est créé s'il manque, et son mot de passe est
# remis à la valeur donnée s'il existe déjà. Un identifiant oublié se règle donc
# en relançant avec de nouvelles valeurs.
#
# Sources, par ordre de priorité :
#   --superuser-email <email>  /  --superuser-password <mdp>   (arguments)
#   SUPERUSER_EMAIL            /  SUPERUSER_PASSWORD           (variables)
#   saisie interactive (mot de passe masqué) si le terminal le permet.

SUPERUSER_EMAIL="${SUPERUSER_EMAIL:-}"
SUPERUSER_PASSWORD="${SUPERUSER_PASSWORD:-}"

# Consomme les options superuser de "$@" ; les autres arguments sont rangés
# dans le tableau REST_ARGS pour le script appelant.
parse_superuser_args() {
  REST_ARGS=()
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --superuser-email) [[ $# -ge 2 ]] || die "--superuser-email attend une valeur."; SUPERUSER_EMAIL="$2"; shift 2 ;;
      --superuser-email=*) SUPERUSER_EMAIL="${1#*=}"; shift ;;
      --superuser-password) [[ $# -ge 2 ]] || die "--superuser-password attend une valeur."; SUPERUSER_PASSWORD="$2"; shift 2 ;;
      --superuser-password=*) SUPERUSER_PASSWORD="${1#*=}"; shift ;;
      *) REST_ARGS+=("$1"); shift ;;
    esac
  done
}

# Demande ce qui manque (si terminal interactif), sinon échoue clairement.
require_superuser_creds() {
  if [[ -z "$SUPERUSER_EMAIL" || -z "$SUPERUSER_PASSWORD" ]] && [[ ! -t 0 ]]; then
    die "Identifiants superuser requis : --superuser-email <email> --superuser-password <mdp> (ou SUPERUSER_EMAIL / SUPERUSER_PASSWORD)."
  fi
  if [[ -z "$SUPERUSER_EMAIL" ]]; then
    read -r -p "Email du superuser PocketBase : " SUPERUSER_EMAIL
  fi
  if [[ -z "$SUPERUSER_PASSWORD" ]]; then
    local confirm
    read -r -s -p "Mot de passe du superuser (10 caractères min.) : " SUPERUSER_PASSWORD; echo
    read -r -s -p "Confirmation : " confirm; echo
    [[ "$SUPERUSER_PASSWORD" == "$confirm" ]] || die "Les mots de passe ne correspondent pas."
  fi
  [[ "$SUPERUSER_EMAIL" == *@*.* ]] || die "Email superuser invalide : $SUPERUSER_EMAIL"
  (( ${#SUPERUSER_PASSWORD} >= 10 )) || die "Mot de passe superuser trop court (10 caractères minimum)."
}

# Crée ou met à jour le superuser dans la base PB_DATA_DIR (défaut : server/pb_data).
ensure_superuser() {
  local out
  if ! out="$("$ROOT/server/pocketbase.sh" superuser upsert "$SUPERUSER_EMAIL" "$SUPERUSER_PASSWORD" 2>&1)"; then
    echo "$out" >&2
    die "Impossible de créer / mettre à jour le superuser PocketBase."
  fi
  ok "Superuser PocketBase : $SUPERUSER_EMAIL"
}
