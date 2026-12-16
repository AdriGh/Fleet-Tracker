# -*- coding: utf-8 -*-
"""Lo que ve el chofer en la app móvil (v2.23 — rutas /api/me/*).

Todo queda acotado a dos cosas:
- SUS unidades: el camión y el tráiler del chofer del roster que representa
  (user.driver_key → TmsDriver.truck / .trailer, la misma asignación que usa
  el PM Tracker). Mientras el taller no lo aprueba (camino B) no ve ninguna;
- SUS walkarounds: los que arrancó él (walkaround.user_id), y SUS DVIR:
  los que nacieron de ellos (dvir.driver_user_id, fase 2a).

Con eso el chofer ve el diagrama de su unidad con el estado de cada llanta,
cuándo le toca el PM y la inspección DOT, los problemas ya reportados y las
órdenes abiertas en el taller, e inspecciona su unidad. No ve costos, ni
otras unidades, ni datos de otros choferes.

Las rutas ya garantizan una cuenta de chofer con una membresía activa en
el taller elegido (rol 'driver', header X-Rigsmith-Shop) y el tenant de ese
taller en el contexto (las consultas OrgScoped se acotan solas). Un chofer
con varios talleres ve cada uno por separado: nada se mezcla entre talleres.
Las órdenes del taller se ven y no se editan (decisión del dueño).
"""

from __future__ import annotations

from sqlalchemy import func, select

from ..db import (
    Defect, SessionLocal, TmsDriver, User, Walkaround, WalkaroundStep,
    WorkOrder,
)
from . import (
    app_defects, driver_invites, dvirs, maint, manual_units, samsara,
    unit_layouts, walkarounds,
)
from .driver_invites import InviteError, driver_status, shop_name

# Órdenes que el chofer ve como "en el taller" (sin costos ni notas).
_ACTIVE_WO = ("open", "assigned", "in_progress")


class PortalError(InviteError):
    """Error para el chofer con status HTTP (403/404/409)."""


def _driver(user_id: int) -> User:
    with SessionLocal() as session:
        user = session.get(User, user_id)
        if user is None or not user.active or user.role != "driver":
            raise PortalError("Driver account not found.", 404)
        session.expunge(user)
        return user


def _assignment(user: User) -> tuple[list[dict], str]:
    """([{unit, kind}], empresa) del chofer del roster. Vacío si todavía
    espera aprobación o el taller no le asignó unidad."""
    key = (user.driver_key or "").strip()
    if not key:
        return [], ""
    with SessionLocal() as session:
        row = session.scalar(select(TmsDriver).where(
            TmsDriver.org_id == user.org_id, TmsDriver.name == key))
        if row is None:
            return [], ""
        truck, trailer = (row.truck or "").strip(), (row.trailer or "").strip()
        company = (row.company or "").strip()
    units = []
    if truck:
        units.append({"unit": truck, "kind": "truck"})
    if trailer and trailer != truck:
        units.append({"unit": trailer, "kind": "trailer"})
    return units, company


async def _fleet_info(units: list[str]) -> dict[str, dict]:
    """Datos del fleet de cada unidad (tipo, subtipo, año/marca/modelo)
    para el layout de ejes y el título. Alta manual primero; después el
    fleet del ELD si está disponible (si falla, se sigue sin él)."""
    out: dict[str, dict] = {}
    want = set(units)
    for mu in manual_units.list_units():
        if mu["unit"] in want:
            out[mu["unit"]] = {
                "kind": "trailer" if mu["unit_type"] == "trailer" else "truck",
                "unit_type": mu["unit_type"] or "", "subtype": mu["subtype"] or "",
                "year": mu["year"], "make": mu["make"], "model": mu["model"]}
    if want - set(out) and samsara.is_available():
        try:
            for fu in await samsara.list_fleet():
                u = fu.get("unit")
                if u in want and u not in out:
                    out[u] = {k: fu.get(k) or "" for k in (
                        "kind", "unit_type", "subtype", "year", "make",
                        "model")}
        except Exception:  # noqa: BLE001 — sin ELD el chofer igual entra
            pass
    return out


