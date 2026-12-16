# -*- coding: utf-8 -*-
"""Tests de la fase 5 de la fusión DVIR + walkaround: la edad de los
defectos del ELD y de los archivos.

`python backend/tests/test_defects_age.py`. SQLite temporal fresca y el ELD
de demo explícito (FLEET_DEMO=1). Datos ficticios: el taller Brazos Diesel
Works y unidades como "Tractor 212" o "Trailer 4127".

Lo que NO hay que perder:
  - el módulo del ELD agrupa los re-reportes de un defecto abierto y
    devuelve `opened_at`, la creación más vieja del grupo, además de
    `block_date`, el reporte más nuevo; sin fechas, `opened_at` es None;
  - en la ventana de estadísticas cada fila es un defecto: su `opened_at`
    es su propia creación;
  - `opened_at` es el día de la flota (la zona del taller), no el de UTC:
    un defecto de la noche es de ese día; nunca queda después de
    `block_date`;
  - la demo del ELD trae `opened_at` coherente con sus `reports`;
  - open-defects y defect-stats pasan el `opened_at` del ELD tal cual, y en
    las filas de los archivos ponen el día más viejo de sus re-reportes
    (None si el archivo no trae fecha); vale también si el ELD falla o no
    está.
"""
import asyncio
import os
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'defects_age.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ["FLEET_DEMO"] = "1"

from datetime import date, timedelta                 # noqa: E402

from fastapi.testclient import TestClient            # noqa: E402

from app import db                                   # noqa: E402
from app.core import (                               # noqa: E402
    app_defects, auth, demo_eld, open_defects, tenant,
)
from app.core import samsara as eld                  # noqa: E402  (el módulo del ELD)
from app.main import app                             # noqa: E402

ORG = db.default_org_id()
tenant.set_current_org(ORG)
client = TestClient(app)        # sin `with`: no arranca el loop de alertas

COMPANY = "BRAZOS DIESEL WORKS"
# El `source` de open-defects y defect-stats cuando la lista viene del ELD:
# es el nombre del módulo del ELD (así no se escribe acá).
ELD_SOURCE = eld.__name__.rsplit(".", 1)[-1]
TODAY = date.today()
_user: dict = {}


def _day(n: int) -> str:
    """La fecha de hace n días, 'YYYY-MM-DD'."""
    return (TODAY - timedelta(days=n)).isoformat()


def _stamp(n: int, clock: str = "14:05:00") -> str:
    """Una hora del ELD (ISO en UTC) de hace n días."""
    return f"{_day(n)}T{clock}Z"


def _get(path: str) -> dict:
    if not _user:
        _user.update(auth.create_user("Test admin", "test-admin-age",
                                      "test-password-123", role="admin"))
    r = client.get(path, headers={
        "Authorization": f"Bearer {auth.issue_token(_user['id'])}"})
    assert r.status_code == 200, r.text
    return r.json()


@contextmanager
def _eld_stream(records: list[dict]):
    """El módulo del ELD sin red: reference-data fija y `records` como el
    stream de defectos."""
    saved = (eld._reference, eld._paged)

    async def reference(_client, _cfg):
        return {"assets": {"a-212": {"name": "Tractor 212", "type": "vehicle"},
                           "a-4127": {"name": "Trailer 4127",
                                      "type": "trailer"}},
                "types": {"t-air": "Air Lines", "t-lights": "Lights"}}

    async def paged(_client, _cfg, _path):
        return [dict(r) for r in records]

    eld._reference, eld._paged = reference, paged
    try:
        yield
    finally:
        eld._reference, eld._paged = saved


_CFG = {"api_token": "tok-test", "company": COMPANY, "open_only": True}
TRACTOR = {"id": "a-212"}
TRAILER = {"id": "a-4127"}


