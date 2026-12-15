# -*- coding: utf-8 -*-
"""Tests de la fase 2a de la fusión DVIR + walkaround: el registro DVIR.

`python backend/tests/test_dvir_registro.py`. SQLite temporal fresca y el
ELD de demo. Datos ficticios: los talleres Brazos Diesel Works y Northline
Reefer Service, el técnico L. Cordero, la manager M. Rivas y unidades como
"Tractor 212" o "Trailer 4127".

Lo que NO hay que perder:
  - las migraciones (b5e1c7d3f9a2, c6f2d8e4a0b3 y d7a3e9f5b1c4) suben,
    bajan y vuelven a subir sobre datos viejos, dejan un solo head y el SQL
    para Postgres se genera (--sql). El relleno: un DVIR por corrida
    enviada, el enlace exacto por paso y por llanta aunque haya dos
    corridas de la misma unidad el mismo día (el empate se reparte en orden
    y queda listado), opened_at, categorías, fotos bloqueadas, corridas
    abandonadas y dvir.inspect para los roles propios con maint.edit o
    fleet.edit;
  - el espejo del SQLite de desarrollo hace lo mismo, una sola vez;
  - el envío crea el DVIR y es idempotente: el reenvío y dos envíos a la
    vez devuelven el mismo dvir_id, sin un 500 y sin duplicar nada;
  - sin la foto de la firma no se envía, y start() agrega la firma a la
    copia de un formulario viejo que no la tiene;
  - el defecto de un paso nace "<categoría> - <etiqueta>: <nota>" con su
    paso, su llanta y opened_at;
  - cerrar y reabrir defectos recalcula el estado del DVIR;
  - fleet_tz por taller (400 si no existe) define el día de la flota;
  - GET /api/dvirs (filtros, página, otro taller no se ve), el detalle, y
    /api/me/dvirs: el chofer ve solo los que firmó él.
"""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import threading
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'dvir.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ["FLEET_DEMO"] = "1"

from fastapi.testclient import TestClient            # noqa: E402
from sqlalchemy import delete                        # noqa: E402

