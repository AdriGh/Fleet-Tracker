# -*- coding: utf-8 -*-
"""Defectos reportados en la app (walkaround) en la cola del taller.

Fase 1 de la fusión DVIR + walkaround. Los defectos que nacen al enviar un
walkaround (tabla `defect`, source 'walkaround', status 'open' | 'resolved')
se suman a las pantallas que hasta hoy solo leían los del ELD: Defects, el
perfil de la unidad, el cajón, Fleet, el Dashboard y el móvil. Y se cierran
a mano, con una resolución y una nota.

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
- Cerrar un grupo cierra todas sus filas, cada una con su evento en
  `defect_event` (que solo se agrega); reabrir lo deshace, también con
  evento. Un defecto que vuelve a fallar después de cerrado abre un grupo
  nuevo.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select, update

from ..db import (
    Defect, DefectEvent, Dvir, Organization, SessionLocal, User, utc_iso,
)
from . import (
    app_config, dvirs, engine, fleet_time, manual_units, org_config, samsara,
    tenant, workflows,
)

SOURCE = "walkaround"
RESOLUTIONS = ("repaired", "not_needed", "duplicate")
MAX_IDS = 1000          # tope de defectos por pedido de cierre o reapertura
MAX_NOTE = 2000

# Etiquetas del formulario por defecto (workflows._DEFAULT_STEPS) -> la
# categoría del diagrama que las ubica (frontend/src/truckZones.ts). Las
# llaves son las etiquetas ya guardadas en defectos viejos: si el formulario
# por defecto cambia, se agregan, no se reemplazan. Desde la fase 2a viven
# en workflows (las usa también el submit).
_DEFAULT_CATEGORIES = workflows.DEFAULT_CATEGORIES
_TIRE = re.compile(r"^Tires - ([A-Za-z0-9]{1,6}):")
_DASH = " — "           # raya larga con la que el walkaround une paso y nota


class DefectsNotFound(LookupError):
    """Algún id no existe en el taller (la ruta responde 404)."""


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


def _open_rows(session) -> list[Defect]:
    return list(session.scalars(
        select(Defect).where(Defect.source == SOURCE,
                             Defect.status == "open")
        .order_by(Defect.id)).all())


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
    abiertos con algún reporte en la ventana, como 'Unsafe', y los cierres
    con algún reporte en la ventana, como 'Resolved' (un grupo por cierre,
    con `resolution` y `resolved_at`).

    Un grupo trae siempre TODAS sus filas (`ids`, `reports` y
    `opened_at`), aunque alguna se haya reportado antes de la ventana:
    reabrir con los `ids` de un 'Resolved' deshace el cierre entero y el
    grupo vuelve con su ×N y su primer reporte."""
    cutoff = date.today() - timedelta(days=days)
    skip = _skip(exclude_units)

    def visible(rows) -> list[Defect]:
        return [d for d in rows if engine.norm(d.unit) not in skip]

    def in_window(groups) -> list[dict]:
        return [g for g in groups if g["block_date"] >= cutoff.isoformat()]

    with SessionLocal() as session:
        opened = in_window(_groups(visible(_open_rows(session)), "Unsafe"))
        # Las filas de un cierre comparten resolved_at: primero los cierres
        # con algún reporte en la ventana, después todas sus filas.
        stamps = set(session.scalars(
            select(Defect.resolved_at).where(Defect.source == SOURCE,
                                             Defect.status == "resolved",
                                             Defect.block_date >= cutoff)))
        stamps.discard(None)
        closed_rows = session.scalars(
            select(Defect).where(Defect.source == SOURCE,
                                 Defect.status == "resolved",
                                 Defect.resolved_at.in_(stamps))
            .order_by(Defect.id)).all() if stamps else []
        closed = in_window(_groups(visible(closed_rows), "Resolved",
                                   by_close=True))
        return opened + closed


