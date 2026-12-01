# -*- coding: utf-8 -*-
"""Tests de planes por organización (v2.20): Basic · Fleet · Premium.

`python backend/tests/test_plans.py`. DB SQLite temporal fresca, sin red: los
proveedores de reefer, mapa y escaneo se reemplazan por stubs. Las pruebas
HTTP pasan por la app real (middleware incluido) con TestClient.

Lo que NO hay que perder:
  - la matriz: Basic no trae cadena de frío, escaneo con IA, mapa en vivo ni
    avisos a choferes; Fleet y Premium sí; Premium escanea sin tope;
  - manda el BACKEND: cada función se corta con 403 en el middleware, GET
    incluido, con un cuerpo que el frontend reconoce (code=plan_required);
  - lo que Basic SÍ trae (órdenes, partes, DVIR, reportes) sigue intacto;
  - el rol se sigue chequeando aparte del plan;
  - el tope mensual de escaneos de Fleet: solo cuenta el escaneo exitoso,
    corta con 429 al llegar y arranca de cero con el mes nuevo;
  - el loop de alertas no abre work orders desde reefers en Basic;
  - las orgs existentes quedan en Fleet (nadie pierde nada al desplegar),
    también en una SQLite de dev vieja y por la migración Alembic.
"""
import asyncio
import json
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
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'plans_test.db').as_posix()}"
# El secreto de firma de los tokens va al temporal, no a backend/.
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")
os.environ.pop("FLEET_AI_SCAN_CAP", None)

from fastapi.testclient import TestClient            # noqa: E402

from app import db                                    # noqa: E402
from app.core import (                                # noqa: E402
    alerts, auth, docscan, plans, reefer, tenant, tracking, workorders,
)
from app.main import app                              # noqa: E402

ORG = db.default_org_id()
client = TestClient(app)        # sin `with`: no arranca el loop de alertas

_users: dict[str, dict] = {}


def _headers(role: str = "admin") -> dict:
    """Bearer de un usuario del rol pedido (token directo: sin pasar por el
    login, que tiene rate limit por IP)."""
    if role not in _users:
        _users[role] = auth.create_user(
            f"Test {role}", f"test-{role}", "test-password-123", role=role)
    return {"Authorization": f"Bearer {auth.issue_token(_users[role]['id'])}"}


def _set(plan: str) -> None:
    plans.set_plan(db.DEFAULT_ORG_SLUG, plan)


def _reset_scan_usage() -> None:
    with db.SessionLocal() as session:
        row = session.get(db.OrgSetting, (ORG, "ai_scan_usage"))
        if row is not None:
            session.delete(row)
            session.commit()


# Stubs sin red: lo que devolverían los proveedores reales.
async def _reefer_live():
    return {"available": True, "demo": False, "units": []}


async def _reefer_history(unit_id, hours):
    return {"points": []}


async def _track_live():
    return {"available": True, "vehicles": [], "summary": {}}


async def _scan_ok(raw, content_type):
    return {"extract": {"complaints": [], "lines": []}, "model": "stub",
            "tokens": {"input": 0, "output": 0}}


async def _scan_fails(raw, content_type):
    raise ValueError("Could not read the document")


reefer.load_live = _reefer_live
reefer.history = _reefer_history
tracking.load_live = _track_live
docscan.scan = _scan_ok

PDF = ("invoice.pdf", b"%PDF-1.4 fake invoice", "application/pdf")


def _scan(headers: dict):
    return client.post("/api/workorders/scan", headers=headers,
                       files={"file": PDF})


# ---------------------------------------------------------------------------

def test_matrix():
    assert plans.PLANS == ("basic", "fleet", "premium")
    assert plans.PLAN_FEATURES["basic"] == frozenset()
    for p in ("fleet", "premium"):
        assert plans.PLAN_FEATURES[p] == frozenset(plans.FEATURES), p
    for f in plans.FEATURES:
        assert plans.required_plan(f) == "fleet", f
    # Escaneo con IA: Basic no lo trae, Premium sin tope, Fleet según el dueño.
    assert plans.ai_scan_cap("basic") == 0
    assert plans.ai_scan_cap("premium") is None
    assert plans.ai_scan_cap("fleet") is None, "sin env var no hay tope"
    os.environ["FLEET_AI_SCAN_CAP"] = "250"
    try:
        assert plans.ai_scan_cap("fleet") == 250
        assert plans.ai_scan_cap("premium") is None, "Premium nunca topea"
        os.environ["FLEET_AI_SCAN_CAP"] = "muchos"
        assert plans.ai_scan_cap("fleet") is None, "valor corrupto: sin tope"
    finally:
        os.environ.pop("FLEET_AI_SCAN_CAP", None)
    # Un plan desconocido (UPDATE a mano con typo) cae al default.
    assert plans.normalize("Gold") == plans.DEFAULT_PLAN
    assert plans.normalize(" BASIC ") == "basic"
    print("OK matriz: Basic sin funciones de plan; Fleet/Premium con todas")


