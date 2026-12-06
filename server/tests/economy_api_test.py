"""Tests d'intégration de l'économie et des collections de confort contre PocketBase.

Configuration par variables d'environnement (avec repli sur fichiers locaux) :
  PB_API_URL         (défaut : http://127.0.0.1:8091/api)
  SUPERUSER_EMAIL    (sinon lu depuis server/pb_data/dev-superuser.env ou .pb-superuser.txt)
  SUPERUSER_PASSWORD (idem)

Lancement : python3 -I server/tests/economy_api_test.py   (depuis la racine du dépôt)
Crée puis supprime deux comptes de test ; ne modifie ni ne supprime aucune donnée existante.
Code de sortie 1 en cas d'échec.
"""
import concurrent.futures as cf
import json
import time
import os
import random
import string
import sys
import urllib.error
import urllib.request

API = os.environ.get("PB_API_URL", "http://127.0.0.1:8091/api").rstrip("/")


def load_superuser_creds():
    email = os.environ.get("SUPERUSER_EMAIL", "").strip()
    password = os.environ.get("SUPERUSER_PASSWORD", "").strip()
    if email and password:
        return email, password

    for path in ("server/pb_data/dev-superuser.env", ".pb-superuser.txt"):
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8") as fh:
            for raw in fh:
                line = raw.strip()
                if not line or line.startswith("#"):
                    continue
                if "=" in line:
                    k, v = line.split("=", 1)
                    k = k.strip().upper()
                    v = v.strip().strip('"').strip("'")
                    if k in ("SUPERUSER_EMAIL", "EMAIL") and not email:
                        email = v
                    elif k in ("SUPERUSER_PASSWORD", "PASSWORD") and not password:
                        password = v
                elif ":" in line:
                    k, v = line.split(":", 1)
                    k = k.strip().lower()
                    v = v.strip()
                    if "email" in k and not email:
                        email = v
                    elif ("pass" in k or "mdp" in k) and not password:
                        password = v
        if email and password:
            return email, password

    raise SystemExit(
        "Identifiants superuser introuvables. Définissez SUPERUSER_EMAIL et SUPERUSER_PASSWORD "
        "(ou créez server/pb_data/dev-superuser.env / .pb-superuser.txt)."
    )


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


def idem():
    return "".join(random.choices(string.ascii_letters + string.digits, k=20))


su_email, su_password = load_superuser_creds()
su_status, su_resp = call(
    "POST",
    "/collections/_superusers/auth-with-password",
    body={"identity": su_email, "password": su_password},
)
if su_status != 200 or "token" not in su_resp:
    raise SystemExit(f"Échec auth superuser ({su_status}): {su_resp}")
SU = su_resp["token"]


def mk(tag):
    email = f"eco-{tag}-{random.randint(0, 1 << 30)}@terranullius.test"
    s1, r1 = call(
        "POST",
        "/collections/users/records",
        body={"email": email, "password": "testpass123", "passwordConfirm": "testpass123"},
    )
    assert s1 in (200, 201), f"création utilisateur échouée: {s1} {r1}"
    s2, r2 = call(
        "POST",
        "/collections/users/auth-with-password",
        body={"identity": email, "password": "testpass123"},
    )
    assert s2 == 200, f"auth utilisateur échouée: {s2} {r2}"
    return r2["token"], r2["record"]["id"]


fails = 0


def check(label, cond, detail=""):
    global fails
    if not cond:
        fails += 1
    print(("OK  " if cond else "FAIL"), label, detail)


A, IA = mk("a")
B, IB = mk("b")