def group_of(defect_id: int) -> list[int]:
    """Los ids del grupo de un defecto de la app, el más nuevo primero
    ("Close…" y "Reopen…" del detalle del DVIR, fase 3). La regla es la de
    open-defects y defect-stats: uno abierto, los abiertos con su misma
    clave (todas las grafías de la unidad); uno cerrado, los de su mismo
    cierre. Sin esconder las unidades archivadas ni cortar por fecha: el
    detalle cierra y reabre el grupo entero aunque la unidad esté archivada
    o el cierre sea viejo. [] si no existe en el taller o no es de la app."""
    with SessionLocal() as session:
        d = session.scalars(
            select(Defect).where(Defect.id == defect_id)).first()
        if d is None or d.source != SOURCE:
            return []
        if d.status == "open":
            rows = _open_rows(session)
        elif d.resolved_at is not None:
            rows = session.scalars(
                select(Defect).where(Defect.source == SOURCE,
                                     Defect.status == d.status,
                                     Defect.resolved_at == d.resolved_at)
            ).all()
        else:
            rows = [d]
        key = group_key(d.unit, d.detail)
        return sorted((r.id for r in rows
                       if group_key(r.unit, r.detail) == key), reverse=True)


def unit_groups(unit: str) -> list[dict]:
    """Grupos abiertos de UNA unidad, el más nuevo primero ("Reported
    problems" del móvil). La unidad se compara normalizada, como en la web y
    en Fleet: "TRACTOR 300" y "Tractor 300" son la misma y suman al mismo
    ×N."""
    key = engine.norm(unit)
    with SessionLocal() as session:
        rows = [d for d in _open_rows(session) if engine.norm(d.unit) == key]
        groups = _groups(rows, "Open")
    return sorted(groups, key=lambda g: g["id"], reverse=True)


def archived_unit_names() -> set[str]:
    """Nombres (normalizados) de las unidades archivadas a mano en Fleet que
    no tiene ninguna unidad viva: sus defectos de la app no se muestran.

    El archivo guarda ids del ELD y los defectos de la app no tienen: el id
    se traduce a nombre con la flota que ya conoce el ELD (en caché, sin
    red). Un nombre que también tiene una unidad SIN archivar (otro asset
    del ELD o una unidad cargada a mano) no se esconde: el archivo existe
    justo para sacar de la vista los assets duplicados o mal etiquetados, y
    lo que el chofer reportó en la unidad activa tiene que seguir a la
    vista. La cargada a mano cuenta aunque Fleet no la muestre por llamarse
    igual que una del ELD: no se archiva nunca y, en un taller, otro
    cliente puede tener un camión con el mismo número. Si no se conoce la
    flota del ELD (no respondió y no hay caché), no se esconde nada: ante
    la duda, mostrar de más es lo seguro."""
    ids = app_config.archived_ids()
    if not ids:
        return set()
    units = samsara.cached_units()
    if not units:
        return set()
    archived = {engine.norm(n) for i, n in units.items() if i in ids}
    if not archived:
        return set()
    alive = {engine.norm(n) for i, n in units.items() if i not in ids}
    alive |= {engine.norm(u["unit"]) for u in manual_units.list_units()}
    return archived - alive


def _first_report(row: dict, source: str) -> str | None:
    """El primer reporte de una fila del ELD o del CSV (fase 5): el ELD lo
    trae en `opened_at` (la creación más vieja del grupo; en la ventana de
    estadísticas, la de la fila); el archivo de abiertos también (el día más
    viejo de sus re-reportes) y, si no, la fecha del bloque. 1970-01-01 es la
    fecha que el CSV pone cuando no trae ninguna."""
    day = row.get("opened_at") if source == "eld" else (
        row.get("opened_at") or row.get("block_date"))
    day = str(day or "")[:10]
    return day if day and day != "1970-01-01" else None


def tag_rows(rows: list[dict], source: str, demo: bool = False) -> list[dict]:
    """Los campos nuevos en las filas que no son de la app (ELD o CSV):
    sin id (no se cierran en Rigsmith hasta la extensión E6), la fecha del
    primer reporte (`opened_at`, de donde sale la edad), `reports` (el
    conteo que ya trae la fila; 1 en las de la ventana de estadísticas, que
    son una por reporte) y `demo` si son sintéticas de la demo implícita."""
    return [{"reports": 1, **r, "id": None, "ids": [], "source": source,
             "opened_at": _first_report(r, source), "demo": demo}
            for r in rows]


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
    """{unidad normalizada -> día de la flota del último DVIR de la app}.

    Sale del registro DVIR (`fleet_day`, el día en la zona de la flota), no
    de la hora del server: un DVIR firmado de noche no cae en otro día que
    el del ELD. Un DVIR retirado no cuenta. El filtro por org va explícito
    (es una consulta de columnas, como en dvirs.list_dvirs)."""
    conds = [Dvir.withdrawn.is_not(True)]
    org = tenant.get_current_org()
    if org is not None:
        conds.append(Dvir.org_id == org)
    with SessionLocal() as session:
        rows = session.execute(
            select(Dvir.unit, func.max(Dvir.fleet_day))
            .where(*conds).group_by(Dvir.unit)).all()
    out: dict[str, date] = {}
    for unit, day in rows:
        key = engine.norm(unit)
        if day is not None and (key not in out or day > out[key]):
            out[key] = day
    return out


