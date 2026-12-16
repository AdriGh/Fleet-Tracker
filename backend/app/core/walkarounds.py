# -*- coding: utf-8 -*-
"""Walkaround del driver (v2.16 — elemento 02 del board, el que integra todo).

El pre-trip deja de ser un formulario que se llena desde la cama: la app
camina el camión con el driver — una zona por pantalla, foto donde el
workflow la exige, OK o defecto. Al submit la corrida se MATERIALIZA:

  - paso con defecto → fila en `defect` (source 'walkaround', sin bloque
    DVIR — block_id NULL) con nota y las fotos del paso re-parentadas: el
    defecto entra al pipeline real (Defects → WO → warranty) ya con
    evidencia, sin trabajo extra del driver;
  - paso 'read' con valor → `odometer.log_reading` (el CPM se alimenta del
    walkaround: cada pre-trip es una lectura de odómetro gratis);
  - paso 'sign' → la firma es una foto del paso (canvas del teléfono);
  - los pasos OK con foto quedan como prueba de que la inspección ocurrió
    de verdad (anti pencil-whipping, auditable).

Los pasos de la corrida son un SNAPSHOT del workflow activo al arrancar
(workflows.active_workflow): si el manager edita el workflow a mitad de una
corrida, la corrida no se mueve. La validación del submit es fail-first: si
algo falta, NO se materializa nada (ValueError con el paso señalado).

Paso 'tires' (v2.21): el driver califica CADA llanta de la unidad sobre su
diagrama (good / fair / bad + banda en 32avos). El layout de ejes se
snapshotea en el `value` del paso al arrancar (como los pasos: cambiar el
layout a mitad de corrida no la mueve). Al submit cada llanta queda en
`walkaround_tire` (historial por posición) y cada 'bad' nace como defecto
"Tires - 2LI: …" (la categoría Tires la ubica en el diagrama).

Fusión DVIR + walkaround, fases 2a y 2b:
  - el envío produce un DVIR (core/dvirs.py) y es idempotente: un UPDATE
    condicional toma la corrida y un reenvío devuelve el mismo resultado,
    con el mismo `dvir_id`;
  - sin la foto de cada firma obligatoria no se envía, y start() agrega la
    firma a la copia de un formulario que no tiene ninguna (o hace
    obligatoria la que era opcional);
  - el defecto de un paso nace como "<categoría> - <etiqueta>: <nota>";
    solo los pasos de revisar y de foto tienen OK o Defect;
  - las fotos de la corrida quedan bloqueadas al enviarla (evidence.locked);
  - solo quien la arrancó la envía, la cancela o le sube fotos, y una
    corrida abierta más de 24 h pasa a 'abandoned' (se marca al listar, al
    arrancar otra o al tocarla).
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from ..db import (
    Defect, Dvir, SessionLocal, Walkaround, WalkaroundStep, WalkaroundTire,
)
from . import (
    dvirs, evidence, odometer, org_config, tenant, unit_layouts, workflows,
)

VERDICTS = ("ok", "defect")
TIRE_RATINGS = ("good", "fair", "bad")
# V3: una corrida sin enviar se abandona a las 24 h (de forma perezosa).
ABANDON_AFTER = timedelta(hours=24)
# Techo de una lectura de odómetro que se guarda (columna entera).
_MAX_READING = 2_147_483_647

_CLOSED = {
    "submitted": "This inspection was already submitted.",
    "cancelled": "This inspection was cancelled.",
    "abandoned": "This inspection was abandoned: it wasn't sent within 24 "
                 "hours.",
}


class RunError(ValueError):
    """Error de una corrida con su status HTTP (404 no existe, 403 es de
    otro usuario, 409 ya no está abierta). Es un ValueError: quien solo
    atrapa ValueError sigue funcionando."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def _not_found() -> RunError:
    return RunError("Inspection not found.", 404)


def _closed(status: str) -> RunError:
    return RunError(_CLOSED.get(status, "This inspection is closed."), 409)


