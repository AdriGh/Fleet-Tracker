# -*- coding: utf-8 -*-
"""Roster de choferes por taller (v2.23.1).

`python backend/tests/test_tms_roster.py`. DB SQLite temporal fresca, sin
red (ELD demo). Las pruebas HTTP pasan por la app real (middleware incluido)
con TestClient.

Lo que NO hay que perder:
  - la clave del roster es (taller, nombre): dos talleres guardan un chofer
    con el mismo nombre, cada uno con su camión, y cada uno ve y edita solo
    el suyo, también por HTTP con el taller del request;
  - guardar otra vez el mismo nombre en un taller edita su fila: no crea
    otra ni toca la del otro taller;
  - el board de PM/DOT (camión → chofer) y la app de chofer toman el camión
    del roster de SU taller;
  - una SQLite de desarrollo con la clave vieja (solo name) se pone al día
    sola al arrancar, sin perder filas;
  - la migración Alembic f2a3b4c5d6e7 sube y baja con revisiones
    explícitas, y no baja si dos talleres ya comparten un nombre.
"""
import os
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'roster.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ["FLEET_DEMO"] = "1"

from fastapi.testclient import TestClient            # noqa: E402
from sqlalchemy import select                         # noqa: E402

from app import db                                    # noqa: E402
from app.core import auth, driver_portal, maint, tenant, tms  # noqa: E402
from app.main import app                              # noqa: E402

ORG = db.default_org_id()
client = TestClient(app)        # sin `with`: no arranca los loops de fondo

# Datos ficticios. Los dos nombres están en el roster del ELD demo (sin
# perfil), así que también salen por /api/tms/drivers.
NAME, OTHER = "Marcus Hill", "Victor Ramos"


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


ORG_B = _new_org("llano-shop", "Llano Shop")
_staff: dict[int, dict] = {}


def _staff_headers(org_id: int) -> dict:
    if org_id not in _staff:
        _staff[org_id] = auth.create_user(
            f"Test {org_id}", f"test-roster-{org_id}", "test-password-123",
            role="dispatcher", org_id=org_id)
    return {"Authorization": f"Bearer {auth.issue_token(_staff[org_id]['id'])}"}


def _rows(name: str) -> list[tuple]:
    """(org_id, truck, notes) de cada fila del roster con ese nombre."""
    with db.SessionLocal() as s:
        return [tuple(r) for r in s.execute(
            select(db.TmsDriver.org_id, db.TmsDriver.truck,
                   db.TmsDriver.notes)
            .where(db.TmsDriver.name == name)
            .order_by(db.TmsDriver.org_id)).all()]


# ----- Tests -------------------------------------------------------------------

def test_same_name_in_two_shops():
    with _as_org(ORG):
        tms.save_driver(NAME, {"company": "SUMMIT FREIGHT", "truck": "412",
                               "trailer": "T-88"})
    # Antes de v2.23.1 esto fallaba: UNIQUE constraint failed: tms_driver.name
    with _as_org(ORG_B):
        tms.save_driver(NAME, {"company": "LLANO CARRIERS", "truck": "D-220"})
    assert _rows(NAME) == [(ORG, "412", ""), (ORG_B, "D-220", "")]
    # Guardar otra vez en A edita SU fila: ni crea otra ni toca la de B.
    with _as_org(ORG):
        out = tms.save_driver(NAME, {"truck": "418"})
    assert out["name"] == NAME and out["truck"] == "418"
    assert _rows(NAME) == [(ORG, "418", ""), (ORG_B, "D-220", "")]
    # Sin taller en el contexto (scripts) el roster es el de la org 'default'.
    tms.save_driver(NAME, {"notes": "from a script"})
    assert _rows(NAME) == [(ORG, "418", "from a script"),
                           (ORG_B, "D-220", "")]
    print("OK dos talleres con el mismo nombre en el roster, cada uno el suyo")


