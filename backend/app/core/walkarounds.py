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
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import select

from ..db import (
    Defect, SessionLocal, Walkaround, WalkaroundStep, WalkaroundTire,
)
from . import evidence, odometer, unit_layouts, workflows

VERDICTS = ("ok", "defect")
TIRE_RATINGS = ("good", "fair", "bad")
# Banda mínima legal (FMCSA 49 CFR 393.75): menos de 4/32" en dirección o de
# 2/32" en el resto deja la llanta fuera de servicio → se califica 'bad'
# aunque el driver haya marcado otra cosa.
MIN_TREAD_STEER = 4
MIN_TREAD_OTHER = 2


def _step_dict(st: WalkaroundStep, photos: int = 0,
               tires: list[dict] | None = None) -> dict:
    out = {"id": st.id, "pos": st.pos, "type": st.type, "label": st.label,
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
    return {
        "id": run.id, "unit": run.unit, "driver": run.driver,
        "company": run.company, "workflow_name": run.workflow_name,
        "status": run.status, "started_at": run.started_at.isoformat(),
        "submitted_at": (run.submitted_at.isoformat()
                         if run.submitted_at else None),
        "defects_created": run.defects_created,
        "layout": _layout_of(run, steps),
        "steps": [_step_dict(s, counts.get(s.id, 0), by_step.get(s.id))
                  for s in steps],
    }


def start(unit: str, driver: str, company: str = "", kind: str = "",
          unit_type: str = "", subtype: str = "",
          user_id: int | None = None) -> dict:
    """Arranca una corrida: snapshot del workflow activo → walkaround +
    walkaround_step. kind/unit_type/subtype son pistas del fleet para el
    layout por defecto de la unidad; `user_id` es quién la arranca (v2.23:
    el chofer de la app solo ve las suyas). ValueError si faltan datos o no
    hay workflow."""
    unit = (unit or "").strip()
    driver = (driver or "").strip()
    if not unit:
        raise ValueError("Pick a unit first.")
    if not driver:
        raise ValueError("Enter the driver's name.")
    wf = workflows.active_workflow()
    if wf is None or not wf["steps"]:
        raise ValueError(
            "No active workflow. Build one in Driver Workflows first.")
    layout_id = unit_layouts.layout_for(unit, kind, unit_type, subtype)["id"]
    with SessionLocal() as session:
        run = Walkaround(unit=unit[:64], driver=driver[:128],
                         company=(company or "").strip()[:64],
                         workflow_id=wf["id"], workflow_name=wf["name"][:80],
                         status="in_progress", started_at=datetime.now(),
                         user_id=user_id)
        session.add(run)
        session.flush()
        for st in wf["steps"]:
            session.add(WalkaroundStep(
                walkaround_id=run.id, pos=st["pos"], type=st["type"],
                label=st["label"], required=st["required"],
                # Snapshot del layout de ejes para el mapa de llantas.
                value=layout_id if st["type"] == "tires" else ""))
        session.commit()
        return _run_dict(session, run)


def get(run_id: int) -> dict | None:
    with SessionLocal() as session:
        run = session.get(Walkaround, run_id)
        return None if run is None else _run_dict(session, run)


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


def _validate(steps: list[WalkaroundStep], by_id: dict[int, dict],
              photo_counts: dict[int, int]) -> dict[int, list[dict]]:
    """Fail-first: el primer paso inválido corta el submit entero con el
    número de paso en el mensaje (el driver ve exactamente qué le falta).
    Devuelve las llantas normalizadas de cada paso 'tires'."""
    tires_by_step: dict[int, list[dict]] = {}
    for st in steps:
        r = by_id.get(st.id, {})
        verdict = str(r.get("verdict", "")).strip()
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
                if float(value) <= 0:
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


def submit(run_id: int, results: list[dict]) -> dict:
    """Valida y materializa la corrida. Devuelve el resumen final."""
    by_id = {int(r.get("step_id", 0)): r for r in (results or [])}
    with SessionLocal() as session:
        run = session.get(Walkaround, run_id)
        if run is None:
            raise ValueError("Walkaround not found.")
        if run.status != "in_progress":
            raise ValueError("This walkaround was already submitted.")
        steps = session.scalars(
            select(WalkaroundStep)
            .where(WalkaroundStep.walkaround_id == run.id)
            .order_by(WalkaroundStep.pos)).all()
        photo_counts = evidence.counts("walkstep", [s.id for s in steps])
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
            st.verdict = str(r.get("verdict", "")).strip()[:8]
            st.value = str(r.get("value", "")).strip()[:40]
            st.note = str(r.get("note", "")).strip()[:300]

        # Materializar defectos: una fila REAL en `defect` por paso fallado.
        # Denormalizada como las importadas (company/fecha/driver/unit) para
        # que fluya por Defects → WO sin caso especial. block_id NULL +
        # source 'walkaround' = su certificado de origen.
        today = date.today()
        now = datetime.now()
        label = f"{today.month}.{today.day}"
        created = 0

        def _defect(detail: str) -> Defect:
            d = Defect(block_id=None, source="walkaround",
                       company=run.company, block_date=today,
                       date_label=label, driver=run.driver, unit=run.unit,
                       unit_kind=unit_kind,
                       dvir_type="Pre-trip (walkaround)", status="open",
                       detail=detail, mechanic="", mechanic_notes="")
            session.add(d)
            session.flush()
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
                    d = _defect(_tire_defect_detail(t))
                    if not photos_moved:
                        evidence.reparent("walkstep", st.id, "defect", d.id,
                                          session=session)
                        photos_moved = True
                    created += 1
                continue
            if st.verdict != "defect":
                continue
            d = _defect(f"{st.label} — {st.note}" if st.note else st.label)
            # Misma sesión: una segunda sesión de escritura deadlockea
            # SQLite contra la transacción abierta de este submit.
            evidence.reparent("walkstep", st.id, "defect", d.id,
                              session=session)
            created += 1

        run.status = "submitted"
        run.submitted_at = datetime.now()
        run.defects_created = created
        session.commit()

        # Odómetro DESPUÉS del commit del run: log_reading maneja su propia
        # sesión y es idempotente por día — si falla no debe deshacer la
        # corrida (el dato del walkaround vale más que la lectura).
        odo_logged = False
        for st in steps:
            if st.type == "read" and st.value:
                try:
                    odo_logged = odometer.log_reading(
                        run.unit, "", int(float(st.value))) is not None
                except (TypeError, ValueError):
                    odo_logged = False
        out = _run_dict(session, run)
        out["odometer_logged"] = odo_logged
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


def recent(limit: int = 8, user_id: int | None = None) -> list[dict]:
    """Últimas corridas para la pantalla de inicio (quién inspeccionó qué).
    Con `user_id`, solo las de ese usuario (historial del chofer)."""
    with SessionLocal() as session:
        q = select(Walkaround)
        if user_id is not None:
            q = q.where(Walkaround.user_id == user_id)
        runs = session.scalars(
            q.order_by(Walkaround.id.desc()).limit(limit)).all()
        return [{
            "id": r.id, "unit": r.unit, "driver": r.driver,
            "status": r.status, "started_at": r.started_at.isoformat(),
            "submitted_at": (r.submitted_at.isoformat()
                             if r.submitted_at else None),
            "defects_created": r.defects_created,
        } for r in runs]
