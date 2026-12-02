# -*- coding: utf-8 -*-
"""Planes por organización (v2.20): Basic · Fleet · Premium.

El sitio de marketing vende tres planes (decisión del dueño, 2026-12-01) y su
"regla de verdad" exige que la app respete lo que trae cada uno. Este módulo
es la ÚNICA fuente de qué función incluye cada plan. El enforcement vive en:

  - el middleware de `main.py`: `denial_for(org_id, feature_for(path))` corta
    con 403 cualquier request (GET incluido) a una función que el plan de la
    org no trae. Manda el backend; el frontend solo oculta o avisa;
  - la ruta `/api/workorders/scan`, que además aplica el tope mensual de
    escaneos con IA (el "uso razonable" de Fleet) y cuenta cada escaneo;
  - el loop de `alerts.py`, que no evalúa las reglas de cadena de frío
    (`reefer_temp`, `reefer_fault_wo` → work order) si la org no tiene
    `cold_chain`.

Matriz (fuente: `website/src/pricing/Plans.tsx`):
  basic   : el taller (WO, partes y compras, PM/DOT, DVIR, perfiles de unidad,
            sync con el ELD, reportes, usuarios ilimitados). SIN cadena de
            frío, escaneo con IA, mapa en vivo ni avisos a choferes.
  fleet   : todo Basic + cold_chain + ai_scan (uso razonable) + live_map +
            driver_notices + driver_app (la app móvil de choferes, v2.23:
            decisión del dueño, 2026-12-01).
  premium : todo Fleet + escaneo con IA sin tope. El resto de Premium
            (migración asistida, onboarding, soporte prioritario, llaves de IA
            propias) son servicios, no funciones que limitar.

Sin pagos ni facturación: el plan lo fija el operador con
`scripts/set_plan.py`; el admin del cliente solo lo ve (Settings → Plan).
"""

from __future__ import annotations

import json
import os
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

PLANS: tuple[str, ...] = ("basic", "fleet", "premium")

# PENDIENTE (dueño): plan de las organizaciones existentes y de las nuevas.
# 'fleet' = nadie pierde nada de lo que hoy tiene (la app venía con todo).
# La migración c9d0e1f2a3b4 rellena las orgs existentes con este mismo valor.
DEFAULT_PLAN = "fleet"

PLAN_LABELS: dict[str, str] = {
    "basic": "Basic",
    "fleet": "Fleet",
    "premium": "Premium",
}

# Funciones que dependen del plan. Todo lo que no está acá viene en todos.
FEATURES: tuple[str, ...] = (
    "cold_chain",       # Cold Chain + reefer -> WO (y su tarjeta en perfil/dashboard)
    "ai_scan",          # escaneo de invoices/estimates con IA (docscan)
    "live_map",         # Live Map: posiciones en vivo + POIs del mapa
    "driver_notices",   # avisos a choferes (email/SMS, /api/notify/*)
    "driver_app",       # app móvil de choferes (/api/driver-app*, /api/me*)
)

# Nombres para la UI y los mensajes de error (se muestran tal cual: copy).
FEATURE_LABELS: dict[str, str] = {
    "cold_chain": "Cold chain",
    "ai_scan": "AI invoice scanning",
    "live_map": "Live Map",
    "driver_notices": "Driver notices",
    "driver_app": "Driver app",
}

PLAN_FEATURES: dict[str, frozenset[str]] = {
    "basic": frozenset(),
    "fleet": frozenset(FEATURES),
    "premium": frozenset(FEATURES),
}

# Prefijos de la API -> función. Se matchea el path exacto o el prefijo + "/"
# (así /api/track no atrapa una ruta futura tipo /api/tracking). Toda ruta
# nueva de una función con plan debe declararse acá.
_FEATURE_PATHS: tuple[tuple[str, str], ...] = (
    ("/api/reefer", "cold_chain"),
    ("/api/track", "live_map"),
    ("/api/pois", "live_map"),
    ("/api/notify", "driver_notices"),
    ("/api/workorders/scan", "ai_scan"),
    # El taller gestiona choferes acá. Las rutas del chofer (/api/me*) y las
    # públicas para entrar (/api/driver/*) chequean el plan del TALLER del
    # chofer en main.py y en core/driver_invites.py.
    ("/api/driver-app", "driver_app"),
)

# Contador de escaneos con IA del mes, por org (fila de org_setting).
_USAGE_KEY = "ai_scan_usage"


