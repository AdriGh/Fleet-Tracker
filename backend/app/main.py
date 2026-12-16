"""Aplicacion FastAPI: API + frontend estatico."""

import asyncio
import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__, config
from .api.routes import router
from .core import (
    alerts, auth, driver_invites, odometer, permissions, plans, tenant, tms,
)
from .db import default_org_id


@asynccontextmanager
async def _lifespan(app: FastAPI):
    # Backfill del odómetro (v2.8, habilitador del CPM): siembra
    # `odometer_reading` desde los mileage ya cargados en WOs/PM para que el
    # cost-per-mile tenga datos desde el arranque. Idempotente y barato; nunca
    # tumba el server. Single-tenant -> org 'default' (como el loop de alertas).
    try:
        org_token = tenant.set_current_org(default_org_id())
        try:
            odometer.backfill_from_history()
            # En modo demo, ademas se siembra historial pasado del simulador
            # para que el cost-per-mile arranque con curva (no-op con un ELD
            # real: de ahi no se puede backfillear).
            odometer.seed_demo_history()
            # Y perfiles de conductor demo (compliance + camión asignado), para
            # que el reporte de compliance y el board de PM tengan con qué.
            tms.seed_demo_profiles()
        finally:
            tenant.reset_current_org(org_token)
    except Exception:
        pass
    # Motor de alertas (G3): corre cada 60 s; no hace nada si no hay
    # reglas habilitadas. Se cancela limpio al apagar el server.
    task = asyncio.create_task(alerts.run_loop())
    # v2.23: invitaciones de choferes cerradas hace más de N días (decisión
    # del dueño) y códigos SMS vencidos. Cada 6 horas; nunca tumba el server.
    purge_task = asyncio.create_task(driver_invites.purge_loop())
    try:
        yield
    finally:
        task.cancel()
        purge_task.cancel()


app = FastAPI(title="DVIR Report Generator", version=__version__,
              lifespan=_lifespan)

# CORS se registra AL FINAL del archivo (después de los @app.middleware), para
# quedar como la capa más EXTERNA: ver el bloque "CORS" más abajo.

# ----- Enforcement de autenticación (fase G7) ----------------------------
# Toda la API exige token salvo la allowlist (salud, login/setup/estado y
# el branding que necesita la pantalla de login). El frontend manda
# `Authorization: Bearer <token>` desde el wrapper de api.ts.
_AUTH_ALLOWLIST = {
    "/api/health",
    "/api/auth/status",
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/setup",
    "/api/org/branding",
    # v2.23 — app de choferes: entrar con un código del taller o con el
    # número (el chofer todavía no tiene sesión). Con límite por IP y por
    # teléfono en la ruta.
    "/api/driver/config",
    "/api/driver/join",
    "/api/driver/login",
    "/api/driver/verify",
}
# v2.23: lo ÚNICO que puede usar una cuenta de chofer.
_DRIVER_PREFIX = "/api/me"
# Rutas de la CUENTA (perfil, sumar o dejar talleres): no necesitan un
# taller elegido. Todo lo demás de /api/me es de un taller (header
# X-Rigsmith-Shop) y exige que ese taller tenga la app en su plan.
_DRIVER_ACCOUNT_PATHS = ("/api/me", "/api/me/shops")


def _is_driver_path(path: str) -> bool:
    return path == _DRIVER_PREFIX or path.startswith(_DRIVER_PREFIX + "/")


def _driver_shop_path(path: str) -> bool:
    return not (path in _DRIVER_ACCOUNT_PATHS
                or path.startswith("/api/me/shops/"))


async def _driver_request(request: Request, call_next, path: str,
                          account: dict):
    """v2.23: request de la app de choferes (token de DriverAccount). Solo
    /api/me/*: el resto de la API le da 403, lectura incluida (ver la flota,
    los costos o el roster no es suyo). El taller sale del header
    X-Rigsmith-Shop; con un solo taller, ese. request.state.user queda con
    la MEMBRESÍA (rol 'driver', org del taller) y el tenant es ese taller."""
    if not _is_driver_path(path):
        return JSONResponse(
            {"detail": "Driver accounts can only use the Rigsmith driver "
                       "app.", "code": "driver_only"}, status_code=403)
    shop = (request.headers.get("x-rigsmith-shop") or "").strip()
    member = driver_invites.member_for(account["id"], shop)
    request.state.driver_account = account
    request.state.user = member
    request.state.org_id = member["org_id"] if member else None
    if _driver_shop_path(path):
        if member is None:
            if shop:
                return JSONResponse(
                    {"detail": "You're not connected to this shop anymore.",
                     "code": "not_member"}, status_code=403)
            return JSONResponse(
                {"detail": "Pick one of your shops first.",
                 "code": "shop_required"}, status_code=400)
        denied = plans.denial_for(member["org_id"], driver_invites.FEATURE)
        if denied:
            return JSONResponse(
                {**denied, "detail": "This shop's plan doesn't include the "
                                     "Rigsmith driver app."},
                status_code=403)
    return await call_next(request)
