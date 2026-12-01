# -*- coding: utf-8 -*-
"""Tests de la app de choferes por invitación (v2.23, docs/APP-MOVIL.md §3).

`python backend/tests/test_driver_invites.py`. DB SQLite temporal fresca, sin
red: el envío de SMS se reemplaza por un buzón en memoria (nunca sale un SMS
real aunque la máquina tenga Twilio configurado). Las pruebas HTTP pasan por
la app real (middleware incluido) con TestClient.

Lo que NO hay que perder:
  - A (link): el taller invita desde el roster; el link solo sirve con el
    teléfono al que se mandó; el código SMS lo canjea por una sesión de
    chofer conectada a ese chofer del roster (sus unidades salen de ahí);
  - B (código del taller): el chofer verifica su número y queda ESPERANDO
    aprobación (sin unidades); el taller lo aprueba emparejándolo con el
    roster, o lo rechaza y su sesión muere;
  - el chofer solo usa /api/me/*: el resto de la API le da 403, lectura
    incluida; solo ve y envía SUS walkarounds, solo de SUS unidades;
  - código SMS: vence, 5 intentos y hay que pedir otro; pedir y probar
    códigos tiene límite por teléfono e IP; entrar con un número
    desconocido no revela nada;
  - desconectar invalida la sesión del teléfono; un teléfono nuevo para el
    mismo chofer reemplaza al anterior;
  - nada cruza organizaciones; teléfonos enmascarados sin pii.view;
  - los choferes no aparecen en Settings → Users ni se editan desde ahí;
  - la migración Alembic sube y baja limpia.
"""
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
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
    auth, driver_invites, evidence, org_config, permissions, ratelimit,
    sms_service, tenant, tms, workflows,
)
from app.main import app                              # noqa: E402

ORG = db.default_org_id()
client = TestClient(app)        # sin `with`: no arranca el loop de alertas
evidence.UPLOADS_DIR = _TMP / "uploads"
sms_service.SETTINGS_PATH = _TMP / "no-twilio.json"   # por las dudas

# ----- Buzón de SMS (reemplaza el envío real) --------------------------------

OUTBOX: list[tuple[str, str]] = []


def _fake_send(phone: str, body: str) -> dict:
    OUTBOX.append((phone, body))
    return {"ok": True, "simulated": True, "error": ""}


driver_invites._send_sms = _fake_send


def _last_sms(phone: str) -> str:
    for to, body in reversed(OUTBOX):
        if to == phone:
            return body
    raise AssertionError(f"no SMS to {phone}")


def _otp(phone: str) -> str:
    return re.match(r"(\d{6}) is your Rigsmith code", _last_sms(phone)).group(1)


def _link_token(phone: str) -> str:
    return re.search(r"[?&]t=([A-Za-z0-9_-]+)", _last_sms(phone)).group(1)


# ----- Datos ficticios -----------------------------------------------------------

P_DALE, E_DALE = "(312) 555-0142", "+13125550142"
P_ROSA, E_ROSA = "(312) 555-0143", "+13125550143"
P_WES, E_WES = "(312) 555-0144", "+13125550144"
P_NEW, E_NEW = "(312) 555-0150", "+13125550150"


@contextmanager
def _as_org(org_id: int):
    token = tenant.set_current_org(org_id)
    try:
        yield
    finally:
        tenant.reset_current_org(token)


with _as_org(ORG):
    org_config.save({"shop": {"name": "Brazos Diesel Works"}})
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


def _loose_limits() -> None:
    ratelimit._reset_all()
    ratelimit.DRIVER_SMS_PER_PHONE = 1000
    ratelimit.DRIVER_SMS_PER_IP = 1000
    ratelimit.DRIVER_VERIFY_PER_PHONE = 1000
    ratelimit.DRIVER_VERIFY_PER_IP = 1000


def _join(**body):
    return client.post("/api/driver/join", json=body)


def _verify(phone: str, code: str):
    return client.post("/api/driver/verify", json={"phone": phone,
                                                    "code": code})


def _invite(roster_name: str, phone: str, role: str = "dispatcher"):
    return client.post("/api/driver-app/invites",
                       json={"roster_name": roster_name, "phone": phone},
                       headers=_staff_headers(role))


def _connect_by_link(roster_name: str, phone: str, e164: str) -> str:
    """Camino A completo; devuelve el token de sesión del chofer."""
    r = _invite(roster_name, phone)
    assert r.status_code == 200, r.text
    tok = _link_token(e164)
    assert _join(phone=phone, t=tok).status_code == 200
    r = _verify(phone, _otp(e164))
    assert r.status_code == 200, r.text
    return r.json()["token"]