def test_org_open_first_report():
    """Los re-reportes de un defecto abierto son un grupo: `block_date` es
    el más nuevo y `opened_at` el más viejo, sin importar el orden."""
    records = [
        # Llegan desordenados: el más nuevo primero.
        {"vehicle": TRACTOR, "defectTypeId": "t-air",
         "comment": "Air leak at glad hand", "createdAtTime": _stamp(2)},
        {"vehicle": TRACTOR, "defectTypeId": "t-air",
         "comment": "Air leak at glad hand", "createdAtTime": _stamp(5),
         "updatedAtTime": _stamp(5, "15:00:00")},
        # Mismo texto con otras mayúsculas: mismo grupo. Lo tocaron ayer
        # (notas del mecánico): eso mueve block_date, no opened_at.
        {"vehicle": TRACTOR, "defectTypeId": "t-air",
         "comment": "AIR LEAK AT GLAD HAND ", "createdAtTime": _stamp(3),
         "updatedAtTime": _stamp(1), "mechanicNotes": "Ordered a seal"},
        {"trailer": TRAILER, "defectTypeId": "t-lights",
         "comment": "Marker light out", "createdAtTime": _stamp(4)},
        # Resuelto, ruido y sin fechas.
        {"trailer": TRAILER, "comment": "Rear door seal torn",
         "createdAtTime": _stamp(9), "isResolved": True},
        {"vehicle": TRACTOR, "comment": "Same as before",
         "createdAtTime": _stamp(1)},
        {"vehicle": TRACTOR, "comment": "Mirror cracked"},
        # Una actualización anterior a la creación no lo rejuvenece.
        {"vehicle": TRACTOR, "comment": "Wiper blade torn",
         "createdAtTime": _stamp(1), "updatedAtTime": _stamp(3)},
    ]
    with _eld_stream(records):
        rows = asyncio.run(eld._org_open(None, dict(_CFG), "s", "e"))
    by = {(r["unit"], r["detail"]): r for r in rows}
    assert len(rows) == 4, rows

    air = by[("Tractor 212", "Air Lines - Air leak at glad hand")]
    assert air["reports"] == 3
    assert air["opened_at"] == _day(5) and air["block_date"] == _day(1)
    assert air["mechanic_notes"] == "Ordered a seal"

    light = by[("Trailer 4127", "Lights - Marker light out")]
    assert light["reports"] == 1
    assert light["opened_at"] == light["block_date"] == _day(4)

    mirror = next(r for r in rows if r["detail"].endswith("Mirror cracked"))
    assert mirror["opened_at"] is None and mirror["block_date"] == "1970-01-01"

    wiper = next(r for r in rows if r["detail"].endswith("Wiper blade torn"))
    assert wiper["block_date"] == _day(3) and wiper["opened_at"] == _day(3)

    for r in rows:
        assert r["opened_at"] is None or r["opened_at"] <= r["block_date"]
    print("OK el ELD devuelve el primer reporte de cada grupo abierto")


def test_opened_at_is_the_fleet_day():
    """Un defecto creado a las 3:30 UTC es de la noche anterior en la hora
    Central (la zona por defecto): `opened_at` es ese día; `block_date`
    sigue siendo el de UTC."""
    records = [
        {"vehicle": TRACTOR, "defectTypeId": "t-air",
         "comment": "Air leak at glad hand", "createdAtTime": _stamp(2, "03:30:00")},
        {"trailer": TRAILER, "defectTypeId": "t-lights",
         "comment": "Marker light out", "createdAtTime": _stamp(4, "18:00:00")},
    ]
    with _eld_stream(records):
        rows = asyncio.run(eld._org_open(None, dict(_CFG), "s", "e"))
        window = asyncio.run(eld._org_window(
            None, dict(_CFG), "s", "e", TODAY - timedelta(days=7)))
    for got in (rows, window):
        by = {r["unit"]: r for r in got}
        assert by["Tractor 212"]["opened_at"] == _day(3)
        assert by["Tractor 212"]["block_date"] == _day(2)
        assert by["Trailer 4127"]["opened_at"] == \
            by["Trailer 4127"]["block_date"] == _day(4)
        assert all(r["opened_at"] <= r["block_date"] for r in got)
    print("OK opened_at del ELD es el día de la flota, no el de UTC")