# SEC-1: escrituras (no-GET) que cualquier AUTENTICADO puede hacer (generar
# reportes DVIR). Se listan EXPLICITAMENTE para que el fallthrough de
# _scope_for sea fail-closed (admin-only) en vez de default-allow.
_AUTHONLY_WRITE = {
    "/api/batch/analyze",
    "/api/batch/generate",
}
def _scope_for(method: str, path: str) -> str | None:
    """Scope requerido para (method, path), o None si basta estar autenticado.
    La LECTURA (GET) nunca exige scope. Centraliza el RBAC fino (H4).

    El PATCH de una WO que pasa a 'invoiced' exige `wo.invoice` además del
    `maint.edit` de acá; ese refinamiento (depende del body) vive en la ruta
    `wo_patch`."""
    if method == "GET":
        return None
    # Administración (Company/org, usuarios, integraciones, terminales, equipos).
    # SEC-1: ampliado a /api/companies, /api/teams y a TODO /api/integrations
    # (antes solo /integrations/config, dejando /integrations/test y
    # /integrations/eld/active SIN scope -> los ejecutaba un viewer).
    if path.startswith(("/api/auth/users", "/api/org", "/api/terminals",
                        "/api/companies", "/api/teams", "/api/integrations")):
        return "settings.manage"
    # Work orders (POST/PATCH/DELETE). /send => facturar.
    if path.startswith("/api/workorders"):
        return "wo.invoice" if path.endswith("/send") else "maint.edit"
    # Avisos: envío real por email/SMS.
    if path.startswith("/api/notify/"):
        return "notices.send"
    # Mantenimiento: PM/DOT, parts, vendors, órdenes de compra (QuickBuy),
    # campañas/docs de unidad.
    if path.startswith(("/api/parts", "/api/vendors", "/api/purchase-orders",
                        "/api/cores", "/api/warranty", "/api/maint/",
                        "/api/pm/", "/api/reports")):
        # /api/reports: los GET son abiertos (arriba); el único write es
        # /reports/cpm/refresh (materializa odómetro) => maint.edit.
        return "maint.edit"
    if path.startswith("/api/units/"):
        # /units/settings = device settings (flota); el resto (campaigns,
        # docs) es mantenimiento de la unidad.
        return ("fleet.edit" if path.startswith("/api/units/settings")
                else "maint.edit")
    # Dispatch / TMS.
    if path.startswith("/api/tms/"):
        return "tms.edit"
    # App de choferes (v2.23): invitar desde el roster, aprobar pedidos,
    # desconectar choferes y el código del taller = gestión del roster.
    if path.startswith("/api/driver-app"):
        return "tms.edit"
    # Rutas del chofer: la propia ruta exige la cuenta de chofer (un usuario
    # del taller recibe 403 ahí); el middleware ya cortó al chofer fuera.
    if _is_driver_path(path):
        return None
    # Flota: archivar, app settings.
    if path.startswith(("/api/fleet", "/api/settings")):
        return "fleet.edit"
    # Alertas de flota.
    if path.startswith("/api/alerts"):
        return "alerts.manage"
    # PII de conductores (editar email, sync de contactos).
    if path.startswith("/api/drivers"):
        return "pii.view"
    # Control remoto de reefers (setpoint/modo OEM vía Lynx): acción de flota.
    if path.startswith("/api/reefer/"):
        return "fleet.edit"
    # Registro DVIR (fase 2a de la fusión DVIR + walkaround): /api/dvirs es
    # de lectura. Declarado aparte para no caer por coincidencia de texto en
    # el prefijo /api/dvir de abajo: una escritura futura (unmerge, E2) se
    # declara explícita; hasta entonces, solo admin.
    if path == "/api/dvirs" or path.startswith("/api/dvirs/"):
        return "settings.manage"
    # SEC-1: mapa (POIs + búsqueda Google que factura), import de reporting ELD
    # y borrado de bloques DVIR -> acción de flota (no para 'viewer').
    if path.startswith(("/api/pois", "/api/reporting", "/api/dvir")):
        return "fleet.edit"
    # "Redact" de una foto (fase 2b): solo admin. ANTES de la regla general
    # de /api/evidence, que da maint.edit.
    if path.startswith("/api/evidence/") and path.endswith("/redact"):
        return "settings.manage"
    # Evidencia fotográfica (v2.14, elemento 01): subir/borrar fotos de
    # defectos y WOs es trabajo de mantenimiento. /evidence/counts viaja por
    # POST solo para mandar la lista de ids en el body: es una LECTURA bulk,
    # así que (como todo GET) basta estar autenticado.
    if path == "/api/evidence/counts":
        return None
    # Cerrar y reabrir defectos de la app (fase 1 de la fusión DVIR +
    # walkaround). Declarado aparte aunque el prefijo de abajo ya lo cubra:
    # que no dependa de una coincidencia de texto.
    if path in ("/api/defects/close", "/api/defects/reopen"):
        return "maint.edit"
    if path.startswith(("/api/defects", "/api/evidence")):
        return "maint.edit"
    # Walkaround = hacer un DVIR desde la web o un teléfono del taller (D8 B
    # de la fusión DVIR + walkaround): arrancar, subir fotos de un paso,
    # enviar y cancelar exigen dvir.inspect (admin, dispatcher, safety y
    # mechanic; el viewer no). Antes bastaba estar autenticado. El chofer de
    # la app usa /api/me/*, que sigue igual (arriba).
    if path.startswith(("/api/walkarounds", "/api/walksteps")):
        return "dvir.inspect"
    # Escrituras abiertas a cualquier autenticado (generar reportes DVIR).
    if path in _AUTHONLY_WRITE:
        return None
    # SEC-1 — FAIL-CLOSED: cualquier otra escritura no contemplada queda
    # admin-only. Antes caía en `return None` (default-allow) y un 'viewer'
    # ejecutaba mutaciones no enumeradas. 'settings.manage' solo lo tiene admin,
    # así que es un default seguro que NO rompe al admin si quedó alguna ruta
    # sin mapear. Toda ruta de escritura nueva debe declararse arriba.
    return "settings.manage"