def _check_owner(run: Walkaround, actor_id: int | None) -> None:
    """Fase 2b: solo quien arrancó la corrida la envía, la cancela o le sube
    fotos. `actor_id` None = sin chequeo (scripts, tests y el arranque sin
    usuarios); las corridas web de antes (user_id NULL) quedan abiertas a
    cualquiera con el permiso."""
    if actor_id is None or run.user_id is None or run.user_id == actor_id:
        return
    raise RunError("Only the person who started this inspection can "
                   "submit it, cancel it or add photos.", 403)


def _cutoff() -> datetime:
    # started_at es la hora del server sin zona (datetime.now()).
    return datetime.now() - ABANDON_AFTER


def _expire_if_stale(session, run: Walkaround) -> bool:
    """Marca 'abandoned' esta corrida si lleva más de 24 h abierta. True si
    la marcó (el caller hace el commit)."""
    if run.status != "in_progress" or run.started_at >= _cutoff():
        return False
    session.execute(
        update(Walkaround)
        .where(Walkaround.id == run.id, Walkaround.status == "in_progress")
        .values(status="abandoned")
        .execution_options(synchronize_session=False))
    run.status = "abandoned"
    return True


def abandon_stale() -> int:
    """V3: las corridas abiertas hace más de 24 h pasan a 'abandoned'. No
    hay un job: se llama al listar corridas y al arrancar otra, dentro de
    la org de la petición (sin tenant, todas: scripts del operador).
    Primero se buscan con una lectura, así el caso normal no escribe."""
    conds = [Walkaround.status == "in_progress",
             Walkaround.started_at < _cutoff()]
    org = tenant.get_current_org()
    if org is not None:
        conds.append(Walkaround.org_id == org)
    with SessionLocal() as session:
        ids = list(session.scalars(select(Walkaround.id).where(*conds)))
        if not ids:
            return 0
        n = session.execute(
            update(Walkaround)
            .where(Walkaround.id.in_(ids),
                   Walkaround.status == "in_progress")
            .values(status="abandoned")
            .execution_options(synchronize_session=False)).rowcount
        session.commit()
        return n


def _reading(value) -> int | None:
    """Una lectura de odómetro que se puede guardar (entero positivo que
    entra en la columna), o None."""
    try:
        miles = float(str(value).strip())
    except (TypeError, ValueError):
        return None
    if not math.isfinite(miles):
        return None
    miles = int(miles)
    return miles if 0 < miles <= _MAX_READING else None


# Banda mínima legal (FMCSA 49 CFR 393.75): menos de 4/32" en dirección o de
# 2/32" en el resto deja la llanta fuera de servicio → se califica 'bad'
# aunque el driver haya marcado otra cosa.
MIN_TREAD_STEER = 4
MIN_TREAD_OTHER = 2


def _step_dict(st: WalkaroundStep, photos: int = 0,
               tires: list[dict] | None = None) -> dict:
    out = {"id": st.id, "pos": st.pos, "type": st.type, "label": st.label,
           "category": st.category or "",
           "required": st.required, "verdict": st.verdict,
           "value": st.value, "note": st.note, "photos": photos}
    if st.type == "tires":
        out["tires"] = tires or []
    return out


def _tire_dict(t: WalkaroundTire) -> dict:
    return {"pos": t.position, "rating": t.rating,
            "tread": t.tread_32nds, "note": t.note}


def _layout_of(run: Walkaround, steps: list[WalkaroundStep]) -> dict:
    """Layout de la corrida: el snapshot del primer paso 'tires' o, si el
    workflow no tiene uno, el layout actual de la unidad."""
    for st in steps:
        if st.type == "tires" and st.value in unit_layouts.LAYOUTS:
            return unit_layouts.spec(st.value)
    return unit_layouts.layout_for(run.unit)


