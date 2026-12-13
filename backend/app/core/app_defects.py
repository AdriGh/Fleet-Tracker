# -*- coding: utf-8 -*-
"""Defectos reportados en la app (walkaround) en la cola del taller.

Fase 1 de la fusión DVIR + walkaround. Los defectos que nacen al enviar un
walkaround (tabla `defect`, source 'walkaround', status 'open' | 'resolved')
se suman a las pantallas que hasta hoy solo leían los del ELD: Defects, el
perfil de la unidad, el cajón, Fleet, el Dashboard y el móvil.

- Los re-reportes se agrupan AL LEER (cada walkaround conserva sus filas,
  que son un registro firmado): las llantas por posición (el detalle empieza
  con "Tires - <posición>:", y el texto cambia con la profundidad) y el
  resto por texto normalizado, la misma regla que `normKey` en la web
  (frontend/src/defectGroups.ts). Un grupo trae `ids` (todas sus filas, la
  más nueva primero), `reports` (cuántas) y `opened_at` (el primer reporte).
- La zona del diagrama se ubica al leer, sin reescribir lo guardado: la raya
  larga pasa a " - " y las etiquetas del formulario por defecto se traducen
  a categorías del diagrama ("Lights & reflectors" -> Lights). Los pasos de
  formularios propios se ubican desde la fase 2a, con su categoría.
"""

from __future__ import annotations

import re
from datetime import date, timedelta

from sqlalchemy import func, select

from ..db import Defect, SessionLocal, Walkaround, utc_iso
from . import app_config, engine, samsara

SOURCE = "walkaround"

# Etiquetas del formulario por defecto (workflows._DEFAULT_STEPS) -> la
# categoría del diagrama que las ubica (frontend/src/truckZones.ts). Las
# llaves son las etiquetas ya guardadas en defectos viejos: si el formulario
# por defecto cambia, se agregan, no se reemplazan.
_DEFAULT_CATEGORIES = {
    "lights & reflectors": "Lights",
    "tires & wheels": "Tires",
    "coupling & air lines": "Air Lines",
}
_TIRE = re.compile(r"^Tires - ([A-Za-z0-9]{1,6}):")
_DASH = " — "           # raya larga con la que el walkaround une paso y nota


# ----- Lectura: texto, grupos y filas --------------------------------------

def display_detail(detail: str) -> str:
    """El detalle como lo lee la cola: "<categoría> - <etiqueta>: <nota>"
    para los pasos del formulario por defecto, la raya larga como " - " y
    sin ';' (la web parte el detalle en ítems por ';')."""
    text = (detail or "").strip()
    if not _TIRE.match(text):
        label, sep, note = text.partition(_DASH)
        category = _DEFAULT_CATEGORIES.get(label.strip().lower())
        if category:
            text = f"{category} - {label.strip()}"
            if sep and note.strip():
                text += f": {note.strip()}"
    return text.replace(_DASH, " - ").replace(";", ",")


def norm_key(text: str) -> str:
    """La regla de normKey de la web: minúsculas, espacios simples y sin
    puntuación final."""
    s = re.sub(r"\s+", " ", (text or "").strip().lower())
    return re.sub(r"[.,;]+$", "", s).strip()


def group_key(unit: str, detail: str) -> tuple[str, str]:
    """(unidad, qué): las llantas por posición; el resto por texto."""
    m = _TIRE.match((detail or "").strip())
    what = (f"tire:{m.group(1).upper()}" if m
            else norm_key(display_detail(detail)))
    return engine.norm(unit), what


def _group_row(members: list[Defect], status: str) -> dict:
    """Un grupo con la forma de las filas de open-defects / defect-stats."""
    members = sorted(members, key=lambda d: d.id, reverse=True)
    newest = members[0]
    first = min(d.block_date for d in members)
    return {
        "id": newest.id,
        "ids": [d.id for d in members],
        "source": SOURCE,
        "date_label": newest.date_label,
        "block_date": newest.block_date.isoformat(),
        "opened_at": first.isoformat(),
        "company": newest.company,
        "driver": newest.driver,
        "unit": newest.unit,
        "unit_kind": newest.unit_kind,
        "asset_id": None,
        "dvir_type": newest.dvir_type,
        "status": status,
        "detail": display_detail(newest.detail),
        "reports": len(members),
        "mechanic": newest.mechanic,
        "mechanic_notes": newest.mechanic_notes,
        "resolution": newest.resolution or "",
        "resolved_at": utc_iso(newest.resolved_at),
        "demo": False,
    }


def _groups(rows: list[Defect], status: str,
            by_close: bool = False) -> list[dict]:
    buckets: dict[tuple, list[Defect]] = {}
    for d in rows:
        key = group_key(d.unit, d.detail)
        if by_close:            # cerrados: un grupo por cada cierre
            key += (d.resolved_at,)
        buckets.setdefault(key, []).append(d)
    return [_group_row(m, status) for m in buckets.values()]


def _open_rows(session, unit: str | None = None) -> list[Defect]:
    q = select(Defect).where(Defect.source == SOURCE,
                             Defect.status == "open")
    if unit is not None:
        q = q.where(Defect.unit == unit)
    return list(session.scalars(q.order_by(Defect.id)).all())


def _skip(exclude_units) -> set[str]:
    return {engine.norm(u) for u in exclude_units or ()}


