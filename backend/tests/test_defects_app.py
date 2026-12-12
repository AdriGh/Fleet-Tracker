# -*- coding: utf-8 -*-
"""Tests de la fase 1 de la fusión DVIR + walkaround: los defectos de la app
en todas las pantallas, con cierre.

`python backend/tests/test_defects_app.py`. SQLite temporal fresca y el ELD
de demo explícito (FLEET_DEMO=1), salvo donde se prueba la demo implícita.
Datos ficticios: el taller Brazos Diesel Works, el técnico L. Cordero, la
manager M. Rivas y unidades como "Tractor 212" o "Trailer 4127".

Lo que NO hay que perder:
  - la migración (Alembic y el espejo de db._migrate para el SQLite de
    desarrollo) sube y baja limpia y deja un solo head.
"""
import os
import sqlite3
import subprocess
import sys
import tempfile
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
from app.core import auth, evidence, tenant, workflows  # noqa: E402
from app.main import app                             # noqa: E402

ORG = db.default_org_id()
tenant.set_current_org(ORG)
client = TestClient(app)        # sin `with`: no arranca el loop de alertas

# Fotos y Excel generados van al temporal, no a las carpetas del repo.
evidence.UPLOADS_DIR = _TMP / "uploads"
config.JOBS_DIR = _TMP / "jobs"
config.JOBS_DIR.mkdir()

JPG = b"\xff\xd8\xff\xe0" + b"x" * 128     # bytes con pinta de JPEG alcanzan
COMPANY = "BRAZOS DIESEL WORKS"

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
    heads = alembic("heads")
    assert heads.count("(head)") == 1 and "a4f8c2e6b9d1" in heads, heads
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
    finally:
        tenant.set_current_org(ORG)
    print("OK un taller nuevo arranca una inspección sin abrir Form")


if __name__ == "__main__":
    test_old_dev_sqlite_gets_the_columns()
    test_alembic_migration()
    test_parse_signed_at_iso()
    test_new_shop_starts_inspection_without_form()
    print("\nALL APP DEFECT TESTS PASSED")
