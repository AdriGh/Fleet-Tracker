# -*- coding: utf-8 -*-
"""Tests de la fase 1 de la fusión DVIR + walkaround: los defectos de la app
en todas las pantallas, con cierre.

`python backend/tests/test_defects_app.py`. SQLite temporal fresca y el ELD
de demo explícito (FLEET_DEMO=1), salvo donde se prueba la demo implícita.
Datos ficticios: el taller Brazos Diesel Works, el técnico L. Cordero, la
manager M. Rivas y unidades como "Tractor 212" o "Trailer 4127".

Lo que NO hay que perder:
  - la migración (Alembic y el espejo de db._migrate para el SQLite de
    desarrollo) sube y baja limpia y deja un solo head;
  - parse_signed_at entiende la hora ISO del ELD;
  - un taller nuevo arranca una inspección sin abrir Form;
  - reimportar o borrar un día con fotos en sus defectos da 409;
  - con el ELD de demo, un walkaround con un defecto aparece en
    open-defects ('Open'), en defect-stats ('Unsafe': el KPI Unsafe y el
    filtro por estado lo cuentan) y en el conteo de Fleet;
  - dos re-reportes del mismo texto, o de la misma llanta, son un grupo ×2;
  - cerrar el grupo lo saca de todo, deja un evento por fila, y reabrirlo
    lo devuelve;
  - una unidad archivada no aparece;
  - group_of trae el grupo entero de un defecto de la app (las grafías de
    la unidad, la unidad archivada y el cierre), para el detalle del DVIR;
  - con demo implícita, las filas sintéticas no entran en los conteos;
  - todo lo anterior también si el ELD falla o no hay ELD (solo CSV).
"""
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'defects_app.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ["FLEET_DEMO"] = "1"

from datetime import date, datetime, timedelta       # noqa: E402

from fastapi.testclient import TestClient            # noqa: E402

from app import config, db                           # noqa: E402
from app.core import (                               # noqa: E402
    app_defects, auth, demo_eld, evidence, fleet_time, manual_units, samsara,
    tenant, walkarounds, workflows,
)
from app.main import app                             # noqa: E402

ORG = db.default_org_id()
tenant.set_current_org(ORG)
client = TestClient(app)        # sin `with`: no arranca el loop de alertas

# Fotos y Excel generados van al temporal, no a las carpetas del repo.
evidence.UPLOADS_DIR = _TMP / "uploads"
config.JOBS_DIR = _TMP / "jobs"
config.JOBS_DIR.mkdir()

JPG = b"\xff\xd8\xff\xe0" + b"x" * 128     # bytes con pinta de JPEG alcanzan
PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 64
COMPANY = "BRAZOS DIESEL WORKS"
DEMO_CO = demo_eld._COMPANY    # la empresa inventada del ELD de demo
# El día de la flota (la zona por defecto: el taller no la configura). Los
# defectos y el Last DVIR de la app usan ese día, no la fecha del server:
# con date.today() el test fallaba de noche, cuando las dos no coinciden.
TODAY = fleet_time.fleet_day(fleet_time.utc_now(), fleet_time.zone()).isoformat()

_users: dict[tuple, dict] = {}


def _headers(role: str = "admin", org_id: int | None = None) -> dict:
    """Bearer de un usuario del rol (y taller) pedido; token directo, sin
    pasar por el login (que tiene límite por IP)."""
    key = (role, org_id)
    if key not in _users:
        tag = f"{role}-{org_id or 'default'}"
        _users[key] = auth.create_user(
            f"Test {tag}", f"test-{tag}", "test-password-123", role=role,
            org_id=org_id)
    return {"Authorization": f"Bearer {auth.issue_token(_users[key]['id'])}"}


def _new_org(slug: str, name: str) -> int:
    with db.SessionLocal() as s:
        org = db.Organization(slug=slug, name=name, active=True,
                              created_at=datetime.now())
        s.add(org)
        s.commit()
        return org.id


# ----- Migración -----------------------------------------------------------

def _run_py(code: str, db_path: Path) -> str:
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
    env.pop("FLEET_SKIP_DB_INIT", None)
    out = subprocess.run([sys.executable, "-c", code], cwd=_BACKEND, env=env,
                         capture_output=True, text=True, errors="replace",
                         timeout=180)
    assert out.returncode == 0, out.stderr[-2000:]
    return out.stdout.strip()


