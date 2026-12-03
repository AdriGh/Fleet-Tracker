# -*- coding: utf-8 -*-
"""parts_request en una base armada solo con Alembic (v2.19.1).

`python backend/tests/test_parts_request_migration.py`. SQLite temporales,
sin red.

Producción arma el esquema SOLO con Alembic (OPS-2: `FLEET_SKIP_DB_INIT=1` +
`scripts/db_migrate.py`), y la tabla de Purchasing `parts_request` no estaba
en ninguna migración. Lo que NO hay que perder:
  - en una base armada solo con Alembic existen, después de `upgrade head`,
    parts_request con sus índices y el índice de backorders de
    purchase_order, y el autogenerate no encuentra diferencias con los
    modelos;
  - la cola de Purchasing (/api/parts-requests) funciona sobre esa base,
    igual que en el contenedor;
  - una base creada con create_all y adoptada con `alembic stamp` (que ya
    tiene la tabla, con filas) sube sin error y sin perder nada;
  - la migración a9b8c7d6e5f4 sube y baja con revisiones explícitas.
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
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'main.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ["FLEET_DEMO"] = "1"

from alembic.autogenerate import compare_metadata  # noqa: E402
from alembic.migration import MigrationContext     # noqa: E402
from sqlalchemy import create_engine               # noqa: E402

from app import db                                  # noqa: E402

PREV, REV = "b8c9d0e1f2a3", "a9b8c7d6e5f4"
REQUEST_INDEXES = {"ix_parts_request_org_id", "ix_parts_request_part_number",
                   "ix_parts_request_status", "ix_parts_request_vendor"}
PO_INDEX = "ix_purchase_order_backorder_of_po_id"

# Lo que hace el contenedor después de migrar: arrancar la app SIN el
# create_all de init_schema y usar la cola de Purchasing. Datos ficticios.
_APP_CHECK = """
from fastapi.testclient import TestClient
from app import db
from app.core import auth
db.ensure_default_org()
from app.main import app
user = auth.create_user("Parts Test", "parts-test", "test-password-123",
                        role="admin")
h = {"Authorization": "Bearer " + auth.issue_token(user["id"])}
c = TestClient(app)
r = c.post("/api/parts-requests", headers=h, json={
    "part_number": "FLT-100", "description": "Oil filter", "qty": 2,
    "vendor": "Llano Parts Supply"})
assert r.status_code == 200, r.text
r = c.get("/api/parts-requests", headers=h)
assert r.status_code == 200, r.text
assert [x["part_number"] for x in r.json()["requests"]] == ["FLT-100"]
print("APP-OK")
"""


def _env(path: Path, skip_init: bool = True) -> dict:
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{path.as_posix()}"
    env["PYTHONIOENCODING"] = "utf-8"
    if skip_init:
        env["FLEET_SKIP_DB_INIT"] = "1"
    else:
        env.pop("FLEET_SKIP_DB_INIT", None)
    return env


def _run(path: Path, args: list[str], skip_init: bool = True):
    out = subprocess.run(
        [sys.executable, *args], cwd=_BACKEND, env=_env(path, skip_init),
        capture_output=True, text=True, encoding="utf-8", errors="replace",
        timeout=180)
    assert out.returncode == 0, out.stderr[-2000:]
    return out


def _alembic(path: Path, *args: str):
    return _run(path, ["-m", "alembic", "-c", str(_BACKEND / "alembic.ini"),
                       *args])


def _tables(path: Path) -> set[str]:
    con = sqlite3.connect(path)
    try:
        return {r[0] for r in con.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table'")}
    finally:
        con.close()


def _indexes(path: Path, table: str) -> set[str]:
    con = sqlite3.connect(path)
    try:
        return {r[1] for r in con.execute(f'PRAGMA index_list("{table}")')}
    finally:
        con.close()


def _diffs(path: Path) -> list:
    """Diferencias entre los modelos y la base (autogenerate de Alembic)."""
    engine = create_engine(f"sqlite:///{path.as_posix()}")
    try:
        with engine.connect() as conn:
            ctx = MigrationContext.configure(
                conn, opts={"compare_type": True})
            return compare_metadata(ctx, db.Base.metadata)
    finally:
        engine.dispose()


# ----- Tests -------------------------------------------------------------------

def test_alembic_only_database():
    path = _TMP / "alembic.db"
    _alembic(path, "upgrade", PREV)
    assert "parts_request" not in _tables(path)
    assert PO_INDEX not in _indexes(path, "purchase_order")
    _alembic(path, "upgrade", REV)
    assert "parts_request" in _tables(path)
    assert REQUEST_INDEXES <= _indexes(path, "parts_request")
    assert PO_INDEX in _indexes(path, "purchase_order")
    _alembic(path, "downgrade", PREV)
    assert "parts_request" not in _tables(path)
    assert PO_INDEX not in _indexes(path, "purchase_order")
    _alembic(path, "upgrade", "head")
    assert _diffs(path) == []
    print("OK base solo con Alembic: parts_request existe, sube y baja, y "
          "no hay diferencias con los modelos")


def test_purchasing_on_alembic_database():
    path = _TMP / "container.db"
    _alembic(path, "upgrade", "head")
    out = _run(path, ["-c", _APP_CHECK])
    assert "APP-OK" in out.stdout, out.stdout[-2000:]
    print("OK la cola de Purchasing funciona sobre una base solo con Alembic")


def test_adopted_create_all_database():
    path = _TMP / "adopted.db"
    _run(path, ["-c", "import app.db"], skip_init=False)    # create_all
    con = sqlite3.connect(path)
    org = con.execute(
        "SELECT id FROM organization WHERE slug = 'default'").fetchone()[0]
    con.execute(
        "INSERT INTO parts_request (part_number, description, qty, "
        "unit_cost, vendor, source, source_ref, requested_by, status, "
        "created_at, org_id) VALUES ('BRK-22', 'Brake chamber', 1, 0, "
        "'Llano Parts Supply', 'manual', '', '', 'pending', "
        "'2026-12-02 08:00:00', ?)", (org,))
    con.commit()
    con.close()
    _alembic(path, "stamp", PREV)
    _alembic(path, "upgrade", REV)       # ya tenía todo: no crea nada
    con = sqlite3.connect(path)
    rows = con.execute("SELECT part_number FROM parts_request").fetchall()
    con.close()
    assert rows == [("BRK-22",)]
    assert REQUEST_INDEXES <= _indexes(path, "parts_request")
    assert PO_INDEX in _indexes(path, "purchase_order")
    print("OK una base de create_all adoptada con stamp sube sin perder filas")


if __name__ == "__main__":
    test_alembic_only_database()
    test_purchasing_on_alembic_database()
    test_adopted_create_all_database()
    print("\nALL PARTS REQUEST MIGRATION TESTS PASSED")