def fleet_today() -> date:
    """Hoy en la zona de la flota (la del día de cada DVIR)."""
    return fleet_time.fleet_day(fleet_time.utc_now(), org_config.fleet_tz())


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
    today = fleet_today()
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


# ----- Cierre --------------------------------------------------------------

def _clean_ids(ids) -> list[int]:
    out = list(dict.fromkeys(int(i) for i in ids or ()))
    if not out:
        raise ValueError("Pick at least one defect.")
    if len(out) > MAX_IDS:
        raise ValueError(f"Too many defects at once (max {MAX_IDS}).")
    return out


def _clean_note(note: str, missing: str) -> str:
    # Sin NUL: Postgres no lo acepta en un TEXT y el cierre daría 500.
    text = (note or "").replace("\x00", "").strip()
    if not text:
        raise ValueError(missing)
    if len(text) > MAX_NOTE:
        raise ValueError(f"The note is too long (max {MAX_NOTE} characters).")
    return text


def _rows_for_change(session, ids: list[int]) -> list[Defect]:
    """Las filas pedidas, en el orden pedido. 404 si falta alguna; 400 si
    alguna no es de la app.

    En Postgres quedan bloqueadas hasta el commit, en orden de id (así dos
    cierres que se pisan no se bloquean en cruz). En SQLite with_for_update
    no bloquea nada: lo que evita el doble cambio es _swap."""
    rows = session.scalars(
        select(Defect).where(Defect.id.in_(ids)).order_by(Defect.id)
        .with_for_update()).all()
    found = {d.id for d in rows}
    missing = [i for i in ids if i not in found]
    if missing:
        raise DefectsNotFound(
            "Defect not found: " + ", ".join(f"#{i}" for i in missing))
    foreign = [d.id for d in rows if d.source != SOURCE]
    if foreign:
        # El mensaje se ve tal cual en la UI.
        raise ValueError(
            "Only defects reported in the app can be closed or reopened "
            "here: " + ", ".join(f"#{i}" for i in sorted(foreign)))
    by_id = {d.id: d for d in rows}
    return [by_id[i] for i in ids]


def _now() -> datetime:
    """Ahora en UTC sin zona (como se guarda resolved_at)."""
    return datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)


def _swap(session, defect_id: int, current: str, **values) -> bool:
    """Cambia la fila solo si sigue en `current` (UPDATE ... WHERE status =
    current) y dice si la cambió. De dos pedidos sobre el mismo defecto que
    se cruzan (doble clic, dos mecánicos) gana uno solo y deja un solo
    evento; el otro lo devuelve en `skipped`. Vale igual en los dos motores.
    """
    result = session.execute(
        update(Defect)
        .where(Defect.id == defect_id, Defect.status == current)
        .values(**values)
        .execution_options(synchronize_session=False))
    return result.rowcount == 1


def close(ids, resolution: str, note: str,
          user_id: int | None = None) -> dict:
    """Cierra defectos de la app: status 'resolved' con su resolución y un
    evento 'closed' por fila. Los ya cerrados se saltan (idempotente). Todo
    en una transacción. ValueError / DefectsNotFound con mensaje para la UI.
    """
    res = (resolution or "").strip().lower()
    if res not in RESOLUTIONS:
        raise ValueError("resolution must be one of: "
                         + ", ".join(RESOLUTIONS) + ".")
    ids = _clean_ids(ids)
    text = _clean_note(note, "Add a note: the WO number or what was done "
                             "(or why no repair is needed).")
    now = _now()
    with SessionLocal() as session:
        rows = _rows_for_change(session, ids)
        closed = []
        for d in rows:
            if d.status == "open" and _swap(
                    session, d.id, "open", status="resolved",
                    resolution=res, resolved_at=now):
                session.add(DefectEvent(
                    org_id=d.org_id, defect_id=d.id, kind="closed",
                    resolution=res, note=text, user_id=user_id, mechanic="",
                    wo_id=None, at=now))
                closed.append(d.id)
        # Fase 2a: el DVIR cuyo último defecto abierto se cerró pasa a
        # 'resolved', en la misma transacción.
        changed = set(closed)
        dvirs.recompute_status(session, {d.dvir_id for d in rows
                                         if d.id in changed})
        session.commit()
    done = set(closed)      # `ids` y `rows` van en el mismo orden
    return {"closed": closed,
            "skipped": [i for i in ids if i not in done],
            "resolution": res,
            "resolved_at": utc_iso(now) if closed else None}


