# -*- coding: utf-8 -*-
"""Tests de los textos que la web muestra del import del ELD y de las
corridas (fase 3 de la fusión DVIR + walkaround, V4).

`python backend/tests/test_eld_import_texts.py`. SQLite temporal fresca y el
ELD de demo explícito (FLEET_DEMO=1). Datos ficticios: el taller Brazos
Diesel Works.

Lo que NO hay que perder:
  - los errores del import del ELD (fecha mala, sin empresa, el ELD sin
    datos) y la vista previa sin ELD llegan en inglés y sin el nombre del
    proveedor: la ventana "Import from ELD" los muestra tal cual;
  - la nota de la demo en los datos crudos tampoco nombra al proveedor;
  - los errores de una corrida dicen "inspection" (la web y la app ya no
    dicen "walkaround"), y el 409 de un DVIR suelto sigue diciendo
    "already has a DVIR", que es lo que reconoce la web.
"""
import asyncio
import os
import re
import sys
import tempfile
from datetime import date
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'eld_texts.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ["FLEET_DEMO"] = "1"

from fastapi import HTTPException                   # noqa: E402
from fastapi.testclient import TestClient            # noqa: E402

from app import db                                   # noqa: E402
from app.api import routes                          # noqa: E402
from app.core import auth, driver_portal, evidence, tenant  # noqa: E402
from app.core import walkarounds, workflows          # noqa: E402
from app.core import samsara as eld                  # noqa: E402  (el módulo del ELD)
from app.main import app                             # noqa: E402

ORG = db.default_org_id()
tenant.set_current_org(ORG)
client = TestClient(app)        # sin `with`: no arranca el loop de alertas

COMPANY = "BRAZOS DIESEL WORKS"
# Ni el proveedor del ELD (el nombre del módulo) ni texto en castellano en lo
# que ve el usuario.
_PROVIDER = re.compile(re.escape(eld.__name__.rsplit(".", 1)[-1]), re.I)
_SPANISH = re.compile(r"\b(debe|falta|empresa|usa|datos|para)\b", re.I)
_user: dict = {}


def _headers() -> dict:
    if not _user:
        _user.update(auth.create_user("Test admin", "test-admin-eld",
                                      "test-password-123", role="admin"))
    return {"Authorization": f"Bearer {auth.issue_token(_user['id'])}"}


def _clean(text: str) -> None:
    assert text and not _PROVIDER.search(text), text
    assert not _SPANISH.search(text), text


def test_import_errors_are_english():
    """Fecha mala, sin empresa y un día sin datos: 422 con un texto en
    inglés que no nombra al proveedor."""
    r = client.get("/api/reporting/eld/preview?date=2026-13-40",
                   headers=_headers())
    assert r.status_code == 422 and r.json()["detail"] == \
        "The date must be YYYY-MM-DD."
    r = client.post("/api/reporting/eld/import", headers=_headers(),
                    json={"date": "12/15/2026", "company": COMPANY})
    assert r.status_code == 422, r.text
    _clean(r.json()["detail"])
    r = client.post("/api/reporting/eld/import", headers=_headers(),
                    json={"date": date.today().isoformat(), "company": " "})
    assert r.status_code == 422 and "company" in r.json()["detail"]
    _clean(r.json()["detail"])

    saved = (eld.report_dvir_rows, eld.report_day_distance,
             eld.report_pretrip)

    async def nothing(*_args, **_kwargs):
        return []

    async def no_distance(*_args, **_kwargs):
        return {}

    eld.report_dvir_rows = nothing
    eld.report_day_distance = no_distance
    eld.report_pretrip = no_distance
    try:
        r = client.post("/api/reporting/eld/import", headers=_headers(),
                        json={"date": "2026-12-15", "company": COMPANY})
    finally:
        (eld.report_dvir_rows, eld.report_day_distance,
         eld.report_pretrip) = saved
    assert r.status_code == 422, r.text
    detail = r.json()["detail"]
    _clean(detail)
    assert COMPANY in detail and "2026-12-15" in detail
    assert "Create DVIR Report" in detail
    print("OK los errores del import del ELD están en inglés y sin el "
          "nombre del proveedor")


def test_preview_texts():
    """La vista previa sin ELD dice que no está configurado; la de la demo
    no nombra al proveedor en la nota de los datos crudos."""
    saved = (eld._demo, eld._orgs_for)
    eld._demo = lambda: False
    eld._orgs_for = lambda _company: []
    try:
        out = asyncio.run(eld.report_eld_diagnostic(None, date.today()))
    finally:
        eld._demo, eld._orgs_for = saved
    assert out["available"] is False
    assert out["detail"] == "The ELD is not set up."
    demo = asyncio.run(eld.report_eld_diagnostic(None, date.today()))
    assert demo["available"] is True and demo["demo"] is True
    _clean(demo["raw"]["note"])
    print("OK la vista previa dice 'The ELD is not set up.' y la nota de la "
          "demo no nombra al proveedor")


def test_run_errors_say_inspection():
    """Los textos de una corrida cerrada o que no está dicen "inspection";
    el del DVIR suelto conserva "already has a DVIR"."""
    texts = [walkarounds._not_found().args[0]] + [
        walkarounds._closed(s).args[0]
        for s in ("submitted", "cancelled", "abandoned", "other")]
    for text in texts:
        assert "walkaround" not in text.lower(), text
        assert "inspection" in text.lower() or "Inspection" in text, text
    assert re.search(r"already submitted",
                     walkarounds._closed("submitted").args[0], re.I)
    source = Path(walkarounds.__file__).read_text(encoding="utf-8")
    assert '"This inspection already has a DVIR."' in source
    # El 404 de la web y los de la app del chofer también.
    r = client.get("/api/walkarounds/999999", headers=_headers())
    assert r.status_code == 404, r.text
    assert r.json()["detail"] == "Inspection not found.", r.text
    portal = Path(driver_portal.__file__).read_text(encoding="utf-8")
    assert "Walkaround not found" not in portal, "driver_portal"
    assert "Walkaround step not found" not in portal, "driver_portal"
    assert '"Inspection not found."' in portal
    # Los de una foto de un paso que se cruza con el envío o la
    # cancelación (409) o con un paso que ya no está (404), también.
    workflows.ensure_default()
    run = walkarounds.start("Tractor 212", "L. Cordero", COMPANY)
    walkarounds.cancel(run["id"])
    with db.SessionLocal() as session:
        for step_id, want in (
                (999999, "Inspection step not found."),
                (run["steps"][0]["id"],
                 "This inspection is closed: it doesn't take photos "
                 "anymore.")):
            try:
                evidence._require_open_run(session, step_id)
            except evidence.RunClosed as exc:
                assert str(exc) == want, str(exc)
            else:
                raise AssertionError(f"step {step_id} takes photos")
    try:
        asyncio.run(routes._evidence_upload("walkstep", 999999, [],
                                            "report", ""))
    except HTTPException as exc:
        assert exc.status_code == 404, exc.status_code
        assert exc.detail == "Inspection step not found.", exc.detail
    else:
        raise AssertionError("no 404")
    print("OK los errores de una corrida dicen 'inspection'")


if __name__ == "__main__":
    test_import_errors_are_english()
    test_preview_texts()
    test_run_errors_say_inspection()
    print("\nALL ELD IMPORT TEXT TESTS PASSED")