try:
    # 1. État initial et refus sans solde
    s, st = call("GET", "/economy/state", A)
    check("état initial", s == 200 and st["balance"] == 0 and st["validatedMissions"] == [], st)
    s, r = call(
        "POST",
        "/economy/shop/buy",
        A,
        {"itemId": "skin:laiton-lourd", "idempotencyKey": idem()},
    )
    check("achat sans solde refusé", s == 400 and r.get("code") == "INSUFFICIENT_FUNDS", r)

    # 2. legacy-import verrouillé par défaut (B2)
    s, r = call(
        "POST",
        "/economy/legacy-import",
        A,
        {"economy": {"balance": 99999, "purchasedIds": ["role:CEM_OPERATOR", "weapon:cuivre-usine"]}},
    )
    check(
        "legacy-import refusé par défaut (403 LEGACY_IMPORT_DISABLED)",
        s == 403 and r.get("code") == "LEGACY_IMPORT_DISABLED",
        r,
    )

    # 3. Flux mission complet : trop rapide non destructif (422 RUN_TOO_FAST), puis validation après délai
    s, r = call("POST", "/economy/missions/start", A, {"missionKey": "proc:1"})
    t = r.get("token")
    check("démarrage proc:1 délivre un jeton", s == 200 and isinstance(t, str) and len(t) >= 24, r)

    # M2 : démarrer une mission non éligible NE DOIT PAS abandonner le jeton actif
    s, r_inel = call("POST", "/economy/missions/start", A, {"missionKey": "proc:9999"})
    check(
        "mission hors de portée non récompensable",
        s == 200 and r_inel.get("rewardable") is False,
        r_inel,
    )

    # B3 : victoire trop rapide → 422 RUN_TOO_FAST non destructif.
    # N2 : la victoire passe `pending` avec son résultat figé (bornes appliquées).
    s, r_fast = call(
        "POST",
        "/economy/missions/complete",
        A,
        {"token": t, "outcome": {"kills": 999, "salvagersAlive": 9, "squadTotal": 1, "turns": 3}},
    )
    check(
        "victoire trop rapide = 422 RUN_TOO_FAST non destructif",
        s == 422
        and r_fast.get("code") == "RUN_TOO_FAST"
        and r_fast.get("retryable") is True
        and isinstance(r_fast.get("retryAfterMs"), int),
        r_fast,
    )
    run = call("GET", f"/collections/mission_runs/records?filter=token='{t}'", SU)[1]["items"][0]
    check("victoire trop rapide conservée en `pending`", run["status"] == "pending", run["status"])

    # N2 : enchaîner une autre mission n'abandonne PAS la victoire en attente
    s, r_next = call("POST", "/economy/missions/start", A, {"missionKey": "proc:1"})
    check("nouvelle mission démarrée pendant l'attente", s == 200 and r_next.get("token"), r_next)
    run = call("GET", f"/collections/mission_runs/records?filter=token='{t}'", SU)[1]["items"][0]
    check("victoire en attente intacte après nouveau départ", run["status"] == "pending", run["status"])

    # Vieillir le jeton côté superuser et retenter la même validation (prouve que ni proc:9999 ni 422 n'ont brûlé t)
    run = call("GET", f"/collections/mission_runs/records?filter=token='{t}'", SU)[1]["items"][0]
    call(
        "PATCH",
        f"/collections/mission_runs/records/{run['id']}",
        SU,
        {"startedAt": run["startedAt"] - 120_000},
    )
    s, r_b = call("POST", "/economy/missions/complete", B, {"token": t, "outcome": {}})
    check("B ne peut pas utiliser le jeton de A", s == 404, r_b)

    s, r_ok = call(
        "POST",
        "/economy/missions/complete",
        A,
        {"token": t, "outcome": {}},
    )
    rw = r_ok.get("reward", {})
    check(
        "récompense recalculée/bornée sur le résultat figé (1re victoire proc:1 = 55+15+30 = 100)",
        s == 200
        and rw.get("total") == 100
        and r_ok["state"]["balance"] == 100
        and "proc:1" in r_ok["state"]["validatedMissions"],
        rw,
    )

    s, r_dup = call("POST", "/economy/missions/complete", A, {"token": t, "outcome": {}})
    check("jeton à usage unique (409)", s == 409, r_dup)

    # Créditer un solde de test côté superuser (en cohérence avec le journal ledger)
    wallet_rec = call("GET", f"/collections/wallets/records?filter=user='{IA}'", SU)[1]["items"][0]
    call("PATCH", f"/collections/wallets/records/{wallet_rec['id']}", SU, {"balance": 1500})
    s_led, r_led = call(
        "POST",
        "/collections/ledger/records",
        SU,
        {"user": IA, "delta": 1400, "balanceAfter": 1500, "reason": "legacy_import", "refId": "seed"},
    )
    assert s_led in (200, 201), f"seed ledger échoué: {s_led} {r_led}"

    # 4. Achats, idempotence et prérequis serveur (skin:laiton-lourd = 80 Cr ; anciens rôles refusés)
    bal = call("GET", "/economy/state", A)[1]["balance"]
    s_role, r_role = call(
        "POST", "/economy/shop/buy", A, {"itemId": "role:BREACH_SAW", "idempotencyKey": idem()}
    )
    check("achat d'un rôle retiré du catalogue refusé (UNKNOWN_ITEM)", s_role == 400 and r_role.get("code") == "UNKNOWN_ITEM", r_role)
    k = idem()
    s, r1 = call(
        "POST", "/economy/shop/buy", A, {"itemId": "skin:laiton-lourd", "idempotencyKey": k}
    )
    check("achat Directoire Laiton (skin:laiton-lourd)", s == 200 and r1["state"]["balance"] == bal - 80, r1.get("purchase"))
    s, r2 = call(
        "POST", "/economy/shop/buy", A, {"itemId": "skin:laiton-lourd", "idempotencyKey": k}
    )
    check(
        "rejeu idempotent sans double débit",
        s == 200
        and r2["state"]["balance"] == bal - 80
        and r2["purchase"]["itemId"] == "skin:laiton-lourd",
        r2.get("purchase"),
    )
    s, r = call(
        "POST", "/economy/shop/buy", A, {"itemId": "skin:laiton-lourd", "idempotencyKey": idem()}
    )
    check("rachat refusé (déjà possédé)", s == 400 and r.get("code") == "ALREADY_OWNED", r)
    s, r = call(
        "POST",
        "/economy/shop/buy",
        A,
        {"itemId": "skin:chrome-directoire", "idempotencyKey": idem()},
    )
    check(
        "prérequis serveur (5 contrats validés)",
        s == 400 and r.get("code") == "PREREQUISITE_MISSING",
        r,
    )
    s, r = call("POST", "/economy/shop/buy", A, {"itemId": "x", "idempotencyKey": "short"})
    check("clé d'idempotence invalide", s == 400, r)

    # 5. Conteneurs scellés : respect des prérequis (M3) + concurrence (30 appels parallèles)
    bal = call("GET", "/economy/state", A)[1]["balance"]
    s, r = call(
        "POST", "/economy/boosters/open", A, {"boosterId": "conteneur-scelle", "idempotencyKey": idem()}
    )
    b = r.get("booster", {})
    check(
        "conteneur scellé ouvert (et aucun article verrouillé niveau 5 tiré)",
        s == 200
        and r["state"]["balance"] == bal - 90 + b.get("refund", 0)
        and b.get("itemId") not in ("skin:chrome-directoire", "role:GRAVITY_LANCE", "weapon:bobine-cem"),
        b,
    )

    with cf.ThreadPoolExecutor(30) as ex:
        res = list(
            ex.map(
                lambda _: call(
                    "POST",
                    "/economy/boosters/open",
                    A,
                    {"boosterId": "conteneur-scelle", "idempotencyKey": idem()},
                ),
                range(30),
            )
        )
    st = call("GET", "/economy/state", A)[1]
    led = call("GET", f"/collections/ledger/records?perPage=500&filter=user='{IA}'", SU)[1]["items"]
    calc = sum(x["delta"] for x in led)
    check(
        "concurrence : solde >= 0 et = somme du journal",
        st["balance"] >= 0 and st["balance"] == calc,
        f"solde={st['balance']} journal={calc} ok={sum(1 for sc, _ in res if sc == 200)}",
    )
    check(
        "M3 conteneurs : aucun article verrouillé obtenu après 30 tirages",
        "skin:chrome-directoire" not in st["inventory"]
        and "role:GRAVITY_LANCE" not in st["inventory"]
        and "weapon:bobine-cem" not in st["inventory"],
        st["inventory"],
    )

    # 6. Clé mission invalide + abandon lors d'un nouveau démarrage valide
    s, r = call("POST", "/economy/missions/start", A, {"missionKey": "lol"})
    check("clé mission invalide", s == 400, r)
    s, r1 = call("POST", "/economy/missions/start", A, {"missionKey": "tuto:tuto1"})
    s, r2 = call("POST", "/economy/missions/start", A, {"missionKey": "tuto:tuto2"})
    s, r = call("POST", "/economy/missions/complete", A, {"token": r1["token"], "outcome": {}})
    check("démarrer une mission valide abandonne la précédente", s == 409, r)

    # 6 bis. N7 : plafond horaire non destructif (429 HOURLY_LIMIT → `pending`, puis validation)
    now_ms = int(time.time() * 1000)
    seeded = []
    for _ in range(12):
        s_seed, r_seed = call(
            "POST",
            "/collections/mission_runs/records",
            SU,
            {
                "user": IB,
                "missionKey": "tuto:tuto1",
                "token": idem() + idem(),
                "status": "completed",
                "startedAt": now_ms - 600_000,
                "completedAt": now_ms - 60_000,
                "reward": 0,
            },
        )
        assert s_seed in (200, 201), f"seed mission_runs échoué: {s_seed} {r_seed}"
        seeded.append(r_seed["id"])
    s, r_start = call("POST", "/economy/missions/start", B, {"missionKey": "tuto:tuto1"})
    tb = r_start.get("token")
    run_b = call("GET", f"/collections/mission_runs/records?filter=token='{tb}'", SU)[1]["items"][0]
    call("PATCH", f"/collections/mission_runs/records/{run_b['id']}", SU, {"startedAt": now_ms - 120_000})
    s, r_cap = call("POST", "/economy/missions/complete", B, {"token": tb, "outcome": {}})
    check(
        "plafond horaire = 429 HOURLY_LIMIT non destructif",
        s == 429
        and r_cap.get("code") == "HOURLY_LIMIT"
        and r_cap.get("retryable") is True
        and 0 < r_cap.get("retryAfterMs", 0) <= 3_600_000,
        r_cap,
    )
    run_b = call("GET", f"/collections/mission_runs/records?filter=token='{tb}'", SU)[1]["items"][0]
    check("victoire au-delà du plafond conservée en `pending`", run_b["status"] == "pending", run_b["status"])
    for rid in seeded:
        call("PATCH", f"/collections/mission_runs/records/{rid}", SU, {"completedAt": now_ms - 7_200_000})
    s, r_late = call("POST", "/economy/missions/complete", B, {"token": tb, "outcome": {}})
    check("victoire en attente validée une fois la fenêtre libérée", s == 200 and r_late.get("reward"), r_late)

    # 6 bis. Dotations d'outils consommables (A : proc:1 validé -> TORCH_PURGER débloqué)
    def kits_of(user_token):
        return call("GET", "/economy/state", user_token)[1].get("kits", {})

    def start(user_token, key, kits):
        return call("POST", "/economy/missions/start", user_token, {"missionKey": key, "kits": kits})

    def age(token_value):
        rec = call("GET", f"/collections/mission_runs/records?filter=token='{token_value}'", SU)[1]["items"][0]
        call(
            "PATCH",
            f"/collections/mission_runs/records/{rec['id']}",
            SU,
            {"startedAt": rec["startedAt"] - 120_000},
        )

    wallet_rec = call("GET", f"/collections/wallets/records?filter=user='{IA}'", SU)[1]["items"][0]
    call("PATCH", f"/collections/wallets/records/{wallet_rec['id']}", SU, {"balance": 1000})
    check("stock initial de dotations vide", kits_of(A) == {}, kits_of(A))
    s, r = call(
        "POST", "/economy/kits/buy", A, {"loadoutId": "CEM_OPERATOR", "quantity": 1, "idempotencyKey": idem()}
    )
    check("dotation d'un rôle verrouillé refusée", s == 400 and r.get("code") == "ROLE_LOCKED", r)
    bal = call("GET", "/economy/state", A)[1]["balance"]
    k = idem()
    s, r = call("POST", "/economy/kits/buy", A, {"loadoutId": "TORCH_PURGER", "quantity": 3, "idempotencyKey": k})
    check(
        "achat 3 Chalumeaux Purgeurs (3 × 15 Cr)",
        s == 200 and r["state"]["balance"] == bal - 45 and r["state"]["kits"].get("TORCH_PURGER") == 3,
        r,
    )
    s, r = call("POST", "/economy/kits/buy", A, {"loadoutId": "TORCH_PURGER", "quantity": 3, "idempotencyKey": k})
    check(
        "rejeu idempotent d'un achat de dotations",
        s == 200 and r["state"]["balance"] == bal - 45 and r["state"]["kits"].get("TORCH_PURGER") == 3,
        r,
    )
    s, r = call("POST", "/economy/kits/buy", A, {"loadoutId": "TORCH_PURGER", "quantity": 6, "idempotencyKey": idem()})
    check("quantité hors bornes refusée", s == 400 and r.get("code") == "INVALID_QUANTITY", r)
    s, r = call("POST", "/economy/kits/buy", A, {"loadoutId": "HEAVY_RIVETER", "quantity": 1, "idempotencyKey": idem()})
    check("équipement standard non vendu", s == 400 and r.get("code") == "UNKNOWN_KIT", r)
    call("POST", "/economy/kits/buy", A, {"loadoutId": "TORCH_PURGER", "quantity": 5, "idempotencyKey": idem()})
    s, r = call("POST", "/economy/kits/buy", A, {"loadoutId": "TORCH_PURGER", "quantity": 5, "idempotencyKey": idem()})
    check("plafond de soute (10)", s == 400 and r.get("code") == "STOCK_FULL", r)
    check("stock après achats", kits_of(A) == {"TORCH_PURGER": 8}, kits_of(A))

    s, r = start(A, "proc:2", ["TORCH_PURGER"] * 9)
    check(
        "lancement refusé si dotations insuffisantes (stock intact)",
        s == 200 and r.get("token") is None and r.get("code") == "KITS_MISSING"
        and kits_of(A) == {"TORCH_PURGER": 8},
        r,
    )
    s, r = start(A, "proc:2", ["TORCH_PURGER", "TORCH_PURGER", "HEAVY_RIVETER"])
    tk = r.get("token")
    check(
        "lancement réserve les dotations (Rivetier Lourd ignoré)",
        s == 200 and tk and r.get("kits") == ["TORCH_PURGER", "TORCH_PURGER"]
        and kits_of(A) == {"TORCH_PURGER": 6},
        r,
    )
    age(tk)
    s, r = call(
        "POST",
        "/economy/missions/complete",
        A,
        {
            "token": tk,
            "outcome": {"kills": 4, "salvagersAlive": 4, "squadTotal": 5, "turns": 8,
                        "survivingKits": ["TORCH_PURGER", "CEM_OPERATOR"]},
        },
    )
    check(
        "victoire : survivant rendu, mort perdu, pas de dotation inventée",
        s == 200 and r.get("kits") == {"returned": ["TORCH_PURGER"], "lost": ["TORCH_PURGER"]}
        and r["state"]["kits"] == {"TORCH_PURGER": 7},
        r,
    )
    s, r = start(A, "proc:2", ["TORCH_PURGER", "TORCH_PURGER"])
    s, r = start(A, "proc:2", [])
    check("abandon (relance) : dotations engagées perdues", kits_of(A) == {"TORCH_PURGER": 5}, kits_of(A))
    tf = r.get("token")
    s, r = call(
        "POST", "/economy/missions/fail", A,
        {"token": tf, "outcome": {"salvagersAlive": 0, "squadTotal": 5, "survivingKits": []}},
    )
    check("défaite sans dotation engagée", s == 200 and r.get("kits") == {"returned": [], "lost": []}, r)
    s, r = start(A, "proc:2", ["TORCH_PURGER"])
    tf = r.get("token")
    s, r = call(
        "POST", "/economy/missions/fail", A,
        {"token": tf, "outcome": {"salvagersAlive": 2, "squadTotal": 5,
                                  "survivingKits": ["TORCH_PURGER", "TORCH_PURGER"]}},
    )
    check(
        "défaite : survivant rendu (une seule fois)",
        s == 200 and r.get("kits") == {"returned": ["TORCH_PURGER"], "lost": []}
        and r["state"]["kits"] == {"TORCH_PURGER": 5},
        r,
    )
    s, r = call("POST", "/economy/missions/fail", A, {"token": tf, "outcome": {}})
    check("défaite déjà clôturée (409)", s == 409, r)
    s, r = start(A, "tuto:tuto1", ["TORCH_PURGER"])
    check("tutoriel : aucune dotation engagée", r.get("kits") == [] and kits_of(A) == {"TORCH_PURGER": 5}, r)

    # 6 ter. Armures consommables : achat, solde, stock max, idempotence, déploiement/restitution (A12)
    def armors_of(user_token):
        return call("GET", "/economy/state", user_token)[1].get("armors", {})

    s, r = call("POST", "/economy/armors/buy", B, {"armorId": "HEAVY", "quantity": 1, "idempotencyKey": idem()})
    check("armure sans solde refusée", s == 400 and r.get("code") == "INSUFFICIENT_FUNDS", r)

    wallet_b = call("GET", f"/collections/wallets/records?filter=user='{IB}'", SU)[1]["items"][0]
    call("PATCH", f"/collections/wallets/records/{wallet_b['id']}", SU, {"balance": 200})
    s, r = call("POST", "/economy/armors/buy", B, {"armorId": "SUPER_HEAVY", "quantity": 1, "idempotencyKey": idem()})
    check("armure SUPER_HEAVY verrouillée sans 2 contrats validés", s == 400 and r.get("code") == "LEVEL_LOCKED", r)

    # A3 : valider un 2e tutoriel (2 tutoriels, 0 contrat) ne doit PAS débloquer SUPER_HEAVY
    s, rt2 = call("POST", "/economy/missions/start", B, {"missionKey": "tuto:tuto2"})
    age(rt2["token"])
    s, rc2 = call("POST", "/economy/missions/complete", B, {"token": rt2["token"], "outcome": {}})
    check("B valide un 2e tutoriel (tuto:tuto2)", s == 200 and "tuto:tuto2" in rc2["state"]["validatedMissions"], rc2)
    s, r = call("POST", "/economy/armors/buy", B, {"armorId": "SUPER_HEAVY", "quantity": 1, "idempotencyKey": idem()})
    check(
        "A3 : 2 tutoriels seuls ne débloquent pas SUPER_HEAVY (LEVEL_LOCKED)",
        s == 400 and r.get("code") == "LEVEL_LOCKED",
        r,
    )

    s, r = call("POST", "/economy/armors/buy", A, {"armorId": "MEDIUM", "quantity": 1, "idempotencyKey": idem()})
    check("armure standard non vendue", s == 400 and r.get("code") == "UNKNOWN_ARMOR", r)
    s, r = call("POST", "/economy/armors/buy", A, {"armorId": "HEAVY", "quantity": 6, "idempotencyKey": idem()})
    check("quantité d'armures hors bornes refusée", s == 400 and r.get("code") == "INVALID_QUANTITY", r)

    bal = call("GET", "/economy/state", A)[1]["balance"]
    ka = idem()
    s, r = call("POST", "/economy/armors/buy", A, {"armorId": "HEAVY", "quantity": 2, "idempotencyKey": ka})
    check(
        "achat 2 armures lourdes (2 × 25 Cr)",
        s == 200 and r["state"]["balance"] == bal - 50 and r["state"]["armors"].get("HEAVY") == 2,
        r,
    )
    s, r = call("POST", "/economy/armors/buy", A, {"armorId": "HEAVY", "quantity": 2, "idempotencyKey": ka})
    check(
        "rejeu idempotent d'un achat d'armures sans double débit",
        s == 200 and r["state"]["balance"] == bal - 50 and r["state"]["armors"].get("HEAVY") == 2,
        r,
    )
    call("POST", "/economy/armors/buy", A, {"armorId": "HEAVY", "quantity": 5, "idempotencyKey": idem()})
    s, r = call("POST", "/economy/armors/buy", A, {"armorId": "HEAVY", "quantity": 4, "idempotencyKey": idem()})
    check("plafond de stock d'armures (10)", s == 400 and r.get("code") == "STOCK_FULL", r)
    s, r = call("POST", "/economy/armors/buy", A, {"armorId": "SUPER_HEAVY", "quantity": 1, "idempotencyKey": idem()})
    check(
        "achat SUPER_HEAVY débloqué après 2 contrats validés",
        s == 200 and r["state"]["armors"].get("SUPER_HEAVY") == 1,
        r,
    )
    s, r = call(
        "POST",
        "/economy/missions/start",
        A,
        {"missionKey": "proc:2", "kits": [], "armors": ["HEAVY", "SUPER_HEAVY"]},
    )
    ta = r.get("token")
    check(
        "démarrage réserve les armures engagées",
        s == 200 and ta and r.get("armors") == ["HEAVY", "SUPER_HEAVY"]
        and armors_of(A) == {"HEAVY": 6},
        r,
    )
    age(ta)
    s, r = call(
        "POST",
        "/economy/missions/complete",
        A,
        {
            "token": ta,
            "outcome": {
                "kills": 3,
                "salvagersAlive": 4,
                "squadTotal": 5,
                "turns": 6,
                "survivingKits": [],
                "survivingArmors": ["HEAVY"],
            },
        },
    )
    check(
        "victoire : armure survivante rendue, armure tombée perdue",
        s == 200
        and r.get("armors") == {"returned": ["HEAVY"], "lost": ["SUPER_HEAVY"]}
        and r["state"]["armors"] == {"HEAVY": 7},
        r,
    )
    s, r = call("POST", "/economy/missions/start", A, {"missionKey": "proc:2", "kits": [], "armors": ["HEAVY"]})
    taf = r.get("token")
    s, r = call(
        "POST",
        "/economy/missions/fail",
        A,
        {
            "token": taf,
            "outcome": {
                "salvagersAlive": 1,
                "squadTotal": 5,
                "survivingKits": [],
                "survivingArmors": ["HEAVY", "SUPER_HEAVY"],
            },
        },
    )
    check(
        "défaite : armure engagée survivante rendue sans invention",
        s == 200
        and r.get("armors") == {"returned": ["HEAVY"], "lost": []}
        and r["state"]["armors"] == {"HEAVY": 7},
        r,
    )
    run_af = call("GET", f"/collections/mission_runs/records?filter=token='{taf}'", SU)[1]["items"][0]
    check(
        "A17 : /missions/fail journalise survivingArmors dans run.outcome",
        run_af.get("outcome", {}).get("survivingArmors") == ["HEAVY", "SUPER_HEAVY"],
        run_af.get("outcome"),
    )

    # A17 : victoire différée (`pending`) fige survivingArmors (ni modifiable ni perdue au rejeu)
    s, r_p1 = call(
        "POST",
        "/economy/missions/start",
        A,
        {"missionKey": "proc:2", "kits": [], "armors": ["HEAVY", "HEAVY"]},
    )
    tp1 = r_p1["token"]
    s, r_fast_a = call(
        "POST",
        "/economy/missions/complete",
        A,
        {
            "token": tp1,
            "outcome": {
                "kills": 2,
                "salvagersAlive": 4,
                "squadTotal": 5,
                "turns": 5,
                "survivingKits": [],
                "survivingArmors": ["HEAVY"],
            },
        },
    )
    check("A17 : victoire trop rapide passe pending", s == 422 and r_fast_a.get("code") == "RUN_TOO_FAST", r_fast_a)
    run_p1 = call("GET", f"/collections/mission_runs/records?filter=token='{tp1}'", SU)[1]["items"][0]
    check(
        "A17 : survivingArmors figé dans run.outcome en pending",
        run_p1["status"] == "pending" and run_p1.get("outcome", {}).get("survivingArmors") == ["HEAVY"],
        run_p1.get("outcome"),
    )
    age(tp1)
    # Tentative de falsification sur la 2e requête : tenter de récupérer les 2 armures alors qu'une seule était figée
    s, r_p1_ok = call(
        "POST",
        "/economy/missions/complete",
        A,
        {
            "token": tp1,
            "outcome": {"survivingArmors": ["HEAVY", "HEAVY"]},
        },
    )
    check(
        "A17 : relance pending ignore survivingArmors du corps et applique la valeur figée (anti-falsification)",
        s == 200
        and r_p1_ok.get("armors") == {"returned": ["HEAVY"], "lost": ["HEAVY"]}
        and r_p1_ok["state"]["armors"] == {"HEAVY": 6},
        r_p1_ok,
    )

    # Second cas A17 : relance automatique avec outcome vide ne doit pas perdre l'armure figée
    s, r_p2 = call(
        "POST",
        "/economy/missions/start",
        A,
        {"missionKey": "proc:2", "kits": [], "armors": ["HEAVY"]},
    )
    tp2 = r_p2["token"]
    s, _ = call(
        "POST",
        "/economy/missions/complete",
        A,
        {
            "token": tp2,
            "outcome": {
                "kills": 2,
                "salvagersAlive": 5,
                "squadTotal": 5,
                "turns": 5,
                "survivingArmors": ["HEAVY"],
            },
        },
    )
    age(tp2)
    s, r_p2_ok = call("POST", "/economy/missions/complete", A, {"token": tp2, "outcome": {}})
    check(
        "A17 : relance pending avec outcome vide restitue l'armure figée",
        s == 200
        and r_p2_ok.get("armors") == {"returned": ["HEAVY"], "lost": []}
        and r_p2_ok["state"]["armors"] == {"HEAVY": 6},
        r_p2_ok,
    )

    # 6 quater. A18 : isolation des clés d'idempotence entre routes et rejeux concurrents
    shared_key = idem()
    bal_before = call("GET", "/economy/state", A)[1]["balance"]
    kits_before = kits_of(A).get("TORCH_PURGER", 0)
    armors_before = armors_of(A).get("LIGHT", 0)

    s_k, r_k = call(
        "POST",
        "/economy/kits/buy",
        A,
        {"loadoutId": "TORCH_PURGER", "quantity": 1, "idempotencyKey": shared_key},
    )
    check(
        "A18 : achat dotation avec clé partagée réussit",
        s_k == 200 and r_k.get("purchase", {}).get("loadoutId") == "TORCH_PURGER"
        and r_k["state"]["kits"].get("TORCH_PURGER") == kits_before + 1,
        r_k,
    )
    s_a, r_a = call(
        "POST",
        "/economy/armors/buy",
        A,
        {"armorId": "LIGHT", "quantity": 1, "idempotencyKey": shared_key},
    )
    check(
        "A18 : même clé sur /armors/buy ne renvoie pas le résultat de /kits/buy",
        s_a == 200
        and r_a.get("purchase", {}).get("armorId") == "LIGHT"
        and "loadoutId" not in r_a.get("purchase", {})
        and r_a["state"]["armors"].get("LIGHT") == armors_before + 1
        and r_a["state"]["balance"] == bal_before - 15 - 15,
        r_a,
    )
    s_b, r_b_open = call(
        "POST",
        "/economy/boosters/open",
        A,
        {"boosterId": "conteneur-scelle", "idempotencyKey": shared_key},
    )
    check(
        "A18 : même clé sur /boosters/open ouvre bien un conteneur",
        s_b == 200 and r_b_open.get("booster", {}).get("boosterId") == "conteneur-scelle",
        r_b_open,
    )

    # Clé de longueur maximale (64 caractères) sur deux routes distinctes
    long_key = "K" * 64
    s_lk, r_lk = call(
        "POST",
        "/economy/kits/buy",
        A,
        {"loadoutId": "TORCH_PURGER", "quantity": 1, "idempotencyKey": long_key},
    )
    s_la, r_la = call(
        "POST",
        "/economy/armors/buy",
        A,
        {"armorId": "LIGHT", "quantity": 1, "idempotencyKey": long_key},
    )
    check(
        "A18 : clé de 64 caractères acceptée et isolée entre deux routes",
        s_lk == 200
        and r_lk.get("purchase", {}).get("loadoutId") == "TORCH_PURGER"
        and s_la == 200
        and r_la.get("purchase", {}).get("armorId") == "LIGHT",
        (s_lk, r_lk, s_la, r_la),
    )

    # Appels concurrents avec la même clé sur la même route → un seul débit
    bal_conc = call("GET", "/economy/state", A)[1]["balance"]
    light_conc = armors_of(A).get("LIGHT", 0)
    conc_key = idem()
    with cf.ThreadPoolExecutor(6) as ex:
        conc_res = list(
            ex.map(
                lambda _: call(
                    "POST",
                    "/economy/armors/buy",
                    A,
                    {"armorId": "LIGHT", "quantity": 1, "idempotencyKey": conc_key},
                ),
                range(6),
            )
        )
    st_conc = call("GET", "/economy/state", A)[1]
    check(
        "A18 : 6 appels concurrents avec la même clé sur /armors/buy restent idempotents",
        all(sc == 200 and body.get("purchase", {}).get("armorId") == "LIGHT" for sc, body in conc_res)
        and st_conc["balance"] == bal_conc - 15
        and st_conc["armors"].get("LIGHT") == light_conc + 1,
        (conc_res, st_conc["balance"], st_conc["armors"]),
    )

    # 7. Collections de confort : CRUD propriétaire + isolation inter-comptes
    s, rec = call(
        "POST",
        "/collections/progression/records",
        A,
        {"user": IA, "data": {"v": 1, "updatedAt": 123456, "payload": {"version": 1, "completed": {}}}},
    )
    check("confort progression : création par propriétaire A", s in (200, 201) and "id" in rec, s)
    if "id" in rec:
        s_other, _ = call("GET", f"/collections/progression/records/{rec['id']}", B)
        check("confort progression : B ne peut pas lire le doc de A", s_other in (403, 404), s_other)
        s_upd, _ = call(
            "PATCH",
            f"/collections/progression/records/{rec['id']}",
            B,
            {"data": {"v": 1, "updatedAt": 999, "payload": {}}},
        )
        check("confort progression : B ne peut pas modifier le doc de A", s_upd in (403, 404), s_upd)

    s_ind, rec_ind = call(
        "POST",
        "/collections/individuals/records",
        A,
        {"user": IA, "data": {"v": 1, "updatedAt": 123456, "payload": {"version": 2, "baseSeed": 42, "rotationEpoch": 1, "assignedByCode": {}, "pool": []}}},
    )
    check("confort individuals : création par propriétaire A", s_ind in (200, 201) and "id" in rec_ind, s_ind)
    if "id" in rec_ind:
        s_ind_other, _ = call("GET", f"/collections/individuals/records/{rec_ind['id']}", B)
        check("confort individuals : B ne peut pas lire le vivier de A", s_ind_other in (403, 404), s_ind_other)

    # 8. Écritures directes interdites sur les collections économiques
    w_list = call("GET", "/collections/wallets/records", A)[1]["items"]
    s, _ = call("PATCH", f"/collections/wallets/records/{w_list[0]['id']}", A, {"balance": 999999})
    check("écriture directe wallet interdite", s in (403, 404), s)
    s, _ = call(
        "POST",
        "/collections/inventory/records",
        A,
        {"user": IA, "itemId": "skin:chrome-directoire", "source": "purchase"},
    )
    check("création directe inventaire interdite", s in (400, 403), s)
    s, _ = call(
        "POST",
        "/collections/ledger/records",
        A,
        {"user": IA, "delta": 5000, "reason": "mission"},
    )
    check("écriture directe journal interdite", s in (400, 403), s)
    s, r = call("GET", "/collections/wallets/records", B)
    check("B ne voit pas le wallet de A", s == 200 and all(i["user"] == IB for i in r["items"]), s)
    s, _ = call("GET", "/economy/state")
    check("route sans auth refusée", s == 401, s)
finally:
    for uid in (IA, IB):
        call("DELETE", f"/collections/users/records/{uid}", SU)

print("ÉCHECS:", fails)
sys.exit(1 if fails else 0)
