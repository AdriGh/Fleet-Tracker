# -*- coding: utf-8 -*-
"""Tests de la app de choferes (v2.23, docs/APP-MOVIL.md §3 y §5).

`python backend/tests/test_driver_invites.py`. DB SQLite temporal fresca, sin
red: el envío de SMS se reemplaza por un buzón en memoria (nunca sale un SMS
real aunque la máquina tenga Twilio configurado) y "hay SMS" se prende y
apaga a mano. Las pruebas HTTP pasan por la app real (middleware incluido)
con TestClient.

Lo que NO hay que perder (decisiones del dueño, 2026-12-01):
  - la app de chofer viene en Fleet y Premium: en Basic el taller no
    invita, nadie entra con su código y la app no ve sus unidades;
  - el taller genera un código y lo comparte (sin Twilio): un solo uso,
    7 días, guardado como HMAC; conecta directo con el chofer del roster;
  - el código del taller (público) deja un pedido ESPERANDO aprobación;
  - UNA cuenta por chofer con varios talleres: con sesión suma talleres; cada
    request elige el taller (X-Rigsmith-Shop) y nada se mezcla entre ellos;
  - sin SMS, un código no abre una cuenta que ya ve datos de otro taller (el
    del taller, ninguna con talleres); con SMS el número se verifica y sí;
  - un teléfono a la vez: cada inicio de sesión nuevo cierra los demás;
  - el chofer solo usa /api/me/*: el resto de la API le da 403, lectura
    incluida; solo ve y envía SUS walkarounds, de SUS unidades;
  - código SMS: vence, 5 intentos; límites por teléfono, IP y cuenta; entrar
    con un número desconocido no revela nada;
  - desconectar saca al chofer de ESE taller y nada más;
  - el nombre del roster escrito a mano (otras mayúsculas, espacios de más)
    queda con la escritura del roster: de ese nombre salen las unidades;
  - aprobar un pedido como un chofer que ya está conectado no desconecta al
    otro teléfono sin `replace` (409 roster_connected);
  - el mismo chofer del roster escrito de dos formas es UN chofer: ve sus
    unidades aunque el perfil se haya escrito distinto, y nunca queda en dos
    teléfonos; nada de eso cruza talleres;
  - las invitaciones cerradas se borran a los N días;
  - los choferes no aparecen en Settings → Users ni inician sesión como
    usuarios; la migración Alembic sube y baja limpia.
"""
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import unicodedata
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'drivers.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ["FLEET_DEMO"] = "1"

from fastapi.testclient import TestClient            # noqa: E402

from app import db                                    # noqa: E402
from app.core import (                                # noqa: E402
    auth, driver_invites, driver_portal, evidence, org_config, plans,
    ratelimit, sms_service, tenant, tms, workflows,
)
from app.main import app                              # noqa: E402

ORG = db.default_org_id()
client = TestClient(app)        # sin `with`: no arranca los loops de fondo
evidence.UPLOADS_DIR = _TMP / "uploads"
sms_service.SETTINGS_PATH = _TMP / "no-twilio.json"   # por las dudas

# ----- SMS: buzón en memoria y "hay Twilio" a mano ----------------------------

OUTBOX: list[tuple[str, str]] = []
SMS = {"on": False}


def _fake_send(phone: str, body: str) -> dict:
    OUTBOX.append((phone, body))
    return {"ok": True, "simulated": True, "error": ""}


driver_invites._send_sms = _fake_send
driver_invites.sms_on = lambda: SMS["on"]


def _last_sms(phone: str) -> str:
    for to, body in reversed(OUTBOX):
        if to == phone:
            return body
    raise AssertionError(f"no SMS to {phone}")


def _otp(phone: str) -> str:
    return re.match(r"(\d{6}) is your Rigsmith code", _last_sms(phone)).group(1)


# ----- Datos ficticios -----------------------------------------------------------

P_DALE, E_DALE = "(312) 555-0142", "+13125550142"
P_ROSA, E_ROSA = "(312) 555-0143", "+13125550143"
P_ROSA2, E_ROSA2 = "(312) 555-0163", "+13125550163"
P_WES, E_WES = "(312) 555-0144", "+13125550144"
P_NEW = "(312) 555-0150"
SHOP_A, SHOP_B = "Brazos Diesel Works", "Pecos Truck & Trailer"
STATE: dict = {}


@contextmanager
def _as_org(org_id: int):
    token = tenant.set_current_org(org_id)
    try:
        yield
    finally:
        tenant.reset_current_org(token)


with _as_org(ORG):
    org_config.save({"shop": {"name": SHOP_A}})
    tms.save_driver("Dale Ortiz", {"company": "SUMMIT FREIGHT",
                                   "truck": "412", "trailer": "T-88"})
    tms.save_driver("Rosa Quintero", {"company": "SUMMIT FREIGHT",
                                      "truck": "507", "trailer": "T-91"})
    tms.save_driver("Wes Calloway", {"company": "SUMMIT FREIGHT",
                                     "truck": "618"})
    workflows.ensure_default()

_staff: dict[str, dict] = {}


def _staff_headers(role: str = "dispatcher", org_id: int | None = None) -> dict:
    key = f"{role}-{org_id or ORG}"
    if key not in _staff:
        _staff[key] = auth.create_user(
            f"Test {key}", f"test-{key}", "test-password-123", role=role,
            org_id=org_id)
    return {"Authorization": f"Bearer {auth.issue_token(_staff[key]['id'])}"}


def _bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _h(token: str, shop: int | None = None) -> dict:
    h = _bearer(token)
    if shop is not None:
        h["X-Rigsmith-Shop"] = str(shop)
    return h


def _loose_limits() -> None:
    ratelimit._reset_all()
    ratelimit.DRIVER_SMS_PER_PHONE = 1000
    ratelimit.DRIVER_SMS_PER_IP = 1000
    ratelimit.DRIVER_VERIFY_PER_PHONE = 1000
    ratelimit.DRIVER_VERIFY_PER_IP = 1000


def _invite(roster: str, phone: str = "", send_sms: bool = False,
            headers: dict | None = None):
    return client.post("/api/driver-app/invites",
                       json={"roster_name": roster, "phone": phone,
                             "send_sms": send_sms},
                       headers=headers or _staff_headers())


def _join(code: str, phone: str, name: str = ""):
    return client.post("/api/driver/join",
                       json={"code": code, "phone": phone, "name": name})


def _verify(phone: str, code: str):
    return client.post("/api/driver/verify", json={"phone": phone, "code": code})


def _me(token: str, shop: int | None = None) -> dict:
    r = client.get("/api/me", headers=_h(token, shop))
    assert r.status_code == 200, r.text
    return r.json()


def _units(me: dict) -> list[str]:
    return [u["unit"] for u in me["shop"]["units"]]


D_B, W_B = "Dale R. Ortiz", "Wesley Calloway"   # cómo los tiene el taller B


def _org_b() -> int:
    """Segundo taller (Fleet) con su propio roster: Dale también maneja
    para ellos, con otro camión. (Los nombres del roster no pueden repetirse
    entre talleres: tms_driver.name es clave única en toda la base.)"""
    if "org_b" in STATE:
        return STATE["org_b"]
    with db.SessionLocal() as s:
        org = db.Organization(slug="pecos-shop", name="Pecos Shop",
                              active=True, created_at=datetime.now())
        s.add(org)
        s.commit()
        org_b = org.id
    with _as_org(org_b):
        org_config.save({"shop": {"name": SHOP_B}})
        tms.save_driver(D_B, {"company": "LLANO CARRIERS", "truck": "D-220"})
        tms.save_driver(W_B, {"company": "LLANO CARRIERS", "truck": "D-231"})
        workflows.ensure_default()
    STATE["org_b"] = org_b
    return org_b