def _run_dict(session, run: Walkaround) -> dict:
    steps = session.scalars(
        select(WalkaroundStep)
        .where(WalkaroundStep.walkaround_id == run.id)
        .order_by(WalkaroundStep.pos)).all()
    counts = evidence.counts("walkstep", [s.id for s in steps])
    by_step: dict[int, list[dict]] = {}
    for t in session.scalars(
            select(WalkaroundTire)
            .where(WalkaroundTire.walkaround_id == run.id)
            .order_by(WalkaroundTire.id)).all():
        by_step.setdefault(t.step_id, []).append(_tire_dict(t))
    dvir_id = session.scalar(
        select(Dvir.id).where(Dvir.walkaround_id == run.id))
    return {
        "id": run.id, "unit": run.unit, "driver": run.driver,
        "company": run.company, "workflow_name": run.workflow_name,
        "status": run.status, "started_at": run.started_at.isoformat(),
        "submitted_at": (run.submitted_at.isoformat()
                         if run.submitted_at else None),
        "defects_created": run.defects_created,
        # Fase 2a: el DVIR que produjo (None mientras está abierta) y quién
        # la arrancó (solo esa persona la envía, la cancela o le sube fotos).
        "dvir_id": dvir_id,
        "user_id": run.user_id,
        "layout": _layout_of(run, steps),
        "steps": [_step_dict(s, counts.get(s.id, 0), by_step.get(s.id))
                  for s in steps],
    }


def start(unit: str, driver: str, company: str = "", kind: str = "",
          unit_type: str = "", subtype: str = "",
          user_id: int | None = None, roster_name: str = "") -> dict:
    """Arranca una corrida: snapshot del workflow activo → walkaround +
    walkaround_step. kind/unit_type/subtype son pistas del fleet para el
    layout por defecto de la unidad; `user_id` es quién la arranca (v2.23:
    el chofer de la app solo ve las suyas; fase 2b: solo esa persona la
    envía). ValueError si faltan datos o no hay formulario (fase 3: el
    error dice dónde se arma, DVIR → Form).

    Fase 2a:
      - si el formulario no tiene un paso de firma obligatorio, la copia
        suma uno al final (sin firma no hay DVIR); si tiene firmas, todas
        opcionales (un formulario de antes), en la copia la última pasa a
        obligatoria, sin sumar otra;
      - `roster_name` (D8, "Entered by"): el personal del taller elige el
        chofer del roster del taller (tms_driver); tiene que existir, y la
        corrida queda a su nombre (y con su empresa si no viene otra). Sin
        él, `driver` sigue siendo texto libre: las versiones viejas de la
        app y de la web lo mandan así.
    Antes de arrancar, las corridas viejas del taller pasan a 'abandoned'
    (V3)."""
    unit = (unit or "").strip()
    driver = (driver or "").strip()
    company = (company or "").strip()
    if not unit:
        raise ValueError("Pick a unit first.")
    if " ".join(str(roster_name or "").split()):
        entry = dvirs.roster_entry(roster_name)
        if entry is None:
            raise ValueError("Pick a driver from the shop's roster.")
        driver = entry["name"]
        company = company or entry["company"]
    if not driver:
        raise ValueError("Enter the driver's name.")
    wf = workflows.active_workflow()
    if wf is None or not wf["steps"]:
        raise ValueError("No active form. Set one up in DVIR → Form.")
    abandon_stale()
    layout_id = unit_layouts.layout_for(unit, kind, unit_type, subtype)["id"]
    steps = [dict(st) for st in wf["steps"]]
    signs = [st for st in steps if st["type"] == "sign"]
    if not any(st["required"] for st in signs):
        if signs:
            signs[-1]["required"] = True
        else:
            steps.append({**workflows.SIGN_STEP,
                          "pos": max(st["pos"] for st in steps) + 1})
    with SessionLocal() as session:
        run = Walkaround(unit=unit[:64], driver=driver[:128],
                         company=company[:64],
                         workflow_id=wf["id"], workflow_name=wf["name"][:80],
                         status="in_progress", started_at=datetime.now(),
                         user_id=user_id)
        session.add(run)
        session.flush()
        for st in steps:
            session.add(WalkaroundStep(
                walkaround_id=run.id, pos=st["pos"], type=st["type"],
                label=st["label"], required=st["required"],
                category=workflows.step_category(
                    st["type"], st["label"], st.get("category") or ""),
                # Snapshot del layout de ejes para el mapa de llantas.
                value=layout_id if st["type"] == "tires" else ""))
        session.commit()
        return _run_dict(session, run)