def test_feature_for():
    expect = {
        "/api/reefer": "cold_chain",
        "/api/reefer/history": "cold_chain",
        "/api/reefer/lynx-7/setpoint": "cold_chain",
        "/api/track": "live_map",
        "/api/pois": "live_map",
        "/api/pois/google-search": "live_map",
        "/api/notify/templates": "driver_notices",
        "/api/notify/broadcast": "driver_notices",
        "/api/workorders/scan": "ai_scan",
        # Lo que viene en todos los planes:
        "/api/workorders": None,
        "/api/workorders/12": None,
        "/api/workorders/12/invoice-file": None,
        "/api/parts": None,
        "/api/reports/spend": None,
        "/api/alerts/settings": None,
        "/api/plan": None,
        "/api/auth/status": None,
        # Prefijo + "/": rutas futuras con nombre parecido no quedan atrapadas.
        "/api/trackers": None,
        "/api/notifyx": None,
    }
    for path, feature in expect.items():
        assert plans.feature_for(path) == feature, (path, feature)
    print("OK feature_for: cada ruta con plan mapeada, el resto libre")


def test_default_plan_is_fleet():
    """Una org nueva (y las existentes, ver la migración) arranca en Fleet:
    lo que la app traía hasta hoy."""
    assert plans.DEFAULT_PLAN == "fleet"
    assert plans.plan_for(ORG) == "fleet"
    s = plans.summary(ORG)
    assert s == {"id": "fleet", "label": "Fleet",
                 "features": list(plans.FEATURES)}, s
    assert plans.plan_for(None) == "fleet"
    print("OK la org default arranca en Fleet")


def test_basic_blocks_gated_endpoints():
    _set("basic")
    h = _headers()
    calls = [
        ("GET", "/api/reefer", {}, "cold_chain"),
        ("GET", "/api/reefer/history?id=lynx-7", {}, "cold_chain"),
        ("POST", "/api/reefer/lynx-7/setpoint",
         {"json": {"setpoint_f": 34}}, "cold_chain"),
        ("GET", "/api/track", {}, "live_map"),
        ("GET", "/api/pois", {}, "live_map"),
        ("POST", "/api/pois/google-search",
         {"json": {"query": "tire shop"}}, "live_map"),
        ("GET", "/api/notify/templates", {}, "driver_notices"),
        ("POST", "/api/notify/broadcast",
         {"json": {"drivers": ["Driver One"], "body": "hi"}},
         "driver_notices"),
        ("POST", "/api/workorders/scan", {"files": {"file": PDF}}, "ai_scan"),
    ]
    for method, path, kw, feature in calls:
        r = client.request(method, path, headers=h, **kw)
        assert r.status_code == 403, (path, r.status_code, r.text)
        body = r.json()
        assert body["code"] == "plan_required", body
        assert body["feature"] == feature, body
        assert body["plan"] == "basic" and body["required_plan"] == "fleet"
        assert "Fleet plan" in body["detail"], body["detail"]
    print(f"OK Basic: {len(calls)} llamadas a funciones de plan -> 403")


def test_basic_keeps_the_shop():
    """Lo que el sitio promete para Basic sigue andando igual."""
    _set("basic")
    h = _headers()
    for path in ("/api/workorders", "/api/parts", "/api/dvir/recent",
                 "/api/reports/spend", "/api/alerts/settings"):
        r = client.get(path, headers=h)
        assert r.status_code == 200, (path, r.status_code, r.text)
    r = client.post("/api/workorders", headers=h,
                    json={"unit": "T-100", "title": "Brake check"})
    assert r.status_code == 200, r.text
    st = client.get("/api/plan", headers=h).json()
    assert st["id"] == "basic" and st["features"] == []
    assert st["ai_scan"]["included"] is False and st["ai_scan"]["cap"] == 0
    print("OK Basic conserva el taller (WOs, partes, DVIR, reportes, alertas)")


def test_fleet_allows():
    _set("fleet")
    h = _headers()
    for path in ("/api/reefer", "/api/reefer/history?id=lynx-7",
                 "/api/track", "/api/pois", "/api/notify/templates"):
        r = client.get(path, headers=h)
        assert r.status_code == 200, (path, r.status_code, r.text)
    _reset_scan_usage()
    assert _scan(h).status_code == 200
    print("OK Fleet: cadena de frío, mapa, avisos y escaneo responden")