def _unit_row(assigned: dict, info: dict | None) -> dict:
    info = info or {}
    title = " ".join(str(info.get(k) or "").strip()
                     for k in ("year", "make", "model")).strip()
    return {"unit": assigned["unit"],
            "kind": info.get("kind") or assigned["kind"],
            "unit_type": info.get("unit_type") or "",
            "subtype": info.get("subtype") or "",
            "title": title}


async def _my_units(user: User) -> tuple[list[dict], str]:
    assigned, company = _assignment(user)
    info = await _fleet_info([a["unit"] for a in assigned]) if assigned else {}
    return [_unit_row(a, info.get(a["unit"])) for a in assigned], company


def _require_approved(user: User) -> None:
    if driver_status(user) != "active":
        raise PortalError("Your shop hasn't approved you yet. You'll get a "
                          "text when they do.", 403)


async def _my_unit(user: User, unit: str) -> tuple[dict, str]:
    _require_approved(user)
    units, company = await _my_units(user)
    for row in units:
        if row["unit"] == (unit or "").strip():
            return row, company
    raise PortalError("This unit isn't assigned to you. Ask your shop.", 403)


# ----- Perfil y unidades --------------------------------------------------------

async def profile(account_id: int, member: dict | None) -> dict:
    """GET /api/me: la cuenta, sus talleres y, del taller elegido, si ya lo
    aprobaron y sus unidades (pantalla de inicio de la app). Sin taller
    elegido (varios y ningún header) `shop` es None y la app elige.
    Devuelve además un token renovado (sesión deslizante)."""
    out: dict = {
        "account": driver_invites.account_info(account_id),
        "shops": driver_invites.shops_for(account_id),
        "shop": None,
        "token": driver_invites.refresh_token(account_id),
    }
    if member is None:
        return out
    user = _driver(member["id"])
    status = driver_status(user)
    available = driver_invites.app_included(user.org_id)
    units, company = ((await _my_units(user))
                      if status == "active" and available else ([], ""))
    out["shop"] = {
        "id": user.org_id,
        "name": shop_name(user.org_id),
        "status": status,
        "available": available,
        "roster_name": user.driver_key,
        "company": company,
        "units": units,
    }
    return out


def _board_row(board: dict, unit: str) -> dict | None:
    for row in board.get("units", []):
        if row.get("unit") == unit:
            return {k: row.get(k) for k in (
                "status", "last_date", "last_miles", "current_miles",
                "next_due_miles", "next_due_date", "to_due")}
    return None


async def unit_view(user_id: int, unit: str) -> dict:
    """GET /api/me/units/{unit}: diagrama + llantas, PM y DOT, problemas
    abiertos y órdenes en el taller de UNA unidad del chofer."""
    user = _driver(user_id)
    row, _company = await _my_unit(user, unit)
    unit = row["unit"]
    layout = unit_layouts.layout_for(unit, row["kind"], row["unit_type"],
                                     row["subtype"])
    try:
        pm_board = await maint.board("pm")
        dot_board = await maint.board("dot")
    except Exception:  # noqa: BLE001 — sin tablero se muestra lo demás
        pm_board, dot_board = {}, {}
    with SessionLocal() as session:
        defects = session.scalars(
            select(Defect).where(Defect.unit == unit, Defect.status == "open")
            .order_by(Defect.id.desc()).limit(20)).all()
        n_open = session.scalar(select(func.count()).select_from(Defect)
                                .where(Defect.unit == unit,
                                       Defect.status == "open")) or 0
        wos = session.scalars(
            select(WorkOrder).where(WorkOrder.unit == unit,
                                    WorkOrder.status.in_(_ACTIVE_WO))
            .order_by(WorkOrder.id.desc()).limit(10)).all()
        open_defects = [{"id": d.id, "detail": d.detail,
                         "date": d.block_date.isoformat(),
                         "source": d.source} for d in defects]
        work_orders = [{"id": w.id, "title": w.title, "status": w.status,
                        "is_pm": bool(w.is_pm),
                        "service_date": w.service_date,
                        "waiting_parts": bool(w.waiting_parts)}
                       for w in wos]
    # Fase 1 de la fusión DVIR + walkaround: los mismos problemas, con los
    # re-reportes agrupados como en la web (open_groups / defect_groups).
    # open_defects y defects quedan como estaban para los teléfonos con la
    # versión anterior.
    groups = app_defects.unit_groups(unit)
    return {
        **row,
        "layout": layout,
        "tires": walkarounds.latest_tires(unit),
        "pm": _board_row(pm_board, unit),
        "dot": _board_row(dot_board, unit),
        "pm_interval_miles": pm_board.get("interval_miles"),
        "open_defects": n_open,
        "defects": open_defects,
        "open_groups": len(groups),
        "defect_groups": [{"id": g["id"], "ids": g["ids"],
                           "detail": g["detail"], "reports": g["reports"],
                           "opened_at": g["opened_at"],
                           "date": g["block_date"], "source": g["source"]}
                          for g in groups],
        "work_orders": work_orders,
    }