def get(run_id: int) -> dict | None:
    with SessionLocal() as session:
        run = session.get(Walkaround, run_id)
        if run is None:
            return None
        if _expire_if_stale(session, run):
            session.commit()
        return _run_dict(session, run)


def check_step(step_id: int, actor_id: int | None = None) -> None:
    """Fotos de un paso desde la web (fase 2b): el paso existe, la corrida
    es de quien sube (`actor_id`) y sigue abierta. RunError con status
    (404, 403 o 409); la subida vuelve a mirar el estado en su propia
    transacción (evidence.save_photo)."""
    with SessionLocal() as session:
        st = session.get(WalkaroundStep, step_id)
        run = (None if st is None
               else session.get(Walkaround, st.walkaround_id))
        if run is None:
            raise RunError("Inspection step not found.", 404)
        _check_owner(run, actor_id)
        if _expire_if_stale(session, run):
            session.commit()
        if run.status != "in_progress":
            raise _closed(run.status)


def cancel(run_id: int, actor_id: int | None = None) -> dict:
    """Cancela una corrida abierta (fase 2b): pasa a 'cancelled' y no es un
    DVIR. Cancelar una ya cancelada o abandonada no cambia nada (200: sirve
    un reintento); una enviada da 409."""
    with SessionLocal() as session:
        run = session.get(Walkaround, run_id)
        if run is None:
            raise _not_found()
        _check_owner(run, actor_id)
        if run.status == "submitted":
            raise _closed("submitted")
        if run.status == "in_progress":
            session.execute(
                update(Walkaround)
                .where(Walkaround.id == run.id,
                       Walkaround.status == "in_progress")
                .values(status="cancelled")
                .execution_options(synchronize_session=False))
            session.commit()
            session.refresh(run)
            if run.status == "submitted":    # un envío ganó la carrera
                raise _closed("submitted")
        return _run_dict(session, run)


def _clean_tires(st: WalkaroundStep, raw: list | None, n: int) -> list[dict]:
    """Valida y normaliza las llantas de un paso 'tires' contra el layout
    snapshoteado. Devuelve [{pos, rating, tread, note, below_min}] en orden
    de recorrido. Una llanta bajo la banda mínima legal queda 'bad'."""
    layout_id = st.value if st.value in unit_layouts.LAYOUTS else ""
    order = unit_layouts.positions(layout_id) if layout_id else []
    rated: dict[str, dict] = {}
    for item in raw or []:
        item = item if isinstance(item, dict) else {}
        pos = str(item.get("pos", "")).strip().upper()
        if pos not in order:
            raise ValueError(f"Step {n}: unknown tire position '{pos}'.")
        rating = str(item.get("rating", "")).strip().lower()
        if not rating:
            continue                       # posición sin calificar
        if rating not in TIRE_RATINGS:
            raise ValueError(f"Step {n}: bad rating '{rating}' for {pos}.")
        tread = item.get("tread")
        if tread is None or str(tread).strip() == "":
            tread = None
        else:
            try:
                tread = int(tread)
            except (TypeError, ValueError):
                raise ValueError(
                    f"Step {n}: tread depth for {pos} must be a whole "
                    "number of 32nds.")
            if not 0 <= tread <= 32:
                raise ValueError(
                    f"Step {n}: tread depth for {pos} must be between 0 "
                    "and 32/32\".")
        minimum = (MIN_TREAD_STEER if unit_layouts.is_steer(pos)
                   else MIN_TREAD_OTHER)
        below = tread is not None and tread < minimum
        # ';' separa ítems de defecto (defectGroups.items): no puede ir en
        # la nota que termina en el detalle.
        note = str(item.get("note", "")).strip().replace(";", ",")[:200]
        rated[pos] = {"pos": pos, "rating": "bad" if below else rating,
                      "tread": tread, "note": note, "below_min": below}
    if st.required:
        missing = [p for p in order if p not in rated]
        if missing:
            more = "…" if len(missing) > 4 else ""
            raise ValueError(
                f"Step {n} ({st.label}): rate every tire — "
                f"{len(missing)} left ({', '.join(missing[:4])}{more}).")
    return [rated[p] for p in order if p in rated]