# ----- Tests -------------------------------------------------------------------

def test_invite_codes_for_sharing():
    _loose_limits()
    assert _invite("Dale Ortiz",
                   headers=_staff_headers("viewer")).status_code == 403
    assert _invite("Dale Ortiz",
                   headers=_staff_headers("mechanic")).status_code == 403
    r = _invite("Dale Ortiz")
    assert r.status_code == 200, r.text
    out = r.json()
    assert re.fullmatch(r"[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}", out["code"])
    # El mensaje para compartir trae el taller y el código. El deep link
    # (rigsmith://) no se puede tocar en WhatsApp: va aparte, no en el texto.
    assert out["code"] in out["message"] and SHOP_A in out["message"]
    assert "rigsmith://" not in out["message"]
    assert out["link"] == f"rigsmith://join?invite={out['code']}"
    assert out["sms"] is None and OUTBOX == []
    # Sin Twilio no hay "mandarlo por SMS" (y no se gasta el código actual).
    r = _invite("Dale Ortiz", phone=P_DALE, send_sms=True)
    assert r.status_code == 409 and r.json()["code"] == "sms_off"
    # El código no se guarda en claro.
    with db.SessionLocal() as s:
        rows = s.query(db.DriverInvite).all()
        assert all(out["code"].replace("-", "") not in (i.token_hash or "")
                   for i in rows)
    # Un usuario del taller no usa las rutas del chofer.
    assert client.get("/api/me", headers=_staff_headers()).status_code == 403
    STATE["dale_code"] = out["code"]
    print("OK el taller genera un código para compartir (sin SMS)")


def test_join_with_invite_code():
    _loose_limits()
    code = STATE["dale_code"]
    r = _join(code.lower(), P_DALE)           # minúsculas y con guion: igual
    assert r.status_code == 200, r.text
    s = r.json()
    assert s["token"] and s["shop_id"] == ORG
    assert s["shops"] == [{"id": ORG, "name": SHOP_A, "status": "active",
                           "roster_name": "Dale Ortiz", "available": True}]
    assert s["account"]["phone_verified"] is False
    me = _me(s["token"])
    assert me["shop"]["status"] == "active" and me["token"]
    assert _units(me) == ["412", "T-88"]
    assert me["shop"]["company"] == "SUMMIT FREIGHT"
    # Un solo uso; un código que no existe tampoco.
    r = _join(code, P_DALE)
    assert r.status_code == 410 and r.json()["code"] == "code_used"
    assert _join("ZZZZ-ZZZZ", P_DALE).json()["code"] == "bad_code"
    over = client.get("/api/driver-app", headers=_staff_headers()).json()
    dale = next(d for d in over["drivers"] if d["roster_name"] == "Dale Ortiz")
    assert dale["phone"] == E_DALE and dale["phone_verified"] is False
    assert over["invites"] == [] and over["sms"]["on"] is False
    # El token renovado de /api/me sirve igual.
    assert _me(me["token"])["shop"]["id"] == ORG
    STATE["dale"] = s["token"]
    print("OK el chofer entra con el código compartido y ve sus unidades")


def test_driver_is_fenced():
    h = _h(STATE["dale"])
    for method, path in (("get", "/api/fleet"), ("get", "/api/driver-app"),
                         ("get", "/api/tms/drivers"),
                         ("get", "/api/auth/users"),
                         ("post", "/api/walkarounds"),
                         ("get", "/api/walkarounds/recent")):
        r = getattr(client, method)(path, headers=h)
        assert r.status_code == 403, (path, r.status_code)
        assert r.json().get("code") == "driver_only", path
    assert client.get("/api/me/units/507", headers=h).status_code == 403
    # La membresía no es una sesión: un token "de usuario" con su id no
    # entra a ningún lado. Y los tokens de chofer y de personal no se cruzan.
    with db.SessionLocal() as s:
        member = s.query(db.User).filter(db.User.role == "driver").first()
        member_id, member_username = member.id, member.username
    fake = _bearer(auth.issue_token(member_id))
    assert client.get("/api/me", headers=fake).status_code == 401
    assert client.get("/api/fleet", headers=fake).status_code == 401
    assert auth.verify_token(STATE["dale"]) is None
    staff_tok = _staff_headers()["Authorization"][7:]
    assert auth.verify_driver_token(staff_tok) is None
    assert auth.login(member_username, "anything") is None
    print("OK el chofer solo usa /api/me/* y su membresía no inicia sesión")


def test_shop_code_request_and_approval():
    _loose_limits()
    staff = _staff_headers()
    over = client.get("/api/driver-app", headers=staff).json()
    code = over["join"]["code"]
    assert code in over["join"]["message"]
    r = _join(code, P_ROSA)
    assert r.status_code == 400 and r.json()["code"] == "name_required"
    r = _join(code, P_ROSA, name="Rosa Q.")
    assert r.status_code == 200, r.text
    s = r.json()
    assert s["shops"][0]["status"] == "pending_approval"
    h = _h(s["token"])
    me = _me(s["token"])
    assert me["shop"]["status"] == "pending_approval"
    assert me["shop"]["units"] == []
    assert client.get("/api/me/units/507", headers=h).status_code == 403
    assert client.post("/api/me/walkarounds", json={"unit": "507"},
                       headers=h).status_code == 403
    req = next(x for x in client.get("/api/driver-app", headers=staff)
               .json()["requests"] if x["name"] == "Rosa Q.")
    assert req["phone"] == E_ROSA and req["phone_verified"] is False
    approve = f"/api/driver-app/invites/{req['id']}/approve"
    assert client.post(approve, json={"roster_name": "Rosa Quintero"},
                       headers=_staff_headers("mechanic")).status_code == 403
    r = client.post(approve, json={"roster_name": "Rosa Quintero"},
                    headers=staff)
    assert r.status_code == 200, r.text
    me = _me(s["token"])
    assert me["shop"]["status"] == "active"
    assert _units(me) == ["507", "T-91"]
    assert client.post(approve, json={"roster_name": "Rosa Quintero"},
                       headers=staff).status_code == 409
    assert OUTBOX == []                 # sin SMS no se manda nada
    STATE["rosa"] = s["token"]
    print("OK código del taller: espera aprobación y el taller lo empareja")


