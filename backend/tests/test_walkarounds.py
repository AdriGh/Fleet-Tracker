# -*- coding: utf-8 -*-
"""Tests del walkaround del driver (v2.16, elemento 02 — el que integra todo).

`python backend/tests/test_walkarounds.py`. DB SQLite temporal fresca.

Lo que NO hay que perder:
  - los pasos son SNAPSHOT: editar el workflow a mitad de corrida no la mueve;
  - la validación es fail-first: si falta algo NO se materializa nada;
  - un paso con defecto crea una fila REAL en `defect` (source walkaround,
    block_id NULL) con la nota y las fotos re-parentadas;
  - el paso 'read' alimenta el odómetro (idempotente por día);
  - un segundo submit no materializa nada: devuelve lo mismo, con el mismo
    DVIR (fase 2a de la fusión DVIR + walkaround: el envío es idempotente);
  - el defecto de un paso nace como "<categoría> - <etiqueta>: <nota>".
v2.21 — paso 'tires' (mapa de llantas):
  - el layout de ejes también es snapshot (cambiarlo a mitad no mueve nada);
  - cada llanta queda en walkaround_tire y cada 'bad' nace como defecto
    "Tires - <pos>: …" (la banda bajo el mínimo DOT fuerza 'bad');
  - el diagrama de la unidad lee la ÚLTIMA calificación de cada posición;
  - un tráiler genera defectos de tráiler (antes todo nacía 'truck').
"""
import os
import sys
import tempfile
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP / 'walk_test.db'}"
os.environ["FLEET_DEMO"] = "1"

from app import db                                      # noqa: E402
from app.core import (                                  # noqa: E402
    evidence, odometer, tenant, unit_layouts, unit_settings, walkarounds,
    workflows)

tenant.set_current_org(db.default_org_id())
evidence.UPLOADS_DIR = _TMP / "uploads"

JPG = b"\xff\xd8\xff\xe0" + b"x" * 64


def _fresh_run(unit="412", **hints):
    workflows.ensure_default()
    return walkarounds.start(unit, "M. Herrera", "SUMMIT FREIGHT", **hints)


def _tires_step(run):
    return next(s for s in run["steps"] if s["type"] == "tires")


def _all_good(run, **overrides):
    """Las llantas del layout de la corrida, todas 'good' salvo overrides
    {pos: {rating, tread, note}}."""
    out = []
    for pos in run["layout"]["walk"]:
        t = {"pos": pos, "rating": "good", "tread": None, "note": ""}
        t.update(overrides.get(pos, {}))
        out.append(t)
    return out


def _results(run, tires, lights="ok", lights_note=""):
    s = run["steps"]
    return [
        {"step_id": s[0]["id"], "verdict": lights, "note": lights_note},
        {"step_id": s[1]["id"], "tires": tires},
        {"step_id": s[2]["id"], "verdict": "ok"},
        {"step_id": s[3]["id"], "value": "481200"},
        {"step_id": s[4]["id"]},
    ]


def test_start_snapshot():
    try:
        walkarounds.start("", "X")
        raise AssertionError("sin unidad debió fallar")
    except ValueError:
        pass
    run = _fresh_run()
    assert run["status"] == "in_progress"
    assert len(run["steps"]) == 5, "snapshot de los 5 pasos del seed"
    assert run["steps"][0]["type"] == "photo"
    assert run["steps"][1]["type"] == "tires"
    # Sin pistas, una unidad sin layout fijado es un tractor de 3 ejes.
    assert run["layout"]["id"] == "tractor_6x4"
    assert run["steps"][1]["value"] == "tractor_6x4", "layout snapshoteado"

    # Editar el workflow DESPUÉS no mueve la corrida (snapshot).
    wf = workflows.active_workflow()
    workflows.save_workflow(wf["id"], {
        "name": wf["name"],
        "steps": [{"type": "check", "label": "Only one", "required": True},
                  {"type": "sign", "label": "Signature", "required": True}],
    })
    again = walkarounds.get(run["id"])
    assert len(again["steps"]) == 5, "la corrida no cambia con el workflow"
    # Restaurar el seed para el resto de los tests.
    workflows.save_workflow(wf["id"], {
        "name": wf["name"],
        "steps": [{"type": s["type"], "label": s["label"],
                   "required": s["required"], "category": s["category"]}
                  for s in run["steps"]],
    })
    print("OK start: valida, snapshotea pasos y layout")