def open_groups(status: str = "Open", exclude_units=()) -> list[dict]:
    """Grupos ABIERTOS de la app, con la forma de las filas de
    open-defects. `status` es lo que la web entiende ('Open' en
    open-defects, 'Unsafe' en defect-stats); `exclude_units`, nombres de
    unidades que no van (las archivadas)."""
    skip = _skip(exclude_units)
    with SessionLocal() as session:
        rows = [d for d in _open_rows(session)
                if engine.norm(d.unit) not in skip]
        return _groups(rows, status)


def stats_groups(days: int, exclude_units=()) -> list[dict]:
    """Grupos de la app para defect-stats (últimos `days` días): los
    abiertos con algún reporte en la ventana, como 'Unsafe', y los cerrados
    que se reportaron en la ventana, como 'Resolved' (un grupo por cierre,
    con `resolution` y `resolved_at`). En un grupo cerrado, `reports` y
    `opened_at` cuentan solo los reportes de la ventana."""
    cutoff = date.today() - timedelta(days=days)
    skip = _skip(exclude_units)
    with SessionLocal() as session:
        opened = [g for g in _groups(
            [d for d in _open_rows(session)
             if engine.norm(d.unit) not in skip], "Unsafe")
            if g["block_date"] >= cutoff.isoformat()]
        closed_rows = session.scalars(
            select(Defect).where(Defect.source == SOURCE,
                                 Defect.status == "resolved",
                                 Defect.block_date >= cutoff)
            .order_by(Defect.id)).all()
        closed = _groups([d for d in closed_rows
                          if engine.norm(d.unit) not in skip],
                         "Resolved", by_close=True)
        return opened + closed


def unit_groups(unit: str) -> list[dict]:
    """Grupos abiertos de UNA unidad, el más nuevo primero ("Reported
    problems" del móvil)."""
    with SessionLocal() as session:
        groups = _groups(_open_rows(session, unit=unit), "Open")
    return sorted(groups, key=lambda g: g["id"], reverse=True)


def archived_unit_names() -> set[str]:
    """Nombres (normalizados) de las unidades archivadas a mano en Fleet.

    El archivo guarda ids del ELD y los defectos de la app no tienen: el id
    se traduce a nombre con la flota que ya conoce el ELD (en caché, sin
    red). Si el ELD no respondió y no hay caché, no se filtra nada."""
    ids = app_config.archived_ids()
    if not ids:
        return set()
    return {engine.norm(n) for n in samsara.cached_unit_names(ids).values()}


def tag_rows(rows: list[dict], source: str, demo: bool = False) -> list[dict]:
    """Los campos nuevos en las filas que no son de la app (ELD o CSV):
    sin id (no se cierran en Rigsmith hasta la extensión E6), sin fecha de
    primer reporte y `demo` si son sintéticas de la demo implícita."""
    return [{**r, "id": None, "ids": [], "source": source,
             "opened_at": None, "demo": demo} for r in rows]


# ----- Fleet ---------------------------------------------------------------

def open_counts_by_unit() -> dict[str, int]:
    """{unidad normalizada -> grupos abiertos de la app}."""
    with SessionLocal() as session:
        keys = {group_key(d.unit, d.detail) for d in _open_rows(session)}
    out: dict[str, int] = {}
    for unit, _what in keys:
        out[unit] = out.get(unit, 0) + 1
    return out


def last_walkaround_by_unit() -> dict[str, date]:
    """{unidad normalizada -> día del último walkaround enviado}."""
    with SessionLocal() as session:
        rows = session.execute(
            select(Walkaround.unit, func.max(Walkaround.submitted_at))
            .where(Walkaround.status == "submitted",
                   Walkaround.submitted_at.is_not(None))
            .group_by(Walkaround.unit)).all()
    out: dict[str, date] = {}
    for unit, at in rows:
        key = engine.norm(unit)
        if at is not None and (key not in out or at.date() > out[key]):
            out[key] = at.date()
    return out


def add_to_fleet(units: list[dict], auto_days: int | None) -> None:
    """Suma lo de la app a las unidades de /api/fleet (en el lugar).

    - `open_defects` suma los grupos abiertos de la app. Con la demo
      implícita, el conteo sintético de una unidad demo sale de ahí y pasa a
      `demo_open_defects` (no se suma a los conteos).
    - `last_dvir` toma el día del último walkaround cuando es más nuevo,
      para que la unidad no se auto-archive. Con el auto-archivo prendido
      solo cuenta si cae en su ventana, igual que el último DVIR del ELD.

    Idempotente: una unidad que ya pasó por acá no se vuelve a sumar."""
    todo = [u for u in units if "demo_open_defects" not in u]
    if not todo:
        return
    demo = samsara.implicit_demo()
    counts = open_counts_by_unit()
    last = last_walkaround_by_unit()
    today = date.today()
    for u in todo:
        key = engine.norm(u.get("unit"))
        eld_open = int(u.get("open_defects") or 0)
        synthetic = demo and u.get("source") == "demo"
        u["demo_open_defects"] = eld_open if synthetic else 0
        u["open_defects"] = (0 if synthetic else eld_open) + counts.get(key, 0)
        walked = last.get(key)
        if walked and (not auto_days or (today - walked).days <= auto_days):
            iso = walked.isoformat()
            if not u.get("last_dvir") or iso > str(u["last_dvir"]):
                u["last_dvir"] = iso