# ----- Tests ----------------------------------------------------------------------

def test_driver_role_guards():
    try:
        auth.create_user("X", "x-driver", "password-123", role="driver")
        raise AssertionError("un chofer no se crea con contraseña")
    except ValueError:
        pass
    m = permissions.matrix(ORG)
    assert "driver" not in m["roles"], m["roles"]
    print("OK el rol chofer no se crea a mano ni se edita en la matriz")


def test_link_invite_flow():
    _loose_limits()
    # Solo quien edita el roster invita.
    assert _invite("Dale Ortiz", P_DALE, role="viewer").status_code == 403
    assert _invite("Dale Ortiz", P_DALE, role="mechanic").status_code == 403
    r = _invite("Dale Ortiz", P_DALE)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["invite"]["status"] == "pending"
    assert out["link"].startswith("rigsmith://join?t=")
    body = _last_sms(E_DALE)
    assert "Brazos Diesel Works invited you" in body and out["link"] in body
    tok = _link_token(E_DALE)
    # El link no sirve con otro teléfono.
    r = _join(phone=P_ROSA, t=tok)
    assert r.status_code == 400 and "different phone" in r.json()["detail"]
    r = _join(phone=P_DALE, t=tok)
    assert r.status_code == 200, r.text
    assert r.json()["shop"] == "Brazos Diesel Works"
    otp = _otp(E_DALE)
    wrong = "000000" if otp != "000000" else "111111"
    assert _verify(P_DALE, wrong).status_code == 400
    r = _verify(P_DALE, otp)
    assert r.status_code == 200, r.text
    sess = r.json()
    assert sess["status"] == "active" and sess["user"]["role"] == "driver"
    # El mismo código y el mismo link no sirven dos veces.
    assert _verify(P_DALE, otp).status_code == 410
    assert _join(phone=P_DALE, t=tok).status_code == 410
    me = client.get("/api/me", headers=_bearer(sess["token"]))
    assert me.status_code == 200, me.text
    me = me.json()
    assert me["status"] == "active" and me["shop"] == "Brazos Diesel Works"
    assert [u["unit"] for u in me["units"]] == ["412", "T-88"], me["units"]
    assert me["units"][1]["kind"] == "trailer"
    assert me["user"]["phone"] == "•••-0142"
    print("OK A: link por SMS -> código -> chofer conectado con sus unidades")


def test_driver_is_fenced():
    _loose_limits()
    tok = _connect_by_link("Wes Calloway", P_WES, E_WES)
    h = _bearer(tok)
    for method, path in (("get", "/api/fleet"), ("get", "/api/tms/drivers"),
                         ("get", "/api/workorders"), ("get", "/api/driver-app"),
                         ("post", "/api/walkarounds"),
                         ("get", "/api/walkarounds/recent")):
        r = getattr(client, method)(path, headers=h)
        assert r.status_code == 403, (path, r.status_code, r.text)
        assert r.json().get("code") == "driver_only", r.text
    # El personal no usa las rutas del chofer.
    r = client.get("/api/me", headers=_staff_headers("admin"))
    assert r.status_code == 403
    # Una unidad que no es suya.
    r = client.get("/api/me/units/507", headers=h)
    assert r.status_code == 403
    r = client.get("/api/me/units/618", headers=h)
    assert r.status_code == 200, r.text
    view = r.json()
    assert view["layout"]["walk"], "trae el layout de ejes"
    assert "pm" in view and "dot" in view and "work_orders" in view
    print("OK el chofer solo usa /api/me (403 driver_only en el resto)")


