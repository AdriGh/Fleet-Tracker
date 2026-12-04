# -*- coding: utf-8 -*-
"""Tests de los layouts de unidad (v2.21): el diagrama por unidad.

`python backend/tests/test_unit_layouts.py`. DB SQLite temporal fresca; las
rutas pasan por la app real (middleware + RBAC) con TestClient.

Lo que NO hay que perder:
  - posiciones con la convención de la industria (LF/RF, 2LO…3RO; tráileres
    1LO…2RO) sin duplicados, y el orden de recorrido (baja por la izquierda,
    vuelve por la derecha);
  - el default por tipo de unidad (tractor, tráiler, reefer, chasis…);
  - el override por unidad sobrevive a editar el perfil y a limpiar el
    estado operativo (antes limpiar el estado podía borrar las campañas);
  - las rutas: catálogo y llantas para cualquier autenticado, fijar el
    layout exige maint.edit;
  - una unidad agregada a mano llega al fleet con su subtipo (sin él un
    reefer manual se dibujaba como dry van).
"""
import os
import sys
import tempfile
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'layouts.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ["FLEET_DEMO"] = "1"      # GET /api/fleet sin red (ELD sintético)

from fastapi.testclient import TestClient            # noqa: E402

from app import db                                    # noqa: E402
from app.core import (                                # noqa: E402
    auth, manual_units, tenant, unit_layouts, unit_settings)
from app.main import app                              # noqa: E402

tenant.set_current_org(db.default_org_id())
client = TestClient(app)


def test_positions_and_walk_order():
    t = unit_layouts.spec("tractor_6x4")
    assert [a["positions"] for a in t["axles"]] == [
        ["LF", "RF"],
        ["2LO", "2LI", "2RI", "2RO"],
        ["3LO", "3LI", "3RI", "3RO"],
    ]
    # Baja por la izquierda (exterior antes que interior), vuelve por la
    # derecha de atrás hacia adelante.
    assert t["walk"] == ["LF", "2LO", "2LI", "3LO", "3LI",
                         "3RO", "3RI", "2RO", "2RI", "RF"]
    tr = unit_layouts.spec("trailer_tandem")
    assert tr["walk"] == ["1LO", "1LI", "2LO", "2LI",
                          "2RO", "2RI", "1RO", "1RI"]
    wide = unit_layouts.spec("tractor_6x4_wide")
    assert wide["walk"] == ["LF", "2L", "3L", "3R", "2R", "RF"]
    for lay in unit_layouts.catalog():
        walk = lay["walk"]
        flat = [p for a in lay["axles"] for p in a["positions"]]
        assert sorted(walk) == sorted(flat), lay["id"]
        assert len(set(walk)) == len(walk), f"duplicado en {lay['id']}"
        assert lay["kind"] in ("truck", "trailer")
        assert all(len(p) <= 6 for p in walk), "entra en walkaround_tire"
    assert unit_layouts.is_steer("LF") and not unit_layouts.is_steer("2LO")
    print(f"OK {len(unit_layouts.LAYOUTS)} layouts: posiciones y recorrido")


def test_default_by_type():
    d = unit_layouts.default_layout
    assert d() == "tractor_6x4"
    assert d("truck") == "tractor_6x4"
    assert d("trailer") == "trailer_tandem"
    assert d("trailer", subtype="Reefer") == "reefer_tandem"
    assert d("trailer", subtype="flatbed") == "flatbed_tandem"
    assert d("trailer", unit_type="chassis") == "chassis_tandem"
    assert d("truck", subtype="box truck") == "straight_truck"
    # El subtipo es texto libre: "chassis" en el de un camión (cab chassis)
    # no lo vuelve chasis portacontenedor; en un tráiler o sin tipo, sí. Una
    # unidad manual de tipo chassis llega con kind "truck" y sigue siéndolo.
    assert d("truck", "truck", "Cab chassis") == "tractor_6x4"
    assert d("truck", subtype="chassis cab") == "tractor_6x4"
    assert d(unit_type="truck", subtype="Cab chassis") == "tractor_6x4"
    assert d("trailer", "trailer", "Container chassis") == "chassis_tandem"
    assert d(subtype="chassis") == "chassis_tandem"
    assert d("truck", "chassis") == "chassis_tandem"
    print("OK default por tipo de unidad")


