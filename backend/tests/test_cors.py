# -*- coding: utf-8 -*-
"""Tests de CORS (v2.22): la app móvil en web (desarrollo) llama a la API
desde otro origen.

`python backend/tests/test_cors.py`. DB SQLite temporal fresca.

Lo que NO hay que perder:
  - el preflight OPTIONS de un origen de desarrollo se contesta sin pasar
    por la auth (antes chocaba con el 401 del middleware);
  - los 401 también llevan la cabecera CORS (si no, el navegador los oculta
    como "no se puede conectar");
  - la auth NO se relaja: la request real sin token sigue siendo 401;
  - un origen que no está en DEV_ORIGINS no recibe permiso.
"""
import os
import sys
import tempfile
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

_TMP = Path(tempfile.mkdtemp())
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'cors.db').as_posix()}"
os.environ["FLEET_SECRETS_DIR"] = str(_TMP / "secrets")

from fastapi.testclient import TestClient            # noqa: E402

from app.main import app                              # noqa: E402

client = TestClient(app)
DEV = "http://localhost:8081"


def test_preflight_from_dev_origin():
    r = client.options("/api/fleet", headers={
        "Origin": DEV, "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization"})
    assert r.status_code == 200, (r.status_code, r.text)
    assert r.headers.get("access-control-allow-origin") == DEV
    print("OK preflight de un origen de desarrollo sin pasar por la auth")


def test_401_carries_cors_and_auth_still_applies():
    r = client.get("/api/fleet", headers={"Origin": DEV})
    assert r.status_code == 401, "la auth no se relaja"
    assert r.headers.get("access-control-allow-origin") == DEV
    print("OK el 401 lleva CORS (y sigue siendo 401)")


def test_unknown_origin_not_allowed():
    r = client.options("/api/fleet", headers={
        "Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert r.headers.get("access-control-allow-origin") is None
    print("OK un origen ajeno no recibe permiso")


if __name__ == "__main__":
    test_preflight_from_dev_origin()
    test_401_carries_cors_and_auth_still_applies()
    test_unknown_origin_not_allowed()
    print("\nALL CORS TESTS PASSED")