def _verdict(st: WalkaroundStep, r: dict) -> str:
    """El veredicto que vale para un paso: solo los de revisar ('check') y
    de foto ('photo') tienen OK o Defect. En la firma y en la lectura se
    ignora (no dan defectos: la foto de la firma no pasa a un defecto)."""
    if st.type not in ("check", "photo"):
        return ""
    return str(r.get("verdict", "")).strip()


def _validate(steps: list[WalkaroundStep], by_id: dict[int, dict],
              photo_counts: dict[int, int]) -> dict[int, list[dict]]:
    """Fail-first: el primer paso inválido corta el submit entero con el
    número de paso en el mensaje (el driver ve exactamente qué le falta).
    Devuelve las llantas normalizadas de cada paso 'tires'."""
    tires_by_step: dict[int, list[dict]] = {}
    for st in steps:
        r = by_id.get(st.id, {})
        verdict = _verdict(st, r)
        value = str(r.get("value", "")).strip()
        n = st.pos + 1
        if st.type == "tires":
            tires_by_step[st.id] = _clean_tires(st, r.get("tires"), n)
            continue
        if st.type in ("check", "photo"):
            if st.required and verdict not in VERDICTS:
                raise ValueError(f"Step {n} ({st.label}): mark OK or Defect.")
            if verdict and verdict not in VERDICTS:
                raise ValueError(f"Step {n}: bad verdict '{verdict}'.")
        if st.type == "photo" and st.required \
                and photo_counts.get(st.id, 0) == 0:
            raise ValueError(f"Step {n} ({st.label}): a photo is required.")
        if st.type == "read" and st.required:
            try:
                reading = float(value)
                if not math.isfinite(reading) or reading <= 0:
                    raise ValueError
            except (TypeError, ValueError):
                raise ValueError(
                    f"Step {n} ({st.label}): enter a valid reading.")
        if st.type == "sign" and st.required \
                and photo_counts.get(st.id, 0) == 0:
            raise ValueError(f"Step {n} ({st.label}): signature is missing.")
        if verdict == "defect" and not str(r.get("note", "")).strip():
            raise ValueError(
                f"Step {n} ({st.label}): describe the defect (note).")
    return tires_by_step


def _tire_defect_detail(t: dict) -> str:
    """'Tires - 2LI: bad, 3/32" (below DOT minimum) — nota'. El prefijo
    'Tires - ' es la categoría que ubica el defecto en el diagrama."""
    detail = f"Tires - {t['pos']}: bad"
    if t["tread"] is not None:
        detail += f', {t["tread"]}/32"'
    if t["below_min"]:
        detail += " (below DOT minimum)"
    if t["note"]:
        detail += f" — {t['note']}"
    return detail


def _step_detail(st: WalkaroundStep) -> tuple[str, str]:
    """(detalle, categoría) del defecto de un paso. Con categoría (la del
    paso, o la del formulario por defecto en las corridas de antes de la
    fase 2a): "<categoría> - <etiqueta>: <nota>", que la web ubica en el
    diagrama. Sin categoría queda como antes: "<etiqueta> — <nota>".
    Sin ';' (la web parte el detalle en ítems por ';', como en las notas de
    las llantas): el paso guarda la nota tal como se escribió."""
    category = workflows.step_category(st.type, st.label, st.category or "")
    label = (st.label or "").replace(";", ",")
    note = (st.note or "").replace(";", ",")
    if category:
        detail = f"{category} - {label}"
        return (f"{detail}: {note}" if note else detail), category
    return (f"{label} — {note}" if note else label), ""