def test_http_each_shop_sees_its_own():
    ha, hb = _staff_headers(ORG), _staff_headers(ORG_B)
    r = client.post("/api/tms/drivers", json={"name": NAME, "truck": "421"},
                    headers=ha)
    assert r.status_code == 200, r.text
    r = client.post("/api/tms/drivers", json={"name": NAME, "truck": "D-231"},
                    headers=hb)
    assert r.status_code == 200, r.text
    r = client.post("/api/tms/drivers", json={"name": OTHER, "truck": "D-240"},
                    headers=hb)
    assert r.status_code == 200, r.text
    assert _rows(NAME) == [(ORG, "421", "from a script"),
                           (ORG_B, "D-231", "")]

    def roster(h: dict) -> dict:
        r = client.get("/api/tms/drivers", headers=h)
        assert r.status_code == 200, r.text
        return {d["name"]: d for d in r.json()["drivers"]}

    a, b = roster(ha), roster(hb)
    assert a[NAME]["has_profile"] and a[NAME]["truck"] == "421"
    assert a[NAME]["notes"] == "from a script"
    assert b[NAME]["has_profile"] and b[NAME]["truck"] == "D-231"
    assert b[NAME]["notes"] == ""
    # El perfil que B le cargó a otro chofer no aparece en A.
    assert b[OTHER]["has_profile"] and b[OTHER]["truck"] == "D-240"
    assert not a[OTHER]["has_profile"] and a[OTHER]["truck"] == ""
    print("OK por HTTP cada taller guarda y ve su propio roster")


def test_board_and_driver_app_use_own_shop():
    with _as_org(ORG):
        board_a = maint._driver_by_truck()
    with _as_org(ORG_B):
        board_b = maint._driver_by_truck()
    assert board_a.get("421") == NAME and "D-231" not in board_a
    assert board_b.get("D-231") == NAME and "421" not in board_b
    # App de chofer: las unidades salen del roster del taller de la
    # membresía (user.org_id + user.driver_key).
    units_a, company_a = driver_portal._assignment(
        SimpleNamespace(org_id=ORG, driver_key=NAME))
    units_b, company_b = driver_portal._assignment(
        SimpleNamespace(org_id=ORG_B, driver_key=NAME))
    assert [u["unit"] for u in units_a] == ["421", "T-88"]
    assert company_a == "SUMMIT FREIGHT"
    assert [u["unit"] for u in units_b] == ["D-231"]
    assert company_b == "LLANO CARRIERS"
    print("OK el board y la app de chofer usan el roster de su taller")


_OLD_TMS_DRIVER = (
    "CREATE TABLE tms_driver (name VARCHAR(128) NOT NULL, company "
    "VARCHAR(64) NOT NULL, driver_company VARCHAR(120) NOT NULL, role "
    "VARCHAR(24) NOT NULL, pay_type VARCHAR(16) NOT NULL, pay_pct FLOAT NOT "
    "NULL, truck VARCHAR(32) NOT NULL, trailer VARCHAR(32) NOT NULL, "
    "hired_date VARCHAR(12) NOT NULL, emergency_name VARCHAR(120) NOT NULL, "
    "emergency_phone VARCHAR(40) NOT NULL, cdl_exp VARCHAR(12) NOT NULL, "
    "med_exp VARCHAR(12) NOT NULL, mvr_exp VARCHAR(12) NOT NULL, chouse_exp "
    "VARCHAR(12) NOT NULL, notes TEXT NOT NULL, PRIMARY KEY (name))")
_DRIVER_COLS = ("name, company, driver_company, role, pay_type, pay_pct, "
                "truck, trailer, hired_date, emergency_name, emergency_phone, "
                "cdl_exp, med_exp, mvr_exp, chouse_exp, notes")


def _driver_values(name: str, truck: str, cdl: str = "") -> tuple:
    return (name, "ACME HAULING", "", "company_driver", "hourly", 0.0, truck,
            "", "", "", "", cdl, "", "", "", "")


def _pk(con: sqlite3.Connection) -> dict:
    """{columna: posición en la PK} de tms_driver."""
    return {r[1]: r[5] for r in con.execute("PRAGMA table_info(tms_driver)")
            if r[5]}