@app.middleware("http")
async def _require_auth(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and path not in _AUTH_ALLOWLIST:
        user = auth.user_from_request(request)
        if user is None:
            # v2.23: la app de choferes entra con la cuenta del chofer.
            account = auth.driver_from_request(request)
            if account is not None:
                return await _driver_request(request, call_next, path,
                                             account)
        # H6 fase 3: el tenant del request viaja en request.state; la
        # dependencia tenant.bind_tenant lo lleva al ContextVar dentro del
        # endpoint. Se setea aca (mismo scope) para que llegue al endpoint.
        request.state.user = user
        request.state.org_id = user["org_id"] if user else None
        if user is None:
            # SEC-2: sin sesión válida -> 401 SIEMPRE. Antes, si la tabla de
            # usuarios estaba vacía (primer arranque), la API quedaba ABIERTA
            # y la instancia era secuestrable. Ahora solo el allowlist
            # (auth/status, auth/setup, login, health, branding) responde sin
            # token, así que el wizard de onboarding sigue funcionando.
            return JSONResponse(
                {"detail": "Not authenticated"}, status_code=401)
        if user["role"] == auth.DRIVER_ROLE:
            # Defensa: una membresía de chofer no es una sesión
            # (auth.verify_token ya la rechaza).
            return JSONResponse(
                {"detail": "Driver accounts can only use the Rigsmith "
                           "driver app.", "code": "driver_only"},
                status_code=403)
        scope = _scope_for(request.method, path)
        if scope and not permissions.has_scope(
                user.get("org_id"), user["role"], scope):
            return JSONResponse(
                {"detail": f"Your role ({user['role']}) can't do this"},
                status_code=403)
        # Planes (v2.20): una función que el plan de la org no trae (cadena
        # de frío, escaneo con IA, mapa en vivo, avisos) se corta acá con 403,
        # LECTURA incluida: a diferencia del RBAC, ver los reefers o el mapa
        # ya ES la función. Solo los paths con función pagan la lectura del
        # plan; el resto de la API no cambia.
        denied = plans.denial_for(user.get("org_id"), plans.feature_for(path))
        if denied:
            return JSONResponse(denied, status_code=403)
    return await call_next(request)


# ----- SEC-5: cabeceras de seguridad + CSP -------------------------------
# CSP calibrada al frontend REAL (build inspeccionado: NO hay <script> inline,
# fuentes self-hosted). Externos reales: images.unsplash.com (fondo del login) y
# tiles.openfreemap.org (mapa). maplibre crea su worker desde un blob: ->
# worker-src blob:. Los estilos inline de React/maplibre/sonner exigen
# style-src 'unsafe-inline' (bajo riesgo); script-src queda SIN 'unsafe-inline'
# — eso es lo que corta un XSS: un <script> inyectado NO ejecuta.
_CSP = (
    "default-src 'self'; "
    "base-uri 'self'; "
    "object-src 'none'; "
    "frame-ancestors 'none'; "
    "form-action 'self'; "
    "img-src 'self' data: blob: "
    "https://images.unsplash.com https://tiles.openfreemap.org; "
    "style-src 'self' 'unsafe-inline'; "
    "script-src 'self'; "
    "font-src 'self' data:; "
    "connect-src 'self' https://tiles.openfreemap.org; "
    "worker-src 'self' blob:; "
    "child-src 'self' blob:; "
    "manifest-src 'self'"
)
# Modo CSP por env, por si algo se coló en el piloto (rollback sin tocar código):
#   SEC5_CSP = on (default, enforce) | report (Report-Only, NO bloquea) | off
_CSP_MODE = os.environ.get("SEC5_CSP", "on").strip().lower()
_PERMISSIONS_POLICY = (
    "geolocation=(), camera=(), microphone=(), payment=(), usb=(), "
    "magnetometer=(), gyroscope=(), accelerometer=()"
)


@app.middleware("http")
async def _security_headers(request: Request, call_next):
    """SEC-5: cabeceras de seguridad en TODA respuesta (incl. 401/403 y los
    assets del SPA). Se registra DESPUÉS de _require_auth → queda como capa
    EXTERNA y cubre también las respuestas de error del auth."""
    response = await call_next(request)
    h = response.headers
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    h.setdefault("Permissions-Policy", _PERMISSIONS_POLICY)
    # HSTS solo si el cliente llegó por HTTPS (Traefik lo marca en
    # X-Forwarded-Proto). Sobre HTTP el navegador lo ignora; no lo mandamos
    # para no afirmarlo antes de confirmar el candado.
    if request.headers.get("x-forwarded-proto",
                           request.url.scheme) == "https":
        h.setdefault("Strict-Transport-Security",
                     "max-age=31536000; includeSubDomains")
    if _CSP_MODE == "on":
        h.setdefault("Content-Security-Policy", _CSP)
    elif _CSP_MODE == "report":
        h.setdefault("Content-Security-Policy-Report-Only", _CSP)
    return response


# ----- CORS (capa más externa) ---------------------------------------------
# Starlette ejecuta primero el ÚLTIMO middleware registrado. Antes CORS se
# registraba primero y quedaba ADENTRO del de auth: el preflight OPTIONS de un
# origen de desarrollo (la app móvil en web, :8081) chocaba con el 401 del
# auth y ninguna respuesta de error llevaba las cabeceras CORS. Con el proxy
# de Vite (mismo origen) nunca se notó. Afuera de todo, CORS contesta el
# preflight sin tocar la auth (que sigue exigiendo token en la request real)
# y etiqueta también los 401/403. Solo afecta a los orígenes de DEV_ORIGINS;
# la app nativa no pasa por CORS.
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.DEV_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

# bind_tenant corre para toda ruta de la API: fija el ContextVar de tenant
# (H6 fase 3) en el contexto del endpoint, donde corren las queries.
app.include_router(router, dependencies=[Depends(tenant.bind_tenant)])


# Frontend compilado (frontend/dist). En desarrollo puede no existir; en
# ese caso se usa el servidor de Vite por separado.
_NO_CACHE = {"Cache-Control": "no-cache, no-store, must-revalidate"}


def _index_response():
    # index.html nunca se cachea: referencia a los assets con hash, que
    # se actualizan solos al recompilar.
    return FileResponse(config.FRONTEND_DIST / "index.html",
                        headers=_NO_CACHE)


if config.FRONTEND_DIST.exists():
    app.mount(
        "/assets",
        StaticFiles(directory=config.FRONTEND_DIST / "assets"),
        name="assets",
    )

    @app.get("/")
    def index():
        return _index_response()

    @app.get("/{path:path}")
    def spa_fallback(path: str):
        target = config.FRONTEND_DIST / path
        if target.is_file():
            return FileResponse(target)
        return _index_response()
else:
    @app.get("/")
    def index_dev():
        return {
            "message": "Frontend not built. Run 'npm run dev' in "
                       "frontend/ or 'npm run build' for the final version.",
            "api": "/api/health",
        }