def test_role_still_applies():
    """El plan no reemplaza al RBAC: un viewer sigue sin poder escribir."""
    _set("fleet")
    r = client.post("/api/reefer/lynx-7/setpoint", headers=_headers("viewer"),
                    json={"setpoint_f": 34})
    assert r.status_code == 403 and "role" in r.json()["detail"], r.text
    # Y en Basic, hasta la lectura del viewer se corta por plan.
    _set("basic")
    r = client.get("/api/reefer", headers=_headers("viewer"))
    assert r.status_code == 403 and r.json()["code"] == "plan_required"
    print("OK el rol se chequea aparte del plan")


def test_auth_status_includes_plan():
    _set("basic")
    st = client.get("/api/auth/status", headers=_headers()).json()
    assert st["plan"] == {"id": "basic", "label": "Basic", "features": []}
    _set("premium")
    st = client.get("/api/auth/status", headers=_headers()).json()
    assert st["plan"]["id"] == "premium"
    assert st["plan"]["features"] == list(plans.FEATURES)
    # Sin sesión: no se filtra el plan.
    anon = client.get("/api/auth/status").json()
    assert anon["authenticated"] is False and anon["plan"] is None
    print("OK /api/auth/status trae el plan (y nada sin sesión)")


def test_fleet_scan_cap():
    _set("fleet")
    _reset_scan_usage()
    h = _headers()
    os.environ["FLEET_AI_SCAN_CAP"] = "2"
    try:
        assert _scan(h).status_code == 200
        # Un escaneo que falla NO gasta cupo.
        docscan.scan = _scan_fails
        try:
            assert _scan(h).status_code == 400
        finally:
            docscan.scan = _scan_ok
        assert plans.ai_scans_used(ORG) == 1
        assert _scan(h).status_code == 200
        r = _scan(h)
        assert r.status_code == 429, (r.status_code, r.text)
        assert "2 AI scans" in r.json()["detail"], r.json()
        assert int(r.headers["Retry-After"]) > 0
        st = client.get("/api/plan", headers=h).json()
        assert st["ai_scan"] == {"included": True, "used": 2, "cap": 2,
                                 "period": plans._period()}, st
    finally:
        os.environ.pop("FLEET_AI_SCAN_CAP", None)
    # Sin tope configurado, Fleet sigue escaneando (y contando).
    assert _scan(h).status_code == 200
    assert plans.ai_scans_used(ORG) == 3
    print("OK Fleet: tope mensual blando, solo cuenta el escaneo exitoso")


def test_premium_no_cap():
    _set("premium")
    _reset_scan_usage()
    h = _headers()
    os.environ["FLEET_AI_SCAN_CAP"] = "1"     # el tope de Fleet no aplica
    try:
        for _ in range(3):
            assert _scan(h).status_code == 200
    finally:
        os.environ.pop("FLEET_AI_SCAN_CAP", None)
    st = client.get("/api/plan", headers=h).json()
    assert st["ai_scan"]["cap"] is None and st["ai_scan"]["used"] == 3
    print("OK Premium: escaneo sin tope (cuenta igual, como dato)")


def test_usage_resets_monthly():
    _reset_scan_usage()
    with db.SessionLocal() as session:
        session.add(db.OrgSetting(
            org_id=ORG, key="ai_scan_usage",
            value_json=json.dumps({"period": "2026-11", "count": 99})))
        session.commit()
    assert plans.ai_scans_used(ORG) == 0, "el mes viejo no cuenta"
    assert plans.record_ai_scan(ORG) == 1
    with db.SessionLocal() as session:
        row = session.get(db.OrgSetting, (ORG, "ai_scan_usage"))
        assert json.loads(row.value_json) == {
            "period": plans._period(), "count": 1}
    assert plans.ai_scans_used(None) == 0 and plans.record_ai_scan(None) == 0
    print("OK el contador arranca de cero con el mes nuevo")


def test_alerts_loop_respects_plan():
    """El puente reefer -> work order (el diferenciador de Fleet) no corre en
    Basic, aunque la regla esté prendida."""
    async def _snapshot():
        return {"available": True, "demo": False, "units": [{
            "id": "lynx-R-701", "unit": "R-701", "source": "lynx",
            "setpoint_f": 34, "return_f": 45, "run_mode": "continuous",
            "alarms": [{"code": "temp_deviation", "severity": 3,
                        "description": "Return air off setpoint"}],
        }]}

    async def _noop():
        return None

    reefer.load_live = _snapshot
    alerts.odometer.maybe_snapshot = _noop
    token = tenant.set_current_org(ORG)
    try:
        cfg = alerts.get_settings()
        cfg["rules"]["reefer_fault_wo"]["enabled"] = True
        alerts.save_settings(cfg)

        _set("basic")
        asyncio.run(alerts.run_cycle())
        assert workorders.list_wos(unit="R-701") == [], "Basic abrió una WO"

        _set("fleet")
        events = asyncio.run(alerts.run_cycle())
        wos = workorders.list_wos(unit="R-701")
        assert len(wos) == 1 and wos[0]["source"] == "reefer", wos
        assert any(e["rule"] == "reefer_fault_wo" for e in events), events
    finally:
        tenant.reset_current_org(token)
        reefer.load_live = _reefer_live
    print("OK loop de alertas: reefer -> WO solo con cadena de frío")