class PlanLimitError(Exception):
    """La org llegó al tope mensual de escaneos con IA de su plan. El mensaje
    (inglés) se muestra tal cual en la UI."""

    def __init__(self, message: str, retry_after_s: int):
        super().__init__(message)
        self.retry_after_s = retry_after_s


# ----- Plan de una org ----------------------------------------------------

def normalize(plan: str | None) -> str:
    """Plan válido; un valor desconocido (p.ej. un UPDATE a mano con typo) cae
    al DEFAULT_PLAN, igual que una org sin fila."""
    p = (plan or "").strip().lower()
    return p if p in PLANS else DEFAULT_PLAN


def plan_for(org_id: int | None) -> str:
    """Plan de la organización. Sin org (no debería pasar con un usuario
    autenticado) o sin fila -> DEFAULT_PLAN."""
    if org_id is None:
        return DEFAULT_PLAN
    from ..db import Organization, SessionLocal  # import diferido (orden de carga)
    with SessionLocal() as session:
        plan = session.scalar(
            select(Organization.plan).where(Organization.id == org_id))
    return normalize(plan)


def plan_has(plan: str, feature: str) -> bool:
    return feature in PLAN_FEATURES.get(normalize(plan), frozenset())


def has_feature(org_id: int | None, feature: str) -> bool:
    return plan_has(plan_for(org_id), feature)


def required_plan(feature: str) -> str:
    """El plan más barato que incluye la función (hoy, Fleet para todas)."""
    for p in PLANS:
        if feature in PLAN_FEATURES[p]:
            return p
    return PLANS[-1]


def feature_for(path: str) -> str | None:
    """Función con plan que necesita `path`, o None si viene en todos."""
    for prefix, feature in _FEATURE_PATHS:
        if path == prefix or path.startswith(prefix + "/"):
            return feature
    return None


def denial_for(org_id: int | None, feature: str | None) -> dict | None:
    """Cuerpo del 403 si el plan de la org NO incluye `feature`; None si la
    incluye (o si no hay función que chequear). Una sola lectura del plan.
    `code` y `feature` permiten al frontend reconocer el caso; `detail` es el
    texto que se muestra."""
    if feature is None:
        return None
    plan = plan_for(org_id)
    if plan_has(plan, feature):
        return None
    need = required_plan(feature)
    # "Label: available on…" y no "Label is available…": sirve igual para
    # nombres en singular y en plural ("Driver notices").
    return {
        "detail": (f"{FEATURE_LABELS.get(feature, feature)}: available on "
                   f"the {PLAN_LABELS[need]} plan. Your organization is on "
                   f"{PLAN_LABELS[plan]}."),
        "code": "plan_required",
        "feature": feature,
        "plan": plan,
        "required_plan": need,
    }


# ----- Escaneo con IA: tope mensual ---------------------------------------

def _env_cap(name: str) -> int | None:
    """Entero > 0 de la env var, o None (sin tope). Defensivo: un valor
    corrupto NO inventa un tope, cae a "sin tope"."""
    raw = os.environ.get(name, "").strip()
    try:
        val = int(raw)
    except ValueError:
        return None
    return val if val > 0 else None


def ai_scan_cap(plan: str) -> int | None:
    """Escaneos con IA por mes que trae el plan: None = sin tope, 0 = no lo
    incluye.

    Fleet = "uso razonable": el NÚMERO lo decide el dueño (pendiente en el
    PR). Se configura con la env var FLEET_AI_SCAN_CAP; sin ella no hay tope
    (como hasta hoy) pero el contador corre igual, así el número se elige con
    el uso real a la vista (Settings → Plan). Se lee en cada llamada, no al
    importar: cambiarla en Dokploy no exige tocar código."""
    plan = normalize(plan)
    if not plan_has(plan, "ai_scan"):
        return 0
    if plan == "fleet":
        return _env_cap("FLEET_AI_SCAN_CAP")
    return None     # premium: sin tope


def _period(now: datetime | None = None) -> str:
    """Mes calendario del contador ('2026-12'), en la hora del server."""
    return (now or datetime.now()).strftime("%Y-%m")


def _seconds_to_next_period(now: datetime | None = None) -> int:
    now = now or datetime.now()
    nxt = (datetime(now.year + 1, 1, 1) if now.month == 12
           else datetime(now.year, now.month + 1, 1))
    return max(1, int((nxt - now).total_seconds()))


def _count_in(value_json: str | None, period: str) -> int:
    try:
        data = json.loads(value_json) if value_json else {}
    except ValueError:
        data = {}
    if not isinstance(data, dict) or data.get("period") != period:
        return 0        # mes nuevo (o fila corrupta): arranca de cero
    try:
        return max(0, int(data.get("count") or 0))
    except (TypeError, ValueError):
        return 0