def test_decline_and_code_controls():
    _loose_limits()
    staff = _staff_headers()
    code = client.get("/api/driver-app", headers=staff).json()["join"]["code"]
    s = _join(code, P_NEW, name="Lee Grant").json()
    req = next(x for x in client.get("/api/driver-app", headers=staff)
               .json()["requests"] if x["name"] == "Lee Grant")
    r = client.post(f"/api/driver-app/invites/{req['id']}/decline",
                    headers=staff)
    assert r.status_code == 200 and r.json()["invite"]["status"] == "rejected"
    me = _me(s["token"])
    assert me["shops"] == [] and me["shop"] is None
    r = client.get("/api/me/units/412", headers=_h(s["token"]))
    assert r.status_code == 400 and r.json()["code"] == "shop_required"
    r = client.get("/api/me/units/412", headers=_h(s["token"], ORG))
    assert r.status_code == 403 and r.json()["code"] == "not_member"
    # Código del taller apagado y rotado.
    r = client.post("/api/driver-app/join-code", json={"enabled": False},
                    headers=staff)
    assert r.json()["enabled"] is False
    assert _join(code, P_WES, name="Wes C.").json()["code"] == "bad_code"
    r = client.post("/api/driver-app/join-code",
                    json={"enabled": True, "rotate": True}, headers=staff)
    new = r.json()["code"]
    assert new != code and _join(code, P_WES, name="Wes C.").status_code == 404
    # Cancelar una invitación; una nueva para el mismo chofer reemplaza la
    # anterior (queda una sola abierta).
    inv = _invite("Wes Calloway").json()
    r = client.post(f"/api/driver-app/invites/{inv['invite']['id']}/decline",
                    headers=staff)
    assert r.json()["invite"]["status"] == "revoked"
    assert _join(inv["code"], P_WES).json()["code"] == "code_used"
    a = _invite("Wes Calloway").json()
    b = _invite("Wes Calloway").json()
    assert _join(a["code"], P_WES).status_code == 410
    open_inv = [i for i in client.get("/api/driver-app", headers=staff)
                .json()["invites"] if i["roster_name"] == "Wes Calloway"]
    assert [i["id"] for i in open_inv] == [b["invite"]["id"]]
    # Quien no ve PII ve los teléfonos enmascarados.
    over = client.get("/api/driver-app", headers=_staff_headers("viewer")).json()
    assert over["pii_masked"] is True
    assert all(d["phone"].startswith("•••-") for d in over["drivers"])
    STATE["wes_code"] = b["code"]
    print("OK rechazar, cancelar, apagar y rotar códigos")