# ----- Walkarounds del chofer ------------------------------------------------

async def start_walkaround(user_id: int, unit: str) -> dict:
    user = _driver(user_id)
    row, company = await _my_unit(user, unit)
    # El nombre del roster: es el que el taller reconoce en Defects/DVIR.
    return walkarounds.start(
        row["unit"], user.driver_key or user.name, company, row["kind"],
        row["unit_type"], row["subtype"], user_id=user.id)


def _own_run(session, user_id: int, run_id: int) -> Walkaround:
    run = session.get(Walkaround, run_id)
    if run is None or run.user_id != user_id:
        raise PortalError("Inspection not found.", 404)
    return run


def my_walkarounds(user_id: int, limit: int = 10) -> list[dict]:
    _driver(user_id)
    return walkarounds.recent(limit, user_id=user_id)


def get_walkaround(user_id: int, run_id: int) -> dict:
    _driver(user_id)
    with SessionLocal() as session:
        _own_run(session, user_id, run_id)
    run = walkarounds.get(run_id)
    if run is None:
        raise PortalError("Inspection not found.", 404)
    return run


def _portal(exc: walkarounds.RunError) -> PortalError:
    return PortalError(str(exc), exc.status)


def submit_walkaround(user_id: int, run_id: int,
                      results: list[dict]) -> dict:
    """Envía SU corrida. Idempotente (fase 2a): un reenvío devuelve el mismo
    resultado y el mismo dvir_id. 409 si se canceló o se abandonó."""
    _driver(user_id)
    with SessionLocal() as session:
        _own_run(session, user_id, run_id)
    try:
        return walkarounds.submit(run_id, results, actor_id=user_id)
    except walkarounds.RunError as exc:
        raise _portal(exc)


def cancel_walkaround(user_id: int, run_id: int) -> dict:
    """Cancela SU corrida abierta (fase 2b). 409 si ya se envió."""
    _driver(user_id)
    with SessionLocal() as session:
        _own_run(session, user_id, run_id)
    try:
        return walkarounds.cancel(run_id, actor_id=user_id)
    except walkarounds.RunError as exc:
        raise _portal(exc)


def check_step(user_id: int, step_id: int) -> None:
    """Fotos de un paso: solo de una corrida PROPIA y todavía abierta (una
    abierta hace más de 24 h ya se abandonó: 409)."""
    _driver(user_id)
    with SessionLocal() as session:
        step = session.get(WalkaroundStep, step_id)
        if step is None:
            raise PortalError("Inspection step not found.", 404)
        _own_run(session, user_id, step.walkaround_id)
    try:
        walkarounds.check_step(step_id, actor_id=user_id)
    except walkarounds.RunError as exc:
        raise _portal(exc)


# ----- DVIR del chofer (fase 2a) -------------------------------------------

def my_dvirs(user_id: int, days: int = 30, limit: int = 50) -> list[dict]:
    """Los DVIR que firmó el chofer en ESTE taller, de los últimos días."""
    _driver(user_id)
    return dvirs.my_dvirs(user_id, days=days, limit=limit)


def get_dvir(user_id: int, dvir_id: int) -> dict:
    """Uno de SUS DVIR, con pasos, fotos y defectos. 404 si no es suyo."""
    _driver(user_id)
    out = dvirs.get_dvir(dvir_id, driver_user_id=user_id)
    if out is None:
        raise PortalError("DVIR not found.", 404)
    return out