def test_set_plan_validation():
    for slug, plan in (("default", "gold"), ("no-such-org", "basic")):
        try:
            plans.set_plan(slug, plan)
            raise AssertionError(f"set_plan({slug!r}, {plan!r}) debió fallar")
        except ValueError:
            pass
    _set("premium")
    orgs = plans.list_orgs()
    assert [o["plan"] for o in orgs if o["slug"] == "default"] == ["premium"]
    print("OK set_plan valida plan y org; list_orgs muestra el plan")


def _run_py(code: str, db_path: Path) -> str:
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
    env.pop("FLEET_SKIP_DB_INIT", None)
    out = subprocess.run([sys.executable, "-c", code], cwd=_BACKEND, env=env,
                         capture_output=True, text=True, timeout=180)
    assert out.returncode == 0, out.stderr[-2000:]
    return out.stdout.strip()


def test_old_dev_sqlite_gets_the_column():
    """Una SQLite de dev de antes de v2.20 (organization sin `plan`) arranca
    sin romperse y queda en Fleet: ensure_default_org no pide la columna y
    _migrate la agrega con default 'fleet'."""
    path = _TMP / "old_dev.db"
    _run_py("import app.db", path)                      # esquema completo
    con = sqlite3.connect(path)
    con.execute("ALTER TABLE organization DROP COLUMN plan")
    con.commit()
    con.close()
    out = _run_py(
        "from app import db; from app.core import plans; "
        "print(plans.plan_for(db.default_org_id()))", path)
    assert out.splitlines()[-1] == "fleet", out
    con = sqlite3.connect(path)
    cols = {r[1] for r in con.execute("PRAGMA table_info(organization)")}
    con.close()
    assert "plan" in cols
    print("OK SQLite de dev vieja: arranca y queda en Fleet")


def test_alembic_migration():
    """La migración c9d0e1f2a3b4 sube y baja limpia (base fresca: baseline
    -> ... -> plan), y el default rellena las orgs existentes con 'fleet'."""
    path = _TMP / "alembic.db"
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{path.as_posix()}"
    env["FLEET_SKIP_DB_INIT"] = "1"
    ini = str(_BACKEND / "alembic.ini")

    def alembic(*args):
        out = subprocess.run(
            [sys.executable, "-m", "alembic", "-c", ini, *args],
            cwd=_BACKEND, env=env, capture_output=True, text=True,
            timeout=180)
        assert out.returncode == 0, out.stderr[-2000:]

    # Revisiones explícitas, no "head" / "-1": con migraciones posteriores
    # encima, "-1" bajaría la última y no la de planes.
    alembic("upgrade", "b8c9d0e1f2a3")              # la anterior a planes
    con = sqlite3.connect(path)
    con.execute("INSERT INTO organization (slug, name, active, created_at) "
                "VALUES ('acme-test', 'Acme Test', 1, '2026-01-01')")
    con.commit()
    con.close()
    alembic("upgrade", "c9d0e1f2a3b4")
    con = sqlite3.connect(path)
    rows = con.execute("SELECT slug, plan FROM organization").fetchall()
    con.close()
    assert rows == [("acme-test", "fleet")], rows
    alembic("downgrade", "b8c9d0e1f2a3")
    con = sqlite3.connect(path)
    cols = {r[1] for r in con.execute("PRAGMA table_info(organization)")}
    con.close()
    assert "plan" not in cols
    print("OK migración Alembic: sube (orgs existentes en Fleet) y baja")


if __name__ == "__main__":
    test_matrix()
    test_feature_for()
    test_default_plan_is_fleet()
    test_basic_blocks_gated_endpoints()
    test_basic_keeps_the_shop()
    test_fleet_allows()
    test_role_still_applies()
    test_auth_status_includes_plan()
    test_fleet_scan_cap()
    test_premium_no_cap()
    test_usage_resets_monthly()
    test_alerts_loop_respects_plan()
    test_set_plan_validation()
    test_old_dev_sqlite_gets_the_column()
    test_alembic_migration()
    print("\nALL PLAN TESTS PASSED")
