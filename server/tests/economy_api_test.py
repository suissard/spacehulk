"""Tests d'intégration de l'économie contre un PocketBase local (./server/pocketbase.sh).

Prérequis : server/pb_data/dev-superuser.env avec SUPERUSER_EMAIL / SUPERUSER_PASSWORD.
Lancement : python3 -I server/tests/economy_api_test.py   (depuis la racine du dépôt)
Crée puis supprime deux comptes de test ; code de sortie 1 en cas d'échec.
"""
import json, urllib.request, urllib.error, random, string, concurrent.futures as cf, sys
API = "http://127.0.0.1:8091/api"
env = dict(l.strip().split("=",1) for l in open("server/pb_data/dev-superuser.env") if "=" in l)
def call(method, path, token=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API+path, data=data, method=method, headers={"Content-Type":"application/json", **({"Authorization":token} if token else {})})
    try:
        with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        raw = e.read(); 
        try: return e.code, json.loads(raw)
        except Exception: return e.code, raw.decode()
SU = call("POST","/collections/_superusers/auth-with-password",body={"identity":env["SUPERUSER_EMAIL"],"password":env["SUPERUSER_PASSWORD"]})[1]["token"]
def mk(tag):
    e=f"eco-{tag}-{random.randint(0,1<<30)}@spacehulk.test"
    call("POST","/collections/users/records",body={"email":e,"password":"testpass123","passwordConfirm":"testpass123"})
    r=call("POST","/collections/users/auth-with-password",body={"identity":e,"password":"testpass123"})[1]
    return r["token"], r["record"]["id"]
idem=lambda: "".join(random.choices(string.ascii_letters,k=20))
fails=0
def check(label, cond, detail=""):
    global fails
    if not cond: fails+=1
    print(("OK  " if cond else "FAIL"), label, detail)
A, IA = mk("a"); B, IB = mk("b")
s,st = call("GET","/economy/state",A); check("état initial", s==200 and st["balance"]==0, st)
s,r = call("POST","/economy/shop/buy",A,{"itemId":"skin:sanguinary-gold","idempotencyKey":idem()}); check("achat sans solde refusé", s==400, r)
s,r = call("POST","/economy/legacy-import",A,{"economy":{"balance":99999,"purchasedIds":["skin:sanguinary-gold","weapon:bolter-or","role:LIBRARIAN","fake"]}})
check("import plafonné à 2000", s==200 and r["state"]["balance"]+80+60+340==2000 and sorted(r["state"]["inventory"])==["role:LIBRARIAN","skin:sanguinary-gold","weapon:bolter-or"], (r.get("imported"), r.get("state",{}).get("balance")))
s,r = call("POST","/economy/legacy-import",A,{"economy":{"balance":500}}); check("2e import refusé", s==409, r)
bal = call("GET","/economy/state",A)[1]["balance"]
k = idem()
s,r1 = call("POST","/economy/shop/buy",A,{"itemId":"role:HEAVY_FLAMER","idempotencyKey":k}); check("achat Flamme", s==200 and r1["state"]["balance"]==bal-75, r1.get("purchase"))
s,r2 = call("POST","/economy/shop/buy",A,{"itemId":"role:HEAVY_FLAMER","idempotencyKey":k}); check("rejeu idempotent sans double débit", s==200 and r2["state"]["balance"]==bal-75 and r2["purchase"]["itemId"]=="role:HEAVY_FLAMER", r2.get("purchase"))
s,r = call("POST","/economy/shop/buy",A,{"itemId":"role:HEAVY_FLAMER","idempotencyKey":idem()}); check("rachat refusé (déjà possédé)", s==400 and r.get("code")=="ALREADY_OWNED", r)
s,r = call("POST","/economy/shop/buy",A,{"itemId":"skin:custodes-auramite","idempotencyKey":idem()}); check("prérequis serveur (5 missions validées)", s==400 and r.get("code")=="PREREQUISITE_MISSING", r)
s,r = call("POST","/economy/shop/buy",A,{"itemId":"x","idempotencyKey":"short"}); check("clé d'idempotence invalide", s==400, r)
bal = call("GET","/economy/state",A)[1]["balance"]
s,r = call("POST","/economy/boosters/open",A,{"boosterId":"reliquaire","idempotencyKey":idem()})
b=r.get("booster",{}); check("reliquaire ouvert", s==200 and r["state"]["balance"]==bal-90+b.get("refund",0), b)
# concurrence : 30 ouvertures parallèles, le solde ne doit jamais passer sous 0
with cf.ThreadPoolExecutor(30) as ex:
    res=list(ex.map(lambda _: call("POST","/economy/boosters/open",A,{"boosterId":"reliquaire","idempotencyKey":idem()}), range(30)))
