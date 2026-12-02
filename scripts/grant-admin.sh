#!/usr/bin/env bash
# Attribue (ou retire) le rôle admin des outils d'équilibrage à un compte joueur existant.
#
#   ./scripts/grant-admin.sh joueur@example.com            # rôle admin
#   ./scripts/grant-admin.sh joueur@example.com --revoke   # retour au rôle joueur
#
# Passe par l'API superuser de PocketBase (seul un superuser peut modifier `users.role`).
# Variables : PB_URL (défaut http://127.0.0.1:8091), SUPERUSER_EMAIL / SUPERUSER_PASSWORD
# (sinon lus dans server/pb_data/dev-superuser.env). Voir docs/outils-admin.md.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
# shellcheck source=scripts/lib.sh
source "$ROOT/scripts/lib.sh"

[[ $# -ge 1 ]] || die "Usage : $0 <email> [--revoke]"
command -v python3 >/dev/null 2>&1 || die "Outil manquant : python3"

EMAIL="$1"
ROLE="admin"
[[ "${2:-}" == "--revoke" ]] && ROLE="player"

PB_URL="${PB_URL:-http://127.0.0.1:8091}" TARGET_EMAIL="$EMAIL" TARGET_ROLE="$ROLE" python3 -I - <<'PY'
import json, os, sys, urllib.error, urllib.parse, urllib.request

api = os.environ["PB_URL"].rstrip("/") + "/api"
email = os.environ.get("SUPERUSER_EMAIL", "").strip()
password = os.environ.get("SUPERUSER_PASSWORD", "").strip()
env_file = "server/pb_data/dev-superuser.env"
if (not email or not password) and os.path.isfile(env_file):
    with open(env_file, encoding="utf-8") as fh:
        for raw in fh:
            line = raw.strip()
            if "=" not in line or line.startswith("#"):
                continue
            k, v = line.split("=", 1)
            k, v = k.strip().upper(), v.strip().strip('"').strip("'")
            if k in ("SUPERUSER_EMAIL", "EMAIL") and not email:
                email = v
            elif k in ("SUPERUSER_PASSWORD", "PASSWORD") and not password:
                password = v
if not email or not password:
    sys.exit("✖ Identifiants superuser introuvables (SUPERUSER_EMAIL / SUPERUSER_PASSWORD).")

def call(method, path, token=None, body=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = token
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(api + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, None
    except urllib.error.URLError as e:
        sys.exit(f"✖ PocketBase injoignable sur {api} ({e.reason}). Lancez npm start.")

st, auth = call("POST", "/collections/_superusers/auth-with-password", body={"identity": email, "password": password})
if st == 429:
    sys.exit("✖ Trop de tentatives d'authentification : réessayez dans quelques secondes.")
if st != 200:
    sys.exit("✖ Authentification superuser refusée.")
token = auth["token"]
target = os.environ["TARGET_EMAIL"]
safe = target.replace('\\', '').replace('"', '')
flt = urllib.parse.quote(f'email = "{safe}"')
st, found = call("GET", f"/collections/users/records?perPage=1&filter={flt}", token)
if st != 200 or not found or not found.get("items"):
    sys.exit(f"✖ Aucun compte joueur avec l'email {target}.")
user = found["items"][0]
role = os.environ["TARGET_ROLE"]
st, _ = call("PATCH", f"/collections/users/records/{user['id']}", token, {"role": role})
if st != 200:
    sys.exit(f"✖ Mise à jour refusée (HTTP {st}).")
print(f"✔ {target} : rôle « {role} ».")
PY
