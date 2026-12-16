# -*- coding: utf-8 -*-
"""Tests de la fase 2b de la fusión DVIR + walkaround (las corridas y sus
fotos), del permiso dvir.inspect (D8) y de "Entered by".

`python backend/tests/test_dvir_corridas.py`. SQLite temporal fresca y el
ELD de demo. Datos ficticios: los talleres Brazos Diesel Works, Northline
Reefer Service y Mesa Truck & Trailer, el técnico L. Cordero, la manager
M. Rivas y unidades como "Tractor 212" o "Trailer 4127".

Lo que NO hay que perder:
  - una foto de un DVIR enviado (la firma, la de un paso OK, la que pasó a
    su defecto) no se borra: 409. Las que el taller suma después, sí;
  - "Redact" es solo del admin, pide motivo y deja la lápida (quién, cuándo
    y por qué); el archivo se va y la foto deja de contar;
  - fotos solo con la corrida abierta (409, también si se cierra en el
    medio) y solo de quien la arrancó (403), igual que enviar y cancelar;
  - cancelar desde la web y desde la app; una enviada da 409;
  - a las 24 h una corrida abierta pasa a 'abandoned' al listar, al
    arrancar otra o al tocarla, solo en su taller;
  - D8: el viewer no arranca, envía, cancela ni sube fotos (403); admin,
    dispatcher, safety y mechanic sí; una matriz propia sin dvir.inspect
    corta y el relleno de la migración se lo da a quien tiene maint.edit o
    fleet.edit, sin repetir;
  - "Entered by": el personal elige al chofer del roster del taller y el
    DVIR guarda quién lo cargó; el chofer de la app firma lo suyo.
Regresiones de la revisión:
  - el nombre que devuelve el roster se elige tal cual (dos espacios, un
    espacio duro); uno que apunta a dos choferes, 400;
  - la foto de una corrida abierta la borra solo quien la arrancó (403);
  - la lápida de un Redact no se borra (409) y la galería de defectos y
    OT no la trae salvo con ?include_redacted=1;
  - en SQLite, una subida o un borrado que se cruzan con el envío no dejan
    una foto suelta ni un DVIR sin la foto de su firma (409);
  - /api/walkarounds/recent trae solo las abiertas y las enviadas (la web
    de antes muestra el resto como "in progress"), salvo ?include_closed=1;
  - una corrida web sin dueño guarda como "Entered by" a quien la envía.
"""
import os
import sys
import tempfile
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'runs.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ["FLEET_DEMO"] = "1"

from fastapi.testclient import TestClient            # noqa: E402
from sqlalchemy import event, update                  # noqa: E402

from app import db                                   # noqa: E402
from app.core import (                               # noqa: E402
    auth, driver_invites, dvir_backfill, evidence, permissions, tenant, tms,
    walkarounds, workflows,
)
from app.main import app                             # noqa: E402

ORG = db.default_org_id()
tenant.set_current_org(ORG)
client = TestClient(app)        # sin `with`: no arranca los loops de fondo
evidence.UPLOADS_DIR = _TMP / "uploads"

JPG = b"\xff\xd8\xff\xe0" + b"x" * 128
PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 64
COMPANY = "BRAZOS DIESEL WORKS"
TECH, MANAGER = "L. Cordero", "M. Rivas"
TRACTOR, TRAILER = "Tractor 212", "Trailer 4127"

_users: dict[tuple, dict] = {}


def _user(role: str = "admin", org_id: int | None = None,
          name: str = "") -> dict:
    key = (role, org_id, name)
    if key not in _users:
        tag = f"{role}-{org_id or 'default'}-{len(_users)}"
        _users[key] = auth.create_user(
            name or f"Test {tag}", f"test-{tag}", "test-password-123",
            role=role, org_id=org_id)
    return _users[key]


def _h(role: str = "admin", org_id: int | None = None,
       name: str = "") -> dict:
    return {"Authorization":
            f"Bearer {auth.issue_token(_user(role, org_id, name)['id'])}"}


@contextmanager
def _as_org(org_id: int):
    token = tenant.set_current_org(org_id)
    try:
        yield
    finally:
        tenant.reset_current_org(token)


def _new_org(slug: str, name: str) -> int:
    with db.SessionLocal() as s:
        org = db.Organization(slug=slug, name=name, active=True,
                              created_at=datetime.now())
        s.add(org)
        s.commit()
        return org.id


with _as_org(ORG):
    workflows.ensure_default()
    tms.save_driver(TECH, {"company": COMPANY, "truck": TRACTOR,
                           "trailer": TRAILER})