def test_old_dev_sqlite_gets_the_columns():
    """Una SQLite de desarrollo de antes de la fase 1 (defect sin
    resolution/resolved_at y sin defect_event) arranca y queda al día."""
    path = _TMP / "old_dev.db"
    _run_py("import app.db", path)                      # esquema completo
    con = sqlite3.connect(path)
    con.execute("DROP TABLE defect_event")
    con.execute("ALTER TABLE defect DROP COLUMN resolution")
    con.execute("ALTER TABLE defect DROP COLUMN resolved_at")
    con.execute(
        "INSERT INTO defect (source, company, block_date, date_label, "
        "driver, unit, unit_kind, dvir_type, status, detail, mechanic, "
        "mechanic_notes) VALUES ('walkaround', 'BRAZOS DIESEL WORKS', "
        "'2026-12-01', '12.1', 'L. Cordero', 'Tractor 212', 'truck', "
        "'Pre-trip (walkaround)', 'open', 'Lights & reflectors', '', '')")
    con.commit()
    con.close()
    out = _run_py(
        "from app import db; s = db.SessionLocal(); "
        "d = s.scalars(db.select(db.Defect)).one(); "
        "print(repr(d.resolution), d.resolved_at)", path)
    assert out.splitlines()[-1] == "'' None", out
    con = sqlite3.connect(path)
    cols = {r[1] for r in con.execute("PRAGMA table_info(defect)")}
    tables = {r[0] for r in con.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
    assert {"resolution", "resolved_at"} <= cols
    assert "defect_event" in tables
    print("OK SQLite de dev vieja: defect gana resolution/resolved_at y "
          "aparece defect_event")


def test_alembic_migration():
    """a4f8c2e6b9d1 sube y baja limpia sobre f2a3b4c5d6e7; los defectos que
    ya había quedan sin resolución y sobreviven a la bajada."""
    path = _TMP / "alembic.db"
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{path.as_posix()}"
    env["FLEET_SKIP_DB_INIT"] = "1"
    ini = str(_BACKEND / "alembic.ini")

    def alembic(*args):
        out = subprocess.run(
            [sys.executable, "-m", "alembic", "-c", ini, *args],
            cwd=_BACKEND, env=env, capture_output=True, text=True,
            errors="replace", timeout=180)
        assert out.returncode == 0, out.stderr[-2000:]
        return out.stdout

    def sql(query: str):
        con = sqlite3.connect(path)
        try:
            rows = con.execute(query).fetchall()
            con.commit()
            return rows
        finally:
            con.close()

    def defect_cols() -> set:
        return {r[1] for r in sql("PRAGMA table_info(defect)")}

    def tables() -> set:
        return {r[0] for r in sql(
            "SELECT name FROM sqlite_master WHERE type = 'table'")}

    alembic("upgrade", "f2a3b4c5d6e7")
    sql("INSERT INTO defect (source, company, block_date, date_label, "
        "driver, unit, unit_kind, dvir_type, status, detail, mechanic, "
        "mechanic_notes) VALUES ('walkaround', 'BRAZOS DIESEL WORKS', "
        "'2026-12-01', '12.1', 'L. Cordero', 'Tractor 212', 'truck', "
        "'Pre-trip (walkaround)', 'open', 'Lights & reflectors', '', '')")
    alembic("upgrade", "a4f8c2e6b9d1")
    assert {"resolution", "resolved_at"} <= defect_cols()
    assert "defect_event" in tables()
    assert sql("SELECT status, resolution, resolved_at FROM defect") == \
        [("open", "", None)]
    idx = {r[1] for r in sql("PRAGMA index_list(defect_event)")}
    assert {"ix_defect_event_org_id", "ix_defect_event_defect_id"} <= idx
    alembic("downgrade", "f2a3b4c5d6e7")
    assert not ({"resolution", "resolved_at"} & defect_cols())
    assert "defect_event" not in tables()
    assert sql("SELECT unit, status FROM defect") == [("Tractor 212", "open")]
    # Un solo head (las fases siguientes encadenan desde a4f8c2e6b9d1).
    heads = alembic("heads")
    assert heads.count("(head)") == 1, heads
    assert "a4f8c2e6b9d1" in alembic("history"), "sigue en la cadena"
    print("OK migración Alembic: sube, baja sin perder defectos y queda "
          "un solo head")


# ----- De paso: la hora de firma ISO del ELD ---------------------------------

def test_parse_signed_at_iso():
    from app.core import engine

    # Con zona: pasa a la hora de la flota (Central: -5 en verano, -6 en
    # invierno) y vuelve sin zona, como los formatos de texto.
    assert engine.parse_signed_at("2026-05-15T08:27:00Z") == \
        datetime(2026, 5, 15, 3, 27)
    assert engine.parse_signed_at("2026-01-15T12:00:00Z") == \
        datetime(2026, 1, 15, 6, 0)
    assert engine.parse_signed_at("2026-05-15T08:27:00-05:00") == \
        datetime(2026, 5, 15, 8, 27)
    # Sin zona: tal cual. Los formatos de siempre siguen igual.
    assert engine.parse_signed_at("2026-05-15 08:27") == \
        datetime(2026, 5, 15, 8, 27)
    assert engine.parse_signed_at("May 15, 2026 3:27 AM") == \
        datetime(2026, 5, 15, 3, 27)
    assert engine.parse_signed_at("12/01/2026 14:05") == \
        datetime(2026, 12, 1, 14, 5)
    for junk in (None, "", "nan", "not a date"):
        assert engine.parse_signed_at(junk) is None, junk
    # El estado del día sale del DVIR firmado más tarde: antes, con ISO,
    # todas las horas eran None y ganaba el primero de la lista.
    assert engine._consolidate([
        (engine.parse_signed_at("2026-05-15T09:00:00Z"), "Safe"),
        (engine.parse_signed_at("2026-05-15T15:30:00Z"), "Unsafe"),
        (engine.parse_signed_at("2026-05-15T11:00:00Z"), "Safe"),
    ]) == "Unsafe"
    # La hora que se repite al atrasar el reloj (1 de noviembre): dos
    # firmas distintas dan la misma hora local, o se invierten (06:45Z es
    # 01:45 y 07:10Z es 01:10). Gana igual la firmada más tarde.
    first = engine.parse_signed_at("2026-11-01T06:30:00Z")
    second = engine.parse_signed_at("2026-11-01T07:30:00Z")
    assert first == second == datetime(2026, 11, 1, 1, 30)
    assert (first.fold, second.fold) == (0, 1)
    for signed in (
            [("2026-11-01T06:30:00Z", "Unsafe"), ("2026-11-01T07:30:00Z",
                                                  "Safe")],
            [("2026-11-01T07:30:00Z", "Safe"), ("2026-11-01T06:30:00Z",
                                                "Unsafe")],
            [("2026-11-01T06:45:00Z", "Unsafe"), ("2026-11-01T07:10:00Z",
                                                  "Safe")],
            [("2026-11-01T05:00:00Z", "Unsafe"), ("2026-11-01T07:10:00Z",
                                                  "Safe"),
             ("2026-11-01T06:45:00Z", "Unsafe")]):
        assert engine._consolidate(
            [(engine.parse_signed_at(t), st) for t, st in signed]) == \
            "Safe", signed
    # Sin zona (los formatos de texto) se compara la hora como siempre.
    assert engine._consolidate([
        (engine.parse_signed_at("Nov 01, 2026 1:45 AM"), "Unsafe"),
        (engine.parse_signed_at("Nov 01, 2026 1:10 AM"), "Safe"),
    ]) == "Unsafe"
    print("OK parse_signed_at entiende ISO (con zona -> hora de la flota)")


# ----- De paso: un taller nuevo inspecciona sin abrir Form -----------------

def test_new_shop_starts_inspection_without_form():
    """Un taller recién creado arranca su primer walkaround sin haber
    abierto Form: active_workflow siembra el Pre-trip genérico."""
    org = _new_org("mesa-truck-trailer", "Mesa Truck & Trailer")
    h = _headers("admin", org)
    r = client.post("/api/walkarounds", headers=h, json={
        "unit": "Trailer 4127", "driver": "L. Cordero",
        "company": "MESA TRUCK & TRAILER"})
    assert r.status_code == 200, r.text
    run = r.json()
    assert [s["label"] for s in run["steps"]][:3] == \
        ["Lights & reflectors", "Tires & wheels", "Coupling & air lines"]
    assert run["workflow_name"] == "Pre-trip"
    r = client.get("/api/workflows/active", headers=h)
    assert r.status_code == 200 and r.json()["name"] == "Pre-trip"
    # El sembrado es del taller nuevo y no toca a nadie más.
    with db.SessionLocal() as s:
        tenant.set_current_org(None)
        try:
            wfs = s.scalars(db.select(db.Workflow)).all()
        finally:
            tenant.set_current_org(ORG)
    assert [w.org_id for w in wfs] == [org], [w.org_id for w in wfs]
    # Sin tenant en el contexto no se siembra nada (la fila quedaría sin
    # org): sigue contestando None, como antes.
    tenant.set_current_org(None)
    try:
        with db.SessionLocal() as s:
            s.query(db.WorkflowStep).delete()
            s.query(db.Workflow).delete()
            s.commit()
        assert workflows.active_workflow() is None
        with db.SessionLocal() as s:
            assert s.scalars(db.select(db.Workflow)).first() is None
        # Sin formulario, arrancar dice dónde se arma (fase 3).
        try:
            walkarounds.start(unit="Trailer 4127", driver="L. Cordero")
        except ValueError as e:
            assert str(e) == "No active form. Set one up in DVIR → Form.", e
        else:
            raise AssertionError("arrancó una inspección sin formulario")
    finally:
        tenant.set_current_org(ORG)
    print("OK un taller nuevo arranca una inspección sin abrir Form")


def test_seed_runs_once_when_requests_cross():
    """Varios pedidos a la vez de un taller nuevo (dos choferes a primera
    hora) siembran UN solo Pre-trip y todos reciben el mismo."""
    import datetime as _dt
    import threading

    from sqlalchemy.dialects import postgresql

    org = _new_org("brazos-seed", "Brazos Diesel Works (seed)")

    class SlowNow(_dt.datetime):
        @classmethod
        def now(cls, tz=None):
            time.sleep(0.3)     # ensancha la ventana entre revisar e insertar
            return _dt.datetime.now(tz)

    barrier = threading.Barrier(4)
    got: list = []

    def first_inspection():
        tok = tenant.set_current_org(org)
        try:
            barrier.wait()
            wf = workflows.active_workflow()
            got.append(wf and wf["id"])
        except Exception as exc:  # noqa: BLE001 — se ve en el assert
            got.append(repr(exc))
        finally:
            tenant.reset_current_org(tok)

    workflows.datetime = SlowNow
    try:
        threads = [threading.Thread(target=first_inspection)
                   for _ in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(60)
    finally:
        workflows.datetime = _dt.datetime
    tok = tenant.set_current_org(None)
    try:
        with db.SessionLocal() as s:
            seeded = [(w.id, w.active) for w in s.scalars(
                db.select(db.Workflow).where(db.Workflow.org_id == org))]
    finally:
        tenant.reset_current_org(tok)
    assert len(seeded) == 1 and seeded[0][1] is True, seeded
    assert got == [seeded[0][0]] * 4, got
    # Entre procesos (Postgres) los ordena el bloqueo de la fila del taller,
    # sin frenar las FK de las demás escrituras.
    sql = str(workflows._lock_shop(org).compile(dialect=postgresql.dialect()))
    assert sql.rstrip().endswith("FOR NO KEY UPDATE"), sql
    print("OK varios pedidos a la vez de un taller nuevo siembran un solo "
          "Pre-trip")


# ----- De paso: un día con fotos en sus defectos no se reemplaza ni borra --

_DVIR_CSV = (
    "Vehicle Name,Trailer,Author,Signed At,Status,Type,"
    "Vehicle Defect Details,Trailer Defect Details,Mechanic Notes\n"
    'Tractor 212,,L. Cordero,"Dec 01, 2026 6:15 AM",Unsafe,preTrip,'
    "Brake light out,,\n").encode()
_ACTIVITY_CSV = b"Vehicle Name,Distance (mi)\nTractor 212,120\n"


def _generate_day() -> "object":
    """Genera (y guarda) el día 12.1 del taller por el flujo de archivos."""
    from app.api import routes
    routes._batches["brazos-12-1"] = {
        "dvir": ("dvir.csv", _DVIR_CSV),
        "act": ("activity.csv", _ACTIVITY_CSV)}
    return client.post("/api/batch/generate", headers=_headers(), json={
        "batch_id": "brazos-12-1",
        "blocks": [{"company": COMPANY, "date_label": "12.1",
                    "dvir_file_id": "dvir", "activity_file_id": "act"}]})


def _day_defects() -> list[dict]:
    return db.list_defects(company=COMPANY)


def test_block_with_photos_is_409():
    r = _generate_day()
    assert r.status_code == 200, r.text
    first = _day_defects()
    assert [(d["unit"], d["detail"], d["source"]) for d in first] == \
        [("Tractor 212", "Brake light out", "dvir")]
    assert first[0]["block_id"] is not None
    # Sin fotos se reemplaza como siempre (defecto nuevo, id nuevo).
    assert _generate_day().status_code == 200
    second = _day_defects()
    assert len(second) == 1 and second[0]["id"] != first[0]["id"]
    block_id = second[0]["block_id"]

    photo = evidence.save_photo("defect", second[0]["id"], "light.jpg", JPG,
                                unit="Tractor 212")
    assert db.blocks_with_photos([(COMPANY, date(2026, 12, 1)),
                                  (COMPANY, date(2026, 12, 2))]) == \
        [(COMPANY, date(2026, 12, 1))]
    # Reimportar desde archivos: 409 antes de guardar nada.
    r = _generate_day()
    assert r.status_code == 409, r.text
    assert f"{COMPANY} 12.1" in r.json()["detail"]
    assert _day_defects() == second, "un 409 no toca el día guardado"
    # Guardar directo: la misma regla en save_block.
    try:
        db.save_block(COMPANY, "12.1", date(2026, 12, 1), [],
                      {"n_reports": 0, "n_no_dvir": 0, "n_unsafe": 0,
                       "fleet_safe_pct": 0.0}, [])
        raise AssertionError("save_block debió negarse")
    except db.BlockHasPhotos as exc:
        assert (exc.company, exc.date_label) == (COMPANY, "12.1")
    # Borrar el día: 409 y el bloque sigue ahí.
    r = client.delete(f"/api/dvir/blocks/{block_id}", headers=_headers())
    assert r.status_code == 409, r.text
    assert db.get_block(block_id) is not None
    assert evidence.list_photos("defect", second[0]["id"])
    # Sin las fotos, se borra.
    assert evidence.delete_photo(photo["id"])
    r = client.delete(f"/api/dvir/blocks/{block_id}", headers=_headers())
    assert r.status_code == 200 and db.get_block(block_id) is None

    # Import desde el ELD (demo): la misma regla.
    day = "2026-12-03"
    body = {"date": day, "company": DEMO_CO}
    r = client.post("/api/reporting/eld/import", headers=_headers(),
                    json=body)
    assert r.status_code == 200, r.text
    with db.SessionLocal() as s:
        blk = s.scalars(db.select(db.ReportBlock).where(
            db.ReportBlock.company == DEMO_CO,
            db.ReportBlock.block_date == date(2026, 12, 3))).one()
        d = db.Defect(block_id=blk.id, company=DEMO_CO,
                      block_date=blk.block_date, date_label="12.3",
                      driver="L. Cordero", unit="Tractor 212",
                      unit_kind="truck", dvir_type="preTrip",
                      status="Unsafe", detail="Mirror cracked", mechanic="",
                      mechanic_notes="")
        s.add(d)
        s.commit()
        defect_id = d.id
    evidence.save_photo("defect", defect_id, "mirror.jpg", JPG,
                        unit="Tractor 212")
    r = client.post("/api/reporting/eld/import", headers=_headers(),
                    json=body)
    assert r.status_code == 409, r.text
    assert f"{DEMO_CO} 12.3" in r.json()["detail"]
    with db.SessionLocal() as s:
        assert s.get(db.Defect, defect_id) is not None
    print("OK reimportar o borrar un día con fotos en sus defectos da 409")


def test_batch_photo_guard_is_one_query():
    """La guarda 409 del lote revisa todos los días con UNA consulta (antes
    eran tres por día) y solo ve los bloques del taller."""
    from sqlalchemy import event

    metrics = {"n_reports": 1, "n_no_dvir": 0, "n_unsafe": 1,
               "fleet_safe_pct": 0.0}
    base = date(2026, 11, 1)
    keys = [(COMPANY, base + timedelta(days=k)) for k in range(10)]
    for _co, day in keys:
        db.save_block(COMPANY, f"{day.month}.{day.day}", day, [], metrics, [
            {"driver": "L. Cordero", "unit": "Tractor 212",
             "unit_kind": "truck", "dvir_type": "Pre-trip",
             "status": "Unsafe", "detail": f"Marker lamp {i} out",
             "mechanic": "", "mechanic_notes": ""} for i in range(3)])
    with_photo = keys[4]
    with db.SessionLocal() as s:
        defect_id = s.scalars(
            db.select(db.Defect.id).join(db.ReportBlock)
            .where(db.ReportBlock.company == COMPANY,
                   db.ReportBlock.block_date == with_photo[1])).first()
    evidence.save_photo("defect", defect_id, "lamp.jpg", JPG,
                        unit="Tractor 212")

    selects = {"n": 0}

    def count(_conn, _cursor, statement, *_args):
        if statement.lstrip().upper().startswith("SELECT"):
            selects["n"] += 1

    event.listen(db._engine, "before_cursor_execute", count)
    try:
        clash = db.blocks_with_photos(keys + [keys[0]])
    finally:
        event.remove(db._engine, "before_cursor_execute", count)
    assert clash == [with_photo], clash
    assert selects["n"] == 1, selects
    assert db.blocks_with_photos([]) == []
    # Otro taller con la misma empresa y los mismos días no ve esa foto.
    other = _new_org("northline-photos", "Northline Reefer Service")
    tok = tenant.set_current_org(other)
    try:
        assert db.blocks_with_photos(keys) == []
    finally:
        tenant.reset_current_org(tok)
    print("OK la guarda 409 del lote hace una sola consulta y no ve otros "
          "talleres")


# ----- Lectura: los defectos de la app en todas las pantallas ---------------

def _walk(unit: str, lights: str = "", coupling: str = "",
          tires: dict | None = None) -> dict:
    """Envía un walkaround de `unit` por la API con el formulario por
    defecto: luces y acople con defecto si viene su nota; llantas buenas
    salvo `tires` ({posición: {rating, tread, note}})."""
    h = _headers()
    r = client.post("/api/walkarounds", headers=h, json={
        "unit": unit, "driver": "L. Cordero", "company": COMPANY})
    assert r.status_code == 200, r.text
    run = r.json()
    steps = run["steps"]
    evidence.save_photo("walkstep", steps[0]["id"], "lights.jpg", JPG)
    evidence.save_photo("walkstep", steps[4]["id"], "sig.png", PNG)
    rated = []
    for pos in run["layout"]["walk"]:
        t = {"pos": pos, "rating": "good", "tread": None, "note": ""}
        t.update((tires or {}).get(pos, {}))
        rated.append(t)
    results = [
        {"step_id": steps[0]["id"], "verdict": "defect" if lights else "ok",
         "note": lights},
        {"step_id": steps[1]["id"], "tires": rated},
        {"step_id": steps[2]["id"],
         "verdict": "defect" if coupling else "ok", "note": coupling},
        {"step_id": steps[3]["id"], "value": ""},
        {"step_id": steps[4]["id"]},
    ]
    r = client.post(f"/api/walkarounds/{run['id']}/submit", headers=h,
                    json={"results": results})
    assert r.status_code == 200, r.text
    return r.json()


def _get(path: str) -> dict:
    r = client.get(path, headers=_headers())
    assert r.status_code == 200, r.text
    return r.json()


def _app_rows(rows: list[dict], unit: str) -> list[dict]:
    return [d for d in rows if d["source"] == "walkaround"
            and d["unit"] == unit]


def _fleet_unit(unit: str) -> dict:
    return next(u for u in _get("/api/fleet")["units"] if u["unit"] == unit)


def test_display_and_group_key():
    """La zona se ubica al leer y los re-reportes comparten clave."""
    dd = app_defects.display_detail
    assert dd("Lights & reflectors — Left marker light out") == \
        "Lights - Lights & reflectors: Left marker light out"
    assert dd("Coupling & air lines — glad hand seal leaking") == \
        "Air Lines - Coupling & air lines: glad hand seal leaking"
    assert dd("Lights & reflectors") == "Lights - Lights & reflectors"
    assert dd('Tires - 2LI: bad, 6/32" — Sidewall bulge, cut') == \
        'Tires - 2LI: bad, 6/32" - Sidewall bulge, cut'
    # Un paso de un formulario propio: solo la raya; sin ';' (la web parte
    # el detalle en ítems por ';').
    assert dd("Reefer unit & fuel — fuel low; door seal torn") == \
        "Reefer unit & fuel - fuel low, door seal torn"
    gk = app_defects.group_key
    assert gk("Tractor 212", 'Tires - LF: bad, 3/32" (below DOT minimum)') \
        == gk("Tractor 212", 'Tires - LF: bad, 2/32"') == \
        ("TRACTOR212", "tire:LF")
    assert gk("Tractor 212", "Lights & reflectors — Left marker light out") \
        == gk("Tractor 212", "Lights & reflectors —  left marker LIGHT out.")
    assert gk("Tractor 212", "Lights & reflectors — Left marker light out") \
        != gk("Trailer 4127", "Lights & reflectors — Left marker light out")
    assert app_defects.norm_key("Left  marker light OUT.;") == \
        "left marker light out"
    print("OK la zona se ubica al leer y los re-reportes comparten clave")


def test_app_defect_everywhere():
    """Con el ELD de demo, un walkaround con un defecto aparece en
    open-defects ('Open'), en defect-stats ('Unsafe', lo que cuentan el KPI
    Unsafe y el filtro por estado), en Fleet y en /dvir/defects."""
    manual_units.add({"unit": "Tractor 212", "unit_type": "truck",
                      "company": COMPANY})
    _walk("Tractor 212", lights="Left marker light out",
          tires={"LF": {"rating": "bad", "tread": 3}})

    data = _get("/api/dvir/open-defects")
    assert data["available"] is True and data["demo"] is False
    rows = sorted(_app_rows(data["defects"], "Tractor 212"),
                  key=lambda d: d["detail"])
    assert [d["detail"] for d in rows] == [
        "Lights - Lights & reflectors: Left marker light out",
        'Tires - LF: bad, 3/32" (below DOT minimum)']
    for row in rows:
        assert row["status"] == "Open" and row["reports"] == 1
        assert row["ids"] == [row["id"]] and row["id"] is not None
        assert row["opened_at"] == TODAY == row["block_date"]
        assert row["demo"] is False and row["asset_id"] is None
        assert row["company"] == COMPANY and row["unit_kind"] == "truck"
    # La categoría que lee el perfil (antes de " - ") ubica la zona.
    assert [d["detail"].split(" - ")[0] for d in rows] == ["Lights", "Tires"]
    eld = [d for d in data["defects"] if d["source"] == "eld"]
    # Fase 5: el ELD también trae su primer reporte (la edad sale de ahí).
    assert eld and all(d["id"] is None and d["ids"] == [] and
                       d["opened_at"] <= d["block_date"] and
                       d["demo"] is False for d in eld)
    assert [d["unit"] for d in data["defects"]] == \
        sorted(d["unit"] for d in data["defects"])

    stats = _get("/api/dvir/defect-stats?days=7")
    # Todas las filas, de cualquier origen, traen los campos nuevos.
    new_fields = {"id", "ids", "source", "reports", "opened_at", "demo"}
    for row in data["defects"] + stats["defects"]:
        assert new_fields <= set(row), row
        assert row["source"] in ("walkaround", "eld", "csv")
        assert isinstance(row["reports"], int) and row["reports"] >= 1
    srows = _app_rows(stats["defects"], "Tractor 212")
    assert sorted(d["status"] for d in srows) == ["Unsafe", "Unsafe"]
    unsafe = [d for d in stats["defects"]
              if d["status"] == "Unsafe" and not d["demo"]]
    assert all(d in unsafe for d in srows)

    unit = _fleet_unit("Tractor 212")
    assert unit["source"] == "manual"
    assert unit["open_defects"] == 2 and unit["demo_open_defects"] == 0
    assert unit["last_dvir"] == TODAY

    # /dvir/defects distingue los de la app (sin bloque) de los importados
    # (el "Mirror cracked" del día importado desde el ELD, más arriba).
    listed = db.list_defects(unit="Tractor 212")
    assert {(d["source"], d["block_id"] is None, d["status"])
            for d in listed} == \
        {("walkaround", True, "open"), ("dvir", False, "Unsafe")}

    # En una unidad del ELD suma al conteo del ELD (demo explícita: el
    # sintético cuenta).
    before = _fleet_unit("412")["open_defects"]
    _walk("412", tires={"RF": {"rating": "bad", "tread": 2}})
    assert _fleet_unit("412")["open_defects"] == before + 1
    print("OK un defecto de la app se ve en open-defects, defect-stats "
          "(Unsafe), Fleet y /dvir/defects")


def _backdate(unit: str, days: int) -> None:
    """Corre `days` días atrás los defectos de la app ya guardados de la
    unidad (para ver la fecha del primer reporte)."""
    day = date.fromisoformat(TODAY) - timedelta(days=days)
    with db.SessionLocal() as s:
        for d in s.scalars(db.select(db.Defect).where(
                db.Defect.unit == unit, db.Defect.source == "walkaround")):
            d.block_date, d.date_label = day, f"{day.month}.{day.day}"
        s.commit()


def test_rereports_are_one_group():
    """Dos reportes del mismo texto, o de la misma llanta, son un grupo ×2
    con la fecha del primero; Fleet cuenta grupos, no filas."""
    _backdate("Tractor 212", 3)
    first_day = (date.fromisoformat(TODAY) - timedelta(days=3)).isoformat()
    _walk("Tractor 212", lights="left marker light OUT.",
          coupling="Glad hand seal leaking",
          tires={"LF": {"rating": "bad", "tread": 2}})
    rows = {d["detail"].split(" - ")[0]: d for d in
            _app_rows(_get("/api/dvir/open-defects")["defects"],
                      "Tractor 212")}
    assert sorted(rows) == ["Air Lines", "Lights", "Tires"], sorted(rows)
    lights, tire = rows["Lights"], rows["Tires"]
    for g in (lights, tire):
        assert g["reports"] == 2 and len(g["ids"]) == 2
        assert g["ids"] == sorted(g["ids"], reverse=True)   # nuevo primero
        assert g["id"] == g["ids"][0]
        assert g["opened_at"] == first_day and g["block_date"] == TODAY
    # El texto y la profundidad que se muestran son los del último reporte.
    assert lights["detail"] == \
        "Lights - Lights & reflectors: left marker light OUT."
    assert tire["detail"] == 'Tires - LF: bad, 2/32" (below DOT minimum)'
    assert rows["Air Lines"]["reports"] == 1
    assert _fleet_unit("Tractor 212")["open_defects"] == 3
    assert app_defects.open_counts_by_unit()["TRACTOR212"] == 3
    # "Reported problems" del móvil: los mismos grupos, el más nuevo
    # primero.
    mobile = app_defects.unit_groups("Tractor 212")
    assert [g["reports"] for g in mobile] == \
        [g["reports"] for g in sorted(rows.values(), key=lambda g: -g["id"])]
    print("OK dos re-reportes del mismo texto o de la misma llanta son un "
          "grupo ×2")


def test_driver_view_groups_unit_spellings():
    """"Reported problems" del chofer junta las grafías de la unidad como la
    web y Fleet ("TRACTOR 260" es "Tractor 260"): el mismo ×N en los dos
    lados."""
    from app.core import engine

    _walk("Tractor 260", lights="Left marker light out")
    _walk("Tractor 260", lights="Left marker light out")
    _walk("TRACTOR 260", lights="left marker light out")
    web = [g for g in _get("/api/dvir/open-defects")["defects"]
           if g["source"] == "walkaround"
           and engine.norm(g["unit"]) == "TRACTOR260"]
    assert [g["reports"] for g in web] == [3], web
    for spelling in ("Tractor 260", "TRACTOR 260", "tractor260"):
        mobile = app_defects.unit_groups(spelling)
        assert [(g["ids"], g["reports"]) for g in mobile] == \
            [(web[0]["ids"], 3)], (spelling, mobile)
    print("OK la vista del chofer junta las grafías de la unidad como la web")


def _close(ids, resolution="repaired", note="WO 1042: lamp replaced",
           role="mechanic"):
    return client.post("/api/defects/close", headers=_headers(role), json={
        "ids": ids, "resolution": resolution, "note": note})


def _events_count(ids) -> dict:
    with db.SessionLocal() as s:
        rows = s.scalars(db.select(db.DefectEvent).where(
            db.DefectEvent.defect_id.in_(ids))).all()
    out: dict = {}
    for e in rows:
        out[e.kind] = out.get(e.kind, 0) + 1
    return out


def test_close_and_reopen():
    """Cerrar el grupo lo saca de todo y deja un evento por fila; reabrirlo
    lo devuelve. Permisos y validaciones."""
    group = next(d for d in _app_rows(
        _get("/api/dvir/open-defects")["defects"], "Tractor 212")
        if d["detail"].startswith("Lights"))
    ids = group["ids"]
    fleet_before = _fleet_unit("Tractor 212")["open_defects"]

    # Validaciones y permisos: nada cambia.
    assert _close(ids, role="viewer").status_code == 403
    r = _close(ids, note="  ")
    assert r.status_code == 400 and "note" in r.json()["detail"].lower()
    assert _close(ids, resolution="fixed").status_code == 400
    assert _close([]).status_code == 400
    assert _close(list(range(1, app_defects.MAX_IDS + 2))).status_code == 400
    r = _close(ids + [999999])
    assert r.status_code == 404 and "#999999" in r.json()["detail"]
    imported = db.list_defects(company=DEMO_CO)[0]["id"]
    r = _close([imported])
    assert r.status_code == 400 and f"#{imported}" in r.json()["detail"]
    assert _events_count(ids) == {}

    r = _close(ids)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["closed"] == ids and out["skipped"] == []
    assert out["resolution"] == "repaired"
    assert out["resolved_at"].endswith("+00:00")
    assert _events_count(ids) == {"closed": len(ids)}

    # Otro taller no ve estos defectos: ni los cierra/reabre (404, como si
    # no existieran) ni lee su historia.
    other = _new_org("northline-reefer", "Northline Reefer Service")
    r = client.post("/api/defects/reopen", headers=_headers("admin", other),
                    json={"ids": ids, "note": "Not ours"})
    assert r.status_code == 404, r.text
    r = client.get(f"/api/defects/{ids[0]}/events",
                   headers=_headers("admin", other))
    assert r.status_code == 200 and r.json() == {"events": []}
    assert _events_count(ids) == {"closed": len(ids)}

    # Sale de los abiertos en todas partes...
    assert not any(d["id"] in ids for d in
                   _get("/api/dvir/open-defects")["defects"])
    assert _fleet_unit("Tractor 212")["open_defects"] == fleet_before - 1
    assert all(g["id"] not in ids
               for g in app_defects.unit_groups("Tractor 212"))
    # ... y en las estadísticas pasa a Resolved, con su resolución.
    resolved = [d for d in _get("/api/dvir/defect-stats?days=7")["defects"]
                if d["source"] == "walkaround" and d["status"] == "Resolved"]
    assert len(resolved) == 1 and sorted(resolved[0]["ids"]) == sorted(ids)
    assert resolved[0]["resolution"] == "repaired"
    assert resolved[0]["resolved_at"] == out["resolved_at"]
    listed = {d["id"]: d for d in db.list_defects(unit="Tractor 212")}
    assert all(listed[i]["status"] == "resolved" and
               listed[i]["resolution"] == "repaired" for i in ids)

    # La historia: quién, cuándo y la nota.
    ev = _get(f"/api/defects/{ids[0]}/events")["events"]
    assert [(e["kind"], e["resolution"], e["note"]) for e in ev] == \
        [("closed", "repaired", "WO 1042: lamp replaced")]
    assert ev[0]["user_name"] == "Test mechanic-default"

    # Cerrar otra vez no hace nada (idempotente).
    again = _close(ids).json()
    assert again["closed"] == [] and again["skipped"] == ids
    assert _events_count(ids) == {"closed": len(ids)}

    # Reabrir: vuelve el mismo grupo, con un evento por fila.
    r = client.post("/api/defects/reopen", headers=_headers("mechanic"),
                    json={"ids": ids, "note": ""})
    assert r.status_code == 400
    r = client.post("/api/defects/reopen", headers=_headers("viewer"),
                    json={"ids": ids, "note": "Closed by mistake"})
    assert r.status_code == 403
    r = client.post("/api/defects/reopen", headers=_headers("mechanic"),
                    json={"ids": ids, "note": "Closed by mistake"})
    assert r.status_code == 200, r.text
    assert r.json() == {"reopened": ids, "skipped": []}
    back = next(d for d in _app_rows(
        _get("/api/dvir/open-defects")["defects"], "Tractor 212")
        if d["detail"].startswith("Lights"))
    assert back["ids"] == ids and back["reports"] == len(ids)
    assert _fleet_unit("Tractor 212")["open_defects"] == fleet_before
    assert _events_count(ids) == {"closed": len(ids), "reopened": len(ids)}
    listed = {d["id"]: d for d in db.list_defects(unit="Tractor 212")}
    assert all(listed[i]["status"] == "open" and
               listed[i]["resolution"] == "" and
               listed[i]["resolved_at"] is None for i in ids)

    # "Close all for this unit": la UI manda los ids de todos sus grupos.
    every = [i for d in _app_rows(_get("/api/dvir/open-defects")["defects"],
                                  "Tractor 212") for i in d["ids"]]
    r = _close(every, resolution="not_needed",
               note="Checked by L. Cordero: within spec", role="admin")
    assert r.status_code == 200 and sorted(r.json()["closed"]) == \
        sorted(every)
    assert _fleet_unit("Tractor 212")["open_defects"] == 0
    assert not _app_rows(_get("/api/dvir/open-defects")["defects"],
                         "Tractor 212")
    # Si vuelve a fallar después del cierre, abre un grupo nuevo.
    _walk("Tractor 212", lights="Left marker light out")
    reborn = _app_rows(_get("/api/dvir/open-defects")["defects"],
                       "Tractor 212")
    assert len(reborn) == 1 and reborn[0]["reports"] == 1
    assert reborn[0]["id"] not in every
    print("OK cerrar saca el grupo de todo (un evento por fila) y reabrir "
          "lo devuelve")


def test_reopen_from_stats_restores_the_whole_close():
    """Un grupo 'Resolved' de defect-stats trae todas las filas de su
    cierre, aunque alguna sea de antes de la ventana: reabrir con esos ids
    lo devuelve entero (×N y primer reporte)."""
    _walk("Tractor 240", lights="Left marker light out")
    _backdate("Tractor 240", 20)
    old_day = (date.fromisoformat(TODAY) - timedelta(days=20)).isoformat()
    _walk("Tractor 240", lights="Left marker light out")
    group = _app_rows(_get("/api/dvir/open-defects")["defects"],
                      "Tractor 240")[0]
    ids = group["ids"]
    assert group["reports"] == 2 and group["opened_at"] == old_day
    assert _close(ids).status_code == 200

    def resolved(days: int) -> list[dict]:
        rows = _get(f"/api/dvir/defect-stats?days={days}")["defects"]
        return [d for d in _app_rows(rows, "Tractor 240")
                if d["status"] == "Resolved"]

    rows = resolved(7)
    assert len(rows) == 1, rows
    assert rows[0]["ids"] == ids and rows[0]["reports"] == 2
    assert rows[0]["opened_at"] == old_day and rows[0]["block_date"] == TODAY
    r = client.post("/api/defects/reopen", headers=_headers("mechanic"),
                    json={"ids": rows[0]["ids"], "note": "Lamp still out"})
    assert r.status_code == 200 and r.json() == \
        {"reopened": ids, "skipped": []}
    back = _app_rows(_get("/api/dvir/open-defects")["defects"],
                     "Tractor 240")
    assert [(g["ids"], g["reports"], g["opened_at"]) for g in back] == \
        [(ids, 2, old_day)]

    # Un cierre sin reportes en la ventana no aparece en ella; en una
    # ventana más larga, sí, entero.
    _backdate("Tractor 240", 20)
    assert _close(ids).status_code == 200
    assert not resolved(7)
    assert [g["ids"] for g in resolved(30)] == [ids]
    print("OK reabrir desde defect-stats devuelve el cierre entero")


def test_crossed_changes_leave_one_event():
    """Dos cierres del mismo defecto que se cruzan (doble clic, dos
    mecánicos): el segundo lee 'open' antes de que el primero termine. Gana
    uno solo, queda UN evento y el otro no pisa la resolución. Lo mismo al
    reabrir. (En SQLite with_for_update no bloquea; en Postgres sí.)"""
    _walk("Tractor 250", lights="Hazard lamp out")
    ids = _app_rows(_get("/api/dvir/open-defects")["defects"],
                    "Tractor 250")[0]["ids"]
    original = app_defects._rows_for_change

    def crossed(first_change):
        def rows_for_change(session, want):
            rows = original(session, want)          # todavía sin cambiar
            app_defects._rows_for_change = original
            first_change(want)                      # el otro gana y guarda
            return rows
        return rows_for_change

    def other_close(want):
        out = app_defects.close(want, "repaired", "WO 2210: lamp replaced")
        assert out["closed"] == want, out

    app_defects._rows_for_change = crossed(other_close)
    try:
        late = app_defects.close(ids, "not_needed", "Double click")
    finally:
        app_defects._rows_for_change = original
    assert late == {"closed": [], "skipped": ids, "resolution": "not_needed",
                    "resolved_at": None}, late
    assert _events_count(ids) == {"closed": len(ids)}
    listed = {d["id"]: d for d in db.list_defects(unit="Tractor 250")}
    assert all(listed[i]["resolution"] == "repaired" for i in ids)

    def other_reopen(want):
        out = app_defects.reopen(want, "Closed by mistake")
        assert out["reopened"] == want, out

    app_defects._rows_for_change = crossed(other_reopen)
    try:
        late = app_defects.reopen(ids, "Closed by mistake (again)")
    finally:
        app_defects._rows_for_change = original
    assert late == {"reopened": [], "skipped": ids}, late
    assert _events_count(ids) == {"closed": len(ids), "reopened": len(ids)}
    print("OK dos cambios que se cruzan dejan un solo evento por fila")


def test_odd_payloads_are_422_not_500():
    """Ids que no pueden existir (fuera del INTEGER de la base, 0,
    negativos) o que no son enteros (true, "12", 1.5) dan 422 y no tocan
    nada; antes un id enorme llegaba a la base y daba 500. Una nota con NUL
    se guarda sin él (Postgres no acepta NUL en un TEXT)."""
    _walk("Tractor 255", lights="Plate lamp out")
    ids = _app_rows(_get("/api/dvir/open-defects")["defects"],
                    "Tractor 255")[0]["ids"]
    for bad in ([2 ** 31], [2 ** 63], [0], [-1], [True], [str(ids[0])],
                [1.5], ids + [2 ** 63]):
        r = _close(bad)
        assert r.status_code == 422, (bad, r.status_code, r.text)
        r = client.post("/api/defects/reopen", headers=_headers("mechanic"),
                        json={"ids": bad, "note": "Closed by mistake"})
        assert r.status_code == 422, (bad, r.status_code, r.text)
    for bad in (2 ** 31, 2 ** 63, 0, -1):
        r = client.get(f"/api/defects/{bad}/events", headers=_headers())
        assert r.status_code == 422, (bad, r.status_code, r.text)
    assert _events_count(ids) == {}
    assert _close([2 ** 31 - 1]).status_code == 404     # el borde sí entra

    r = _close(ids, resolution=" REPAIRED ",
               note="WO\x00 2209: plate lamp replaced")
    assert r.status_code == 200 and r.json()["resolution"] == "repaired", \
        r.text
    ev = _get(f"/api/defects/{ids[0]}/events")["events"]
    assert ev[-1]["note"] == "WO 2209: plate lamp replaced"
    print("OK ids imposibles o que no son enteros dan 422 (no 500) y la "
          "nota se guarda sin NUL")


def test_archived_unit_is_hidden():
    """Una unidad archivada en Fleet no aparece, tampoco con los defectos
    de la app (que no traen el id del ELD)."""
    _walk("418", lights="Right turn signal out")
    assert _app_rows(_get("/api/dvir/open-defects")["defects"], "418")

    def archive(action: str) -> None:
        r = client.post("/api/fleet/archive", headers=_headers(),
                        json={"id": "demo-418", "action": action})
        assert r.status_code == 200, r.text

    archive("archive")
    try:
        assert not [d for d in _get("/api/dvir/open-defects")["defects"]
                    if d["unit"] == "418"]
        assert not [d for d in _get("/api/dvir/defect-stats?days=30")
                    ["defects"] if d["unit"] == "418"]
        assert app_defects.archived_unit_names() == {"418"}
    finally:
        archive("unarchive")
    assert _app_rows(_get("/api/dvir/open-defects")["defects"], "418")
    print("OK una unidad archivada no aparece (tampoco sus defectos de la "
          "app)")


def test_group_of_is_the_whole_group():
    """/dvir/defects?group_of=<id> (el detalle del DVIR cierra y reabre con
    eso): los reportes del grupo con la clave del backend. Abierto: los de
    todas las grafías de la unidad, también si está archivada (open-defects
    no la trae). Cerrado: los de su clave en su cierre, aunque abarque las
    dos grafías; ni otro cierre ni otro grupo del mismo cierre ("Close all
    for this unit"). Sin el tope de 400 filas y sin cruzar de taller."""
    def group(of: int) -> list[int]:
        return [r["id"] for r in _get(f"/api/dvir/defects?group_of={of}")]

    def app_row(unit: str, detail: str, org_id: int | None = None):
        """Un defecto de la app abierto, insertado directo (sin walkaround)."""
        day = date.fromisoformat(TODAY)
        return db.Defect(org_id=org_id, source="walkaround", company=COMPANY,
                         block_date=day, date_label=f"{day.month}.{day.day}",
                         driver="L. Cordero", unit=unit, unit_kind="truck",
                         dvir_type="Pre-trip", status="open", detail=detail,
                         mechanic="", mechanic_notes="")

    for unit in ("Tractor 265", "TRACTOR 265", "Tractor 265"):
        _walk(unit, lights="Left marker light out")
    _walk("Tractor 265", coupling="Glad hand seal leaking")    # otro grupo
    web = [g for g in _get("/api/dvir/open-defects")["defects"]
           if g["source"] == "walkaround" and g["unit"].upper() ==
           "TRACTOR 265" and g["detail"].startswith("Lights")]
    assert [g["reports"] for g in web] == [3], web
    ids = web[0]["ids"]
    for one in ids:
        assert sorted(group(one), reverse=True) == ids, one
    rows = _get(f"/api/dvir/defects?group_of={ids[-1]}")
    assert {r["unit"] for r in rows} == {"Tractor 265", "TRACTOR 265"}
    assert all(r["status"] == "open" and r["source"] == "walkaround"
               for r in rows)
    # El filtro exacto de siempre trae una sola grafía: por eso group_of.
    assert len(db.list_defects(unit="TRACTOR 265", status="open")) == 1

    # Cerrado: el cierre entero desde cualquiera de sus reportes. Un reporte
    # nuevo de lo mismo no entra en él: ni abierto ni con su propio cierre
    # (la regla de defect-stats: un grupo por clave y por cierre, por su
    # resolved_at).
    assert _close(ids).status_code == 200
    for one in ids:
        assert sorted(group(one), reverse=True) == ids, one
    assert all(r["status"] == "resolved" for r in
               _get(f"/api/dvir/defects?group_of={ids[0]}"))
    _walk("TRACTOR 265", lights="Left marker light out")
    reborn = [r["id"] for r in db.list_defects(unit="TRACTOR 265",
                                               status="open")]
    new = [i for i in reborn if i not in ids]
    assert len(new) == 1 and group(new[0]) == new
    # Su cierre, un minuto después: resolved_at no guarda fracciones y dos
    # cierres en el mismo segundo serían uno solo.
    now = app_defects._now
    app_defects._now = lambda: now() + timedelta(minutes=1)
    try:
        assert _close(new).status_code == 200
    finally:
        app_defects._now = now
    assert group(new[0]) == new
    for one in ids:
        assert sorted(group(one), reverse=True) == ids, one
    resolved = sorted(
        g["ids"] for g in _get("/api/dvir/defect-stats?days=7")["defects"]
        if g["source"] == "walkaround" and g["status"] == "Resolved"
        and g["unit"].upper() == "TRACTOR 265")
    assert resolved == sorted([ids, new]), resolved
    r = client.post("/api/defects/reopen", headers=_headers("mechanic"),
                    json={"ids": group(ids[1]), "note": "Lamp still out"})
    assert r.status_code == 200 and sorted(r.json()["reopened"],
                                           reverse=True) == ids, r.text
    assert group(new[0]) == new         # el otro cierre sigue como estaba
    r = client.post("/api/defects/reopen", headers=_headers("mechanic"),
                    json={"ids": group(new[0]), "note": "Lamp still out"})
    assert r.status_code == 200 and r.json()["reopened"] == new, r.text
    assert sorted(group(ids[0]), reverse=True) == sorted(ids + new,
                                                         reverse=True)

    # "Close all for this unit": un solo pedido cierra los dos grupos de la
    # 265 con el mismo resolved_at. Cada uno sigue siendo su grupo (la clave,
    # además del cierre), igual que sus filas Resolved en defect-stats.
    lights = sorted(ids + new, reverse=True)
    glad = next(g["ids"] for g in _get("/api/dvir/open-defects")["defects"]
                if g["source"] == "walkaround"
                and g["unit"].upper() == "TRACTOR 265"
                and g["detail"].startswith("Air Lines"))
    assert len(glad) == 1, glad
    assert _close(lights + glad).status_code == 200
    for one in lights:
        assert sorted(group(one), reverse=True) == lights, one
    assert group(glad[0]) == glad
    resolved = sorted(
        g["ids"] for g in _get("/api/dvir/defect-stats?days=7")["defects"]
        if g["source"] == "walkaround" and g["status"] == "Resolved"
        and g["unit"].upper() == "TRACTOR 265")
    assert resolved == sorted([lights, glad]), resolved
    r = client.post("/api/defects/reopen", headers=_headers("mechanic"),
                    json={"ids": lights + glad, "note": "Closed by mistake"})
    assert r.status_code == 200 and sorted(r.json()["reopened"]) == sorted(
        lights + glad), r.text

    # Una unidad archivada: open-defects no la trae, group_of sí, y entero.
    # El grupo se elige por su texto: la 418 ya tiene otro de luces, de un
    # solo reporte (test_archived_unit_is_hidden).
    _walk("418", lights="Left marker light out")
    _walk("418", lights="Left marker light out")
    g418 = next(g for g in _app_rows(
        _get("/api/dvir/open-defects")["defects"], "418")
        if g["detail"].endswith("Left marker light out"))
    assert g418["reports"] == 2, g418
    r = client.post("/api/fleet/archive", headers=_headers(),
                    json={"id": "demo-418", "action": "archive"})
    assert r.status_code == 200, r.text
    try:
        assert not _app_rows(_get("/api/dvir/open-defects")["defects"],
                             "418")
        for one in g418["ids"]:
            assert sorted(group(one), reverse=True) == g418["ids"], one
    finally:
        r = client.post("/api/fleet/archive", headers=_headers(),
                        json={"id": "demo-418", "action": "unarchive"})
        assert r.status_code == 200, r.text

    # Un grupo de más de 400 reportes (el tope de /dvir/defects) viene
    # entero: Close… y Reopen… no dejan ninguno afuera.
    with db.SessionLocal() as s:
        big = [app_row("Tractor 270",
                       "Lights & reflectors — Clearance lamp out")
               for _ in range(401)]
        s.add_all(big)
        s.flush()
        big_ids = sorted((d.id for d in big), reverse=True)
        s.commit()
    try:
        # Entero, en el orden que sea: lo que se prueba es el tope, y el
        # detalle ordena los ids por su cuenta.
        got = group(big_ids[-1])
        assert sorted(got, reverse=True) == big_ids, (len(got), len(big_ids))
    finally:
        with db.SessionLocal() as s:
            s.query(db.Defect).filter(db.Defect.id.in_(big_ids)).delete(
                synchronize_session=False)
            s.commit()

    # Un importado, uno que no existe y otro taller: nada. Tampoco cruza el
    # mismo defecto (misma unidad y mismo texto) de otro taller, en ningún
    # sentido. Un id fuera del INTEGER de la base: 422.
    imported = db.list_defects(company=DEMO_CO)[0]["id"]
    assert group(imported) == [] and group(999999) == []
    other = _new_org("northline-groups", "Northline Reefer Service")
    with db.SessionLocal() as s:
        row = app_row("Tractor 265",
                      "Lights & reflectors — Left marker light out",
                      org_id=other)
        s.add(row)
        s.flush()
        theirs = row.id
        s.commit()

    def group_in(org: int, of: int) -> list[int]:
        r = client.get(f"/api/dvir/defects?group_of={of}",
                       headers=_headers("admin", org))
        assert r.status_code == 200, r.text
        return [x["id"] for x in r.json()]

    assert group_in(other, ids[0]) == []
    assert group_in(other, theirs) == [theirs]
    assert group(theirs) == []
    for bad in (0, -1, 2 ** 31, "x"):
        r = client.get(f"/api/dvir/defects?group_of={bad}",
                       headers=_headers())
        assert r.status_code == 422, (bad, r.status_code)
    print("OK group_of trae el grupo entero: las dos grafías, la unidad "
          "archivada y el cierre")


@contextmanager
def _fake_eld(assets: list[dict]):
    """Un ELD con credencial (no demo) y sin red: cada pedido llena la caché
    de reference-data como hace el de verdad. Devuelve un dict para tumbarlo
    ('down': True) a mitad de la prueba."""
    saved = (config.DEMO_ELD, samsara._orgs, samsara.load,
             samsara.load_window, samsara.list_fleet)
    cfg = {"api_token": "tok-test", "base_url": "http://127.0.0.1:9",
           "company": COMPANY, "open_only": True, "trailer_dvirs": True}
    state = {"down": False}

    def fill():
        if state["down"]:
            raise RuntimeError("timeout")
        samsara._ref_cache[cfg["api_token"]] = (
            time.monotonic() + 900,
            {"assets": {a["id"]: dict(a) for a in assets}, "types": {}})

    async def load():
        fill()
        return []

    async def load_window(_days):
        fill()
        return []

    async def list_fleet(auto_days=None):
        fill()
        return [{"id": a["id"], "unit": a["name"], "kind": "truck",
                 "unit_type": "truck", "asset_type": "vehicle",
                 "company": COMPANY, "make": "", "model": "", "year": "",
                 "vin": "", "plate": "", "open_defects": 0,
                 "last_dvir": None, "dvir_known": False,
                 "auto_eligible": True} for a in assets]

    config.DEMO_ELD = False
    samsara._orgs = lambda: [dict(cfg)]
    samsara.load, samsara.load_window, samsara.list_fleet = (
        load, load_window, list_fleet)
    samsara.clear_cache()
    try:
        yield state
    finally:
        (config.DEMO_ELD, samsara._orgs, samsara.load, samsara.load_window,
         samsara.list_fleet) = saved
        samsara.clear_cache()


def _archive(asset_id: str, action: str = "archive") -> None:
    r = client.post("/api/fleet/archive", headers=_headers(),
                    json={"id": asset_id, "action": action})
    assert r.status_code == 200, r.text


def test_archived_duplicate_keeps_live_unit():
    """Archivar un asset duplicado del ELD (mismo nombre que la unidad
    activa) no esconde lo que el chofer reportó en la unidad activa; una
    unidad que se archiva sola sí se esconde. Lo mismo con una unidad
    cargada a mano que se llama como una archivada."""
    assets = [
        {"id": "a-230", "name": "Tractor 230", "type": "vehicle"},
        {"id": "a-230-old", "name": "Tractor 230", "type": "vehicle"},
        {"id": "a-231", "name": "Tractor 231", "type": "vehicle"},
    ]
    _walk("Tractor 230", lights="Left marker light out")
    _walk("Tractor 231", lights="Right marker light out")
    with _fake_eld(assets) as eld:
        _archive("a-230-old")       # el duplicado viejo
        _archive("a-231")           # una unidad vendida
        try:
            for path in ("/api/dvir/open-defects",
                         "/api/dvir/defect-stats?days=7"):
                rows = _get(path)["defects"]
                assert len(_app_rows(rows, "Tractor 230")) == 1, path
                assert not _app_rows(rows, "Tractor 231"), path
            # (la caché ya la llenó el pedido de arriba, como en la ruta)
            assert app_defects.archived_unit_names() == {"TRACTOR231"}
            units = {u["id"]: u for u in _get("/api/fleet")["units"]}
            assert units["a-230"]["archived"] is False
            assert units["a-230"]["open_defects"] == 1
            assert units["a-230-old"]["archived"] is True

            # Límite a propósito: si el ELD no responde y no hay caché (un
            # reinicio), no se sabe qué nombre es de una unidad viva y no se
            # esconde nada. Mostrar de más es lo seguro; vuelve a esconderse
            # cuando el ELD responde.
            eld["down"] = True
            samsara.clear_cache()
            data = _get("/api/dvir/open-defects")
            assert data["source"] == "csv" and "error" in data
            assert samsara.cached_units() is None
            assert _app_rows(data["defects"], "Tractor 231")
            eld["down"] = False
            assert not _app_rows(_get("/api/dvir/open-defects")["defects"],
                                 "Tractor 231")
            # Con dos credenciales y la caché de una sola, tampoco se sabe.
            other = {"api_token": "tok-other",
                     "company": "MESA TRUCK & TRAILER"}
            samsara._orgs = lambda: [{"api_token": "tok-test"}, other]
            assert samsara.cached_units() is None
        finally:
            _archive("a-230-old", "unarchive")
            _archive("a-231", "unarchive")

    # Demo: el taller tiene una unidad propia "421" (cargada a mano) y
    # archiva la "421" de la flota demo. La suya sigue a la vista.
    manual_units.add({"unit": "421", "unit_type": "truck",
                      "company": "MESA TRUCK & TRAILER"})
    _walk("421", lights="Clearance lamp out")
    _archive("demo-421")
    try:
        assert app_defects.archived_unit_names() == set()
        assert _app_rows(_get("/api/dvir/open-defects")["defects"], "421")
    finally:
        _archive("demo-421", "unarchive")
    print("OK archivar un duplicado del ELD no esconde los defectos de la "
          "app de la unidad activa con el mismo nombre")


def test_implicit_demo_rows_do_not_count():
    """Sin credencial del ELD y sin FLEET_DEMO=1, las filas sintéticas
    llevan demo: true y no entran en los conteos."""
    config.DEMO_ELD = False
    try:
        data = _get("/api/dvir/open-defects")
        assert data["demo"] is True
        eld = [d for d in data["defects"] if d["source"] == "eld"]
        app_rows = [d for d in data["defects"] if d["source"] == "walkaround"]
        assert eld and all(d["demo"] is True for d in eld)
        assert app_rows and all(d["demo"] is False for d in app_rows)
        # Lo que cuenta la UI (sin las demo) son solo los de la app.
        assert [d for d in data["defects"] if not d["demo"]] == app_rows
        stats = _get("/api/dvir/defect-stats?days=30")
        assert stats["demo"] is True
        assert all(d["demo"] for d in stats["defects"]
                   if d["source"] == "eld")
        fleet = _get("/api/fleet")
        assert fleet["demo"] is True
        units = {u["unit"]: u for u in fleet["units"]}
        app_counts = app_defects.open_counts_by_unit()
        # 305: dos defectos sintéticos y ninguno de la app.
        assert units["305"]["open_defects"] == 0
        assert units["305"]["demo_open_defects"] == 2
        # 412: el sintético sale del conteo; queda el de la app.
        assert units["412"]["demo_open_defects"] == 1
        assert units["412"]["open_defects"] == app_counts["412"] == 1
        assert units["Tractor 212"]["open_defects"] == \
            app_counts["TRACTOR212"]
    finally:
        config.DEMO_ELD = True
    assert _get("/api/dvir/open-defects")["demo"] is False
    assert _fleet_unit("305")["open_defects"] == 2
    print("OK con demo implícita las filas sintéticas no entran en los "
          "conteos")


def test_eld_error_and_csv_only_branches():
    """Los de la app se suman también cuando el ELD falla y cuando no hay
    ELD (solo el CSV): no dependen de él."""
    saved = (samsara.load, samsara.load_window, samsara.list_fleet,
             samsara.is_available)

    async def eld_down(*_args, **_kwargs):
        raise RuntimeError("timeout")

    expected = app_defects.open_counts_by_unit()["TRACTOR212"]
    live = _get("/api/dvir/open-defects")["source"]
    assert live != "csv"
    try:
        samsara.load = samsara.load_window = samsara.list_fleet = eld_down
        data = _get("/api/dvir/open-defects")
        assert data["source"] == "csv" and "error" in data
        assert data["available"] is True        # sin CSV, por los de la app
        assert len(_app_rows(data["defects"], "Tractor 212")) == expected
        stats = _get("/api/dvir/defect-stats?days=7")
        assert stats["source"] == "csv" and "error" in stats
        assert _app_rows(stats["defects"], "Tractor 212")
        fleet = _get("/api/fleet")
        assert fleet["source"] == "manual" and "error" in fleet
        unit = next(u for u in fleet["units"] if u["unit"] == "Tractor 212")
        assert unit["open_defects"] == expected

        samsara.is_available = lambda: False
        data = _get("/api/dvir/open-defects")
        assert data["source"] == "csv" and "error" not in data
        assert data["available"] is True
        assert len(_app_rows(data["defects"], "Tractor 212")) == expected
        stats = _get("/api/dvir/defect-stats?days=7")
        assert stats["source"] == "csv" and "error" not in stats
        assert _app_rows(stats["defects"], "Tractor 212")
        fleet = _get("/api/fleet")
        assert fleet["source"] == "manual"
        unit = next(u for u in fleet["units"] if u["unit"] == "Tractor 212")
        assert unit["open_defects"] == expected
        assert unit["last_dvir"] == TODAY
    finally:
        (samsara.load, samsara.load_window, samsara.list_fleet,
         samsara.is_available) = saved
    assert _get("/api/dvir/open-defects")["source"] == live
    print("OK los de la app se suman también si el ELD falla o no hay ELD")


def test_count_before_deploy():
    """El conteo por taller para antes de desplegar (y su script)."""
    counts = {o["slug"]: o for o in app_defects.open_counts_by_org()}
    mine = counts["default"]
    expected = sum(len(d["ids"]) for d in app_defects.open_groups())
    assert mine["open_rows"] == expected
    assert mine["open_groups"] == len(app_defects.open_groups())
    assert mine["units"] == len(app_defects.open_counts_by_unit())
    env = dict(os.environ)
    out = subprocess.run(
        [sys.executable, "scripts/count_app_defects.py"], cwd=_BACKEND,
        env=env, capture_output=True, text=True, errors="replace",
        timeout=180)
    assert out.returncode == 0, out.stderr[-2000:]
    line = next(ln for ln in out.stdout.splitlines() if "default" in ln)
    assert str(mine["open_groups"]) in line, out.stdout
    # La misma cuenta en SQL, para psql antes de tener la imagen nueva: se
    # corre tal cual la muestra el docstring del script.
    doc = (_BACKEND / "scripts" / "count_app_defects.py").read_text(
        encoding="utf-8")
    query = re.search(r'psql [^\n]*-c "(.+?)"', doc, re.S).group(1)
    con = sqlite3.connect(_TMP / "defects_app.db")
    try:
        by_slug = {r[0]: r[1:] for r in con.execute(query)}
    finally:
        con.close()
    rows_n, units_n, texts_n = by_slug["default"]
    # "filas" da lo mismo; "unidades" y "textos" son topes (el SQL no junta
    # "TRACTOR 260" con "Tractor 260", como dice el docstring).
    assert rows_n == mine["open_rows"], by_slug
    assert units_n >= mine["units"] and texts_n >= mine["open_groups"]
    print("OK conteo por taller antes de desplegar (función, script y SQL)")


if __name__ == "__main__":
    test_old_dev_sqlite_gets_the_columns()
    test_alembic_migration()
    test_parse_signed_at_iso()
    test_new_shop_starts_inspection_without_form()
    test_seed_runs_once_when_requests_cross()
    test_block_with_photos_is_409()
    test_batch_photo_guard_is_one_query()
    test_display_and_group_key()
    test_app_defect_everywhere()
    test_rereports_are_one_group()
    test_driver_view_groups_unit_spellings()
    test_close_and_reopen()
    test_reopen_from_stats_restores_the_whole_close()
    test_crossed_changes_leave_one_event()
    test_odd_payloads_are_422_not_500()
    test_archived_unit_is_hidden()
    test_group_of_is_the_whole_group()
    test_archived_duplicate_keeps_live_unit()
    test_implicit_demo_rows_do_not_count()
    test_eld_error_and_csv_only_branches()
    test_count_before_deploy()
    print("\nALL APP DEFECT TESTS PASSED")