def test_code_request_and_approval():
    _loose_limits()
    join = client.get("/api/driver-app", headers=_staff_headers()).json()["join"]
    assert re.fullmatch(r"BRAZ-[A-Z2-9]{5}", join["code"]), join
    assert join["enabled"] and join["link"].endswith(f"code={join['code']}")
    # Sin nombre no se pide.
    r = _join(phone=P_ROSA, code=join["code"])
    assert r.status_code == 400 and "name" in r.json()["detail"]
    r = _join(phone=P_ROSA, code="nope-0000")
    assert r.status_code == 404
    r = _join(phone=P_ROSA, code=join["code"].lower().replace("-", " "),
              name="Rosa Q.")
    assert r.status_code == 200, r.text
    r = _verify(P_ROSA, _otp(E_ROSA))
    assert r.status_code == 200, r.text
    sess = r.json()
    assert sess["status"] == "pending_approval"
    h = _bearer(sess["token"])
    me = client.get("/api/me", headers=h).json()
    assert me["status"] == "pending_approval" and me["units"] == []
    r = client.post("/api/me/walkarounds", json={"unit": "507"}, headers=h)
    assert r.status_code == 403 and "approved" in r.json()["detail"]
    over = client.get("/api/driver-app", headers=_staff_headers()).json()
    req = next(x for x in over["requests"] if x["name"] == "Rosa Q.")
    assert req["phone"] == E_ROSA                  # dispatcher ve PII
    # Un viewer ve el teléfono enmascarado y no puede aprobar.
    over_v = client.get("/api/driver-app",
                        headers=_staff_headers("viewer")).json()
    assert over_v["requests"][0]["phone"] == "•••-0143"
    r = client.post(f"/api/driver-app/invites/{req['id']}/approve",
                    json={"roster_name": "Rosa Quintero"},
                    headers=_staff_headers("viewer"))
    assert r.status_code == 403
    r = client.post(f"/api/driver-app/invites/{req['id']}/approve",
                    json={"roster_name": "Rosa Quintero"},
                    headers=_staff_headers())
    assert r.status_code == 200, r.text
    assert "approved you" in _last_sms(E_ROSA)
    me = client.get("/api/me", headers=h).json()
    assert me["status"] == "active"
    assert [u["unit"] for u in me["units"]] == ["507", "T-91"]
    # Ya no está en pedidos: está en choferes conectados.
    over = client.get("/api/driver-app", headers=_staff_headers()).json()
    assert not any(x["id"] == req["id"] for x in over["requests"])
    assert any(d["roster_name"] == "Rosa Quintero" for d in over["drivers"])
    print("OK B: código del taller -> espera aprobación -> aprobado")


def test_decline_kills_session_and_code_controls():
    _loose_limits()
    join = client.get("/api/driver-app", headers=_staff_headers()).json()["join"]
    assert _join(phone=P_NEW, code=join["code"],
                 name="Someone Else").status_code == 200
    sess = _verify(P_NEW, _otp(E_NEW)).json()
    h = _bearer(sess["token"])
    assert client.get("/api/me", headers=h).status_code == 200
    over = client.get("/api/driver-app", headers=_staff_headers()).json()
    req = next(x for x in over["requests"] if x["name"] == "Someone Else")
    r = client.post(f"/api/driver-app/invites/{req['id']}/decline",
                    headers=_staff_headers())
    assert r.status_code == 200 and r.json()["invite"]["status"] == "rejected"
    assert client.get("/api/me", headers=h).status_code == 401
    # Apagar el código: deja de servir. Rotarlo: el viejo deja de servir.
    r = client.post("/api/driver-app/join-code", json={"enabled": False},
                    headers=_staff_headers())
    assert r.status_code == 200 and r.json()["enabled"] is False
    assert _join(phone=P_NEW, code=join["code"],
                 name="Someone Else").status_code == 404
    r = client.post("/api/driver-app/join-code",
                    json={"enabled": True, "rotate": True},
                    headers=_staff_headers())
    new_code = r.json()["code"]
    assert new_code != join["code"]
    assert _join(phone=P_NEW, code=join["code"],
                 name="Someone Else").status_code == 404
    assert _join(phone=P_NEW, code=new_code,
                 name="Someone Else").status_code == 200
    # Rotar el código no toca a los choferes ya conectados (Rosa sigue).
    print("OK rechazar mata la sesión; apagar/rotar el código corta pedidos")


def test_phone_only_login_no_enumeration():
    _loose_limits()
    before = len(OUTBOX)
    r = _join(phone="(312) 555-0199")
    assert r.status_code == 200 and r.json() == {
        "sent": True, "phone": "•••-0199", "shop": None}
    assert len(OUTBOX) == before, "a un número desconocido no le sale SMS"
    # Dale ya está conectado: entrar solo con el número.
    r = _join(phone=P_DALE)
    assert r.status_code == 200 and r.json()["shop"] is None
    assert len(OUTBOX) == before + 1
    r = _verify(P_DALE, _otp(E_DALE))
    assert r.status_code == 200 and r.json()["status"] == "active"
    assert client.get("/api/me",
                      headers=_bearer(r.json()["token"])).status_code == 200
    print("OK volver a entrar con el número; desconocido = misma respuesta")