from app import db                                   # noqa: E402
from app.core import (                               # noqa: E402
    app_defects, auth, driver_invites, engine, evidence, fleet_time, tenant,
    tms, walkarounds, workflows,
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
# Zonas sin horario de verano y lejos de la de por defecto: el día de la
# flota cambia seguro respecto del UTC.
FAR_EAST = "Etc/GMT-14"          # UTC+14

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


def _headers(role: str = "admin", org_id: int | None = None,
             name: str = "") -> dict:
    u = _user(role, org_id, name)
    return {"Authorization": f"Bearer {auth.issue_token(u['id'])}"}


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


def _start(unit=TRACTOR, driver=TECH, user_id=None, **kw) -> dict:
    workflows.ensure_default()
    return walkarounds.start(unit, driver, COMPANY, user_id=user_id, **kw)


def _results(run, lights="ok", note="", bad=None) -> list[dict]:
    """Resultados del formulario por defecto: luces, llantas (todas good
    salvo `bad`: {pos: tread}), acople OK, odómetro y firma."""
    out = []
    for st in run["steps"]:
        if st["type"] == "tires":
            out.append({"step_id": st["id"], "tires": [
                {"pos": p, "rating": "bad" if p in (bad or {}) else "good",
                 "tread": (bad or {}).get(p), "note": ""}
                for p in run["layout"]["walk"]]})
        elif st["type"] == "photo":
            out.append({"step_id": st["id"], "verdict": lights,
                        "note": note})
        elif st["type"] == "check":
            out.append({"step_id": st["id"], "verdict": "ok"})
        elif st["type"] == "read":
            out.append({"step_id": st["id"], "value": "481200"})
        else:
            out.append({"step_id": st["id"]})
    return out


def _photos(run, sign=True) -> None:
    for st in run["steps"]:
        if st["type"] == "photo":
            evidence.save_photo("walkstep", st["id"], "p.jpg", JPG)
        if st["type"] == "sign" and sign:
            evidence.save_photo("walkstep", st["id"], "sig.png", PNG)


def _dvir_row(dvir_id: int) -> db.Dvir:
    with db.SessionLocal() as s:
        dv = s.get(db.Dvir, dvir_id)
        s.expunge(dv)
        return dv


def _defects_of(dvir_id: int) -> list[db.Defect]:
    with db.SessionLocal() as s:
        rows = s.scalars(db.select(db.Defect).where(
            db.Defect.dvir_id == dvir_id).order_by(db.Defect.id)).all()
        for r in rows:
            s.expunge(r)
        return rows


# ----- Migraciones -------------------------------------------------------------

def _env(db_path: Path, **extra) -> dict:
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
    env.pop("FLEET_SKIP_DB_INIT", None)
    # Las horas viejas de las corridas se leen como UTC: el resultado no
    # depende de la zona de la máquina que corre el test.
    env["FLEET_SERVER_TZ"] = "UTC"
    env.update(extra)
    return env


def _alembic(db_path: Path, *args, url: str = "") -> str:
    env = _env(db_path, FLEET_SKIP_DB_INIT="1")
    if url:
        env["DATABASE_URL"] = url
    out = subprocess.run(
        [sys.executable, "-m", "alembic", "-c",
         str(_BACKEND / "alembic.ini"), *args],
        cwd=_BACKEND, env=env, capture_output=True, text=True,
        errors="replace", timeout=300)
    assert out.returncode == 0, out.stderr[-3000:]
    return out.stdout + out.stderr


def _sql(db_path: Path, query: str, params=()) -> list:
    con = sqlite3.connect(db_path)
    try:
        rows = con.execute(query, params).fetchall()
        con.commit()
        return rows
    finally:
        con.close()


def _insert(con, table: str, **row) -> int:
    cols = ", ".join(f'"{c}"' for c in row)
    marks = ", ".join("?" for _ in row)
    return con.execute(f'INSERT INTO "{table}" ({cols}) VALUES ({marks})',
                       tuple(row.values())).lastrowid


def _ts(text: str) -> str:
    return text      # SQLite guarda DATETIME como texto ISO


def _seed_old_data(path: Path, now: datetime) -> dict:
    """Datos de antes de la fase 2a: dos corridas enviadas de la misma
    unidad y el mismo chofer el mismo día, con el mismo texto de defecto de
    luces y una llanta distinta cada una; una corrida de tráiler sin firma;
    una abierta hace 3 días; defectos viejos (uno sin corrida y uno
    importado) y la matriz propia de Northline."""
    con = sqlite3.connect(path)
    ids: dict = {}
    _insert(con, "organization", id=1, slug="default",
            name="Brazos Diesel Works", active=1,
            created_at="2026-01-01 00:00:00", plan="fleet")
    _insert(con, "organization", id=2, slug="northline",
            name="Northline Reefer Service", active=1,
            created_at="2026-01-01 00:00:00", plan="fleet")
    _insert(con, "org_setting", org_id=2, key="org_config",
            value_json=json.dumps({"fleet_tz": FAR_EAST}))
    _insert(con, "org_setting", org_id=1, key="companies",
            value_json=json.dumps({"items": [
                {"key": COMPANY, "label": "Brazos Diesel Works"}]}))

    def user(org, username, name, role):
        return _insert(con, "user", org_id=org, username=username,
                       name=name, role=role, pw_hash="x", active=1,
                       token_version=0, created_at="2026-01-01 00:00:00",
                       driver_key=name if role == "driver" else "")

    ids["driver"] = user(1, "drv-1-1", TECH, "driver")
    ids["mechanic"] = user(1, "mrivas", MANAGER, "mechanic")
    wf = _insert(con, "workflow", org_id=1, name="Pre-trip", active=1,
                 updated_at="2026-01-01 00:00:00")
    for pos, (stype, label) in enumerate([
            ("photo", "Lights & reflectors"), ("tires", "Tires & wheels"),
            ("check", "Coupling & air lines"), ("read", "Odometer reading"),
            ("sign", "Driver signature")]):
        _insert(con, "workflow_step", org_id=1, workflow_id=wf, pos=pos,
                type=stype, label=label, required=1)

    def run(org, unit, driver, company, started, submitted, status, n,
            user_id, layout, lights_note, bad_tires, sign_photo_at):
        rid = _insert(con, "walkaround", org_id=org, unit=unit,
                      driver=driver, company=company, workflow_id=wf,
                      workflow_name="Pre-trip", status=status,
                      started_at=started, submitted_at=submitted,
                      defects_created=n, user_id=user_id)
        steps = {}
        for pos, (stype, label, verdict, value, note) in enumerate([
                ("photo", "Lights & reflectors",
                 "defect" if lights_note else "ok", "", lights_note),
                ("tires", "Tires & wheels", "defect" if bad_tires else "ok",
                 layout, ""),
                ("check", "Coupling & air lines", "ok", "", ""),
                ("read", "Odometer reading", "", "481200", ""),
                ("sign", "Driver signature", "", "", "")]):
            steps[stype] = _insert(
                con, "walkaround_step", org_id=org, walkaround_id=rid,
                pos=pos, type=stype, label=label, required=1,
                verdict=verdict, value=value, note=note)
        for pos in bad_tires:
            _insert(con, "walkaround_tire", org_id=org, walkaround_id=rid,
                    step_id=steps["tires"], unit=unit, position=pos,
                    rating="bad", tread_32nds=None, note="",
                    recorded_at=submitted or started)
        if sign_photo_at:
            _insert(con, "evidence_photo", org_id=org, parent="walkstep",
                    parent_id=steps["sign"], phase="report", unit=unit,
                    filename="sig.png", stored=f"s{rid}.png", size=10,
                    note="", uploaded_at=sign_photo_at)
        return rid, steps

    ids["r1"], ids["r1_steps"] = run(
        1, TRACTOR, TECH, COMPANY, "2026-12-01 07:00:00",
        "2026-12-01 07:20:00", "submitted", 2, ids["driver"],
        "tractor_6x4", "Left marker light out", ["LF"],
        "2026-12-01 07:19:00")
    ids["r2"], ids["r2_steps"] = run(
        1, TRACTOR, TECH, COMPANY, "2026-12-01 15:00:00",
        "2026-12-01 15:30:00", "submitted", 2, ids["mechanic"],
        "tractor_6x4", "Left marker light out", ["2LI"],
        "2026-12-01 15:29:00")
    # Tráiler, sin foto de firma y sin empresa (la única del taller).
    ids["r3"], _s = run(
        1, TRAILER, TECH, "", "2026-12-02 23:30:00", "2026-12-02 23:50:00",
        "submitted", 0, None, "reefer_tandem", "", [], None)
    stale = (now - timedelta(hours=72)).strftime("%Y-%m-%d %H:%M:%S")
    ids["r4"], ids["r4_steps"] = run(
        1, TRACTOR, TECH, COMPANY, stale, None, "in_progress", 0,
        ids["driver"], "tractor_6x4", "", [], None)
    _insert(con, "evidence_photo", org_id=1, parent="walkstep",
            parent_id=ids["r4_steps"]["photo"], phase="report", unit=TRACTOR,
            filename="p.jpg", stored="open.jpg", size=10, note="",
            uploaded_at=stale)
    ids["r5"], _s = run(
        2, "Tractor 380", "Driver Two", "NORTHLINE", "2026-12-03 11:50:00",
        "2026-12-03 12:00:00", "submitted", 0, None, "tractor_6x4", "", [],
        "2026-12-03 11:59:00")

    def defect(org, unit, day, detail, status="open", resolution="",
               source="walkaround", driver=TECH):
        return _insert(con, "defect", org_id=org, source=source,
                       company=COMPANY, block_date=day,
                       date_label="12.1", driver=driver, unit=unit,
                       unit_kind="truck", dvir_type="Pre-trip (walkaround)",
                       status=status, detail=detail, mechanic="",
                       mechanic_notes="", resolution=resolution)

    lights = "Lights & reflectors — Left marker light out"
    ids["d1"] = defect(1, TRACTOR, "2026-12-01", lights)
    ids["d2"] = defect(1, TRACTOR, "2026-12-01", "Tires - LF: bad")
    ids["d3"] = defect(1, TRACTOR, "2026-12-01", lights, "resolved",
                       "repaired")
    ids["d4"] = defect(1, TRACTOR, "2026-12-01",
                       'Tires - 2LI: bad, 6/32" — Sidewall bulge',
                       "resolved", "repaired")
    ids["d5"] = defect(1, TRACTOR, "2026-11-20", "Mirrors — Cracked")
    ids["d6"] = defect(1, TRACTOR, "2026-12-01", "Brakes - Air leak",
                       source="dvir")
    # Fotos de defectos: una que el envío pasó del paso (subida antes) y
    # otra que el taller sumó después.
    for stored, at in (("before.jpg", "2026-12-01 07:10:00"),
                       ("after.jpg", "2026-12-01 10:00:00")):
        _insert(con, "evidence_photo", org_id=1, parent="defect",
                parent_id=ids["d1"], phase="report", unit=TRACTOR,
                filename=stored, stored=stored, size=10, note="",
                uploaded_at=at)
    # Matriz propia de Northline (D8).
    for role, scope in (("__custom__", "__custom__"),
                        ("mechanic", "maint.edit"),
                        ("dispatcher", "fleet.edit"),
                        ("dispatcher", "maint.edit"),
                        ("viewer", "pii.view"),
                        ("safety", "notices.send")):
        _insert(con, "role_scope", org_id=2, role=role, scope=scope)
    con.commit()
    con.close()
    return ids


def test_alembic_migrations_and_backfill():
    path = _TMP / "alembic.db"
    _alembic(path, "upgrade", "a4f8c2e6b9d1")
    now = datetime.now()
    ids = _seed_old_data(path, now)
    log = _alembic(path, "upgrade", "head")

    # 2a: un DVIR por corrida enviada (4), ninguno para la abierta.
    dv = {r[0]: r for r in _sql(path, (
        "SELECT walkaround_id, id, org_id, company, driver, driver_user_id, "
        "entered_by_user_id, unit, unit_kind, signed, result, status, "
        "defects_count, signed_at, fleet_day, odometer, started_at "
        "FROM dvir"))}
    assert set(dv) == {ids["r1"], ids["r2"], ids["r3"], ids["r5"]}, dv
    r1, r2, r3, r5 = (dv[ids[k]] for k in ("r1", "r2", "r3", "r5"))
    # Quién: la membresía de chofer firma; el mecánico lo cargó por él.
    assert (r1[5], r1[6]) == (ids["driver"], None)
    assert (r2[5], r2[6]) == (None, ids["mechanic"])
    assert (r3[5], r3[6]) == (None, None)
    assert r1[9] == 1 and r3[9] == 0, "firmó si hay foto de la firma"
    assert r3[3] == COMPANY, "sin empresa: la única del taller"
    assert r3[8] == "trailer" and r1[8] == "truck"
    assert r1[15] == 481200, "el odómetro del paso de lectura"
    # Horas del server (UTC en el test) -> UTC; día en la zona del taller:
    # la Central por defecto y UTC+14 en Northline.
    assert r1[13].startswith("2026-12-01 07:20:00"), r1[13]
    assert r1[14] == "2026-12-01" and r3[14] == "2026-12-02"
    assert r5[14] == "2026-12-04", "Northline: UTC+14"
    # Estados: R1 tiene defectos abiertos; los de R2 están cerrados.
    assert (r1[10], r1[11], r1[12]) == ("defects", "unsafe", 2)
    assert (r2[10], r2[11]) == ("defects", "resolved")
    assert (r3[10], r3[11]) == ("safe", "safe")

    # Enlace exacto por paso y por llanta; el empate de luces (mismo texto
    # en las dos corridas) se reparte en orden y queda en el log.
    links = {r[0]: r[1:] for r in _sql(path, (
        "SELECT id, dvir_id, walkaround_step_id, category, tire_pos, "
        "opened_at FROM defect"))}
    s1, s2 = ids["r1_steps"], ids["r2_steps"]
    assert links[ids["d1"]][:4] == (r1[1], s1["photo"], "Lights", "")
    assert links[ids["d2"]][:4] == (r1[1], s1["tires"], "Tires", "LF")
    assert links[ids["d3"]][:4] == (r2[1], s2["photo"], "Lights", "")
    assert links[ids["d4"]][:4] == (r2[1], s2["tires"], "Tires", "2LI")
    assert links[ids["d5"]][0] is None and links[ids["d6"]][0] is None
    # opened_at: la firma del DVIR en los enlazados; el 00:00 del día del
    # bloque en la zona de la flota (Central: 06:00 UTC) en el resto.
    assert links[ids["d1"]][4] == r1[13]
    assert links[ids["d5"]][4].startswith("2026-11-20 06:00:00")
    assert links[ids["d6"]][4].startswith("2026-12-01 06:00:00")
    assert f"defecto {ids['d1']} " in log and \
        f"corridas [{ids['r1']}, {ids['r2']}] -> {ids['r1']}" in log, log
    assert "repartidos por orden (empates, R12): 1" in log, log
    assert f"defectos de la app sin corrida: 1 [{ids['d5']}]" in log, log
    # Categorías de los pasos del formulario por defecto.
    assert _sql(path, "SELECT category FROM workflow_step ORDER BY pos") == \
        [("Lights",), ("Tires",), ("Air Lines",), ("",), ("",)]
    assert _sql(path, "SELECT category FROM walkaround_step WHERE id = ?",
                (s1["check"],)) == [("Air Lines",)]

    # 2b: fotos de corridas enviadas bloqueadas (la que el taller sumó
    # después, no) y la corrida vieja abandonada.
    locked = dict(_sql(path, "SELECT stored, locked FROM evidence_photo"))
    assert locked[f"s{ids['r1']}.png"] == 1
    assert locked["before.jpg"] == 1 and locked["after.jpg"] == 0
    assert locked["open.jpg"] == 0
    assert _sql(path, "SELECT status FROM walkaround WHERE id = ?",
                (ids["r4"],)) == [("abandoned",)]

    # D8: Northline (matriz propia) da dvir.inspect a quien tiene maint.edit
    # o fleet.edit, una sola fila por rol; el taller sin filas, nada.
    grants = _sql(path, "SELECT org_id, role FROM role_scope WHERE "
                  "scope = 'dvir.inspect' ORDER BY role")
    assert grants == [(2, "dispatcher"), (2, "mechanic")], grants

    # Bajar: la tabla y las columnas se van; los datos viejos quedan.
    _alembic(path, "downgrade", "a4f8c2e6b9d1")
    cols = {r[1] for r in _sql(path, "PRAGMA table_info(defect)")}
    assert not ({"dvir_id", "category", "opened_at"} & cols)
    assert not _sql(path, "SELECT name FROM sqlite_master WHERE "
                    "type = 'table' AND name = 'dvir'")
    assert _sql(path, "SELECT COUNT(*) FROM defect") == [(6,)]
    assert _sql(path, "SELECT COUNT(*) FROM role_scope") == [(6,)]
    # Y volver a subir deja lo mismo.
    _alembic(path, "upgrade", "head")
    assert _sql(path, "SELECT COUNT(*) FROM dvir") == [(4,)]
    heads = _alembic(path, "heads")
    assert heads.count("(head)") == 1 and "d7a3e9f5b1c4" in heads, heads
    print("OK migraciones: relleno exacto, empate listado, 2b, D8, bajada "
          "y un solo head")


def test_postgres_sql_offline():
    out = _alembic(_TMP / "unused.db", "upgrade", "a4f8c2e6b9d1:head",
                   "--sql",
                   url="postgresql+psycopg://user:secret@localhost/fleet")
    for piece in ("CREATE TABLE dvir", "CREATE UNIQUE INDEX "
                  "ux_dvir_walkaround_id ON dvir (walkaround_id)",
                  "ALTER TABLE defect ADD COLUMN dvir_id INTEGER",
                  "ALTER TABLE evidence_photo ADD COLUMN locked BOOLEAN "
                  "DEFAULT false NOT NULL",
                  "UPDATE evidence_photo SET locked=true",
                  "INSERT INTO role_scope (org_id, role, scope) SELECT "
                  "DISTINCT", "UPDATE walkaround SET status='abandoned'"):
        assert piece in out, piece
    print("OK SQL de Postgres (--sql) de las tres migraciones")


def test_dev_sqlite_mirror():
    """Una SQLite de desarrollo de la fase 1 arranca, gana lo nuevo y se
    rellena una sola vez."""
    path = _TMP / "old_dev.db"
    subprocess.run([sys.executable, "-c", "import app.db"], cwd=_BACKEND,
                   env=_env(path), check=True, timeout=180)
    con = sqlite3.connect(path)
    con.execute("DROP TABLE dvir")
    con.execute("DROP INDEX ix_defect_dvir_id")
    for table, cols in (
            ("defect", ("dvir_id", "walkaround_step_id", "category",
                        "tire_pos", "opened_at")),
            ("workflow_step", ("category",)),
            ("walkaround_step", ("category",)),
            ("evidence_photo", ("locked", "redacted_at", "redacted_by",
                                "redact_reason"))):
        for col in cols:
            con.execute(f"ALTER TABLE {table} DROP COLUMN {col}")
    org = con.execute("SELECT id FROM organization WHERE slug = 'default'"
                      ).fetchone()[0]
    rid = _insert(con, "walkaround", org_id=org, unit=TRACTOR, driver=TECH,
                  company=COMPANY, workflow_id=1, workflow_name="Pre-trip",
                  status="submitted", started_at="2026-12-01 07:00:00",
                  submitted_at="2026-12-01 07:20:00", defects_created=1)
    st = _insert(con, "walkaround_step", org_id=org, walkaround_id=rid,
                 pos=0, type="check", label="Coupling & air lines",
                 required=1, verdict="defect", value="", note="Glad hand")
    sign = _insert(con, "walkaround_step", org_id=org, walkaround_id=rid,
                   pos=1, type="sign", label="Driver signature", required=1,
                   verdict="", value="", note="")
    _insert(con, "evidence_photo", org_id=org, parent="walkstep",
            parent_id=sign, phase="report", unit=TRACTOR, filename="s.png",
            stored="s.png", size=10, note="",
            uploaded_at="2026-12-01 07:19:00")
    d = _insert(con, "defect", org_id=org, source="walkaround",
                company=COMPANY, block_date="2026-12-01", date_label="12.1",
                driver=TECH, unit=TRACTOR, unit_kind="truck",
                dvir_type="Pre-trip (walkaround)", status="open",
                detail="Coupling & air lines — Glad hand", mechanic="",
                mechanic_notes="", resolution="")
    con.commit()
    con.close()
    for _ in range(2):          # la segunda vez no rellena de nuevo
        subprocess.run([sys.executable, "-c", "import app.db"],
                       cwd=_BACKEND, env=_env(path), check=True,
                       timeout=180)
    assert _sql(path, "SELECT walkaround_id, signed, status FROM dvir") == \
        [(rid, 1, "unsafe")]
    assert _sql(path, "SELECT walkaround_step_id, category FROM defect "
                "WHERE id = ?", (d,)) == [(st, "Air Lines")]
    assert _sql(path, "SELECT locked FROM evidence_photo") == [(1,)]
    print("OK SQLite de dev de la fase 1: columnas nuevas y relleno, una vez")


# ----- Envío ------------------------------------------------------------------

def test_submit_creates_dvir_idempotent():
    mech = _user("mechanic")
    run = _start(user_id=mech["id"])
    _photos(run)
    out = walkarounds.submit(
        run["id"], _results(run, "defect", "Left marker light out",
                            {"LF": 3}), actor_id=mech["id"])
    assert out["status"] == "submitted" and out["already_submitted"] is False
    assert out["defects_created"] == 2 and out["dvir_id"]
    dv = _dvir_row(out["dvir_id"])
    assert (dv.walkaround_id, dv.result, dv.status, dv.defects_count) == \
        (run["id"], "defects", "unsafe", 2)
    assert dv.signed is True and dv.odometer == 481200
    assert (dv.entered_by_user_id, dv.driver_user_id) == (mech["id"], None)
    # El reenvío (corte de red, doble toque) devuelve lo mismo.
    again = walkarounds.submit(run["id"], _results(run),
                               actor_id=mech["id"])
    assert again["already_submitted"] is True
    assert again["dvir_id"] == out["dvir_id"]
    assert len(_defects_of(out["dvir_id"])) == 2
    # Por HTTP tampoco hay 500.
    r = client.post(f"/api/walkarounds/{run['id']}/submit",
                    json={"results": []}, headers=_headers("mechanic"))
    assert r.status_code == 200, r.text
    assert r.json()["dvir_id"] == out["dvir_id"]

    # Dos envíos a la vez: uno toma la corrida, el otro espera y devuelve
    # el mismo DVIR.
    run2 = _start()
    _photos(run2)
    results, errors = [], []

    def send():
        tenant.set_current_org(ORG)
        try:
            results.append(walkarounds.submit(
                run2["id"], _results(run2, "defect", "Lens cracked")))
        except Exception as exc:  # noqa: BLE001
            errors.append(exc)

    threads = [threading.Thread(target=send) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(60)
    assert not errors, errors
    assert {r["dvir_id"] for r in results} != {None}
    assert len({r["dvir_id"] for r in results}) == 1, results
    assert sorted(r["already_submitted"] for r in results) == [False, True]
    with db.SessionLocal() as s:
        n = s.scalar(db.select(db.func.count(db.Dvir.id)).where(
            db.Dvir.walkaround_id == run2["id"]))
    assert n == 1
    assert len(_defects_of(results[0]["dvir_id"])) == 1
    print("OK envío: nace el DVIR; reenvío y envíos a la vez, mismo dvir_id")


def test_signature_required_and_added():
    run = _start()
    _photos(run, sign=False)
    try:
        walkarounds.submit(run["id"], _results(run))
        raise AssertionError("sin firma debió fallar")
    except ValueError as exc:
        assert "signature is missing" in str(exc), str(exc)
    assert walkarounds.get(run["id"])["status"] == "in_progress"
    assert walkarounds.get(run["id"])["dvir_id"] is None
    # Un formulario de antes, guardado sin firma (hoy no se puede guardar
    # así): la copia de la corrida suma una firma obligatoria al final.
    wf = workflows.active_workflow()
    with db.SessionLocal() as s:
        s.execute(delete(db.WorkflowStep).where(
            db.WorkflowStep.workflow_id == wf["id"],
            db.WorkflowStep.type == "sign"))
        s.commit()
    old = _start()
    assert [st["type"] for st in old["steps"]][-1] == "sign"
    assert old["steps"][-1]["required"] is True
    assert len(old["steps"]) == len(wf["steps"])
    workflows.save_workflow(wf["id"], {"name": wf["name"], "steps": [
        {k: st[k] for k in ("type", "label", "required", "category")}
        for st in wf["steps"]]})
    print("OK firma: sin la foto no se envía; start() la agrega si falta")


def test_category_in_defect():
    wf = workflows.active_workflow()
    steps = [{k: st[k] for k in ("type", "label", "required", "category")}
             for st in wf["steps"]]
    workflows.save_workflow(wf["id"], {"name": wf["name"], "steps": [
        steps[0], {"type": "check", "label": "Door seals", "required": True,
                   "category": "Doors"}, *steps[1:]]})
    run = _start(TRAILER, kind="trailer", subtype="reefer")
    _photos(run)
    res = _results(run, bad={"2RO": 1})
    door = next(st for st in run["steps"] if st["label"] == "Door seals")
    assert door["category"] == "Doors"
    for r in res:
        if r["step_id"] == door["id"]:
            r.update(verdict="defect", note="Latch broken")
    out = walkarounds.submit(run["id"], res)
    ds = _defects_of(out["dvir_id"])
    by_detail = {d.detail: d for d in ds}
    latch = by_detail["Doors - Door seals: Latch broken"]
    assert (latch.category, latch.tire_pos, latch.walkaround_step_id) == \
        ("Doors", "", door["id"])
    tire = by_detail['Tires - 2RO: bad, 1/32" (below DOT minimum)']
    assert (tire.category, tire.tire_pos) == ("Tires", "2RO")
    dv = _dvir_row(out["dvir_id"])
    assert latch.opened_at == dv.signed_at and dv.unit_kind == "trailer"
    assert latch.block_date == dv.fleet_day
    # Lo mismo por list_defects (lo que lee la web).
    rows = {d["detail"]: d for d in db.list_defects(unit=TRAILER)}
    row = rows["Doors - Door seals: Latch broken"]
    assert (row["dvir_id"], row["category"], row["tire_pos"]) == \
        (dv.id, "Doors", "")
    assert row["opened_at"]
    workflows.save_workflow(wf["id"], {"name": wf["name"], "steps": steps})
    print("OK categoría: el defecto nace '<categoría> - <etiqueta>: <nota>'")


def test_close_reopen_recomputes_status():
    run = _start()
    _photos(run)
    out = walkarounds.submit(run["id"], _results(
        run, "defect", "Right marker out", {"RF": 2}))
    ids = [d.id for d in _defects_of(out["dvir_id"])]
    assert len(ids) == 2
    app_defects.close([ids[0]], "repaired", "Bulb replaced")
    assert _dvir_row(out["dvir_id"]).status == "unsafe"
    app_defects.close([ids[1]], "repaired", "Tire replaced")
    assert _dvir_row(out["dvir_id"]).status == "resolved"
    assert _dvir_row(out["dvir_id"]).result == "defects", "lo firmado queda"
    app_defects.reopen([ids[1]], "Still leaking")
    assert _dvir_row(out["dvir_id"]).status == "unsafe"
    print("OK cerrar y reabrir recalculan el estado del DVIR")


def test_fleet_tz():
    h = _headers("admin")
    r = client.post("/api/org", json={"fleet_tz": "Mars/Olympus",
                                      "labor_rate": 99}, headers=h)
    assert r.status_code == 400 and "Unknown time zone" in r.text, r.text
    assert client.get("/api/org", headers=h).json()["labor_rate"] != 99
    assert client.get("/api/org", headers=h).json()["fleet_tz"] == \
        fleet_time.default_name()
    r = client.post("/api/org", json={"fleet_tz": FAR_EAST}, headers=h)
    assert r.status_code == 200 and r.json()["fleet_tz"] == FAR_EAST
    run = _start()
    _photos(run)
    out = walkarounds.submit(run["id"], _results(run, "defect", "Out"))
    dv = _dvir_row(out["dvir_id"])
    local = dv.signed_at.replace(tzinfo=timezone.utc) + timedelta(hours=14)
    assert dv.fleet_day == local.date()
    assert _defects_of(dv.id)[0].block_date == dv.fleet_day
    # El motor del reporte del ELD también lee la zona del taller.
    engine._tz_cache.clear()
    assert engine.parse_signed_at("2026-05-15T08:27:00Z") == \
        datetime(2026, 5, 15, 22, 27)
    # Volver a la de por defecto la guarda vacía ("sin configurar").
    r = client.post("/api/org", json={"fleet_tz": fleet_time.default_name()},
                    headers=h)
    assert r.json()["fleet_tz"] == fleet_time.default_name()
    with db.SessionLocal() as s:
        raw = json.loads(s.get(db.OrgSetting, (ORG, "org_config")).value_json)
    assert raw["fleet_tz"] == ""
    engine._tz_cache.clear()
    print("OK fleet_tz: 400 si no existe, define el día de la flota")


# ----- Lectura: /api/dvirs y /api/me/dvirs -------------------------------------

def test_dvirs_api():
    h = _headers("viewer")          # leer no pide permisos
    r = client.get("/api/dvirs", headers=h)
    assert r.status_code == 200, r.text
    page = r.json()
    assert page["total"] >= 5 and page["limit"] == 50
    signed = [d["signed_at"] for d in page["dvirs"]]
    assert signed == sorted(signed, reverse=True), "el más nuevo primero"
    one = client.get("/api/dvirs?limit=1&offset=1", headers=h).json()
    assert one["dvirs"][0]["id"] == page["dvirs"][1]["id"]
    trailer = client.get(f"/api/dvirs?unit={TRAILER}", headers=h).json()
    assert trailer["dvirs"] and all(d["unit"] == TRAILER
                                    for d in trailer["dvirs"])
    for q, field, value in (("status=unsafe", "status", "unsafe"),
                            ("result=defects", "result", "defects")):
        rows = client.get(f"/api/dvirs?{q}", headers=h).json()["dvirs"]
        assert rows and all(d[field] == value for d in rows), q
    today = page["dvirs"][0]["fleet_day"]
    since = client.get(f"/api/dvirs?since={today}&until={today}",
                       headers=h).json()
    assert since["total"] >= 1 and all(d["fleet_day"] == today
                                       for d in since["dvirs"])
    assert client.get("/api/dvirs?status=open", headers=h).status_code == 422
    assert client.get("/api/dvirs?limit=500", headers=h).status_code == 422

    # El detalle: pasos con sus fotos (la firma), llantas y defectos.
    first = next(d for d in page["dvirs"] if d["defects_count"])
    det = client.get(f"/api/dvirs/{first['id']}", headers=h).json()
    sign = next(st for st in det["steps"] if st["type"] == "sign")
    assert sign["photos"] and sign["photos"][0]["locked"] is True
    tires = next(st for st in det["steps"] if st["type"] == "tires")
    assert len(tires["tires"]) == len(det["layout"]["walk"])
    assert len(det["defects"]) == det["defects_count"]
    assert {"detail", "category", "tire_pos", "status", "opened_at",
            "photos", "walkaround_step_id"} <= set(det["defects"][0])
    assert client.get("/api/dvirs/999999", headers=h).status_code == 404
    assert client.get("/api/dvirs/0", headers=h).status_code == 422

    # Otro taller no se ve, ni en la lista ni en el detalle.
    other = _new_org("northline", "Northline Reefer Service")
    with _as_org(other):
        run = _start("Tractor 380", "Driver Two")
        _photos(run)
        theirs = walkarounds.submit(run["id"], _results(run))["dvir_id"]
    mine = client.get("/api/dvirs?limit=200", headers=h).json()
    assert theirs not in {d["id"] for d in mine["dvirs"]}
    assert client.get(f"/api/dvirs/{theirs}", headers=h).status_code == 404
    hb = _headers("viewer", other)
    assert client.get(f"/api/dvirs/{theirs}", headers=hb).status_code == 200
    assert client.get("/api/dvirs", headers=hb).json()["total"] == 1
    print("OK /api/dvirs: filtros, página, detalle y cada taller lo suyo")


def _driver_token(org_id: int, roster: str, phone: str) -> str:
    with _as_org(org_id):
        tms.save_driver(roster, {"company": COMPANY, "truck": TRACTOR,
                                 "trailer": TRAILER})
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


def _me_submit(tok: str, note: str = "") -> dict:
    hd = {"Authorization": f"Bearer {tok}"}
    r = client.post("/api/me/walkarounds", json={"unit": TRACTOR}, headers=hd)
    assert r.status_code == 200, r.text
    run = r.json()
    for st in run["steps"]:
        if st["type"] in ("photo", "sign"):
            r = client.post(f"/api/me/walksteps/{st['id']}/photos",
                            files={"files": ("p.png", PNG, "image/png")},
                            headers=hd)
            assert r.status_code == 200, r.text
    r = client.post(f"/api/me/walkarounds/{run['id']}/submit", headers=hd,
                    json={"results": _results(
                        run, "defect" if note else "ok", note)})
    assert r.status_code == 200, r.text
    return r.json()


def test_me_dvirs_only_own():
    tok = _driver_token(ORG, TECH, "+15125550101")
    tok2 = _driver_token(ORG, "Driver Two", "+15125550102")
    hd = {"Authorization": f"Bearer {tok}"}
    out = _me_submit(tok, "Mud flap torn")
    assert out["dvir_id"] and out["already_submitted"] is False
    again = client.post(f"/api/me/walkarounds/{out['id']}/submit",
                        json={"results": []}, headers=hd)
    assert again.status_code == 200 and \
        again.json()["dvir_id"] == out["dvir_id"]
    theirs = _me_submit(tok2)["dvir_id"]
    # Uno que el taller cargó por L. Cordero: no lo firmó él en la app.
    staff = _start()["id"]
    _photos(walkarounds.get(staff))
    staff_dvir = walkarounds.submit(
        staff, _results(walkarounds.get(staff)))["dvir_id"]

    mine = client.get("/api/me/dvirs", headers=hd)
    assert mine.status_code == 200, mine.text
    ids = [d["id"] for d in mine.json()["dvirs"]]
    assert ids == [out["dvir_id"]], (ids, theirs, staff_dvir)
    assert mine.json()["dvirs"][0]["driver_user_id"] is not None
    det = client.get(f"/api/me/dvirs/{out['dvir_id']}", headers=hd)
    assert det.status_code == 200 and det.json()["defects"][0]["detail"] \
        .endswith("Mud flap torn")
    for other in (theirs, staff_dvir, 999999):
        assert client.get(f"/api/me/dvirs/{other}",
                          headers=hd).status_code == 404
    # El personal del taller no usa las rutas del chofer.
    assert client.get("/api/me/dvirs",
                      headers=_headers("admin")).status_code == 403
    print("OK /api/me/dvirs: el chofer ve solo los que firmó él")


if __name__ == "__main__":
    test_alembic_migrations_and_backfill()
    test_postgres_sql_offline()
    test_dev_sqlite_mirror()
    test_submit_creates_dvir_idempotent()
    test_signature_required_and_added()
    test_category_in_defect()
    test_close_reopen_recomputes_status()
    test_fleet_tz()
    test_dvirs_api()
    test_me_dvirs_only_own()
    print("\nALL DVIR REGISTRY TESTS PASSED")