def _signed(steps: list[WalkaroundStep], photo_counts: dict[int, int]) -> bool:
    """La corrida tiene la foto de cada firma obligatoria y al menos una
    firma. Una corrida sin paso de firma (abierta antes de la fase 2a) se
    envía igual, con signed=false."""
    signs = [st for st in steps if st.type == "sign"]
    has = [photo_counts.get(st.id, 0) > 0 for st in signs]
    return any(has) and all(h for st, h in zip(signs, has) if st.required)


def _replay(session, run: Walkaround) -> dict:
    """El resultado de una corrida ya enviada: lo que devuelve un reenvío
    (corte de red, doble toque), con el mismo dvir_id y sin tocar nada."""
    out = _run_dict(session, run)
    out["odometer_logged"] = False
    out["already_submitted"] = True
    return out


def _after_conflict(session, run: Walkaround) -> dict:
    """El envío chocó con el índice único de dvir.walkaround_id: la corrida
    ya tiene un DVIR. Se deshace todo, la toma de la corrida incluida, y se
    mira cómo quedó: si otro envío la terminó, su resultado; si sigue
    abierta, 409 (ese DVIR no se pisa ni se duplica)."""
    session.rollback()
    session.refresh(run)
    if run.status == "submitted":
        return _replay(session, run)
    if run.status != "in_progress":
        raise _closed(run.status)
    raise RunError("This inspection already has a DVIR.", 409)


def _materialize(session, run: Walkaround, steps: list[WalkaroundStep],
                 tires_by_step: dict[int, list[dict]],
                 photo_counts: dict[int, int], *, unit_kind: str,
                 company: str, tz, now: datetime,
                 actor_id: int | None) -> None:
    """El DVIR de la corrida, sus defectos y las fotos bloqueadas, dentro
    de la transacción del envío (el caller hace el commit)."""
    reading = next((v for v in (_reading(st.value) for st in steps
                                if st.type == "read") if v), None)
    dv = dvirs.new_for_run(
        session, run, unit_kind=unit_kind,
        signed=_signed(steps, photo_counts), odometer=reading,
        company=company, tz=tz, actor_id=actor_id)

    # Materializar defectos: una fila REAL en `defect` por paso fallado.
    # Denormalizada como las importadas (company/fecha/driver/unit) para
    # que fluya por Defects → WO sin caso especial. block_id NULL +
    # source 'walkaround' = su certificado de origen. Desde la fase 2a
    # cuelga de su DVIR y la fecha es el día de la flota (fleet_tz), no
    # el del server.
    day = dv.fleet_day
    label = f"{day.month}.{day.day}"
    created: list[int] = []

    def _defect(detail: str, step: WalkaroundStep, category: str,
                tire_pos: str = "") -> Defect:
        d = Defect(org_id=run.org_id, block_id=None, source="walkaround",
                   company=run.company, block_date=day,
                   date_label=label, driver=run.driver, unit=run.unit,
                   unit_kind=unit_kind,
                   dvir_type="Pre-trip (walkaround)", status="open",
                   detail=detail, mechanic="", mechanic_notes="",
                   dvir_id=dv.id, walkaround_step_id=step.id,
                   category=category, tire_pos=tire_pos,
                   opened_at=dv.signed_at)
        session.add(d)
        session.flush()
        created.append(d.id)
        return d

    for st in steps:
        if st.type == "tires":
            # Historial por llanta + un defecto por cada 'bad'. Las
            # fotos del paso siguen al primer defecto de llanta.
            photos_moved = False
            for t in tires_by_step.get(st.id, []):
                session.add(WalkaroundTire(
                    walkaround_id=run.id, step_id=st.id, unit=run.unit,
                    position=t["pos"], rating=t["rating"],
                    tread_32nds=t["tread"], note=t["note"],
                    recorded_at=now))
                if t["rating"] != "bad":
                    continue
                d = _defect(_tire_defect_detail(t), st,
                            workflows.TIRES_CATEGORY, t["pos"])
                if not photos_moved:
                    evidence.reparent("walkstep", st.id, "defect", d.id,
                                      session=session)
                    photos_moved = True
            continue
        if st.verdict != "defect":
            continue
        detail, category = _step_detail(st)
        d = _defect(detail, st, category)
        # Misma sesión: una segunda sesión de escritura deadlockea
        # SQLite contra la transacción abierta de este submit.
        evidence.reparent("walkstep", st.id, "defect", d.id,
                          session=session)

    dvirs.finish(dv, len(created))
    # Fase 2b: las fotos de la corrida (firma y pasos OK incluidos, y
    # las que pasaron a sus defectos) quedan como parte del DVIR.
    evidence.lock_run_photos(session, [s.id for s in steps], created)
    run.status = "submitted"
    run.submitted_at = now
    run.defects_created = len(created)