def test_otp_expiry_and_attempts():
    _loose_limits()
    assert _join(phone=P_DALE).status_code == 200
    otp = _otp(E_DALE)
    wrong = "000000" if otp != "000000" else "111111"
    for _ in range(driver_invites.OTP_MAX_ATTEMPTS):
        assert _verify(P_DALE, wrong).status_code == 400
    # Agotados los intentos, ni el correcto sirve: hay que pedir otro.
    assert _verify(P_DALE, otp).status_code == 410
    assert _join(phone=P_DALE).status_code == 200
    otp = _otp(E_DALE)
    with db.SessionLocal() as s:
        for inv in s.query(db.DriverInvite).filter(
                db.DriverInvite.phone == E_DALE,
                db.DriverInvite.status == "pending").all():
            inv.otp_expires_at = datetime.now() - timedelta(seconds=1)
        s.commit()
    assert _verify(P_DALE, otp).status_code == 410
    print("OK el código vence y se quema a los 5 intentos")


def test_rate_limits():
    ratelimit._reset_all()
    ratelimit.DRIVER_SMS_PER_PHONE = 3
    ratelimit.DRIVER_SMS_PER_IP = 10
    ratelimit.DRIVER_VERIFY_PER_PHONE = 10
    ratelimit.DRIVER_VERIFY_PER_IP = 20
    codes = [_join(phone="(312) 555-0177").status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429], codes
    # Otro formato del MISMO número cuenta igual.
    assert _join(phone="+1 312 555 0177").status_code == 429
    codes = [_verify("(312) 555-0178", "123456").status_code
             for _ in range(11)]
    assert codes[-1] == 429 and 429 not in codes[:10], codes
    _loose_limits()
    print("OK límites por teléfono para pedir y probar códigos")