st=call("GET","/economy/state",A)[1]
led=call("GET",f"/collections/ledger/records?perPage=500&filter=user='{IA}'",SU)[1]["items"]
calc=sum(x["delta"] for x in led)
check("concurrence : solde >= 0 et = somme du journal", st["balance"]>=0 and st["balance"]==calc, f"solde={st['balance']} journal={calc} ok={sum(1 for s,_ in res if s==200)} refus={[s for s,_ in res if s!=200][:5]}")
# missions
s,r = call("POST","/economy/missions/start",A,{"missionKey":"proc:9999"}); check("mission hors de portée non récompensable", s==200 and r["rewardable"] is False, r)
s,r = call("POST","/economy/missions/start",A,{"missionKey":"lol"}); check("clé mission invalide", s==400, r)
s,r = call("POST","/economy/missions/start",A,{"missionKey":"proc:1"}); t=r["token"]
s,r = call("POST","/economy/missions/complete",A,{"token":t,"outcome":{"kills":5,"marinesAlive":5,"squadTotal":5,"turns":8}}); check("victoire trop rapide refusée", s==400, r)
s,r = call("POST","/economy/missions/start",A,{"missionKey":"proc:1"}); t=r["token"]
run=call("GET",f"/collections/mission_runs/records?filter=token='{t}'",SU)[1]["items"][0]
call("PATCH",f"/collections/mission_runs/records/{run['id']}",SU,{"startedAt":run["startedAt"]-120000})
s,r = call("POST","/economy/missions/complete",B,{"token":t,"outcome":{}}); check("B ne peut pas utiliser le jeton de A", s==404, r)
bal = call("GET","/economy/state",A)[1]["balance"]
s,r = call("POST","/economy/missions/complete",A,{"token":t,"outcome":{"kills":999,"marinesAlive":9,"squadTotal":1,"turns":3}})
rw=r.get("reward",{}); check("récompense recalculée/bornée (1re victoire proc:1 = 55+15+30)", s==200 and rw.get("total")==100 and r["state"]["balance"]==bal+100 and "proc:1" in r["state"]["validatedMissions"], rw)
s,r = call("POST","/economy/missions/complete",A,{"token":t,"outcome":{}}); check("jeton à usage unique", s==409, r)
s,r1 = call("POST","/economy/missions/start",A,{"missionKey":"tuto:tuto1"})
s,r2 = call("POST","/economy/missions/start",A,{"missionKey":"tuto:tuto2"})
s,r = call("POST","/economy/missions/complete",A,{"token":r1["token"],"outcome":{}}); check("démarrer une mission abandonne la précédente", s==409, r)
# écritures directes interdites
s,r = call("PATCH",f"/collections/wallets/records/{call('GET','/collections/wallets/records',A)[1]['items'][0]['id']}",A,{"balance":999999}); check("écriture directe wallet interdite", s in (403,404), s)
s,r = call("POST","/collections/inventory/records",A,{"user":IA,"itemId":"skin:custodes-auramite","source":"purchase"}); check("création directe inventaire interdite", s in (400,403), s)
s,r = call("POST","/collections/ledger/records",A,{"user":IA,"delta":5000,"reason":"mission"}); check("écriture directe journal interdite", s in (400,403), s)
s,r = call("GET","/collections/wallets/records",B); check("B ne voit pas le wallet de A", s==200 and all(i["user"]==IB for i in r["items"]), r["totalItems"])
s,r = call("GET","/economy/state"); check("route sans auth refusée", s==401, s)
for i in (IA,IB): call("DELETE",f"/collections/users/records/{i}",SU)
print("ÉCHECS:", fails); sys.exit(1 if fails else 0)