def reopen(ids, note: str, user_id: int | None = None) -> dict:
    """Reabre defectos de la app cerrados por error: vuelven a 'open', sin
    resolución, con un evento 'reopened' por fila. Los ya abiertos se
    saltan. Misma transacción y mismos errores que close()."""
    ids = _clean_ids(ids)
    text = _clean_note(note, "Add a note: why it's being reopened.")
    now = _now()
    with SessionLocal() as session:
        rows = _rows_for_change(session, ids)
        reopened = []
        for d in rows:
            if d.status == "resolved" and _swap(
                    session, d.id, "resolved", status="open",
                    resolution="", resolved_at=None):
                session.add(DefectEvent(
                    org_id=d.org_id, defect_id=d.id, kind="reopened",
                    resolution="", note=text, user_id=user_id, mechanic="",
                    wo_id=None, at=now))
                reopened.append(d.id)
        # Y vuelve a 'unsafe' si se reabre uno de sus defectos.
        changed = set(reopened)
        dvirs.recompute_status(session, {d.dvir_id for d in rows
                                         if d.id in changed})
        session.commit()
    done = set(reopened)
    return {"reopened": reopened,
            "skipped": [i for i in ids if i not in done]}


def events(defect_id: int) -> list[dict]:
    """La historia de un defecto, en orden, con el nombre de quién hizo cada
    cambio."""
    with SessionLocal() as session:
        rows = session.scalars(
            select(DefectEvent).where(DefectEvent.defect_id == defect_id)
            .order_by(DefectEvent.id)).all()
        uids = {e.user_id for e in rows if e.user_id}
        names = dict(session.execute(
            select(User.id, User.name).where(User.id.in_(uids))).all()) \
            if uids else {}
        return [{"id": e.id, "defect_id": e.defect_id, "kind": e.kind,
                 "resolution": e.resolution, "note": e.note,
                 "user_id": e.user_id, "user_name": names.get(e.user_id, ""),
                 "mechanic": e.mechanic, "wo_id": e.wo_id,
                 "at": utc_iso(e.at)} for e in rows]


# ----- Antes de desplegar --------------------------------------------------

def open_counts_by_org() -> list[dict]:
    """Por taller: defectos de la app abiertos, sus grupos y unidades.

    Para medir el salto antes de desplegar la fase 1 (cuántos defectos
    viejos aparecen de golpe en Defects). Lee solo columnas que existen
    desde v2.16, así corre también sobre la base de antes de la migración.
    Es para el operador: sin tenant activo (el script) ve todos los
    talleres; dentro de un pedido vería solo el del usuario."""
    with SessionLocal() as session:
        rows = session.execute(
            select(Defect.org_id, Defect.unit, Defect.detail)
            .where(Defect.source == SOURCE, Defect.status == "open")).all()
        orgs = {oid: (slug, name) for oid, slug, name in session.execute(
            select(Organization.id, Organization.slug, Organization.name))}
    per: dict[int | None, dict] = {}
    for org_id, unit, detail in rows:
        acc = per.setdefault(org_id, {"rows": 0, "groups": set(),
                                      "units": set()})
        acc["rows"] += 1
        key = group_key(unit, detail)
        acc["groups"].add(key)
        acc["units"].add(key[0])
    out = []
    for org_id, acc in per.items():
        slug, name = orgs.get(org_id, ("", ""))
        out.append({"org_id": org_id, "slug": slug, "name": name,
                    "open_rows": acc["rows"],
                    "open_groups": len(acc["groups"]),
                    "units": len(acc["units"])})
    out.sort(key=lambda o: (-o["open_groups"], o["slug"]))
    return out
