"""Tests d'intégration du contrôle d'accès des outils d'administration contre PocketBase.

Vérifie que le rôle `admin` ne peut être attribué que par un superuser, que les
collections `dev_*` sont réservées aux admins (règles ET hooks `admin.pb.js`) et
qu'une révocation de rôle prend effet immédiatement.

Configuration (comme economy_api_test.py) :
  PB_API_URL         (défaut : http://127.0.0.1:8091/api)
  SUPERUSER_EMAIL / SUPERUSER_PASSWORD (sinon lus dans server/pb_data/dev-superuser.env)

Lancement : python3 -I server/tests/admin_api_test.py   (depuis la racine du dépôt)
Crée puis supprime deux comptes de test et leurs enregistrements ; code de sortie 1 en cas d'échec.
"""
import json
import os
import random
import string
import sys
import time
import urllib.error
import urllib.request

API = os.environ.get("PB_API_URL", "http://127.0.0.1:8091/api").rstrip("/")
DEV_COLLECTIONS = ["dev_maps", "dev_segments", "dev_sim_reports"]


def load_superuser_creds():
    email = os.environ.get("SUPERUSER_EMAIL", "").strip()
    password = os.environ.get("SUPERUSER_PASSWORD", "").strip()
    path = "server/pb_data/dev-superuser.env"
    if (not email or not password) and os.path.isfile(path):
        with open(path, encoding="utf-8") as fh:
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
        raise SystemExit("Identifiants superuser introuvables (SUPERUSER_EMAIL / SUPERUSER_PASSWORD).")
    return email, password