def test_dev_sqlite_with_old_key():
    """Una SQLite de desarrollo de antes del multi-tenant (clave solo name,
    sin org_id) se pone al día sola al arrancar y no pierde filas."""
    path = _TMP / "old.db"
    con = sqlite3.connect(path)
    con.execute(_OLD_TMS_DRIVER)
    for vals in (_driver_values("Ana Ficticia", "101", "2027-01-31"),
                 _driver_values("Beto Ficticio", "102")):
        con.execute(f"INSERT INTO tms_driver ({_DRIVER_COLS}) VALUES "
                    f"({', '.join('?' * len(vals))})", vals)
    con.commit()
    con.close()
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{path.as_posix()}"
    env.pop("FLEET_SKIP_DB_INIT", None)
    for _ in range(2):          # la segunda vez no hay nada que hacer
        out = subprocess.run([sys.executable, "-c", "import app.db"],
                             cwd=_BACKEND, env=env, capture_output=True,
                             text=True, errors="replace", timeout=180)
        assert out.returncode == 0, out.stderr[-2000:]
    con = sqlite3.connect(path)
    default = con.execute(
        "SELECT id FROM organization WHERE slug = 'default'").fetchone()[0]
    assert _pk(con) == {"org_id": 1, "name": 2}
    assert con.execute(
        "SELECT org_id, name, truck, cdl_exp FROM tms_driver ORDER BY name"
    ).fetchall() == [(default, "Ana Ficticia", "101", "2027-01-31"),
                     (default, "Beto Ficticio", "102", "")]
    assert "ix_tms_driver_org_id" in {
        r[1] for r in con.execute("PRAGMA index_list(tms_driver)")}
    assert not con.execute("SELECT name FROM sqlite_master "
                           "WHERE name = 'tms_driver_old'").fetchall()
    con.close()
    print("OK una SQLite de desarrollo con la clave vieja se pone al día")


def test_alembic_migration():
    """f2a3b4c5d6e7 sube y baja limpia sobre la de la app de choferes."""
    path = _TMP / "alembic.db"
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{path.as_posix()}"
    env["FLEET_SKIP_DB_INIT"] = "1"
    ini = str(_BACKEND / "alembic.ini")

    def alembic(*args, ok: bool = True):
        out = subprocess.run(
            [sys.executable, "-m", "alembic", "-c", ini, *args],
            cwd=_BACKEND, env=env, capture_output=True, text=True,
            errors="replace", timeout=180)
        if ok:
            assert out.returncode == 0, out.stderr[-2000:]
        return out

    def sql(query: str, *params):
        con = sqlite3.connect(path)
        try:
            rows = con.execute(query, params).fetchall()
            con.commit()
            return rows
        finally:
            con.close()

    def pk() -> dict:
        con = sqlite3.connect(path)
        try:
            return _pk(con)
        finally:
            con.close()

    def org_id_not_null() -> bool:
        return bool(next(r[3] for r in sql("PRAGMA table_info(tms_driver)")
                         if r[1] == "org_id"))

    def add(org_id, name: str, truck: str) -> None:
        vals = _driver_values(name, truck)
        sql(f"INSERT INTO tms_driver (org_id, {_DRIVER_COLS}) VALUES "
            f"({', '.join('?' * (len(vals) + 1))})", org_id, *vals)

    def drivers() -> list[tuple]:
        return sql("SELECT org_id, name, truck FROM tms_driver "
                   "ORDER BY org_id, name")

    alembic("upgrade", "e1f2a3b4c5d6")
    assert pk() == {"name": 1} and not org_id_not_null()
    sql("INSERT INTO organization (id, slug, name, active, created_at) "
        "VALUES (1, 'default', 'Default', 1, '2026-12-02 08:00:00'), "
        "(2, 'llano-shop', 'Llano Shop', 1, '2026-12-02 08:00:00')")
    add(1, "Ana Ficticia", "101")
    add(None, "Beto Ficticio", "102")       # sin taller: pasa a 'default'
    alembic("upgrade", "f2a3b4c5d6e7")
    assert pk() == {"org_id": 1, "name": 2} and org_id_not_null()
    assert drivers() == [(1, "Ana Ficticia", "101"),
                         (1, "Beto Ficticio", "102")]
    add(2, "Ana Ficticia", "D-220")         # otro taller, mismo nombre
    # Con un nombre repetido entre talleres la bajada se niega y no toca
    # nada: la clave vieja no puede guardar las dos filas.
    out = alembic("downgrade", "e1f2a3b4c5d6", ok=False)
    assert out.returncode != 0 and "comparten un nombre" in out.stderr, \
        out.stderr[-2000:]
    assert pk() == {"org_id": 1, "name": 2} and len(drivers()) == 3
    sql("DELETE FROM tms_driver WHERE org_id = 2")
    alembic("downgrade", "e1f2a3b4c5d6")
    assert pk() == {"name": 1} and not org_id_not_null()
    assert drivers() == [(1, "Ana Ficticia", "101"),
                         (1, "Beto Ficticio", "102")]
    print("OK migración Alembic: sube y baja (y no baja con nombres "
          "repetidos)")


if __name__ == "__main__":
    test_same_name_in_two_shops()
    test_http_each_shop_sees_its_own()
    test_board_and_driver_app_use_own_shop()
    test_dev_sqlite_with_old_key()
    test_alembic_migration()
    print("\nALL TMS ROSTER TESTS PASSED")