def test_org_window_rows_carry_their_day():
    """En la ventana de estadísticas cada fila es un defecto: su primer
    reporte es su creación."""
    records = [
        {"vehicle": TRACTOR, "defectTypeId": "t-air",
         "comment": "Air leak at glad hand", "createdAtTime": _stamp(5),
         "updatedAtTime": _stamp(1)},
        {"trailer": TRAILER, "defectTypeId": "t-lights",
         "comment": "Marker light out", "createdAtTime": _stamp(2),
         "isResolved": True},
        {"vehicle": TRACTOR, "comment": "Mirror cracked",
         "createdAtTime": _stamp(20)},              # fuera de la ventana
    ]
    with _eld_stream(records):
        rows = asyncio.run(eld._org_window(
            None, dict(_CFG), "s", "e", TODAY - timedelta(days=7)))
    assert sorted((r["unit"], r["status"], r["opened_at"], r["block_date"])
                  for r in rows) == [
        ("Tractor 212", "Unsafe", _day(5), _day(5)),
        ("Trailer 4127", "Resolved", _day(2), _day(2))]
    print("OK en la ventana, cada defecto trae su creación")


def test_demo_rows_first_report():
    """La demo del ELD: los re-reportes son diarios, así que el primero fue
    `reports - 1` días antes del más nuevo."""
    rows = demo_eld.open_defects()
    assert rows
    for r in rows:
        first = date.fromisoformat(r["opened_at"])
        last = date.fromisoformat(r["block_date"])
        assert (last - first).days == r["reports"] - 1, r
    brakes = next(r for r in rows if r["unit"] == "305"
                  and "brake chamber" in r["detail"])
    assert brakes["reports"] == 3
    assert brakes["block_date"] == _day(2) and brakes["opened_at"] == _day(4)
    for r in demo_eld.defect_window(30):
        assert r["opened_at"] <= r["block_date"], r
    print("OK la demo del ELD trae el primer reporte de cada defecto")


def test_tag_rows_contract():
    """tag_rows: el ELD pasa su `opened_at`; los archivos ponen la fecha del
    bloque, salvo la de relleno (1970-01-01) de una fila sin fecha."""
    tag = app_defects.tag_rows
    eld = tag([{"block_date": _day(1), "opened_at": _day(6)},
               {"block_date": _day(1)}], "eld", demo=True)
    assert [r["opened_at"] for r in eld] == [_day(6), None]
    assert all(r["demo"] is True and r["id"] is None for r in eld)
    csv_rows = tag([{"block_date": _day(2), "reports": 2},
                    {"block_date": "1970-01-01"},
                    {"block_date": _day(2), "opened_at": _day(5)}], "csv")
    assert [r["opened_at"] for r in csv_rows] == [_day(2), None, _day(5)]
    assert [r["reports"] for r in csv_rows] == [2, 1, 1]
    print("OK tag_rows: el ELD pasa su primer reporte y el archivo su bloque")


def _by_key(rows: list[dict], source: str) -> dict:
    return {(r["unit"], r["detail"]): r for r in rows
            if r["source"] == source}