def test_validation_fail_first():
    run = _fresh_run()
    steps = run["steps"]
    # Falta todo: el primer paso requerido de foto corta el submit.
    try:
        walkarounds.submit(run["id"], [])
        raise AssertionError("sin resultados debió fallar")
    except ValueError as exc:
        assert "Step 1" in str(exc)
    # Nada se materializó (fail-first de verdad).
    assert db.list_defects() == []
    assert walkarounds.get(run["id"])["status"] == "in_progress"
    # Defecto sin nota también corta.
    evidence.save_photo("walkstep", steps[0]["id"], "p.jpg", JPG)
    try:
        walkarounds.submit(run["id"], _results(
            run, _all_good(run), lights="defect", lights_note=""))
        raise AssertionError("defecto sin nota debió fallar")
    except ValueError as exc:
        assert "note" in str(exc).lower() or "describe" in str(exc)
    print("OK validación fail-first: nada se materializa si falta algo")


def test_tires_validation():
    run = _fresh_run()
    evidence.save_photo("walkstep", run["steps"][0]["id"], "p.jpg", JPG)
    cases = [
        (_all_good(run)[:-1], "rate every tire"),          # falta RF
        (_all_good(run) + [{"pos": "9ZZ", "rating": "good"}], "unknown"),
        (_all_good(run, LF={"rating": "flat"}), "bad rating"),
        (_all_good(run, LF={"tread": 40}), "between 0 and 32"),
    ]
    for tires, msg in cases:
        try:
            walkarounds.submit(run["id"], _results(run, tires))
            raise AssertionError(f"debió fallar: {msg}")
        except ValueError as exc:
            assert msg in str(exc), (msg, str(exc))
            assert "Step 2" in str(exc), str(exc)
    assert db.list_defects() == [], "fail-first: nada materializado"
    assert walkarounds.latest_tires("412") == {}
    print("OK tires: valida posiciones, calificación, banda y completitud")


def test_submit_materializes():
    run = _fresh_run()
    steps = run["steps"]
    tires_step = _tires_step(run)
    # Fotos: luces (irá al defecto de luces), llantas (irá al 1er defecto de
    # llanta) y la firma.
    evidence.save_photo("walkstep", steps[0]["id"], "lights.jpg", JPG)
    evidence.save_photo("walkstep", tires_step["id"], "tire1.jpg", JPG)
    evidence.save_photo("walkstep", tires_step["id"], "tire2.jpg", JPG)
    evidence.save_photo("walkstep", steps[4]["id"], "sig.png",
                        b"\x89PNG\r\n" + b"x" * 64)
    tires = _all_good(run, **{
        # Steer a 3/32": bajo el mínimo DOT (4/32) → 'bad' aunque diga fair.
        "LF": {"rating": "fair", "tread": 3},
        "2LI": {"rating": "bad", "tread": 6, "note": "Sidewall bulge; cut"},
        "3RO": {"rating": "fair", "tread": 8},          # fair: sin defecto
    })
    out = walkarounds.submit(run["id"], _results(
        run, tires, lights="defect", lights_note="Left marker light out"))
    assert out["status"] == "submitted"
    assert out["defects_created"] == 3, out["defects_created"]
    assert out["odometer_logged"] is True

    ds = db.list_defects(unit="412")
    details = sorted(d["detail"] for d in ds)
    assert details == sorted([
        "Lights - Lights & reflectors: Left marker light out",
        'Tires - LF: bad, 3/32" (below DOT minimum)',
        'Tires - 2LI: bad, 6/32" — Sidewall bulge, cut',
    ]), details
    assert all(d["unit_kind"] == "truck" for d in ds)
    # Las fotos del paso de llantas siguieron al PRIMER defecto de llanta
    # (orden de recorrido: LF va antes que 2LI).
    lf = next(d for d in ds if d["detail"].startswith("Tires - LF"))
    assert len(evidence.list_photos("defect", lf["id"])) == 2
    assert evidence.list_photos("walkstep", tires_step["id"]) == []

    # El paso resume el mapa y el run devuelve las 10 llantas.
    done = walkarounds.get(run["id"])
    ts = _tires_step(done)
    assert ts["verdict"] == "defect"
    assert ts["note"] == "10 rated · 2 bad · 1 fair", ts["note"]
    assert len(ts["tires"]) == 10
    assert ts["value"] == "tractor_6x4", "submit no pisa el snapshot"

    # Historial por llanta: lo que pinta el diagrama de la unidad.
    latest = walkarounds.latest_tires("412")
    assert latest["LF"]["rating"] == "bad" and latest["LF"]["tread"] == 3
    assert latest["3RO"]["rating"] == "fair"
    assert latest["RF"]["rating"] == "good" and latest["RF"]["tread"] is None

    # Odómetro registrado hoy para la unidad.
    reads = odometer.unit_readings("412")
    assert any(r["miles"] == 481200 for r in reads["readings"])

    # Sellada: un segundo submit no materializa nada y devuelve lo mismo,
    # con el mismo DVIR (fase 2a: idempotente).
    again = walkarounds.submit(run["id"], _results(run, tires))
    assert again["already_submitted"] is True
    assert again["dvir_id"] == out["dvir_id"] is not None
    assert again["defects_created"] == 3
    assert len(db.list_defects(unit="412")) == 3, "nada nuevo"
    rec = walkarounds.recent()
    assert rec[0]["id"] == run["id"] and rec[0]["defects_created"] == 3
    print("OK submit: defectos reales (luces + llantas) + historial + sello")