def ai_scans_used(org_id: int | None) -> int:
    """Escaneos con IA de la org en el mes en curso."""
    if org_id is None:
        return 0
    from ..db import OrgSetting, SessionLocal  # import diferido (orden de carga)
    with SessionLocal() as session:
        row = session.get(OrgSetting, (org_id, _USAGE_KEY))
        return _count_in(row.value_json if row else None, _period())


def check_ai_scan(org_id: int | None) -> None:
    """Lanza PlanLimitError si la org ya usó el tope mensual de su plan.

    Tope BLANDO, a propósito: se chequea antes de escanear y se cuenta solo el
    escaneo exitoso (un escaneo que falla no gasta cupo), así que dos
    escaneos simultáneos justo en el borde pueden pasarse por uno. Para "uso
    razonable" alcanza; un tope contable exacto pediría reservar el cupo."""
    plan = plan_for(org_id)
    cap = ai_scan_cap(plan)
    if cap is None:
        return
    if cap == 0:
        # El middleware ya corta esto con 403; defensa por si la ruta se llama
        # por otro camino.
        raise PlanLimitError(
            f"AI invoice scanning is available on the "
            f"{PLAN_LABELS[required_plan('ai_scan')]} plan.",
            _seconds_to_next_period())
    if ai_scans_used(org_id) >= cap:
        raise PlanLimitError(
            f"Your organization used this month's {cap} AI scans included "
            f"in the {PLAN_LABELS[plan]} plan. The count resets on the 1st.",
            _seconds_to_next_period())


def record_ai_scan(org_id: int | None) -> int:
    """Suma un escaneo al contador del mes y devuelve el total. Atómico en
    Postgres (SELECT ... FOR UPDATE sobre la fila, como bump_invoice_number);
    si dos requests crean la fila del mes a la vez, el perdedor reintenta."""
    if org_id is None:
        return 0
    from ..db import OrgSetting, SessionLocal  # import diferido (orden de carga)
    period = _period()
    for attempt in (1, 2):
        try:
            with SessionLocal() as session:
                row = session.get(OrgSetting, (org_id, _USAGE_KEY),
                                  with_for_update=True)
                count = _count_in(row.value_json if row else None, period) + 1
                blob = json.dumps({"period": period, "count": count})
                if row is None:
                    session.add(OrgSetting(org_id=org_id, key=_USAGE_KEY,
                                           value_json=blob))
                else:
                    row.value_json = blob
                session.commit()
                return count
        except IntegrityError:
            if attempt == 2:
                raise
    return 0


# ----- Resumen para el frontend y administración --------------------------

def summary(org_id: int | None, usage: bool = False) -> dict:
    """Plan de la org para el frontend: id, nombre y funciones incluidas
    (/api/auth/status). Con `usage`, además el uso de escaneos con IA del mes
    (/api/plan, tarjeta de Settings)."""
    plan = plan_for(org_id)
    out: dict = {
        "id": plan,
        "label": PLAN_LABELS[plan],
        "features": [f for f in FEATURES if plan_has(plan, f)],
    }
    if usage:
        out["ai_scan"] = {
            "included": plan_has(plan, "ai_scan"),
            "used": ai_scans_used(org_id),
            "cap": ai_scan_cap(plan),
            "period": _period(),
        }
    return out


def list_orgs() -> list[dict]:
    """Organizaciones con su plan (para scripts/set_plan.py)."""
    from ..db import Organization, SessionLocal  # import diferido (orden de carga)
    with SessionLocal() as session:
        rows = session.scalars(
            select(Organization).order_by(Organization.id)).all()
        return [{"id": o.id, "slug": o.slug, "name": o.name,
                 "plan": normalize(o.plan)} for o in rows]


def set_plan(slug: str, plan: str) -> dict:
    """Cambia el plan de la org `slug`. Solo lo usa el operador (script); no
    hay ruta de API a propósito: un admin del cliente no puede subirse de
    plan solo."""
    plan = (plan or "").strip().lower()
    if plan not in PLANS:
        raise ValueError(f"unknown plan '{plan}' (use: {', '.join(PLANS)})")
    from ..db import Organization, SessionLocal  # import diferido (orden de carga)
    with SessionLocal() as session:
        org = session.scalar(
            select(Organization).where(Organization.slug == slug.strip()))
        if org is None:
            raise ValueError(f"organization '{slug}' not found")
        org.plan = plan
        session.commit()
        return {"id": org.id, "slug": org.slug, "plan": plan}