def test_api_eld_rows_carry_opened_at():
    """Con el ELD de demo, open-defects y defect-stats pasan el primer
    reporte de cada fila del ELD."""
    data = _get("/api/dvir/open-defects")
    assert data["source"] == ELD_SOURCE and data["demo"] is False
    eld = _by_key(data["defects"], "eld")
    want = {(r["unit"], r["detail"]): r for r in demo_eld.open_defects()}
    assert eld.keys() == want.keys()
    for key, row in eld.items():
        assert row["opened_at"] == want[key]["opened_at"], key
        assert row["block_date"] == want[key]["block_date"], key
        assert row["reports"] == want[key]["reports"], key
    assert eld[("305", "Brakes - Right rear brake chamber leaking air")][
        "opened_at"] == _day(4)

    stats = _get("/api/dvir/defect-stats?days=30")
    srows = [r for r in stats["defects"] if r["source"] == "eld"]
    assert srows and all(r["opened_at"] and r["opened_at"] <= r["block_date"]
                         for r in srows)
    print("OK open-defects y defect-stats pasan el primer reporte del ELD")


@contextmanager
def _csv_file(lines: list[str]):
    """Un export de defectos de prueba en una carpeta temporal."""
    folder = Path(tempfile.mkdtemp(dir=_TMP))
    (folder / "open_defects.test.local.csv").write_text(
        "Asset Name,Asset ID,Defect Created At,Defect Type,Comment,DVIR ID\n"
        + "\n".join(lines) + "\n", encoding="utf-8")
    saved = open_defects.CSV_DIR
    open_defects.CSV_DIR = folder
    try:
        yield
    finally:
        open_defects.CSV_DIR = saved


def _csv_day(n: int) -> str:
    return '"' + (TODAY - timedelta(days=n)).strftime("%b %d, %Y") + '"'


def test_csv_rows_use_block_date():
    """Las filas del archivo: `opened_at` es el día más viejo de sus
    re-reportes y `block_date` el más nuevo, en las tres ramas (con ELD, si
    el ELD falla y sin ELD)."""
    lines = [
        f"Trailer 4127,x1,{_csv_day(6)},Lights,Marker light out,d1",
        f"Trailer 4127,x1,{_csv_day(2)},Lights,Marker light out,d2",
        "Trailer 4127,x1,,Doors,Rear door seal torn,d3",
    ]
    saved = (eld.load, eld.load_window, eld.is_available)

    async def eld_down(*_args, **_kwargs):
        raise RuntimeError("timeout")

    def check(rows: list[dict], status: str) -> None:
        csv_rows = _by_key(rows, "csv")
        light = csv_rows[("Trailer 4127", "Lights - Marker light out")]
        assert light["status"] == status and light["reports"] == 2
        assert light["opened_at"] == _day(6) and light["block_date"] == _day(2)
        door = csv_rows.get(("Trailer 4127", "Doors - Rear door seal torn"))
        if door is not None:        # sin fecha: no entra en la ventana
            assert door["opened_at"] is None

    with _csv_file(lines):
        try:
            data = _get("/api/dvir/open-defects")
            assert data["source"] == ELD_SOURCE
            check(data["defects"], "Open")
            check(_get("/api/dvir/defect-stats?days=7")["defects"], "Unsafe")

            eld.load = eld.load_window = eld_down
            data = _get("/api/dvir/open-defects")
            assert data["source"] == "csv" and "error" in data
            check(data["defects"], "Open")
            stats = _get("/api/dvir/defect-stats?days=7")
            assert stats["source"] == "csv"
            check(stats["defects"], "Unsafe")

            eld.is_available = lambda: False
            data = _get("/api/dvir/open-defects")
            assert data["source"] == "csv" and "error" not in data
            check(data["defects"], "Open")
            check(_get("/api/dvir/defect-stats?days=7")["defects"], "Unsafe")
        finally:
            eld.load, eld.load_window, eld.is_available = saved
    print("OK las filas del archivo usan el primer re-reporte")


if __name__ == "__main__":
    test_org_open_first_report()
    test_opened_at_is_the_fleet_day()
    test_org_window_rows_carry_their_day()
    test_demo_rows_first_report()
    test_tag_rows_contract()
    test_api_eld_rows_carry_opened_at()
    test_csv_rows_use_block_date()
    print("\nALL DEFECT AGE TESTS PASSED")