def call(method, path, token=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = token
    req = urllib.request.Request(API + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw.decode(errors="replace")


FAILURES = []


def check(label, cond):
    print(("OK   " if cond else "ÉCHEC"), label)
    if not cond:
        FAILURES.append(label)


def rand_email(prefix):
    suffix = "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(8))
    return f"{prefix}-{suffix}@test.local"


def auth_with_retry(path, body):
    for attempt in range(4):
        st, resp = call("POST", path, body=body)
        if st != 429 or attempt == 3:
            return st, resp
        time.sleep(1.5)
    return 429, None


def main():
    su_email, su_password = load_superuser_creds()
    st_su, su = auth_with_retry("/collections/_superusers/auth-with-password", {"identity": su_email, "password": su_password})
    if st_su != 200 or not isinstance(su, dict) or "token" not in su:
        raise SystemExit(f"Échec auth superuser ({st_su}): {su}")
    SU = su["token"]
    password = "pass-" + "".join(random.choice(string.ascii_letters) for _ in range(12))
    created = []
    try:
        pe, ae, ae2 = rand_email("joueur"), rand_email("admin"), rand_email("admin2")
        st, _ = call("POST", "/collections/users/records", body={"email": pe, "password": password, "passwordConfirm": password, "role": "admin"})
        check("inscription avec role=admin refusée", st >= 400)
        st, p = call("POST", "/collections/users/records", body={"email": pe, "password": password, "passwordConfirm": password})
        check("inscription normale", st == 200)
        created.append(p["id"])
        st, a = call("POST", "/collections/users/records", body={"email": ae, "password": password, "passwordConfirm": password})
        created.append(a["id"])
        st, a2 = call("POST", "/collections/users/records", body={"email": ae2, "password": password, "passwordConfirm": password})
        created.append(a2["id"])
        _, pa = auth_with_retry("/collections/users/auth-with-password", {"identity": pe, "password": password})
        PT = pa["token"]

        st, _ = call("PATCH", f"/collections/users/records/{p['id']}", PT, {"role": "admin"})
        check("auto-promotion refusée", st >= 400)
        st, _ = call("PATCH", f"/collections/users/records/{p['id']}", PT, {"name": "Testeur"})
        check("mise à jour du nom autorisée", st == 200)
        st, _ = call("PATCH", f"/collections/users/records/{a['id']}", SU, {"role": "admin"})
        check("le superuser attribue le rôle admin", st == 200)
        st, _ = call("PATCH", f"/collections/users/records/{a2['id']}", SU, {"role": "admin"})
        check("le superuser attribue le rôle admin au 2e admin", st == 200)
        _, aa = auth_with_retry("/collections/users/auth-with-password", {"identity": ae, "password": password})
        AT = aa["token"]
        _, aa2 = auth_with_retry("/collections/users/auth-with-password", {"identity": ae2, "password": password})
        AT2 = aa2["token"]
        check("rôle lisible par son titulaire", aa["record"].get("role") == "admin")

        st, w = call("GET", "/admin/whoami", PT)
        check("whoami joueur = false", st == 200 and w.get("admin") is False)
        st, w = call("GET", "/admin/whoami", AT)
        check("whoami admin = true", st == 200 and w.get("admin") is True)
        st, _ = call("GET", "/admin/whoami")
        check("whoami anonyme refusé", st == 401)

        for col in DEV_COLLECTIONS:
            st, _ = call("POST", f"/collections/{col}/records", PT, {"name": "x", "data": {"a": 1}, "author": p["id"]})
            check(f"{col} : un joueur ne crée pas", st >= 400)
            st, rec = call("POST", f"/collections/{col}/records", AT, {"name": "x", "data": {"a": 1}, "author": a["id"]})
            check(f"{col} : un admin crée", st == 200)
            st, _ = call("GET", f"/collections/{col}/records/{rec.get('id')}", PT)
            check(f"{col} : un joueur ne lit pas", st >= 400)
            st, lst = call("GET", f"/collections/{col}/records", PT)
            check(f"{col} : un joueur ne liste rien", st >= 400 or lst.get("totalItems") == 0)
            st, _ = call("PATCH", f"/collections/{col}/records/{rec.get('id')}", PT, {"name": "y"})
            check(f"{col} : un joueur ne modifie pas", st >= 400)
            st, _ = call("DELETE", f"/collections/{col}/records/{rec.get('id')}", PT)
            check(f"{col} : un joueur ne supprime pas", st >= 400)
            st, _ = call("POST", f"/collections/{col}/records", AT, {"name": "x", "data": {"a": 1}, "author": p["id"]})
            check(f"{col} : un admin n'écrit pas au nom d'un autre", st >= 400)
            st, _ = call("PATCH", f"/collections/{col}/records/{rec.get('id')}", AT2, {"name": "pirate"})
            check(f"{col} : un autre admin ne modifie pas l'enregistrement d'un confrère (A19)", st >= 400)
            st, _ = call("PATCH", f"/collections/{col}/records/{rec.get('id')}", AT2, {"author": a2["id"]})
            check(f"{col} : un autre admin ne s'approprie pas l'enregistrement d'un confrère (A19)", st >= 400)
            st, _ = call("DELETE", f"/collections/{col}/records/{rec.get('id')}", AT2)
            check(f"{col} : un autre admin ne supprime pas l'enregistrement d'un confrère (A19)", st >= 400)
            st, _ = call("PATCH", f"/collections/{col}/records/{rec.get('id')}", AT, {"name": "maj"})
            check(f"{col} : l'admin auteur modifie son propre enregistrement", st == 200)
            st, _ = call("DELETE", f"/collections/{col}/records/{rec.get('id')}", AT)
            check(f"{col} : un admin supprime", st == 204)

        # Crédits d'administration (+10 000 par paquet, remise à zéro) : propre portefeuille uniquement.
        st, _ = call("POST", "/admin/economy/grant", PT, {"idempotencyKey": "grant-joueur-0001"})
        check("crédits admin : un joueur est refusé", st == 403)
        st, _ = call("POST", "/admin/economy/grant", None, {"idempotencyKey": "grant-anonyme-01"})
        check("crédits admin : anonyme refusé", st == 401)
        st, g = call("POST", "/admin/economy/grant", AT, {"idempotencyKey": "grant-admin-0001"})
        check("crédits admin : +10 000", st == 200 and g["state"]["balance"] == 10000)
        st, g = call("POST", "/admin/economy/grant", AT, {"idempotencyKey": "grant-admin-0001"})
        check("crédits admin : requête rejouée sans double crédit", st == 200 and g["state"]["balance"] == 10000)
        st, g = call("POST", "/admin/economy/grant", AT, {"idempotencyKey": "grant-admin-0002", "packs": 3})
        check("crédits admin : 3 paquets", st == 200 and g["state"]["balance"] == 40000)
        check("crédits admin : hors gains de jeu", g["state"].get("totalEarned", 0) == 0)
        st, _ = call("POST", "/admin/economy/reset", PT, {"idempotencyKey": "reset-joueur-001"})
        check("remise à zéro : un joueur est refusé", st == 403)
        st, r = call("POST", "/admin/economy/reset", AT, {"idempotencyKey": "reset-admin-0001"})
        check("remise à zéro du solde", st == 200 and r["state"]["balance"] == 0)
        # A18 : réutiliser la même clé d'idempotence entre /grant et /reset ne doit pas court-circuiter /reset.
        shared_admin_key = "shared-admin-idem-01"
        st, g = call("POST", "/admin/economy/grant", AT, {"idempotencyKey": shared_admin_key})
        check("A18 admin : grant avec clé partagée crédite +10 000", st == 200 and g["state"]["balance"] == 10000)
        st, r = call("POST", "/admin/economy/reset", AT, {"idempotencyKey": shared_admin_key})
        check("A18 admin : même clé sur /reset remet bien le solde à 0", st == 200 and r["state"]["balance"] == 0)
        st, led = call("GET", f"/collections/ledger/records?filter=(user='{a['id']}')&sort=created", SU)
        reasons = [row.get("reason") for row in led.get("items", [])] if st == 200 else []
        check(
            "ledger : crédits et remise tracés",
            reasons == ["admin_grant", "admin_grant", "admin_reset", "admin_grant", "admin_reset"],
        )

        call("PATCH", f"/collections/users/records/{a['id']}", SU, {"role": "player"})
        st, _ = call("POST", "/collections/dev_maps/records", AT, {"name": "x", "data": {"a": 1}, "author": a["id"]})
        check("révocation immédiate (jeton encore valide)", st >= 400)
        st, _ = call("POST", "/admin/economy/grant", AT, {"idempotencyKey": "grant-revoque-01"})
        check("crédits admin : refusés après révocation", st == 403)
    finally:
        for uid in created:
            call("DELETE", f"/collections/users/records/{uid}", SU)

    if FAILURES:
        print(f"\n{len(FAILURES)} échec(s).")
        sys.exit(1)
    print("\nContrôle d'accès admin : tout est conforme.")


if __name__ == "__main__":
    main()