def _start(h: dict, unit: str = TRACTOR, **body) -> dict:
    body.setdefault("driver", TECH)
    r = client.post("/api/walkarounds", json={"unit": unit, **body},
                    headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _upload(h: dict, step_id: int, data: bytes = PNG, prefix="/api"):
    return client.post(f"{prefix}/walksteps/{step_id}/photos", headers=h,
                       files={"files": ("p.png", data, "image/png")})


def _step(run: dict, stype: str) -> dict:
    return next(st for st in run["steps"] if st["type"] == stype)


def _results(run, lights="ok", note="") -> list[dict]:
    out = []
    for st in run["steps"]:
        if st["type"] == "tires":
            out.append({"step_id": st["id"], "tires": [
                {"pos": p, "rating": "good"} for p in run["layout"]["walk"]]})
        elif st["type"] in ("photo", "check"):
            out.append({"step_id": st["id"],
                        "verdict": lights if st["type"] == "photo" else "ok",
                        "note": note if st["type"] == "photo" else ""})
        elif st["type"] == "read":
            out.append({"step_id": st["id"], "value": "481200"})
        else:
            out.append({"step_id": st["id"]})
    return out


def _fill(h: dict, run: dict, prefix="/api") -> dict:
    """Fotos de los pasos que las piden (la firma incluida). Devuelve
    {tipo de paso: la foto subida}."""
    out = {}
    for stype in ("photo", "sign"):
        r = _upload(h, _step(run, stype)["id"], prefix=prefix)
        assert r.status_code == 200, r.text
        out[stype] = r.json()["photos"][0]
    return out


def _submit(h: dict, run: dict, lights="ok", note="", prefix="/api"):
    return client.post(f"{prefix}/walkarounds/{run['id']}/submit",
                       json={"results": _results(run, lights, note)},
                       headers=h)


def _driver_token(org_id: int, roster: str, phone: str) -> str:
    with _as_org(org_id):
        tms.save_driver(roster, {"company": COMPANY, "truck": TRACTOR})
    with driver_invites._no_tenant(), db.SessionLocal() as s:
        acc = db.DriverAccount(phone=phone, name=roster, token_version=0,
                               active=True, created_at=datetime.now(),
                               phone_verified_at=datetime.now())
        s.add(acc)
        s.flush()
        driver_invites._attach(s, acc, org_id, name=roster,
                               driver_key=roster)
        s.commit()
        return auth.issue_driver_token(acc.id, 0)


def _uploads() -> int:
    return sum(1 for p in evidence.UPLOADS_DIR.rglob("*") if p.is_file())


# ----- 2b: fotos bloqueadas y "Redact" ---------------------------------------

def test_locked_photos_and_redact():
    hm = _h("mechanic")
    run = _start(hm)
    photos = _fill(hm, run)
    # Mientras la corrida está abierta, una foto equivocada se borra.
    extra = _upload(hm, _step(run, "check")["id"]).json()["photos"][0]
    assert client.delete(f"/api/evidence/{extra['id']}",
                         headers=hm).status_code == 200
    r = _submit(hm, run, "defect", "Left marker light out")
    assert r.status_code == 200, r.text
    dvir_id = r.json()["dvir_id"]
    sign = photos["sign"]
    # La firma y la foto que pasó al defecto son parte del DVIR firmado.
    r = client.delete(f"/api/evidence/{sign['id']}", headers=hm)
    assert r.status_code == 409, r.text
    det = client.get(f"/api/dvirs/{dvir_id}", headers=hm).json()
    defect = det["defects"][0]
    moved = defect["photos"][0]
    assert moved["id"] == photos["photo"]["id"] and moved["locked"] is True
    assert client.delete(f"/api/evidence/{moved['id']}",
                         headers=hm).status_code == 409
    # Lo que el taller suma después al defecto no es del DVIR: se borra.
    later = client.post(f"/api/defects/{defect['id']}/photos", headers=hm,
                        files={"files": ("w.jpg", JPG, "image/jpeg")})
    assert later.status_code == 200, later.text
    later = later.json()["photos"][0]
    assert later["locked"] is False
    assert client.delete(f"/api/evidence/{later['id']}",
                         headers=hm).status_code == 200

    # "Redact": solo el admin, con motivo.
    url = f"/api/evidence/{sign['id']}/redact"
    assert client.post(url, json={"reason": "Wrong truck"},
                       headers=hm).status_code == 403
    admin = _user("admin", None, MANAGER)
    ha = _h("admin", None, MANAGER)
    assert client.post(url, json={"reason": "  "},
                       headers=ha).status_code == 400
    assert client.post(url, json={"reason": "x" * 201},
                       headers=ha).status_code == 400
    assert client.post("/api/evidence/999999/redact", json={"reason": "x"},
                       headers=ha).status_code == 404
    files_before = _uploads()
    r = client.post(url, json={"reason": "Photo of the wrong truck"},
                    headers=ha)
    assert r.status_code == 200, r.text
    tomb = r.json()["photo"]
    assert tomb["redacted"] is True and tomb["redacted_at"]
    assert (tomb["redacted_by"], tomb["redacted_by_name"],
            tomb["redact_reason"]) == (admin["id"], MANAGER,
                                       "Photo of the wrong truck")
    assert _uploads() == files_before - 1, "el archivo se borra"
    assert client.get(f"/api/evidence/{sign['id']}/file",
                      headers=ha).status_code == 404
    assert client.post(url, json={"reason": "again"},
                       headers=ha).status_code == 409
    # La lápida sigue en el DVIR y la foto deja de contar.
    det = client.get(f"/api/dvirs/{dvir_id}", headers=hm).json()
    shown = _step(det, "sign")["photos"]
    assert [p["redacted"] for p in shown] == [True]
    sign_step = _step(run, "sign")["id"]
    assert evidence.counts("walkstep", [sign_step]) == {sign_step: 0}
    print("OK fotos bloqueadas (409) y Redact solo del admin, con lápida")


def test_delete_takes_the_run_first():
    """Borrar la foto de un paso toma antes la corrida, como el envío, y
    vuelve a leer la foto: si un envío que tenía la corrida terminó en el
    medio, el borrado ve la foto ya bloqueada (409)."""
    hm = _h("mechanic")
    run = _start(hm)
    photos = _fill(hm, run)
    sign = photos["sign"]
    sign_step = _step(run, "sign")["id"]
    taken = []
    real = evidence._lock_run_of_step

    def submit_finished_first(session, step_id):
        taken.append(step_id)
        with db._engine.begin() as conn:
            conn.execute(update(db.EvidencePhoto.__table__)
                         .where(db.EvidencePhoto.__table__.c.id == sign["id"])
                         .values(locked=True))
        return real(session, step_id)

    evidence._lock_run_of_step = submit_finished_first
    try:
        r = client.delete(f"/api/evidence/{sign['id']}", headers=hm)
    finally:
        evidence._lock_run_of_step = real
    assert r.status_code == 409, r.text
    assert taken == [sign_step]
    assert evidence.counts("walkstep", [sign_step]) == {sign_step: 1}
    # Una corrida cancelada no es un DVIR: sus fotos se borran como antes.
    assert client.post(f"/api/walkarounds/{run['id']}/cancel",
                       headers=hm).status_code == 200
    assert client.delete(f"/api/evidence/{photos['photo']['id']}",
                         headers=hm).status_code == 200
    print("OK borrar la foto de un paso espera a la corrida (sin DVIR al "
          "que le falte una foto)")


# ----- 2b: corridas abiertas, de quien las arrancó ---------------------------

def test_photos_only_on_open_runs_of_their_owner():
    ha_ = _h("mechanic")
    hb = _h("mechanic", None, "Second Mechanic")
    run = _start(ha_)
    sign = _step(run, "sign")["id"]
    # Otro usuario del taller no sube, no envía ni cancela la corrida.
    assert _upload(hb, sign).status_code == 403
    assert _submit(hb, run).status_code == 403
    assert client.post(f"/api/walkarounds/{run['id']}/cancel",
                       headers=hb).status_code == 403
    _fill(ha_, run)
    assert _submit(ha_, run).status_code == 200
    # Enviada: no admite fotos (y el archivo no queda en disco).
    files = _uploads()
    r = _upload(ha_, sign)
    assert r.status_code == 409 and "submitted" in r.text, r.text
    assert _uploads() == files
    # Si se cierra entre el chequeo de la ruta y el guardado, también 409.
    check = walkarounds.check_step
    walkarounds.check_step = lambda *a, **k: None
    try:
        r = _upload(ha_, sign)
        assert r.status_code == 409, r.text
    finally:
        walkarounds.check_step = check
    assert _uploads() == files
    # Una corrida web de antes de la fase 2b (sin user_id) sigue abierta a
    # cualquiera con el permiso.
    old = walkarounds.start(TRACTOR, TECH, COMPANY)
    assert old["user_id"] is None
    assert _upload(hb, _step(old, "sign")["id"]).status_code == 200
    assert _upload(ha_, 999999).status_code == 404
    print("OK fotos solo con la corrida abierta y de quien la arrancó")


def test_cancel_web_and_app():
    h = _h("dispatcher")
    run = _start(h)
    r = client.post(f"/api/walkarounds/{run['id']}/cancel", headers=h)
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert r.json()["dvir_id"] is None
    again = client.post(f"/api/walkarounds/{run['id']}/cancel", headers=h)
    assert again.status_code == 200, "un reintento no cambia nada"
    assert _submit(h, run).status_code == 409
    assert _upload(h, _step(run, "sign")["id"]).status_code == 409
    sent = _start(h)
    _fill(h, sent)
    assert _submit(h, sent).status_code == 200
    r = client.post(f"/api/walkarounds/{sent['id']}/cancel", headers=h)
    assert r.status_code == 409, r.text
    assert client.post("/api/walkarounds/999999/cancel",
                       headers=h).status_code == 404

    # Desde la app: solo la propia.
    tok = _driver_token(ORG, TECH, "+15125550111")
    tok2 = _driver_token(ORG, "Driver Two", "+15125550112")
    hd = {"Authorization": f"Bearer {tok}"}
    r = client.post("/api/me/walkarounds", json={"unit": TRACTOR}, headers=hd)
    assert r.status_code == 200, r.text
    mine = r.json()
    r = client.post(f"/api/me/walkarounds/{mine['id']}/cancel",
                    headers={"Authorization": f"Bearer {tok2}"})
    assert r.status_code == 404, r.text
    r = client.post(f"/api/me/walkarounds/{mine['id']}/cancel", headers=hd)
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    r = client.post(f"/api/me/walksteps/{_step(mine, 'sign')['id']}/photos",
                    headers=hd, files={"files": ("s.png", PNG, "image/png")})
    assert r.status_code == 409, r.text
    # Y una enviada desde la app no se cancela.
    r = client.post("/api/me/walkarounds", json={"unit": TRACTOR}, headers=hd)
    sent = r.json()
    _fill(hd, sent, prefix="/api/me")
    assert _submit(hd, sent, prefix="/api/me").status_code == 200
    r = client.post(f"/api/me/walkarounds/{sent['id']}/cancel", headers=hd)
    assert r.status_code == 409, r.text
    # El personal del taller no usa las rutas del chofer.
    assert client.post(f"/api/me/walkarounds/{sent['id']}/cancel",
                       headers=h).status_code == 403
    print("OK cancelar desde la web y desde la app (409 si ya se envió)")


def _age(run_id: int, hours: int = 25) -> None:
    with db.SessionLocal() as s:
        s.execute(update(db.Walkaround).where(db.Walkaround.id == run_id)
                  .values(started_at=datetime.now() - timedelta(hours=hours)))
        s.commit()


def _status(run_id: int, org_id: int = ORG) -> str:
    with _as_org(org_id), db.SessionLocal() as s:
        return s.get(db.Walkaround, run_id).status


def test_stale_runs_abandoned():
    h = _h("mechanic")
    listed = _start(h)
    _age(listed["id"])
    rec = client.get("/api/walkarounds/recent", headers=h).json()
    assert listed["id"] not in {w["id"] for w in rec["walkarounds"]}
    assert _status(listed["id"]) == "abandoned"
    assert _submit(h, listed).status_code == 409
    assert _upload(h, _step(listed, "sign")["id"]).status_code == 409
    # Arrancar otra abandona las viejas del taller, pero no las de otro.
    other = _new_org("northline", "Northline Reefer Service")
    with _as_org(other):
        workflows.ensure_default()
        theirs = walkarounds.start("Tractor 380", "Driver Two", "NORTHLINE")
    _age(theirs["id"])
    stale = _start(h)
    _age(stale["id"])
    _start(h)
    assert _status(stale["id"]) == "abandoned"
    assert _status(theirs["id"], other) == "in_progress", \
        "otro taller, no se toca"
    with _as_org(other):
        walkarounds.recent()
    assert _status(theirs["id"], other) == "abandoned"
    # Tocarla (abrirla) también la marca.
    touched = _start(h)
    _age(touched["id"])
    r = client.get(f"/api/walkarounds/{touched['id']}", headers=h)
    assert r.json()["status"] == "abandoned"
    # Una de 23 h sigue abierta.
    fresh = _start(h)
    _age(fresh["id"], 23)
    client.get("/api/walkarounds/recent", headers=h)
    assert _status(fresh["id"]) == "in_progress"
    print("OK a las 24 h una corrida abierta pasa a 'abandoned'")


# ----- D8: el permiso dvir.inspect -------------------------------------------

def test_dvir_inspect_scope():
    assert "dvir.inspect" in permissions.SCOPES
    assert "dvir.inspect" in permissions.SCOPE_LABELS
    assert "dvir.inspect" not in permissions.ROLE_SCOPES["viewer"]
    hv = _h("viewer")
    r = client.post("/api/walkarounds", json={"unit": TRACTOR,
                                              "driver": TECH}, headers=hv)
    assert r.status_code == 403, r.text
    run = _start(_h("mechanic"))
    assert _submit(hv, run).status_code == 403
    assert client.post(f"/api/walkarounds/{run['id']}/cancel",
                       headers=hv).status_code == 403
    assert _upload(hv, _step(run, "sign")["id"]).status_code == 403
    # Leer sigue abierto a todos.
    assert client.get("/api/walkarounds/recent", headers=hv).status_code == \
        200
    assert client.get("/api/dvirs", headers=hv).status_code == 200
    for role in ("admin", "dispatcher", "safety", "mechanic"):
        _start(_h(role))

    # Una matriz propia sin dvir.inspect corta; con él, pasa.
    mesa = _new_org("mesa-truck-trailer", "Mesa Truck & Trailer")
    # Como en Settings: el admin del taller guarda su matriz (en su tenant).
    with _as_org(mesa):
        workflows.ensure_default()
        permissions.save_matrix(mesa, {
            "mechanic": ["maint.edit", "fleet.edit"],
            "dispatcher": ["fleet.edit"], "safety": ["notices.send"]})
    hm = _h("mechanic", mesa)
    body = {"unit": TRACTOR, "driver": TECH}
    assert client.post("/api/walkarounds", json=body,
                       headers=hm).status_code == 403
    # El relleno de la migración (d7a3e9f5b1c4): a quien tiene maint.edit o
    # fleet.edit, una vez.
    with db._engine.begin() as conn:
        assert dvir_backfill.grant_dvir_inspect(conn) == 2
    with db._engine.begin() as conn:
        assert dvir_backfill.grant_dvir_inspect(conn) == 0
    permissions.invalidate(mesa)
    with _as_org(mesa):
        assert "dvir.inspect" in permissions.scopes_for(mesa, "mechanic")
        assert "dvir.inspect" in permissions.scopes_for(mesa, "dispatcher")
        assert "dvir.inspect" not in permissions.scopes_for(mesa, "safety")
    assert client.post("/api/walkarounds", json=body,
                       headers=hm).status_code == 200
    # Las orgs sin matriz propia no ganan filas (SQL directo: todas las
    # orgs, sin el filtro por tenant de la sesión).
    with db._engine.connect() as conn:
        orgs = set(conn.scalars(db.select(db.RoleScope.org_id).where(
            db.RoleScope.scope == "dvir.inspect")))
    assert orgs == {mesa}, orgs
    print("OK D8: dvir.inspect para hacer DVIR; el viewer no; matriz propia")


# ----- "Entered by" ----------------------------------------------------------

def test_entered_by_roster():
    disp = _user("dispatcher", None, MANAGER)
    h = _h("dispatcher", None, MANAGER)
    # El roster de otro taller no aparece.
    northline = _new_org("northline-roster", "Northline Reefer Service")
    with _as_org(northline):
        tms.save_driver("Northline Driver", {"company": "NORTHLINE"})
    roster = client.get("/api/dvirs/roster", headers=_h("viewer")).json()
    names = [d["name"] for d in roster["drivers"]]
    assert TECH in names and "Northline Driver" not in names
    r = client.post("/api/walkarounds", json={
        "unit": TRACTOR, "roster_name": "Northline Driver"}, headers=h)
    assert r.status_code == 400, r.text
    entry = next(d for d in roster["drivers"] if d["name"] == TECH)
    assert entry == {"name": TECH, "company": COMPANY, "truck": TRACTOR,
                     "trailer": TRAILER}
    # Los espacios no importan; un nombre que no está, 400.
    run = _start(h, roster_name="  L.   Cordero ", driver="")
    assert (run["driver"], run["company"]) == (TECH, COMPANY)
    r = client.post("/api/walkarounds", json={
        "unit": TRACTOR, "roster_name": "Nobody Here"}, headers=h)
    assert r.status_code == 400 and "roster" in r.text, r.text
    r = client.post("/api/walkarounds", json={"unit": TRACTOR}, headers=h)
    assert r.status_code == 400 and "driver" in r.text, r.text
    _fill(h, run)
    out = _submit(h, run)
    assert out.status_code == 200, out.text
    det = client.get(f"/api/dvirs/{out.json()['dvir_id']}", headers=h).json()
    assert (det["driver"], det["entered_by_user_id"], det["entered_by"],
            det["driver_user_id"]) == (TECH, disp["id"], MANAGER, None)
    # Como siempre: el texto libre de las versiones viejas sigue sirviendo.
    free = _start(h, driver="Yard Driver")
    assert free["driver"] == "Yard Driver"
    # El chofer de la app firma lo suyo: sin "Entered by".
    tok = _driver_token(ORG, "Driver Three", "+15125550113")
    hd = {"Authorization": f"Bearer {tok}"}
    mine = client.post("/api/me/walkarounds", json={"unit": TRACTOR},
                       headers=hd).json()
    _fill(hd, mine, prefix="/api/me")
    sent = _submit(hd, mine, prefix="/api/me").json()
    det = client.get(f"/api/dvirs/{sent['dvir_id']}", headers=h).json()
    assert det["driver"] == "Driver Three"
    assert det["driver_user_id"] is not None
    assert (det["entered_by_user_id"], det["entered_by"]) == (None, "")
    print("OK Entered by: chofer del roster y quién lo cargó")


# ----- Regresiones de la revisión de las fases 2a y 2b -----------------------

def test_roster_names_with_odd_spaces():
    """El nombre que devuelve /dvirs/roster se puede elegir tal cual,
    aunque tenga dos espacios o un espacio duro, y escrito con espacios
    comunes también. Si dos del roster solo difieren en los espacios, el
    nombre escrito es ambiguo: 400."""
    h = _h("dispatcher", None, MANAGER)
    with _as_org(ORG):
        for name in ("Driver  Six", "Driver\u00a0Seven", "Driver  Nine",
                     "Driver\u00a0Nine"):
            tms.save_driver(name, {"company": COMPANY, "truck": TRACTOR})
    roster = client.get("/api/dvirs/roster", headers=h).json()["drivers"]
    names = {d["name"] for d in roster}
    for stored in ("Driver  Six", "Driver\u00a0Seven"):
        assert stored in names, names
        for sent in (stored, " ".join(stored.split()), f"  {stored} "):
            r = client.post("/api/walkarounds", headers=h, json={
                "unit": TRACTOR, "roster_name": sent})
            assert r.status_code == 200, (repr(sent), r.text)
            assert r.json()["driver"] == stored, r.json()["driver"]
    r = client.post("/api/walkarounds", headers=h, json={
        "unit": TRACTOR, "roster_name": "Driver Nine"})
    assert r.status_code == 400 and "roster" in r.text, r.text
    r = client.post("/api/walkarounds", headers=h, json={
        "unit": TRACTOR, "roster_name": "Driver  Nine"})
    assert r.status_code == 200 and r.json()["driver"] == "Driver  Nine"
    print("OK roster: nombres con espacios raros se eligen tal cual")


def test_delete_photos_only_by_run_owner():
    """Mientras la corrida está abierta, sus fotos son de quien la arrancó:
    otro usuario del taller (también el admin) no le borra la firma ni las
    fotos, como no puede subirlas, enviarla ni cancelarla. Cerrada sin DVIR
    (cancelada o abandonada), limpiarlas vuelve a ser de mantenimiento."""
    ho = _h("mechanic", None, "Owner Mechanic")
    hb = _h("mechanic", None, "Other Mechanic")
    run = _start(ho)
    photos = _fill(ho, run)
    sign = photos["sign"]
    sign_step = _step(run, "sign")["id"]
    for h in (hb, _h("admin")):
        r = client.delete(f"/api/evidence/{sign['id']}", headers=h)
        assert r.status_code == 403, r.text
    assert evidence.counts("walkstep", [sign_step]) == {sign_step: 1}
    extra = _upload(ho, _step(run, "check")["id"]).json()["photos"][0]
    assert client.delete(f"/api/evidence/{extra['id']}",
                         headers=ho).status_code == 200
    # La corrida de un chofer de la app: el taller no le borra la firma.
    tok = _driver_token(ORG, "Driver Five", "+15125550115")
    hd = {"Authorization": f"Bearer {tok}"}
    mine = client.post("/api/me/walkarounds", json={"unit": TRACTOR},
                       headers=hd).json()
    up = client.post(f"/api/me/walksteps/{_step(mine, 'sign')['id']}/photos",
                     headers=hd, files={"files": ("s.png", PNG, "image/png")})
    assert up.status_code == 200, up.text
    r = client.delete(f"/api/evidence/{up.json()['photos'][0]['id']}",
                      headers=hb)
    assert r.status_code == 403, r.text
    # Cancelada: ya no es de nadie, mantenimiento limpia sus fotos.
    assert client.post(f"/api/walkarounds/{run['id']}/cancel",
                       headers=ho).status_code == 200
    assert client.delete(f"/api/evidence/{sign['id']}",
                         headers=hb).status_code == 200
    print("OK borrar fotos de una corrida abierta: solo quien la arrancó")


def test_tombstones_stay_and_leave_the_gallery():
    """La lápida de un Redact es el registro de quién, cuándo y por qué:
    no se borra (409), tampoco la de una foto que no estaba bloqueada. La
    galería de hoy (defectos y OT) no la lista, como el conteo no la cuenta;
    el detalle del DVIR y ?include_redacted=1 sí."""
    hm = _h("mechanic")
    ha = _h("admin", None, MANAGER)
    run = _start(hm)
    _fill(hm, run)
    out = _submit(hm, run, "defect", "Mirror bracket loose")
    assert out.status_code == 200, out.text
    dvir_id = out.json()["dvir_id"]
    defect_id = client.get(f"/api/dvirs/{dvir_id}",
                           headers=hm).json()["defects"][0]["id"]
    later = client.post(f"/api/defects/{defect_id}/photos", headers=hm,
                        files={"files": ("w.jpg", JPG, "image/jpeg")})
    later = later.json()["photos"][0]
    assert later["locked"] is False
    r = client.post(f"/api/evidence/{later['id']}/redact",
                    json={"reason": "Face in the photo"}, headers=ha)
    assert r.status_code == 200, r.text
    for h in (hm, ha):
        r = client.delete(f"/api/evidence/{later['id']}", headers=h)
        assert r.status_code == 409 and "redact" in r.text.lower(), r.text
    listed = client.get(f"/api/defects/{defect_id}/photos",
                        headers=hm).json()["photos"]
    assert later["id"] not in {p["id"] for p in listed}
    assert listed and all(not p["redacted"] for p in listed)
    full = client.get(f"/api/defects/{defect_id}/photos?include_redacted=1",
                      headers=hm).json()["photos"]
    tomb = next(p for p in full if p["id"] == later["id"])
    assert tomb["redacted"] and tomb["redact_reason"] == "Face in the photo"
    det = client.get(f"/api/dvirs/{dvir_id}", headers=hm).json()
    assert later["id"] in {p["id"] for p in det["defects"][0]["photos"]}
    # La foto de una corrida abierta, después del Redact, tampoco se borra.
    open_run = _start(hm)
    ph = _upload(hm, _step(open_run, "check")["id"]).json()["photos"][0]
    assert client.post(f"/api/evidence/{ph['id']}/redact",
                       json={"reason": "Wrong unit"},
                       headers=ha).status_code == 200
    assert client.delete(f"/api/evidence/{ph['id']}",
                         headers=hm).status_code == 409
    print("OK la lápida de un Redact queda y sale de la galería de hoy")


@contextmanager
def _right_before(sql_prefix: str, action):
    """Corre `action` una vez, justo antes de que la primera sentencia que
    empieza con `sql_prefix` llegue a la base (SQLite no bloquea con FOR
    UPDATE: así se reproduce, sin dormir, un envío que se cruza)."""
    fired = []

    def hook(conn, cursor, statement, params, context, executemany):
        if not fired and statement.lstrip().upper().startswith(sql_prefix):
            fired.append(True)
            action()

    event.listen(db._engine, "before_cursor_execute", hook)
    try:
        yield fired
    finally:
        event.remove(db._engine, "before_cursor_execute", hook)


def _locked_flags(step_id: int) -> list[bool]:
    with db.SessionLocal() as s:
        return [bool(x) for x in s.scalars(
            db.select(db.EvidencePhoto.locked).where(
                db.EvidencePhoto.parent == "walkstep",
                db.EvidencePhoto.parent_id == step_id))]


def test_upload_crossing_a_submit():
    """Una foto que llega mientras se envía la corrida no queda suelta (sin
    bloquear) en el paso de un DVIR firmado: 409 y sin archivo."""
    hm, me = _h("mechanic"), _user("mechanic")
    run = _start(hm)
    _fill(hm, run)
    sign = _step(run, "sign")["id"]
    sent = []

    def submit():
        sent.append(walkarounds.submit(run["id"], _results(run),
                                       actor_id=me["id"]))

    files = _uploads()
    with _right_before("INSERT INTO EVIDENCE_PHOTO", submit) as fired:
        r = _upload(hm, sign)
    assert fired and sent and sent[0]["dvir_id"]
    assert r.status_code == 409, r.text
    assert _uploads() == files
    assert _locked_flags(sign) == [True]
    print("OK una subida que se cruza con el envío: 409, nada suelto")


def test_delete_crossing_a_submit():
    """Un borrado que se cruza con el envío no deja un DVIR firmado sin la
    foto de su firma: si el envío la bloqueó primero, 409."""
    hm, me = _h("mechanic"), _user("mechanic")
    run = _start(hm)
    photos = _fill(hm, run)
    sign_step = _step(run, "sign")["id"]
    sent = []

    def submit():
        sent.append(walkarounds.submit(run["id"], _results(run),
                                       actor_id=me["id"]))

    with _right_before("DELETE FROM EVIDENCE_PHOTO", submit) as fired:
        r = client.delete(f"/api/evidence/{photos['sign']['id']}",
                          headers=hm)
    assert fired and sent and sent[0]["dvir_id"]
    assert r.status_code == 409, r.text
    assert _locked_flags(sign_step) == [True]
    with db.SessionLocal() as s:
        assert s.get(db.Dvir, sent[0]["dvir_id"]).signed is True
    print("OK un borrado que se cruza con el envío: 409, la firma queda")


def test_recent_lists_open_and_sent_runs():
    """La lista vieja de la web ("Recent walkarounds") muestra todo lo que
    no es 'submitted' como "in progress": no le llegan las corridas que
    terminaron sin DVIR (canceladas o abandonadas). El historial del chofer
    (/api/me/walkarounds) sí las trae, con su estado."""
    h = _h("mechanic")
    open_run = _start(h)
    cancelled = _start(h)
    assert client.post(f"/api/walkarounds/{cancelled['id']}/cancel",
                       headers=h).status_code == 200
    stale = _start(h)
    _age(stale["id"])
    sent = _start(h)
    _fill(h, sent)
    assert _submit(h, sent).status_code == 200
    rec = client.get("/api/walkarounds/recent", headers=h).json()
    got = {w["id"]: w["status"] for w in rec["walkarounds"]}
    assert got.get(open_run["id"]) == "in_progress", got
    assert got.get(sent["id"]) == "submitted", got
    assert cancelled["id"] not in got and stale["id"] not in got, got
    assert _status(stale["id"]) == "abandoned"
    tok = _driver_token(ORG, "Driver Ten", "+15125550120")
    hd = {"Authorization": f"Bearer {tok}"}
    mine = client.post("/api/me/walkarounds", json={"unit": TRACTOR},
                       headers=hd).json()
    assert client.post(f"/api/me/walkarounds/{mine['id']}/cancel",
                       headers=hd).status_code == 200
    hist = client.get("/api/me/walkarounds", headers=hd).json()
    assert {w["id"]: w["status"] for w in hist["walkarounds"]}[
        mine["id"]] == "cancelled"
    print("OK la lista vieja de la web solo trae corridas abiertas y enviadas")


def test_legacy_run_records_who_sent_it():
    """Una corrida web abierta antes del despliegue (sin user_id) la puede
    enviar cualquiera con dvir.inspect, como antes: el DVIR guarda como
    "Entered by" a quien la envió (no queda sin quién)."""
    mech = _user("mechanic", None, "Yard Mechanic")
    hm = _h("mechanic", None, "Yard Mechanic")
    old = walkarounds.start(TRACTOR, TECH, COMPANY)
    assert old["user_id"] is None
    _fill(hm, old)
    r = _submit(hm, old)
    assert r.status_code == 200, r.text
    det = client.get(f"/api/dvirs/{r.json()['dvir_id']}", headers=hm).json()
    assert (det["entered_by_user_id"], det["entered_by"],
            det["driver_user_id"]) == (mech["id"], "Yard Mechanic", None)
    # Sigue sin dueño: el reenvío de otro devuelve el mismo DVIR.
    again = _submit(_h("dispatcher"), old)
    assert again.status_code == 200 and again.json()["already_submitted"]
    assert again.json()["dvir_id"] == r.json()["dvir_id"]
    print("OK corrida de antes sin dueño: el DVIR guarda quién la envió")


if __name__ == "__main__":
    test_locked_photos_and_redact()
    test_delete_takes_the_run_first()
    test_photos_only_on_open_runs_of_their_owner()
    test_cancel_web_and_app()
    test_stale_runs_abandoned()
    test_dvir_inspect_scope()
    test_entered_by_roster()
    test_roster_names_with_odd_spaces()
    test_delete_photos_only_by_run_owner()
    test_tombstones_stay_and_leave_the_gallery()
    test_upload_crossing_a_submit()
    test_delete_crossing_a_submit()
    test_recent_lists_open_and_sent_runs()
    test_legacy_run_records_who_sent_it()
    print("\nALL DVIR RUN TESTS PASSED")