def submit(run_id: int, results: list[dict],
           actor_id: int | None = None) -> dict:
    """Valida y materializa la corrida. Devuelve el resumen final, con el
    `dvir_id` del DVIR que nace.

    Idempotente (fase 2a): un UPDATE condicional (in_progress -> submitted)
    toma la corrida dentro de la transacción; si ya estaba enviada, devuelve
    el mismo resumen y el mismo dvir_id (`already_submitted`), y dos envíos
    a la vez no dan un 500 (el segundo espera al primero y devuelve lo
    mismo). Si la validación falla no queda nada: la toma se deshace con el
    resto. RunError con status: 404, 403 (corrida de otro) o 409
    (cancelada, abandonada, o con un DVIR que ya existe: el índice único de
    dvir.walkaround_id); ValueError (400) si falta algo."""
    by_id = {int(r.get("step_id", 0)): r for r in (results or [])}
    # Lo que se lee de la config del taller, antes de abrir la escritura.
    tz = org_config.fleet_tz()
    company = dvirs.default_company()
    with SessionLocal() as session:
        run = session.get(Walkaround, run_id)
        if run is None:
            raise _not_found()
        _check_owner(run, actor_id)
        if run.status == "submitted":
            return _replay(session, run)
        if _expire_if_stale(session, run):
            session.commit()
        if run.status != "in_progress":
            raise _closed(run.status)
        now = datetime.now()
        taken = session.execute(
            update(Walkaround)
            .where(Walkaround.id == run.id,
                   Walkaround.status == "in_progress")
            .values(status="submitted", submitted_at=now)
            .execution_options(synchronize_session=False)).rowcount == 1
        if not taken:
            # Otro envío (o una cancelación) ganó: se mira cómo quedó.
            session.rollback()
            session.refresh(run)
            if run.status == "submitted":
                return _replay(session, run)
            raise _closed(run.status)
        steps = session.scalars(
            select(WalkaroundStep)
            .where(WalkaroundStep.walkaround_id == run.id)
            .order_by(WalkaroundStep.pos)).all()
        # Las fotos se cuentan en esta misma transacción (una firma que se
        # quitó con "Redact" no cuenta).
        photo_counts = evidence.counts("walkstep", [s.id for s in steps],
                                       session=session)
        tires_by_step = _validate(steps, by_id, photo_counts)
        # El tipo de unidad sale del layout (antes todo defecto nacía como
        # 'truck', también los de un tráiler).
        unit_kind = ("trailer" if _layout_of(run, steps)["kind"] == "trailer"
                     else "truck")

        # Persistir resultados en los pasos (el snapshot queda completo).
        for st in steps:
            r = by_id.get(st.id, {})
            if st.type == "tires":
                # `value` conserva el layout snapshoteado; verdict y note
                # resumen el mapa para la revisión y el historial.
                tires = tires_by_step.get(st.id, [])
                bad = sum(1 for t in tires if t["rating"] == "bad")
                fair = sum(1 for t in tires if t["rating"] == "fair")
                st.verdict = ("defect" if bad else "ok") if tires else ""
                st.note = (f"{len(tires)} rated · {bad} bad · {fair} fair"
                           if tires else "")
                continue
            st.verdict = _verdict(st, r)[:8]
            st.value = str(r.get("value", "")).strip()[:40]
            st.note = str(r.get("note", "")).strip()[:300]

        try:
            _materialize(session, run, steps, tires_by_step, photo_counts,
                         unit_kind=unit_kind, company=company, tz=tz,
                         now=now, actor_id=actor_id)
            session.commit()
        except IntegrityError:
            # Respaldo: el índice único de dvir.walkaround_id salta en el
            # INSERT del DVIR (al hacer flush, no en el commit).
            return _after_conflict(session, run)

        # Odómetro DESPUÉS del commit del run: log_reading maneja su propia
        # sesión y es idempotente por día — si falla no debe deshacer la
        # corrida (el dato del walkaround vale más que la lectura), ni
        # convertir en error un envío que ya quedó guardado.
        odo_logged = False
        for st in steps:
            miles = _reading(st.value) if st.type == "read" else None
            if miles is None:
                continue
            try:
                odo_logged = odometer.log_reading(
                    run.unit, "", miles) is not None
            except Exception:  # noqa: BLE001 — la corrida ya está guardada
                odo_logged = False
        out = _run_dict(session, run)
        out["odometer_logged"] = odo_logged
        out["already_submitted"] = False
        return out