def test_latest_wins():
    """El diagrama muestra la ÚLTIMA calificación de cada posición."""
    run = _fresh_run()
    evidence.save_photo("walkstep", run["steps"][0]["id"], "p.jpg", JPG)
    evidence.save_photo("walkstep", run["steps"][4]["id"], "s.png", JPG)
    walkarounds.submit(run["id"], _results(run, _all_good(
        run, LF={"rating": "good", "tread": 16})))
    latest = walkarounds.latest_tires("412")
    assert latest["LF"]["rating"] == "good" and latest["LF"]["tread"] == 16
    assert latest["LF"]["walkaround_id"] == run["id"]
    print("OK la última calificación de cada llanta gana")


def test_trailer_layout_snapshot_and_kind():
    run = _fresh_run("R-201", kind="trailer", subtype="reefer")
    assert run["layout"]["id"] == "reefer_tandem"
    assert len(run["layout"]["walk"]) == 8
    # Cambiar el layout de la unidad a mitad de corrida no la mueve.
    unit_settings.set_layout("R-201", "chassis_tandem")
    assert walkarounds.get(run["id"])["layout"]["id"] == "reefer_tandem"
    evidence.save_photo("walkstep", run["steps"][0]["id"], "p.jpg", JPG)
    evidence.save_photo("walkstep", run["steps"][4]["id"], "s.png", JPG)
    walkarounds.submit(run["id"], _results(run, _all_good(
        run, **{"2RO": {"rating": "bad", "tread": 1}})))
    ds = db.list_defects(unit="R-201")
    assert [d["detail"] for d in ds] == [
        'Tires - 2RO: bad, 1/32" (below DOT minimum)']
    assert ds[0]["unit_kind"] == "trailer", "un tráiler ya no nace 'truck'"
    # La corrida siguiente ya usa el layout nuevo de la unidad.
    nxt = _fresh_run("R-201", kind="trailer", subtype="reefer")
    assert nxt["layout"]["id"] == "chassis_tandem"
    unit_settings.set_layout("R-201", "")
    assert unit_layouts.layout_for("R-201", "trailer")["override"] is False
    print("OK tráiler: layout snapshot, defecto de tráiler, override")


if __name__ == "__main__":
    test_start_snapshot()
    test_validation_fail_first()
    test_tires_validation()
    test_submit_materializes()
    test_latest_wins()
    test_trailer_layout_snapshot_and_kind()
    print("\nALL WALKAROUND TESTS PASSED")