def test_one_account_many_shops_without_sms():
    _loose_limits()
    org_b = _org_b()
    hb = _staff_headers("dispatcher", org_id=org_b)
    inv_b = _invite(D_B, headers=hb).json()
    assert SHOP_B in inv_b["message"]
    # Sin SMS nada prueba que el teléfono es de quien escribe: el código
    # público de B no abre la cuenta de Dale, que ya está en A.
    code_b = client.get("/api/driver-app", headers=hb).json()["join"]["code"]
    r = _join(code_b, P_DALE, name="Dale O.")
    assert r.status_code == 409 and r.json()["code"] == "account_exists"
    # Desde el teléfono donde ya entró: "Add a shop".
    h = _h(STATE["dale"])
    r = client.post("/api/me/shops", json={"code": inv_b["code"]}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["shop_id"] == org_b
    assert sorted(x["name"] for x in r.json()["shops"]) == [SHOP_A, SHOP_B]
    # Con dos talleres la app elige cuál mirar.
    me = _me(STATE["dale"])
    assert me["shop"] is None and len(me["shops"]) == 2
    r = client.get("/api/me/units/412", headers=h)
    assert r.status_code == 400 and r.json()["code"] == "shop_required"
    assert _units(_me(STATE["dale"], ORG)) == ["412", "T-88"]
    me_b = _me(STATE["dale"], org_b)
    assert _units(me_b) == ["D-220"]
    assert me_b["shop"]["company"] == "LLANO CARRIERS"
    # Cada taller, sus unidades.
    assert client.get("/api/me/units/412",
                      headers=_h(STATE["dale"], org_b)).status_code == 403
    assert client.get("/api/me/units/D-220",
                      headers=_h(STATE["dale"], ORG)).status_code == 403
    assert client.get("/api/me/units/D-220",
                      headers=_h(STATE["dale"], org_b)).status_code == 200
    r = client.post("/api/me/shops", json={"code": code_b}, headers=h)
    assert r.status_code == 409 and r.json()["code"] == "already_member"
    # Cada taller ve solo a sus choferes.
    over_b = client.get("/api/driver-app", headers=hb).json()
    assert [d["roster_name"] for d in over_b["drivers"]] == [D_B]
    over_a = client.get("/api/driver-app", headers=_staff_headers()).json()
    assert {d["roster_name"] for d in over_a["drivers"]} == {
        "Dale Ortiz", "Rosa Quintero"}
    # Un código público de B con sesión, para alguien nuevo: pedido en B.
    s = _join(code_b, P_WES, name="Wes C.").json()
    assert s["shops"][0]["status"] == "pending_approval"
    assert s["shops"][0]["id"] == org_b
    print("OK una cuenta, varios talleres, y nada se mezcla entre ellos")


def test_new_phone_with_a_code():
    _loose_limits()
    old = STATE["rosa"]
    inv = _invite("Rosa Quintero").json()
    assert inv["replaces"] is True
    r = _join(inv["code"], P_ROSA)            # solo está en A: el código abre
    assert r.status_code == 200, r.text
    new = r.json()["token"]
    # Un teléfono a la vez: la sesión vieja se cerró.
    assert client.get("/api/me", headers=_h(old)).status_code == 401
    assert _units(_me(new)) == ["507", "T-91"]
    # Mismo chofer del roster, OTRO número: la cuenta vieja deja el taller.
    inv = _invite("Rosa Quintero").json()
    s2 = _join(inv["code"], P_ROSA2).json()
    assert _me(new)["shops"] == []
    assert _me(s2["token"])["shop"]["roster_name"] == "Rosa Quintero"
    over = client.get("/api/driver-app", headers=_staff_headers()).json()
    rosa = [d for d in over["drivers"] if d["roster_name"] == "Rosa Quintero"]
    assert len(rosa) == 1 and rosa[0]["phone"] == E_ROSA2
    STATE["rosa"] = s2["token"]
    print("OK teléfono nuevo con un código: un teléfono a la vez")


def test_walkaround_ownership():
    _loose_limits()
    hd, hr = _h(STATE["dale"], ORG), _h(STATE["rosa"])
    r = client.post("/api/me/walkarounds", json={"unit": "507"}, headers=hd)
    assert r.status_code == 403
    r = client.post("/api/me/walkarounds", json={"unit": "412"}, headers=hd)
    assert r.status_code == 200, r.text
    run = r.json()
    assert run["driver"] == "Dale Ortiz" and run["company"] == "SUMMIT FREIGHT"
    # Rosa no la ve, no le sube fotos y no la envía; Dale desde el otro
    # taller tampoco.
    hb = _h(STATE["dale"], STATE["org_b"])
    for h in (hr, hb):
        assert client.get(f"/api/me/walkarounds/{run['id']}",
                          headers=h).status_code == 404
    step = run["steps"][0]
    jpg = b"\xff\xd8\xff\xe0" + b"x" * 64
    assert client.post(f"/api/me/walksteps/{step['id']}/photos",
                       files={"files": ("a.jpg", jpg, "image/jpeg")},
                       headers=hr).status_code == 404
    r = client.post(f"/api/me/walksteps/{step['id']}/photos",
                    files={"files": ("a.jpg", jpg, "image/jpeg")}, headers=hd)
    assert r.status_code == 200, r.text
    s = run["steps"]
    tires = [{"pos": p, "rating": "good", "tread": None, "note": ""}
             for p in run["layout"]["walk"]]
    results = [
        {"step_id": s[0]["id"], "verdict": "defect", "note": "Left marker out"},
        {"step_id": s[1]["id"], "tires": tires},
        {"step_id": s[2]["id"], "verdict": "ok"},
        {"step_id": s[3]["id"], "value": "481200"},
        {"step_id": s[4]["id"]},
    ]
    r = client.post(f"/api/me/walksteps/{s[4]['id']}/photos",
                    files={"files": ("sign.png", b"\x89PNG\r\n\x1a\n" + b"x" * 64,
                                     "image/png")}, headers=hd)
    assert r.status_code == 200, r.text
    assert client.post(f"/api/me/walkarounds/{run['id']}/submit",
                       json={"results": results},
                       headers=hr).status_code == 404
    r = client.post(f"/api/me/walkarounds/{run['id']}/submit",
                    json={"results": results}, headers=hd)
    assert r.status_code == 200, r.text
    assert r.json()["defects_created"] == 1
    with db.SessionLocal() as ses:
        d = ses.query(db.Defect).filter(db.Defect.source == "walkaround",
                                        db.Defect.unit == "412").one()
        assert d.driver == "Dale Ortiz" and "Left marker out" in d.detail
    assert client.post(f"/api/me/walksteps/{step['id']}/photos",
                       files={"files": ("b.jpg", jpg, "image/jpeg")},
                       headers=hd).status_code == 409
    hist = client.get("/api/me/walkarounds", headers=hd).json()["walkarounds"]
    assert [w["id"] for w in hist] == [run["id"]]
    assert client.get("/api/me/walkarounds",
                      headers=hb).json()["walkarounds"] == []
    assert client.get("/api/me/walkarounds",
                      headers=hr).json()["walkarounds"] == []
    view = client.get("/api/me/units/412", headers=hd).json()
    assert view["open_defects"] >= 1
    assert any("Left marker out" in d["detail"] for d in view["defects"])
    assert "work_orders" in view            # las ve, sin rutas para editarlas
    print("OK cada chofer ve y envía solo SUS walkarounds de SUS unidades")


def test_disconnect_and_leave():
    _loose_limits()
    org_b = STATE["org_b"]
    hb = _staff_headers("dispatcher", org_id=org_b)
    dale_b = next(d for d in client.get("/api/driver-app", headers=hb)
                  .json()["drivers"] if d["roster_name"] == D_B)
    # A no puede desconectar a un chofer de B.
    assert client.post(f"/api/driver-app/drivers/{dale_b['id']}/disconnect",
                       headers=_staff_headers()).status_code == 404
    assert client.post(f"/api/driver-app/drivers/{dale_b['id']}/disconnect",
                       headers=hb).status_code == 200
    tok = STATE["dale"]
    r = client.get("/api/me/units/D-220", headers=_h(tok, org_b))
    assert r.status_code == 403 and r.json()["code"] == "not_member"
    me = _me(tok)                          # queda un taller: se elige solo
    assert [x["name"] for x in me["shops"]] == [SHOP_A]
    assert me["shop"]["id"] == ORG
    assert client.get("/api/me/units/412", headers=_h(tok, ORG)).status_code == 200
    # Vuelve a B con otra invitación y se va él mismo.
    inv = _invite(D_B, headers=hb).json()
    assert client.post("/api/me/shops", json={"code": inv["code"]},
                       headers=_h(tok)).status_code == 200
    r = client.post(f"/api/me/shops/{org_b}/leave", headers=_h(tok))
    assert r.status_code == 200 and [x["id"] for x in r.json()["shops"]] == [ORG]
    assert client.post(f"/api/me/shops/{org_b}/leave",
                       headers=_h(tok)).status_code == 404
    print("OK desconectar o irse saca al chofer de ESE taller y nada más")


def test_plan_gating():
    _loose_limits()
    org_b = STATE["org_b"]
    hb = _staff_headers("dispatcher", org_id=org_b)
    inv = _invite(D_B, headers=hb).json()
    client.post("/api/me/shops", json={"code": inv["code"]},
                headers=_h(STATE["dale"]))
    code_b = client.get("/api/driver-app", headers=hb).json()["join"]["code"]
    plans.set_plan("pecos-shop", "basic")
    try:
        r = client.get("/api/driver-app", headers=hb)
        assert r.status_code == 403 and r.json()["code"] == "plan_required"
        assert r.json()["required_plan"] == "fleet"
        assert _invite(D_B, headers=hb).status_code == 403
        r = _join(code_b, "(312) 555-0171", name="Ana Ruiz")
        assert r.status_code == 403 and r.json()["code"] == "plan_required"
        me = _me(STATE["dale"], org_b)
        assert me["shop"]["available"] is False and me["shop"]["units"] == []
        assert next(x for x in me["shops"]
                    if x["id"] == org_b)["available"] is False
        r = client.get("/api/me/units/D-220", headers=_h(STATE["dale"], org_b))
        assert r.status_code == 403 and r.json()["code"] == "plan_required"
        # El otro taller (Fleet) sigue igual.
        assert client.get("/api/me/units/412",
                          headers=_h(STATE["dale"], ORG)).status_code == 200
        plans.set_plan("pecos-shop", "premium")
        assert client.get("/api/driver-app", headers=hb).status_code == 200
    finally:
        plans.set_plan("pecos-shop", "fleet")
    st = client.get("/api/auth/status", headers=_staff_headers()).json()
    assert "driver_app" in st["plan"]["features"]
    print("OK la app de chofer viene en Fleet y Premium, no en Basic")


def test_new_phone_with_many_shops_without_sms():
    """Sin SMS, un chofer con dos talleres cambia de teléfono: entra con la
    invitación de uno (solo ese taller) y vuelve a sumar el otro con un
    código del otro. Ningún código abre los datos de otro taller."""
    _loose_limits()
    org_b = STATE["org_b"]
    hb = _staff_headers("dispatcher", org_id=org_b)
    old = STATE["dale"]
    assert len(_me(old)["shops"]) == 2
    inv = _invite("Dale Ortiz").json()          # A: código para el teléfono nuevo
    r = _join(inv["code"], P_DALE)
    assert r.status_code == 200, r.text
    s = r.json()
    assert [x["id"] for x in s["shops"]] == [ORG]
    assert s["dropped"] == [SHOP_B]
    assert client.get("/api/me", headers=_h(old)).status_code == 401
    assert client.get("/api/me/units/D-220",
                      headers=_h(s["token"], org_b)).json()["code"] == "not_member"
    # B ya no lo ve conectado; con un código de B lo vuelve a sumar.
    assert client.get("/api/driver-app", headers=hb).json()["drivers"] == []
    inv_b = _invite(D_B, headers=hb).json()
    r = client.post("/api/me/shops", json={"code": inv_b["code"]},
                    headers=_h(s["token"]))
    assert r.status_code == 200
    assert {x["id"] for x in r.json()["shops"]} == {ORG, org_b}
    STATE["dale"] = s["token"]
    print("OK teléfono nuevo sin SMS: entra con un taller y suma los demás")


def test_with_sms():
    _loose_limits()
    SMS["on"] = True
    try:
        assert client.get("/api/driver/config").json()["sms"] is True
        r = _invite("Wes Calloway", phone=P_WES, send_sms=True)
        assert r.status_code == 200, r.text
        code = r.json()["code"]
        body = _last_sms(E_WES)
        assert code in body and "Reply STOP" in body
        # Con SMS, entrar con el código primero verifica el número.
        r = _join(code, P_WES)
        assert r.status_code == 200, r.text
        assert r.json()["otp"] is True and "token" not in r.json()
        real = _otp(E_WES)
        assert _verify(P_WES, "111111" if real != "111111" else "222222") \
            .status_code == 400
        r = _verify(P_WES, real)
        assert r.status_code == 200, r.text
        s = r.json()
        assert s["account"]["phone_verified"] is True
        wes_a = next(x for x in s["shops"] if x["id"] == ORG)
        assert wes_a["status"] == "active"
        # Wes ya tenía un pedido esperando en B (con el código público, sin
        # SMS): la cuenta es la misma, así que sigue ahí.
        assert {x["id"] for x in s["shops"]} == {ORG, STATE["org_b"]}
        # Con el número verificado, una invitación de B en un teléfono nuevo
        # entra a la MISMA cuenta (no hace falta el teléfono viejo).
        hb = _staff_headers("dispatcher", org_id=STATE["org_b"])
        inv = _invite(W_B, headers=hb).json()
        assert _join(inv["code"], P_WES).json()["otp"] is True
        s2 = _verify(P_WES, _otp(E_WES)).json()
        assert {x["id"]: x["status"] for x in s2["shops"]} == {
            ORG: "active", STATE["org_b"]: "active"}
        assert client.get("/api/me", headers=_h(s["token"])).status_code == 401
        # Entrar solo con el número.
        before = len(OUTBOX)
        r = client.post("/api/driver/login", json={"phone": P_WES})
        assert r.json() == {"sent": True, "phone": "•••-0144"}
        assert len(OUTBOX) == before + 1
        # Un número sin cuenta: misma respuesta y ningún SMS.
        r = client.post("/api/driver/login", json={"phone": "(312) 555-0199"})
        assert r.json() == {"sent": True, "phone": "•••-0199"}
        assert len(OUTBOX) == before + 1
        assert _verify("(312) 555-0199", "123456").status_code == 410
        s3 = _verify(P_WES, _otp(E_WES)).json()
        assert client.get("/api/me", headers=_h(s2["token"])).status_code == 401
        assert len(_me(s3["token"])["shops"]) == 2
        # 5 intentos y hay que pedir otro.
        client.post("/api/driver/login", json={"phone": P_WES})
        real = _otp(E_WES)
        wrong = "111111" if real != "111111" else "222222"
        for _ in range(5):
            assert _verify(P_WES, wrong).status_code == 400
        assert _verify(P_WES, real).status_code == 410
        # Vencido.
        client.post("/api/driver/login", json={"phone": P_WES})
        real = _otp(E_WES)
        with db.SessionLocal() as ses:
            row = ses.query(db.DriverOtp).filter_by(phone=E_WES).one()
            row.expires_at = datetime.now() - timedelta(seconds=1)
            ses.commit()
        assert _verify(P_WES, real).status_code == 410
        # Solo números de EE. UU. y Canadá reciben SMS.
        r = client.post("/api/driver/login", json={"phone": "+44 20 7946 0958"})
        assert r.status_code == 400 and r.json()["code"] == "not_textable"
        # La invitación de B cerró el pedido que Wes tenía esperando ahí.
        reqs = client.get("/api/driver-app", headers=hb).json()["requests"]
        assert not any(x["name"] == "Wes C." for x in reqs)
    finally:
        SMS["on"] = False
    r = client.post("/api/driver/login", json={"phone": P_WES})
    assert r.status_code == 409 and r.json()["code"] == "sms_off"
    assert client.get("/api/driver/config").json()["sms"] is False
    print("OK con SMS: número verificado, entrar por texto, vence e intentos")


def test_rate_limits():
    ratelimit._reset_all()
    ratelimit.DRIVER_SMS_PER_PHONE = 3
    ratelimit.DRIVER_SMS_PER_IP = 10
    ratelimit.DRIVER_VERIFY_PER_PHONE = 10
    ratelimit.DRIVER_VERIFY_PER_IP = 20
    codes = [_join("ZZZZ-ZZZZ", "(312) 555-0177").status_code
             for _ in range(4)]
    assert codes == [404, 404, 404, 429], codes
    # Otro formato del MISMO número cuenta igual.
    assert _join("ZZZZ-ZZZZ", "+1 312 555 0177").status_code == 429
    codes = [_verify("(312) 555-0178", "123456").status_code
             for _ in range(11)]
    assert codes[-1] == 429 and 429 not in codes[:10], codes
    # Probar códigos con sesión también tiene tope (por cuenta).
    h = _h(STATE["dale"])
    codes = [client.post("/api/me/shops", json={"code": "ZZZZ-ZZZZ"},
                         headers=h).status_code for _ in range(11)]
    assert codes[-1] == 429 and 429 not in codes[:10], codes
    _loose_limits()
    print("OK límites por teléfono, IP y cuenta")


# Choferes del roster del taller A para los nombres escritos a mano.
P_JAMES, E_JAMES = "(312) 555-0131", "+13125550131"
P_JAMES2, E_JAMES2 = "(312) 555-0132", "+13125550132"
P_JAMES3, E_JAMES3 = "(312) 555-0133", "+13125550133"
P_NORA, P_HANK, P_TESS = "(312) 555-0134", "(312) 555-0135", "(312) 555-0136"


def _roster_drivers(roster: str) -> list[dict]:
    """Choferes conectados al taller A como `roster`, se escriba como se
    escriba."""
    over = client.get("/api/driver-app", headers=_staff_headers()).json()
    return [d for d in over["drivers"]
            if d["roster_name"].casefold() == roster.casefold()]


def _request_to_join(phone: str, name: str) -> tuple[str, dict]:
    """Un pedido con el código del taller A: (token del chofer, el pedido)."""
    staff = _staff_headers()
    code = client.get("/api/driver-app", headers=staff).json()["join"]["code"]
    r = _join(code, phone, name=name)
    assert r.status_code == 200, r.text
    req = next(x for x in client.get("/api/driver-app", headers=staff)
               .json()["requests"] if x["name"] == name)
    return r.json()["token"], req


def test_roster_name_as_typed():
    """El nombre del roster escrito a mano (minúsculas, espacios de más)
    queda con la escritura del roster: de ese nombre exacto salen las
    unidades, y con él se cuenta "un teléfono por chofer del roster"."""
    _loose_limits()
    staff = _staff_headers()
    with _as_org(ORG):
        tms.save_driver("James Carter", {"company": "SUMMIT FREIGHT",
                                         "truck": "733", "trailer": "T-64"})
        tms.save_driver("Nora Whitfield", {"company": "SUMMIT FREIGHT",
                                           "truck": "845"})
    # Invitación: se guarda y se devuelve como lo tiene el roster.
    r = _invite("  james   carter ")
    assert r.status_code == 200, r.text
    inv = r.json()
    assert inv["invite"]["roster_name"] == "James Carter"
    assert inv["invite"]["name"] == "James Carter" and inv["replaces"] is False
    s1 = _join(inv["code"], P_JAMES).json()
    assert s1["shops"][0]["roster_name"] == "James Carter"
    assert _units(_me(s1["token"])) == ["733", "T-64"]
    # Otra escritura del mismo nombre es el MISMO chofer: avisa que reemplaza
    # y, al usarla en otro teléfono, el primero se desconecta.
    inv = _invite("JAMES CARTER").json()
    assert inv["invite"]["roster_name"] == "James Carter"
    assert inv["replaces"] is True
    s2 = _join(inv["code"], P_JAMES2).json()
    assert _me(s1["token"])["shops"] == []
    assert _units(_me(s2["token"])) == ["733", "T-64"]
    james = _roster_drivers("James Carter")
    assert [(d["roster_name"], d["phone"]) for d in james] == [
        ("James Carter", E_JAMES2)]
    # Y queda una sola invitación abierta por chofer, se escriba como sea.
    a = _invite("james carter").json()
    b = _invite("James  Carter").json()
    assert _join(a["code"], P_JAMES).status_code == 410
    open_inv = [i for i in client.get("/api/driver-app", headers=staff)
                .json()["invites"]
                if i["roster_name"].casefold() == "james carter"]
    assert [(i["id"], i["roster_name"]) for i in open_inv] == [
        (b["invite"]["id"], "James Carter")]
    client.post(f"/api/driver-app/invites/{b['invite']['id']}/decline",
                headers=staff)
    # Aprobación de un pedido: igual.
    tok, req = _request_to_join(P_NORA, "Nora W.")
    r = client.post(f"/api/driver-app/invites/{req['id']}/approve",
                    json={"roster_name": " nora  WHITFIELD "}, headers=staff)
    assert r.status_code == 200, r.text
    assert r.json()["invite"]["roster_name"] == "Nora Whitfield"
    me = _me(tok)
    assert me["shop"]["roster_name"] == "Nora Whitfield"
    assert _units(me) == ["845"]
    # Un nombre que el roster no tiene se sigue aceptando (texto libre),
    # como se escribió y sin los espacios de más: el chofer se conecta, sin
    # unidades. Con otra escritura sigue siendo el mismo chofer (una sola
    # invitación abierta, avisa que reemplaza).
    r = _invite("  Hank   Mercer ")
    assert r.status_code == 200, r.text
    hank = r.json()
    assert hank["invite"]["roster_name"] == "Hank Mercer"
    other = _invite("hank MERCER").json()
    assert other["invite"]["roster_name"] == "hank MERCER"
    assert _join(hank["code"], P_HANK).status_code == 410   # la reemplazó
    hank = _invite("Hank Mercer").json()
    assert _join(other["code"], P_HANK).status_code == 410  # y a esta también
    sh = _join(hank["code"], P_HANK).json()
    me = _me(sh["token"])
    assert me["shop"]["status"] == "active" and me["shop"]["units"] == []
    again = _invite("hank mercer").json()     # el chofer ya conectado
    assert again["invite"]["roster_name"] == "hank mercer"
    assert again["replaces"] is True
    client.post(f"/api/driver-app/invites/{again['invite']['id']}/decline",
                headers=staff)
    # El mismo acento en otra forma Unicode (al pegar el nombre desde otro
    # programa) es el mismo nombre.
    with _as_org(ORG):
        tms.save_driver("Jos\u00e9 Pe\u00f1a", {"company": "SUMMIT FREIGHT",
                                                "truck": "977"})
    pasted = unicodedata.normalize("NFD", "jos\u00e9  pe\u00f1a")
    assert pasted != "jos\u00e9  pe\u00f1a"
    inv = _invite(pasted).json()
    assert inv["invite"]["roster_name"] == "Jos\u00e9 Pe\u00f1a"
    # Una letra de ancho completo (teclado asiático) es la misma letra.
    assert driver_invites.roster_key("\uff2aames  Carter") == "james carter"
    client.post(f"/api/driver-app/invites/{inv['invite']['id']}/decline",
                headers=staff)
    # Con SMS y sin teléfono en el form, el del roster vivo se encuentra
    # aunque el nombre venga escrito distinto.
    real_roster = tms.list_drivers

    async def _fake_roster() -> list[dict]:
        return [{"name": "James Carter", "phone": P_JAMES3},
                {"name": "Nora Whitfield", "phone": ""}]

    tms.list_drivers = _fake_roster
    SMS["on"] = True
    try:
        r = _invite("james  carter", send_sms=True)
        assert r.status_code == 200, r.text
        assert r.json()["invite"]["phone"] == E_JAMES3
        assert r.json()["code"] in _last_sms(E_JAMES3)
        assert _invite("nora whitfield", send_sms=True).status_code == 400

        # Si dos choferes del roster coinciden con ese nombre, no se elige
        # un teléfono: hay que escribirlo.
        async def _twice() -> list[dict]:
            return [{"name": "James Carter", "phone": P_JAMES3},
                    {"name": "JAMES CARTER", "phone": P_JAMES}]

        tms.list_drivers = _twice
        sent = len(OUTBOX)
        twice = _invite("James Carter", send_sms=True)
        assert twice.status_code == 400, twice.text
        assert "more than one driver" in twice.json()["detail"], twice.text
        assert len(OUTBOX) == sent

        # Igual si el roster trae dos veces el mismo nombre exacto (el ELD
        # junta las empresas del taller) con teléfonos distintos...
        async def _same_name() -> list[dict]:
            return [{"name": "James Carter", "phone": P_JAMES3},
                    {"name": "James Carter", "phone": P_JAMES}]

        tms.list_drivers = _same_name
        assert _invite("James Carter", send_sms=True).status_code == 400
        assert len(OUTBOX) == sent

        # ...o una fila con teléfono y otra sin: no se sabe si es el mismo
        # chofer, así que tampoco se elige.
        async def _one_blank() -> list[dict]:
            return [{"name": "James Carter", "phone": P_JAMES3},
                    {"name": "JAMES CARTER", "phone": ""}]

        tms.list_drivers = _one_blank
        blank = _invite("James Carter", send_sms=True)
        assert blank.status_code == 400, blank.text
        assert "more than one driver" in blank.json()["detail"], blank.text
        assert len(OUTBOX) == sent

        # ...pero el mismo número con otro formato es un solo teléfono.
        async def _same_phone() -> list[dict]:
            return [{"name": "James Carter", "phone": P_JAMES3},
                    {"name": "James Carter", "phone": "312-555-0133"}]

        tms.list_drivers = _same_phone
        r = _invite("james carter", send_sms=True)
        assert r.status_code == 200, r.text
        assert r.json()["invite"]["phone"] == E_JAMES3
        assert len(OUTBOX) == sent + 1
        assert r.json()["code"] in _last_sms(E_JAMES3)
    finally:
        SMS["on"] = False
        tms.list_drivers = real_roster
    client.post(f"/api/driver-app/invites/{r.json()['invite']['id']}/decline",
                headers=staff)
    STATE["james"] = s2["token"]
    STATE["hank"] = sh["token"]
    print("OK el nombre del roster escrito a mano queda como en el roster")


def test_approve_asks_before_disconnecting():
    """Aprobar un pedido como un chofer del roster que ya está conectado
    desconecta al otro teléfono: el server no lo hace sin `replace`."""
    _loose_limits()
    staff = _staff_headers()
    old = STATE["james"]                       # James Carter, en P_JAMES2
    tok, req = _request_to_join(P_JAMES3, "J. Carter")
    approve = f"/api/driver-app/invites/{req['id']}/approve"
    r = client.post(approve, json={"roster_name": "james carter"},
                    headers=staff)
    assert r.status_code == 409 and r.json()["code"] == "roster_connected"
    assert "James Carter" in r.json()["detail"]
    # No cambió nada: el pedido sigue esperando y el otro teléfono conectado.
    over = client.get("/api/driver-app", headers=staff).json()
    assert [x["status"] for x in over["requests"]
            if x["id"] == req["id"]] == ["waiting"]
    assert [d["phone"] for d in _roster_drivers("James Carter")] == [E_JAMES2]
    assert _units(_me(old)) == ["733", "T-64"]
    assert _me(tok)["shop"]["status"] == "pending_approval"
    r = client.post(approve, json={"roster_name": "james carter",
                                   "replace": False}, headers=staff)
    assert r.status_code == 409 and r.json()["code"] == "roster_connected"
    # Con `replace` (el taller ya confirmó) hace lo de siempre.
    r = client.post(approve, json={"roster_name": "james carter",
                                   "replace": True}, headers=staff)
    assert r.status_code == 200, r.text
    assert r.json()["invite"]["roster_name"] == "James Carter"
    assert _me(old)["shops"] == []
    assert _units(_me(tok)) == ["733", "T-64"]
    assert [d["phone"] for d in _roster_drivers("James Carter")] == [E_JAMES3]
    # Un chofer del roster que nadie tiene conectado se aprueba sin
    # `replace`.
    with _as_org(ORG):
        tms.save_driver("Tess Navarro", {"company": "SUMMIT FREIGHT",
                                         "truck": "921"})
    tok, req = _request_to_join(P_TESS, "Tess N.")
    r = client.post(f"/api/driver-app/invites/{req['id']}/approve",
                    json={"roster_name": "Tess Navarro"}, headers=staff)
    assert r.status_code == 200, r.text
    assert _units(_me(tok)) == ["921"]
    print("OK aprobar como un chofer ya conectado pide confirmación")


P_HANK2, E_HANK2 = "(312) 555-0137", "+13125550137"
P_HANK3, E_HANK3 = "(312) 555-0138", "+13125550138"
P_IVY, P_IVY2, E_IVY2 = "(312) 555-0139", "(312) 555-0140", "+13125550140"
P_HANK4 = "(312) 555-0141"


def test_same_driver_under_any_spelling():
    """El mismo chofer del roster escrito de dos formas es UN chofer: ve sus
    unidades aunque su perfil del roster se haya escrito distinto (o se haya
    creado después), y nunca queda conectado en dos teléfonos."""
    _loose_limits()
    staff = _staff_headers()
    # Hank Mercer se conectó con el nombre escrito a mano, sin perfil. El
    # taller arma después su perfil, escrito de otra forma: ve su camión sin
    # que lo vuelvan a invitar.
    old = STATE["hank"]
    assert _me(old)["shop"]["units"] == []
    with _as_org(ORG):
        tms.save_driver("HANK MERCER", {"company": "SUMMIT FREIGHT",
                                        "truck": "950"})
    me = _me(old)
    assert _units(me) == ["950"] and me["shop"]["company"] == "SUMMIT FREIGHT"
    # Su inspección sale con el nombre del roster (el que el taller reconoce).
    r = client.post("/api/me/walkarounds", json={"unit": "950"},
                    headers=_h(old))
    assert r.status_code == 200, r.text
    assert r.json()["driver"] == "HANK MERCER"
    # Un código nuevo para él, escrito de una tercera forma: es el mismo
    # chofer (avisa que reemplaza) y queda con la escritura del perfil.
    inv = _invite("hank  mercer").json()
    assert inv["invite"]["roster_name"] == "HANK MERCER"
    assert inv["replaces"] is True
    # Un pedido aprobado como él tampoco lo desconecta sin `replace`.
    tok, req = _request_to_join(P_HANK3, "H. Mercer")
    approve = f"/api/driver-app/invites/{req['id']}/approve"
    r = client.post(approve, json={"roster_name": "Hank Mercer"},
                    headers=staff)
    assert r.status_code == 409 and r.json()["code"] == "roster_connected"
    assert "HANK MERCER" in r.json()["detail"]
    assert _units(_me(old)) == ["950"]
    # Al usar el código en otro teléfono, el primero se desconecta: un solo
    # teléfono para ese chofer, se haya escrito como se haya escrito.
    s2 = _join(inv["code"], P_HANK2).json()
    assert _me(old)["shops"] == []
    assert _units(_me(s2["token"])) == ["950"]
    assert [(d["roster_name"], d["phone"])
            for d in _roster_drivers("hank mercer")] == [
        ("HANK MERCER", E_HANK2)]
    # Y con `replace` el pedido pasa a ser ese chofer.
    r = client.post(approve, json={"roster_name": "Hank Mercer",
                                   "replace": True}, headers=staff)
    assert r.status_code == 200, r.text
    assert r.json()["invite"]["roster_name"] == "HANK MERCER"
    assert _me(s2["token"])["shops"] == []
    assert _units(_me(tok)) == ["950"]
    assert [(d["roster_name"], d["phone"])
            for d in _roster_drivers("hank mercer")] == [
        ("HANK MERCER", E_HANK3)]
    # Dos perfiles que solo difieren en mayúsculas: no se adivina cuál es.
    # El nombre queda como vino y el chofer, sin unidades, hasta que el
    # taller lo escribe igual que uno de los dos.
    with _as_org(ORG):
        tms.save_driver("Ivy Lang", {"company": "SUMMIT FREIGHT",
                                     "truck": "961"})
        tms.save_driver("IVY LANG", {"company": "SUMMIT FREIGHT",
                                     "truck": "962"})
    inv = _invite("ivy lang").json()
    assert inv["invite"]["roster_name"] == "ivy lang"
    assert inv["replaces"] is False
    s1 = _join(inv["code"], P_IVY).json()
    me = _me(s1["token"])
    assert me["shop"]["status"] == "active" and me["shop"]["units"] == []
    inv = _invite("IVY LANG").json()
    assert inv["invite"]["roster_name"] == "IVY LANG"
    assert inv["replaces"] is True              # sigue siendo un solo teléfono
    s2 = _join(inv["code"], P_IVY2).json()
    assert _me(s1["token"])["shops"] == []
    assert _units(_me(s2["token"])) == ["962"]
    assert [(d["roster_name"], d["phone"])
            for d in _roster_drivers("ivy lang")] == [("IVY LANG", E_IVY2)]
    # Nada de esto cruza talleres: en el taller B "hank mercer" es otro
    # chofer. No toma la escritura ni el camión del de A, no lo desconecta
    # y no le cierra su invitación abierta.
    hb = _staff_headers("dispatcher", org_id=_org_b())
    mine = _invite("Hank Mercer").json()
    assert mine["invite"]["roster_name"] == "HANK MERCER"
    inv = _invite("hank mercer", headers=hb).json()
    assert inv["invite"]["roster_name"] == "hank mercer"
    assert inv["replaces"] is False
    sb = _join(inv["code"], P_HANK4).json()
    assert _me(sb["token"])["shop"]["units"] == []
    # Lo mismo sin un taller en el contexto, donde el único filtro que queda
    # es el org_id explícito de cada consulta.
    assert tenant.get_current_org() is None
    with db.SessionLocal() as s:
        assert driver_invites._roster_name(
            s, _org_b(), "hank mercer") == "hank mercer"
        b_user = s.query(db.User).filter(
            db.User.org_id == _org_b(), db.User.role == "driver",
            db.User.driver_key == "hank mercer").one()
        s.expunge(b_user)
    assert driver_portal._assignment(b_user) == ([], "")
    # Cuando el taller B le arma su perfil, escrito de otra forma, ve su
    # camión: el perfil de A ("HANK MERCER") no cuenta como un segundo
    # perfil que coincide, aunque tampoco haya un taller en el contexto.
    with _as_org(_org_b()):
        tms.save_driver("Hank Mercer", {"company": "Acme", "truck": "B-17"})
    assert tenant.get_current_org() is None
    assert driver_portal._assignment(b_user) == (
        [{"unit": "B-17", "kind": "truck"}], "Acme")
    assert _units(_me(sb["token"])) == ["B-17"]
    assert _units(_me(tok)) == ["950"]
    assert mine["invite"]["id"] in [
        i["id"] for i in client.get("/api/driver-app", headers=staff)
        .json()["invites"]]
    client.post(f"/api/driver-app/invites/{mine['invite']['id']}/decline",
                headers=staff)
    print("OK el mismo chofer escrito de dos formas es un solo chofer")


def test_purge():
    now = datetime.now()
    with db.SessionLocal() as s:
        def inv(kind, status, age_days, expires_days=None):
            row = db.DriverInvite(
                org_id=ORG, kind=kind, status=status, roster_name="Old Driver",
                phone="", name="Old Driver", token_hash="",
                created_at=now - timedelta(days=age_days),
                expires_at=(now - timedelta(days=expires_days)
                            if expires_days is not None else None))
            s.add(row)
            return row
        old_closed = inv("invite", "accepted", 120, 113)
        old_rejected = inv("request", "rejected", 95)
        recent_closed = inv("invite", "revoked", 10, 3)
        old_expired_open = inv("invite", "pending", 200, 193)
        old_waiting = inv("request", "waiting", 200)
        s.add(db.DriverOtp(phone="+13125550188", purpose="login", otp_hash="x",
                           attempts=0, expires_at=now - timedelta(minutes=1),
                           created_at=now - timedelta(minutes=11)))
        s.commit()
        ids = {k: v.id for k, v in {
            "old_closed": old_closed, "old_rejected": old_rejected,
            "recent_closed": recent_closed,
            "old_expired_open": old_expired_open,
            "old_waiting": old_waiting}.items()}
    assert driver_invites.purge(days=0) == 0     # 0 = nunca
    with db.SessionLocal() as s:
        assert s.query(db.DriverOtp).filter_by(phone="+13125550188").count() == 0
        assert s.query(db.DriverInvite).filter(
            db.DriverInvite.id.in_(ids.values())).count() == 5
    assert driver_invites.purge(days=90) >= 3
    with db.SessionLocal() as s:
        left = {i.id for i in s.query(db.DriverInvite).filter(
            db.DriverInvite.id.in_(ids.values()))}
    assert left == {ids["recent_closed"], ids["old_waiting"]}, left
    print("OK las invitaciones cerradas se borran a los N días")


def test_drivers_hidden_from_users():
    users = client.get("/api/auth/users", headers=_staff_headers("admin"))
    assert users.status_code == 200, users.text
    data = users.json()
    rows = data["users"] if isinstance(data, dict) else data
    assert rows and all(u["role"] != "driver" for u in rows)
    with db.SessionLocal() as s:
        drv_id = s.query(db.User).filter(db.User.role == "driver").first().id
    with _as_org(ORG):
        try:
            auth.update_user(drv_id, {"password": "new-password-1"}, 0)
            raise AssertionError("un chofer no recibe contraseña desde Users")
        except ValueError:
            pass
    print("OK los choferes no aparecen ni se editan en Settings -> Users")


def test_alembic_migration():
    """e1f2a3b4c5d6 sube y baja limpia sobre la de las llantas."""
    path = _TMP / "alembic.db"
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{path.as_posix()}"
    env["FLEET_SKIP_DB_INIT"] = "1"
    ini = str(_BACKEND / "alembic.ini")

    def alembic(*args):
        out = subprocess.run(
            [sys.executable, "-m", "alembic", "-c", ini, *args],
            cwd=_BACKEND, env=env, capture_output=True, text=True,
            timeout=180)
        assert out.returncode == 0, out.stderr[-2000:]

    def cols(table):
        con = sqlite3.connect(path)
        out = {r[1] for r in con.execute(f'PRAGMA table_info("{table}")')}
        con.close()
        return out

    alembic("upgrade", "d0e1f2a3b4c5")
    assert "driver_account_id" not in cols("user")
    assert not cols("driver_invite") and not cols("driver_account")
    alembic("upgrade", "e1f2a3b4c5d6")
    assert {"driver_key", "driver_account_id"} <= cols("user")
    assert {"phone", "token_version", "phone_verified_at"} <= cols(
        "driver_account")
    assert {"kind", "status", "token_hash"} <= cols("driver_invite")
    assert "otp_hash" not in cols("driver_invite")
    assert {"otp_hash", "attempts", "expires_at"} <= cols("driver_otp")
    assert "user_id" in cols("walkaround")
    alembic("downgrade", "d0e1f2a3b4c5")
    assert "driver_account_id" not in cols("user")
    assert not cols("driver_invite") and not cols("driver_account")
    assert not cols("driver_otp") and "user_id" not in cols("walkaround")
    print("OK migración Alembic: sube y baja")


def test_dev_sqlite_from_first_draft():
    """Una SQLite de desarrollo que probó el primer borrador (códigos SMS en
    driver_invite, choferes sin cuenta) se pone al día sola al arrancar."""
    path = _TMP / "draft.db"
    con = sqlite3.connect(path)
    con.execute("CREATE TABLE driver_invite (id INTEGER PRIMARY KEY, "
                "org_id INTEGER, kind VARCHAR(8) NOT NULL, status VARCHAR(12) "
                "NOT NULL, roster_name VARCHAR(128) NOT NULL, phone "
                "VARCHAR(20) NOT NULL, name VARCHAR(120) NOT NULL, token_hash "
                "VARCHAR(64) NOT NULL, otp_hash VARCHAR(64) NOT NULL, "
                "otp_expires_at DATETIME, otp_attempts INTEGER NOT NULL, "
                "created_by INTEGER, created_at DATETIME NOT NULL, expires_at "
                "DATETIME, user_id INTEGER)")
    con.commit()
    con.close()
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{path.as_posix()}"
    env.pop("FLEET_SKIP_DB_INIT", None)
    out = subprocess.run([sys.executable, "-c", "import app.db"], cwd=_BACKEND,
                         env=env, capture_output=True, text=True, timeout=180)
    assert out.returncode == 0, out.stderr[-2000:]
    con = sqlite3.connect(path)
    inv_cols = {r[1] for r in con.execute("PRAGMA table_info(driver_invite)")}
    user_cols = {r[1] for r in con.execute('PRAGMA table_info("user")')}
    con.close()
    assert "otp_hash" not in inv_cols and "token_hash" in inv_cols
    assert {"driver_key", "driver_account_id"} <= user_cols
    print("OK una SQLite de desarrollo del primer borrador se pone al día")


if __name__ == "__main__":
    test_invite_codes_for_sharing()
    test_join_with_invite_code()
    test_driver_is_fenced()
    test_shop_code_request_and_approval()
    test_decline_and_code_controls()
    test_one_account_many_shops_without_sms()
    test_new_phone_with_a_code()
    test_walkaround_ownership()
    test_disconnect_and_leave()
    test_plan_gating()
    test_new_phone_with_many_shops_without_sms()
    test_with_sms()
    test_rate_limits()
    test_roster_name_as_typed()
    test_approve_asks_before_disconnecting()
    test_same_driver_under_any_spelling()
    test_purge()
    test_drivers_hidden_from_users()
    test_alembic_migration()
    test_dev_sqlite_from_first_draft()
    print("\nALL DRIVER APP TESTS PASSED")