def test_walkaround_ownership():
    _loose_limits()
    tok_d = _verify(P_DALE, (_join(phone=P_DALE), _otp(E_DALE))[1]).json()
    hd = _bearer(tok_d["token"])
    tok_r = _verify(P_ROSA, (_join(phone=P_ROSA), _otp(E_ROSA))[1]).json()
    hr = _bearer(tok_r["token"])
    # Solo sobre SUS unidades.
    r = client.post("/api/me/walkarounds", json={"unit": "507"}, headers=hd)
    assert r.status_code == 403
    r = client.post("/api/me/walkarounds", json={"unit": "412"}, headers=hd)
    assert r.status_code == 200, r.text
    run = r.json()
    assert run["driver"] == "Dale Ortiz" and run["company"] == "SUMMIT FREIGHT"
    # Rosa no la ve, no le sube fotos y no la envía.
    assert client.get(f"/api/me/walkarounds/{run['id']}",
                      headers=hr).status_code == 404
    step = run["steps"][0]
    jpg = b"\xff\xd8\xff\xe0" + b"x" * 64
    files = {"files": ("a.jpg", jpg, "image/jpeg")}
    assert client.post(f"/api/me/walksteps/{step['id']}/photos",
                       files=files, headers=hr).status_code == 404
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
    sign = s[4]
    r = client.post(f"/api/me/walksteps/{sign['id']}/photos",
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
    # Corrida cerrada: no más fotos.
    assert client.post(f"/api/me/walksteps/{step['id']}/photos",
                       files={"files": ("b.jpg", jpg, "image/jpeg")},
                       headers=hd).status_code == 409
    hist = client.get("/api/me/walkarounds", headers=hd).json()["walkarounds"]
    assert [w["id"] for w in hist] == [run["id"]]
    assert client.get("/api/me/walkarounds",
                      headers=hr).json()["walkarounds"] == []
    view = client.get("/api/me/units/412", headers=hd).json()
    assert view["open_defects"] >= 1
    assert any("Left marker out" in d["detail"] for d in view["defects"])
    print("OK cada chofer ve y envía solo SUS walkarounds de SUS unidades")


def test_disconnect_and_phone_change():
    _loose_limits()
    tok = _verify(P_DALE, (_join(phone=P_DALE), _otp(E_DALE))[1]).json()
    h_old = _bearer(tok["token"])
    over = client.get("/api/driver-app", headers=_staff_headers()).json()
    dale = next(d for d in over["drivers"] if d["roster_name"] == "Dale Ortiz")
    # Re-invitar al mismo número conectado no tiene sentido.
    assert _invite("Dale Ortiz", P_DALE).status_code == 409
    # Teléfono nuevo: la invitación avisa que reemplaza y, al aceptarla,
    # el teléfono viejo queda desconectado.
    r = _invite("Dale Ortiz", P_NEW)
    assert r.status_code == 200 and r.json()["replaces"] is True
    assert _join(phone=P_NEW, t=_link_token(E_NEW)).status_code == 200
    new = _verify(P_NEW, _otp(E_NEW)).json()
    assert client.get("/api/me", headers=h_old).status_code == 401
    h_new = _bearer(new["token"])
    assert client.get("/api/me", headers=h_new).json()["units"][0]["unit"] == "412"
    # Desconectar desde Settings mata la sesión del teléfono.
    over = client.get("/api/driver-app", headers=_staff_headers()).json()
    dale = next(d for d in over["drivers"] if d["roster_name"] == "Dale Ortiz")
    assert dale["phone"] == E_NEW
    r = client.post(f"/api/driver-app/drivers/{dale['id']}/disconnect",
                    headers=_staff_headers())
    assert r.status_code == 200, r.text
    assert client.get("/api/me", headers=h_new).status_code == 401
    over = client.get("/api/driver-app", headers=_staff_headers()).json()
    assert not any(d["roster_name"] == "Dale Ortiz" for d in over["drivers"])
    # Volver a entrar con el número desconectado: nada (sin SMS).
    before = len(OUTBOX)
    assert _join(phone=P_NEW).status_code == 200
    assert len(OUTBOX) == before
    print("OK desconectar y cambio de teléfono invalidan la sesión vieja")


def test_cross_org_isolation():
    _loose_limits()
    with db.SessionLocal() as s:
        org_b = db.Organization(slug="other-shop", name="Other Shop",
                                active=True, created_at=datetime.now())
        s.add(org_b)
        s.commit()
        org_b_id = org_b.id
    hb = _staff_headers("dispatcher", org_id=org_b_id)
    code_a = client.get("/api/driver-app",
                        headers=_staff_headers()).json()["join"]["code"]
    assert _join(phone=P_WES, code=code_a, name="Wes C.").status_code == 200
    # Wes ya es chofer de A → es un re-ingreso, no un pedido nuevo.
    assert _verify(P_WES, _otp(E_WES)).json()["status"] == "active"
    over_a = client.get("/api/driver-app", headers=_staff_headers()).json()
    over_b = client.get("/api/driver-app", headers=hb).json()
    assert over_b["drivers"] == [] and over_b["requests"] == []
    assert over_b["join"]["code"] != code_a
    wes = next(d for d in over_a["drivers"] if d["roster_name"] == "Wes Calloway")
    # El taller B no puede desconectar ni aprobar nada de A.
    assert client.post(f"/api/driver-app/drivers/{wes['id']}/disconnect",
                       headers=hb).status_code == 404
    assert _join(phone="(312) 555-0161", code=code_a,
                 name="Nina Park").status_code == 200
    _verify("(312) 555-0161", _otp("+13125550161"))
    req = next(x for x in client.get("/api/driver-app",
                                     headers=_staff_headers()).json()["requests"]
               if x["name"] == "Nina Park")
    assert client.post(f"/api/driver-app/invites/{req['id']}/approve",
                       json={"roster_name": "Nina Park"},
                       headers=hb).status_code == 404
    print("OK nada cruza organizaciones")


def test_drivers_hidden_from_users():
    users = client.get("/api/auth/users", headers=_staff_headers("admin"))
    assert users.status_code == 200, users.text
    data = users.json()
    rows = data["users"] if isinstance(data, dict) else data
    assert rows and all(u["role"] != "driver" for u in rows)
    with db.SessionLocal() as s:
        drv = s.query(db.User).filter(db.User.role == "driver").first()
        drv_id = drv.id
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
    assert "phone" not in cols("user") and not cols("driver_invite")
    alembic("upgrade", "e1f2a3b4c5d6")
    assert {"phone", "driver_key"} <= cols("user")
    assert {"kind", "status", "token_hash", "otp_hash"} <= cols("driver_invite")
    assert "user_id" in cols("walkaround")
    alembic("downgrade", "d0e1f2a3b4c5")
    assert "phone" not in cols("user") and not cols("driver_invite")
    assert "user_id" not in cols("walkaround")
    print("OK migración Alembic: sube y baja")


if __name__ == "__main__":
    test_driver_role_guards()
    test_link_invite_flow()
    test_driver_is_fenced()
    test_code_request_and_approval()
    test_decline_kills_session_and_code_controls()
    test_phone_only_login_no_enumeration()
    test_otp_expiry_and_attempts()
    test_rate_limits()
    test_walkaround_ownership()
    test_disconnect_and_phone_change()
    test_cross_org_isolation()
    test_drivers_hidden_from_users()
    test_alembic_migration()
    print("\nALL DRIVER INVITE TESTS PASSED")