def latest_tires(unit: str, scan: int = 500) -> dict[str, dict]:
    """Última calificación de cada posición de la unidad (diagrama del
    perfil). Mira las `scan` filas más nuevas: alcanza de sobra (un pre-trip
    son ~10 llantas) sin recorrer años de historial."""
    unit = (unit or "").strip()
    out: dict[str, dict] = {}
    if not unit:
        return out
    with SessionLocal() as session:
        rows = session.scalars(
            select(WalkaroundTire).where(WalkaroundTire.unit == unit)
            .order_by(WalkaroundTire.recorded_at.desc(),
                      WalkaroundTire.id.desc())
            .limit(scan)).all()
    for t in rows:
        if t.position in out:
            continue
        out[t.position] = {
            "rating": t.rating, "tread": t.tread_32nds, "note": t.note,
            "at": t.recorded_at.isoformat(),
            "walkaround_id": t.walkaround_id,
        }
    return out


def recent(limit: int = 8, user_id: int | None = None,
           include_closed: bool = True) -> list[dict]:
    """Últimas corridas para la pantalla de inicio (quién inspeccionó qué).
    Con `user_id`, solo las de ese usuario (historial del chofer). Antes de
    listar, las abiertas hace más de 24 h pasan a 'abandoned' (V3). Sin
    `include_closed`, solo las abiertas y las enviadas: la lista vieja de
    la web muestra como "in progress" todo lo que no es 'submitted'."""
    abandon_stale()
    with SessionLocal() as session:
        q = select(Walkaround)
        if user_id is not None:
            q = q.where(Walkaround.user_id == user_id)
        if not include_closed:
            q = q.where(Walkaround.status.in_(("in_progress", "submitted")))
        runs = session.scalars(
            q.order_by(Walkaround.id.desc()).limit(limit)).all()
        ids = [r.id for r in runs]
        dvir_of = dict(session.execute(
            select(Dvir.walkaround_id, Dvir.id)
            .where(Dvir.walkaround_id.in_(ids))).all()) if ids else {}
        return [{
            "id": r.id, "unit": r.unit, "driver": r.driver,
            "status": r.status, "started_at": r.started_at.isoformat(),
            "submitted_at": (r.submitted_at.isoformat()
                             if r.submitted_at else None),
            "defects_created": r.defects_created,
            "dvir_id": dvir_of.get(r.id),
            "user_id": r.user_id,
        } for r in runs]
