# -*- coding: utf-8 -*-
"""El registro DVIR (fase 2a de la fusión DVIR + walkaround).

Cada walkaround enviado deja una fila en `dvir`: quién, qué unidad, cuándo
(en UTC y el día de la flota), si firmó, qué resultó y en qué estado está.
El cómo (pasos, fotos y llantas) sigue en la corrida, y los defectos apuntan
a su DVIR (`defect.dvir_id`).

Acá vive lo que comparten el submit, el cierre de defectos y las rutas:
- quién firmó: un chofer de la app firma lo suyo (`driver_user_id`); el
  personal del taller carga uno por un chofer del roster y queda como
  "Entered by" (`entered_by_user_id`, D8);
- el estado: al cerrar el último defecto abierto, 'resolved'; al reabrir
  uno, otra vez 'unsafe' (en la transacción del cierre);
- la lista y el detalle de /api/dvirs y de /api/me/dvirs (el chofer ve los
  que firmó él).
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import case, func, select

from ..db import (
    Defect, Dvir, SessionLocal, TmsDriver, User, Walkaround, WalkaroundStep,
    WalkaroundTire, default_org_id, utc_iso,
)
from . import companies, evidence, fleet_time, org_config, tenant, unit_layouts

STATUSES = ("safe", "unsafe", "resolved")
RESULTS = ("safe", "defects")
MAX_LIMIT = 200


def status_for(result: str, linked: int, still_open: int,
               count: int) -> str:
    """El estado de un DVIR según sus defectos: 'safe' si no reportó
    ninguno; 'resolved' cuando todos los que reportó están enlazados y
    cerrados; si no, 'unsafe'. (Un DVIR del relleno con algún defecto que
    no se pudo enlazar queda 'unsafe': no se sabe si ese se cerró.)"""
    if result != "defects":
        return "safe"
    return "resolved" if still_open == 0 and linked >= count else "unsafe"


def _defect_counts(session, ids) -> dict[int, tuple[int, int]]:
    """dvir_id -> (defectos enlazados, abiertos), en una consulta."""
    ids = [int(i) for i in ids if i]
    if not ids:
        return {}
    rows = session.execute(
        select(Defect.dvir_id, func.count(Defect.id),
               func.coalesce(func.sum(
                   case((Defect.status == "open", 1), else_=0)), 0))
        .where(Defect.dvir_id.in_(ids))
        .group_by(Defect.dvir_id)).all()
    return {int(i): (int(n), int(o)) for i, n, o in rows}


def recompute_status(session, dvir_ids) -> None:
    """Recalcula el estado de esos DVIR dentro de la transacción del
    caller (cerrar o reabrir defectos). Las filas del DVIR se bloquean en
    orden de id (en Postgres): dos cierres que se cruzan sobre el mismo DVIR
    cuentan uno después del otro y el último ve los dos cambios."""
    ids = sorted({int(i) for i in dvir_ids if i})
    if not ids:
        return
    rows = session.scalars(
        select(Dvir).where(Dvir.id.in_(ids)).order_by(Dvir.id)
        .with_for_update()).all()
    counts = _defect_counts(session, ids)
    for dv in rows:
        linked, still_open = counts.get(dv.id, (0, 0))
        new = status_for(dv.result, linked, still_open, dv.defects_count)
        if dv.status != new:
            dv.status = new


# ----- Quién: chofer de la app o "Entered by" -------------------------------

def signer_ids(session, user_id: int | None) -> tuple[int | None, int | None]:
    """(driver_user_id, entered_by_user_id) según quién arrancó la corrida:
    la membresía de un chofer de la app firma lo suyo; un usuario del
    taller lo cargó por un chofer."""
    if not user_id:
        return None, None
    role = session.scalar(select(User.role).where(User.id == user_id))
    if role is None:
        return None, None
    return (user_id, None) if role == "driver" else (None, user_id)


def default_company() -> str:
    """La empresa de un DVIR cuya corrida no la trae: la única que tiene el
    taller en Settings → Companies. Con varias o con ninguna queda vacía (no
    se adivina)."""
    items = companies.list_companies()
    return items[0]["key"] if len(items) == 1 else ""


def _roster_query():
    org = tenant.get_current_org() or default_org_id()
    return select(TmsDriver).where(TmsDriver.org_id == org)


def _roster_dict(r: TmsDriver) -> dict:
    return {"name": r.name, "company": r.company or "",
            "truck": r.truck or "", "trailer": r.trailer or ""}


def roster() -> list[dict]:
    """Los choferes del roster del taller (tms_driver), para elegir por
    quién se hace un DVIR. Sin datos de contacto."""
    with SessionLocal() as session:
        rows = session.scalars(
            _roster_query().order_by(TmsDriver.name)).all()
        return [_roster_dict(r) for r in rows]


def _spaced(text: str) -> str:
    return " ".join(str(text or "").split())


def roster_entry(name: str) -> dict | None:
    """El chofer del roster con ese nombre, o None. Primero el nombre tal
    cual (sin los espacios de los bordes, como lo guarda el roster): así se
    elige uno que trae dos espacios o un espacio duro, como lo devuelve
    /dvirs/roster. Si no, con los espacios normalizados de los dos lados,
    y solo si eso apunta a un chofer: dos que se distinguen solo por los
    espacios no se adivinan."""
    raw = str(name or "").strip()
    text = _spaced(raw)
    if not text:
        return None
    with SessionLocal() as session:
        row = session.scalars(
            _roster_query().where(TmsDriver.name == raw)).first()
        if row is None:
            found = [r for r in session.scalars(_roster_query()).all()
                     if _spaced(r.name) == text]
            row = found[0] if len(found) == 1 else None
        return None if row is None else _roster_dict(row)


# ----- Al enviar ------------------------------------------------------------

def new_for_run(session, run: Walkaround, *, unit_kind: str, signed: bool,
                odometer: int | None, company: str, tz,
                actor_id: int | None = None) -> Dvir:
    """El DVIR de una corrida que se está enviando, dentro de la transacción
    del submit (con id: sus defectos lo necesitan). Nace 'safe'; `finish`
    le pone el resultado cuando ya se crearon los defectos. Una corrida web
    de antes de la fase 2b no tiene dueño: queda como "Entered by" quien
    la envía (`actor_id`)."""
    signed_at = fleet_time.utc_now()
    driver_uid, entered_uid = signer_ids(session, run.user_id or actor_id)
    dv = Dvir(
        org_id=run.org_id, source="app", walkaround_id=run.id,
        company=(run.company or company or "")[:64], driver=run.driver,
        driver_user_id=driver_uid, entered_by_user_id=entered_uid,
        unit=run.unit, unit_kind=unit_kind, trailer="", inspection_type="",
        signed=signed, result="safe", status="safe", driver_declared="",
        defects_count=0, signed_at=signed_at,
        fleet_day=fleet_time.fleet_day(signed_at, tz),
        started_at=fleet_time.local_to_utc(run.started_at),
        odometer=odometer, raw_status="", withdrawn=False,
        created_at=signed_at)
    session.add(dv)
    session.flush()
    return dv


def finish(dv: Dvir, created: int) -> None:
    """Resultado y estado según los defectos que nacieron."""
    dv.defects_count = created
    dv.result = "defects" if created else "safe"
    dv.status = "unsafe" if created else "safe"


# ----- Lectura ----------------------------------------------------------------

def _names(session, ids) -> dict[int, str]:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    return dict(session.execute(
        select(User.id, User.name).where(User.id.in_(ids))).all())


def _row(dv: Dvir, names: dict, open_counts: dict) -> dict:
    return {
        "id": dv.id,
        "source": dv.source,
        "walkaround_id": dv.walkaround_id,
        "unit": dv.unit,
        "unit_kind": dv.unit_kind,
        "trailer": dv.trailer or "",
        "company": dv.company or "",
        "driver": dv.driver or "",
        "driver_user_id": dv.driver_user_id,
        "entered_by_user_id": dv.entered_by_user_id,
        "entered_by": names.get(dv.entered_by_user_id, ""),
        "inspection_type": dv.inspection_type or "",
        "signed": bool(dv.signed),
        "result": dv.result,
        "status": dv.status,
        "driver_declared": dv.driver_declared or "",
        "defects_count": dv.defects_count,
        "open_defects": open_counts.get(dv.id, 0),
        "signed_at": utc_iso(dv.signed_at),
        "fleet_day": dv.fleet_day.isoformat(),
        "started_at": utc_iso(dv.started_at),
        "odometer": dv.odometer,
        "merged_into": dv.merged_into,
        "withdrawn": bool(dv.withdrawn),
        "created_at": utc_iso(dv.created_at),
    }


def list_dvirs(unit: str = "", driver: str = "", status: str = "",
               result: str = "", since=None, until=None, limit: int = 50,
               offset: int = 0, driver_user_id: int | None = None) -> dict:
    """DVIR del taller, el más nuevo primero, con filtros y página.
    `since`/`until` son días de flota (inclusive). El filtro por org va
    explícito: el conteo es una consulta de columnas, que el filtro
    automático por tenant no cubre."""
    conds = []
    org = tenant.get_current_org()
    if org is not None:
        conds.append(Dvir.org_id == org)
    if unit.strip():
        conds.append(Dvir.unit == unit.strip())
    if driver.strip():
        conds.append(Dvir.driver == driver.strip())
    if status:
        conds.append(Dvir.status == status)
    if result:
        conds.append(Dvir.result == result)
    if since is not None:
        conds.append(Dvir.fleet_day >= since)
    if until is not None:
        conds.append(Dvir.fleet_day <= until)
    if driver_user_id is not None:
        conds.append(Dvir.driver_user_id == driver_user_id)
    limit = max(1, min(int(limit), MAX_LIMIT))
    offset = max(0, int(offset))
    with SessionLocal() as session:
        total = session.scalar(select(func.count(Dvir.id)).where(*conds))
        rows = session.scalars(
            select(Dvir).where(*conds)
            .order_by(Dvir.signed_at.desc(), Dvir.id.desc())
            .limit(limit).offset(offset)).all()
        names = _names(session, {dv.entered_by_user_id for dv in rows})
        opens = {i: o for i, (_n, o) in _defect_counts(
            session, [dv.id for dv in rows]).items()}
        return {"dvirs": [_row(dv, names, opens) for dv in rows],
                "total": int(total or 0), "limit": limit, "offset": offset}


def my_dvirs(user_id: int, days: int = 30, limit: int = 50) -> list[dict]:
    """Los DVIR que firmó un chofer de la app, de los últimos `days` días de
    la flota (hoy incluido)."""
    today = fleet_time.fleet_day(fleet_time.utc_now(), org_config.fleet_tz())
    since = today - timedelta(days=max(1, int(days)) - 1)
    return list_dvirs(since=since, limit=limit,
                      driver_user_id=user_id)["dvirs"]


def _layout(steps: list[WalkaroundStep]) -> dict | None:
    """El mapa de llantas que se inspeccionó (el snapshot del paso), o
    None si la corrida no tuvo paso de llantas."""
    for st in steps:
        if st.type == "tires" and st.value in unit_layouts.LAYOUTS:
            return unit_layouts.spec(st.value)
    return None


def get_dvir(dvir_id: int, driver_user_id: int | None = None) -> dict | None:
    """Un DVIR con sus pasos (y sus fotos, firma incluida), llantas y
    defectos. None si no existe en el taller, o si `driver_user_id` no es
    quien lo firmó (el chofer solo ve los suyos)."""
    # Import diferido: app_defects importa este módulo.
    from .app_defects import display_detail
    with SessionLocal() as session:
        dv = session.get(Dvir, dvir_id)
        if dv is None:
            return None
        if driver_user_id is not None and dv.driver_user_id != driver_user_id:
            return None
        defects = session.scalars(
            select(Defect).where(Defect.dvir_id == dv.id)
            .order_by(Defect.id)).all()
        still_open = sum(1 for d in defects if d.status == "open")
        out = _row(dv, _names(session, {dv.entered_by_user_id}),
                   {dv.id: still_open})
        run = (session.get(Walkaround, dv.walkaround_id)
               if dv.walkaround_id else None)
        steps = [] if run is None else list(session.scalars(
            select(WalkaroundStep)
            .where(WalkaroundStep.walkaround_id == run.id)
            .order_by(WalkaroundStep.pos)).all())
        tires: dict[int, list[dict]] = {}
        if run is not None:
            for t in session.scalars(
                    select(WalkaroundTire)
                    .where(WalkaroundTire.walkaround_id == run.id)
                    .order_by(WalkaroundTire.id)).all():
                tires.setdefault(t.step_id, []).append({
                    "pos": t.position, "rating": t.rating,
                    "tread": t.tread_32nds, "note": t.note})
        step_photos = evidence.photos_by_parent(
            "walkstep", [st.id for st in steps], session=session)
        defect_photos = evidence.photos_by_parent(
            "defect", [d.id for d in defects], session=session)
        out["workflow_name"] = run.workflow_name if run is not None else ""
        out["layout"] = _layout(steps)
        out["steps"] = []
        for st in steps:
            item = {"id": st.id, "pos": st.pos, "type": st.type,
                    "label": st.label, "category": st.category or "",
                    "required": st.required, "verdict": st.verdict,
                    "value": st.value, "note": st.note,
                    "photos": step_photos.get(st.id, [])}
            if st.type == "tires":
                item["tires"] = tires.get(st.id, [])
            out["steps"].append(item)
        out["defects"] = [{
            "id": d.id, "detail": display_detail(d.detail),
            "category": d.category or "", "tire_pos": d.tire_pos or "",
            "status": d.status, "resolution": d.resolution or "",
            "resolved_at": utc_iso(d.resolved_at),
            "opened_at": utc_iso(d.opened_at),
            "walkaround_step_id": d.walkaround_step_id,
            "photos": defect_photos.get(d.id, []),
        } for d in defects]
        return out