def test_override_survives_profile_edits():
    u = "T-301"
    unit_settings.set_campaign(u, "pm", True)
    unit_settings.set_layout(u, "tractor_4x2")
    # Sin nickname/grupo/notas: el cleanup viejo de set_ops_status borraba
    # la entrada entera al limpiar el estado (campañas incluidas).
    unit_settings.set_ops_status(u, "in_shop")
    unit_settings.set_ops_status(u, "")
    got = unit_settings.get_unit(u)
    assert got["layout"] == "tractor_4x2", got
    assert got["campaigns"] == ["pm"], "limpiar el estado borró campañas"
    unit_settings.set_unit(u, nickname="Yard dog")       # editar el perfil
    assert unit_settings.get_unit(u)["layout"] == "tractor_4x2"
    lay = unit_layouts.layout_for(u, "truck")
    assert lay["id"] == "tractor_4x2" and lay["override"] is True
    try:
        unit_settings.set_layout(u, "monster_truck")
        raise AssertionError("layout desconocido debió fallar")
    except ValueError:
        pass
    # Una unidad sin nada más que el layout: limpiarlo borra la entrada.
    unit_settings.set_layout("T-302", "tractor_4x2")
    unit_settings.set_layout("T-302", "")
    assert "T-302" not in unit_settings.all_settings()
    print("OK override por unidad: sobrevive al perfil y al estado")


def _bearer(role: str) -> dict:
    try:
        u = auth.create_user(f"T {role}", f"lay-{role}", "test-password-1",
                             role=role)
    except ValueError:
        u = next(x for x in auth.list_users()
                 if x["username"] == f"lay-{role}")
    return {"Authorization": f"Bearer {auth.issue_token(u['id'])}"}


def test_routes():
    admin, viewer = _bearer("admin"), _bearer("viewer")
    r = client.get("/api/unit-layouts", headers=viewer)
    assert r.status_code == 200
    assert [x["id"] for x in r.json()["layouts"]] == list(
        unit_layouts.LAYOUTS)
    r = client.get("/api/units/R-777/tires?kind=trailer&subtype=reefer",
                   headers=viewer)
    assert r.status_code == 200
    body = r.json()
    assert body["layout"]["id"] == "reefer_tandem" and body["tires"] == {}
    # Fijar el layout es mantenimiento: un viewer no puede.
    r = client.post("/api/units/R-777/layout", headers=viewer,
                    json={"layout": "chassis_tandem"})
    assert r.status_code == 403, r.text
    r = client.post("/api/units/R-777/layout", headers=admin,
                    json={"layout": "chassis_tandem"})
    assert r.status_code == 200 and r.json()["layout"]["override"] is True
    r = client.post("/api/units/R-777/layout", headers=admin,
                    json={"layout": "nope"})
    assert r.status_code == 400
    print("OK rutas: catálogo, llantas por unidad y layout con maint.edit")


def test_manual_unit_keeps_subtype():
    """La fila del fleet de una unidad manual trae su subtipo: es la pista
    con la que el diagrama elige reefer / flatbed / camión rígido. Sin ella
    un reefer manual salía "Dry van" y un camión rígido, tractor de 10
    llantas."""
    manual_units.add({"unit": "R-880", "unit_type": "trailer",
                      "subtype": "Reefer", "company": "Acme"})
    manual_units.add({"unit": "B-120", "unit_type": "truck",
                      "subtype": "Straight truck", "company": "Acme"})
    # El subtipo es texto libre: el de este camión no lo vuelve un chasis.
    manual_units.add({"unit": "C-300", "unit_type": "truck",
                      "subtype": "Cab chassis", "company": "Acme"})
    want = {"R-880": ("Reefer", "reefer_tandem"),
            "B-120": ("Straight truck", "straight_truck"),
            "C-300": ("Cab chassis", "tractor_6x4")}

    def check(rows: list[dict], origin: str) -> dict[str, dict]:
        by_unit = {u["unit"]: u for u in rows}
        for unit, (subtype, layout) in want.items():
            row = by_unit[unit]
            assert row["source"] == "manual", (origin, row)
            assert row.get("subtype") == subtype, (origin, row)
            assert unit_layouts.default_layout(
                row["kind"], row["unit_type"], row["subtype"]) == layout, (
                origin, row)
        return by_unit

    check(manual_units.merge_into_fleet([]), "merge_into_fleet")
    # La ruta real, con el ELD sintético: las manuales se suman al fleet.
    viewer = _bearer("viewer")
    r = client.get("/api/fleet", headers=viewer)
    assert r.status_code == 200, r.text
    fleet = check(r.json()["units"], "GET /api/fleet")
    assert len(fleet) > len(want), "el fleet demo no vino en la respuesta"
    # Con esas pistas, el diagrama de la unidad sale con su layout.
    for unit, (_subtype, layout) in want.items():
        row = fleet[unit]
        r = client.get(f"/api/units/{unit}/tires", headers=viewer, params={
            "kind": row["kind"], "unit_type": row["unit_type"],
            "subtype": row["subtype"]})
        assert r.status_code == 200, r.text
        assert r.json()["layout"]["id"] == layout, (unit, r.json()["layout"])
    print("OK unidad manual: el subtipo llega al fleet y elige el layout")


if __name__ == "__main__":
    test_positions_and_walk_order()
    test_default_by_type()
    test_override_survives_profile_edits()
    test_routes()
    test_manual_unit_keeps_subtype()
    print("\nALL UNIT LAYOUT TESTS PASSED")
