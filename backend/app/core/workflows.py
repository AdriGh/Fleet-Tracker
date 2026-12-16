# -*- coding: utf-8 -*-
"""Workflows de inspección del driver (v2.15 — elemento 03 del board).

Cada flota inspecciona distinto (reefer, flatbed, tanker): acá el manager
ARMA el pre-trip de SU flota — pasos tipados (check|photo|read|sign), foto
exigida, obligatoriedad, orden — y el editor muestra en vivo lo que el
driver va a recibir en el teléfono. UN workflow ACTIVO por organización:
el driver no elige, recibe EL pre-trip de su flota. El walkaround PWA
(v2.16) consumirá `active_workflow()` vía GET /api/workflows/active.

Persistencia en `workflow` + `workflow_step` (org-scoped; el aislamiento
por tenant lo hacen los eventos ORM de db.py, igual que el resto). El
guardado es REPLACE-ALL transaccional: el editor manda la lista completa
de pasos y acá se reescribe con pos secuencial — sin diffs finos; un
workflow es chico (decenas de pasos, no miles) y así lo guardado es
exactamente lo que el manager vio en el preview.
"""

from __future__ import annotations

import threading
from datetime import datetime

from sqlalchemy import delete, func, select

from ..db import Organization, SessionLocal, Workflow, WorkflowStep
from . import tenant

# La siembra del Pre-trip revisa y después inserta. Desde que la piden
# también el walkaround de la web y el de la app del chofer, dos pedidos a
# la vez de un taller nuevo (dos choferes a primera hora) sembraban dos
# "Pre-trip" activos. Dentro del proceso la serializa este lock; entre
# procesos (Postgres), el bloqueo de la fila del taller (_lock_shop).
_SEED_LOCK = threading.Lock()

# Tipos de paso. Cerrado a propósito: el walkaround (v2.16) renderiza cada
# type con una UI concreta (checkbox / cámara / input numérico / firma /
# mapa de llantas); un type desconocido sería un paso que el driver no puede
# completar. 'tires' (v2.21): el driver califica cada llanta de la unidad
# sobre su diagrama (core/unit_layouts.py).
STEP_TYPES = ("check", "photo", "read", "sign", "tires")

# Categorías del diagrama de la unidad (fase 2a de la fusión DVIR +
# walkaround): las mismas llaves que mapean a una zona en
# frontend/src/truckZones.ts (camión y tráiler). El defecto de un paso nace
# como "<categoría> - <etiqueta>: <nota>" y la web lo pinta en su zona.
# Cerrada a propósito: una categoría que la web no conoce no pinta nada.
CATEGORIES: tuple[str, ...] = (
    "Air Conditioner", "Air Lines", "Brake Connections", "Brakes",
    "Coupling Devices", "Doors", "Engine", "Exhaust", "Fluid Levels",
    "Landing Gear", "Lights", "Lights, Front", "Lights, Rear", "Mirrors",
    "Oil Pressure", "Rear End", "Reflectors", "Roof", "Suspension",
    "Tire Chains", "Tires", "Transmission", "Wheels Rims", "Windows",
    "Windshield Clean, Intact", "Windshield Wiper Fluid",
    "Windshield Wipers",
)
_CATEGORY_BY_KEY = {c.lower(): c for c in CATEGORIES}
TIRES_CATEGORY = "Tires"

# Etiquetas del formulario por defecto -> su categoría. Las llaves son las
# etiquetas ya guardadas en pasos y defectos viejos (las lee también
# app_defects al traducir lo viejo): si el formulario cambia, se agregan,
# no se reemplazan.
DEFAULT_CATEGORIES = {
    "lights & reflectors": "Lights",
    "tires & wheels": "Tires",
    "coupling & air lines": "Air Lines",
}

# Seed del primer workflow del tenant: un pre-trip genérico REAL (luces,
# llantas, acople, odómetro, firma) — el manager edita sobre algo que ya
# funciona en vez de mirar un editor vacío.
_DEFAULT_NAME = "Pre-trip"
_DEFAULT_STEPS = [
    {"type": "photo", "label": "Lights & reflectors", "required": True,
     "category": "Lights"},
    {"type": "tires", "label": "Tires & wheels", "required": True,
     "category": TIRES_CATEGORY},
    {"type": "check", "label": "Coupling & air lines", "required": True,
     "category": "Air Lines"},
    {"type": "read", "label": "Odometer reading", "required": False,
     "category": ""},
    {"type": "sign", "label": "Driver signature", "required": True,
     "category": ""},
]
# El paso de firma que start() agrega a la copia de un formulario que no
# tiene ninguno obligatorio (fase 2a).
SIGN_STEP = {"type": "sign", "label": "Driver signature", "required": True,
             "category": ""}


def default_category(label: str) -> str:
    """La categoría de una etiqueta del formulario por defecto, o ''."""
    return DEFAULT_CATEGORIES.get((label or "").strip().lower(), "")


def step_category(stype: str, label: str, category: str = "") -> str:
    """La categoría que vale para un paso: las llantas siempre "Tires", la
    firma y la lectura ninguna, y el resto la suya o, si no tiene (pasos
    guardados antes de la fase 2a o desde un editor que no la manda), la
    del formulario por defecto para su etiqueta."""
    if stype == "tires":
        return TIRES_CATEGORY
    if stype in ("sign", "read"):
        return ""
    return category or default_category(label)


def clean_category(raw, stype: str) -> str:
    """La categoría de un paso, con la grafía de CATEGORIES (sin importar
    mayúsculas). Las llantas siempre son "Tires" (su defecto ya empieza con
    "Tires - <posición>") y la firma y la lectura no tienen (no dan
    defectos). ValueError si no es una de la lista."""
    if stype == "tires":
        return TIRES_CATEGORY
    if stype in ("sign", "read"):
        return ""
    text = " ".join(str(raw or "").split())
    if not text:
        return ""
    found = _CATEGORY_BY_KEY.get(text.lower())
    if found is None:
        raise ValueError(f"unknown category '{text[:40]}'")
    return found


def _steps_of(session, wid: int) -> list[dict]:
    rows = session.scalars(
        select(WorkflowStep).where(WorkflowStep.workflow_id == wid)
        .order_by(WorkflowStep.pos)).all()
    return [{"id": st.id, "pos": st.pos, "type": st.type,
             "label": st.label, "required": st.required,
             "category": st.category or ""} for st in rows]


def _wf_dict(session, wf: Workflow) -> dict:
    return {
        "id": wf.id, "name": wf.name, "active": wf.active,
        "updated_at": wf.updated_at.isoformat(),
        "steps": _steps_of(session, wf.id),
    }


def _clean_steps(raw: list | None) -> list[dict]:
    """Valida y normaliza los pasos del payload. ValueError con mensaje
    claro (el editor lo muestra tal cual en el toast).

    Fase 2a: cada paso puede traer su `category` (CATEGORIES) y el
    formulario necesita al menos un paso de firma obligatorio: sin firma no
    hay DVIR. Un paso que no la trae (None: el editor de antes no la
    conoce) queda con category None y save_workflow le deja la que ya
    tenía; '' la borra."""
    steps = []
    for i, s in enumerate(raw or [], start=1):
        stype = str((s or {}).get("type", "")).strip()
        if stype not in STEP_TYPES:
            raise ValueError(
                f"Step {i}: unknown type '{stype}'. "
                f"Use one of: {', '.join(STEP_TYPES)}.")
        label = str((s or {}).get("label", "")).strip()
        if not label:
            raise ValueError(f"Step {i}: label can't be empty.")
        raw_category = (s or {}).get("category")
        try:
            category = (None if raw_category is None
                        and stype not in ("tires", "sign", "read")
                        else clean_category(raw_category, stype))
        except ValueError as exc:
            raise ValueError(f"Step {i}: {exc}. Pick one from the list.")
        steps.append({"type": stype, "label": label[:120],
                      "required": bool((s or {}).get("required", False)),
                      "category": category})
    if not steps:
        raise ValueError("A workflow needs at least one step.")
    if not any(st["type"] == "sign" and st["required"] for st in steps):
        raise ValueError("The form needs a required signature step: "
                         "without it there's no DVIR.")
    return steps


def _has_workflows(s) -> bool:
    # EXISTS por entidad, no count() de columnas: el filtro multi-tenant
    # (with_loader_criteria de OrgScoped) aplica a selects de entidad; un
    # count() lo esquivaría y contaría workflows de OTROS tenants — un
    # tenant nuevo jamás sembraría su Pre-trip (mismo porqué que en
    # setup_status.py).
    return s.scalars(select(Workflow).limit(1)).first() is not None


def _lock_shop(org_id: int):
    """SELECT que bloquea la fila del taller hasta el commit: dos siembras
    del mismo taller en procesos distintos esperan una a la otra. En
    Postgres es FOR NO KEY UPDATE (no frena las FK de las demás
    escrituras del taller); en SQLite no hace nada (ahí alcanza el lock)."""
    return (select(Organization.id).where(Organization.id == org_id)
            .with_for_update(key_share=True))


def ensure_default() -> None:
    """Siembra el primer workflow del tenant (idempotente): si la org no
    tiene NINGUNO, crea el "Pre-trip" genérico y lo deja ACTIVO — así el
    editor nunca abre vacío y /workflows/active responde desde el día uno.
    Una sola vez aunque lleguen varios pedidos a la vez (_SEED_LOCK)."""
    with SessionLocal() as s:
        if _has_workflows(s):       # lo de siempre: rápido y sin bloquear
            return
    org = tenant.get_current_org()
    with _SEED_LOCK, SessionLocal() as s:
        if org is not None:
            s.execute(_lock_shop(org))
        # Otra vez, ya con el lock: otro pedido pudo sembrar mientras tanto.
        if _has_workflows(s):
            return
        wf = Workflow(name=_DEFAULT_NAME, active=True,
                      updated_at=datetime.now())
        s.add(wf)
        s.flush()
        for pos, st in enumerate(_DEFAULT_STEPS):
            s.add(WorkflowStep(workflow_id=wf.id, pos=pos, **st))
        s.commit()


def list_workflows() -> list[dict]:
    """Resúmenes para el selector del editor (sin los pasos)."""
    with SessionLocal() as s:
        wfs = s.scalars(select(Workflow).order_by(Workflow.id)).all()
        counts = dict(s.execute(
            select(WorkflowStep.workflow_id, func.count())
            .group_by(WorkflowStep.workflow_id)).all())
        return [{"id": w.id, "name": w.name, "active": w.active,
                 "n_steps": counts.get(w.id, 0),
                 "updated_at": w.updated_at.isoformat()} for w in wfs]


def get_workflow(wid: int) -> dict | None:
    """El workflow con sus pasos ordenados por pos, o None si no existe."""
    with SessionLocal() as s:
        wf = s.scalars(select(Workflow).where(Workflow.id == wid)).first()
        return None if wf is None else _wf_dict(s, wf)


def save_workflow(wid: int | None, payload: dict) -> dict:
    """Crea (wid None) o reemplaza nombre+pasos de un workflow.

    Replace-all en UNA transacción: se borran las hijas y se reinsertan con
    pos secuencial (0..n-1). Si algo del payload no valida, el ValueError
    corta ANTES de tocar la base — nunca queda un workflow a medias.

    Un paso que llega sin `category` (el editor web de antes de la fase 2a
    manda solo tipo, etiqueta y obligatorio) conserva la del paso guardado
    con el mismo tipo y la misma etiqueta: guardar desde ese editor no
    borra las categorías."""
    name = str((payload or {}).get("name", "")).strip()
    if not name:
        raise ValueError("The workflow needs a name.")
    steps = _clean_steps((payload or {}).get("steps"))
    with SessionLocal() as s:
        kept: dict[tuple[str, str], str] = {}
        if wid is None:
            wf = Workflow(name=name[:80], active=False,
                          updated_at=datetime.now())
            s.add(wf)
            s.flush()
        else:
            wf = s.scalars(select(Workflow).where(Workflow.id == wid)).first()
            if wf is None:
                raise ValueError("Workflow not found.")
            for old in _steps_of(s, wf.id):
                kept.setdefault((old["type"], old["label"]), old["category"])
            wf.name = name[:80]
            wf.updated_at = datetime.now()
            s.execute(delete(WorkflowStep)
                      .where(WorkflowStep.workflow_id == wf.id))
        for pos, st in enumerate(steps):
            if st["category"] is None:
                st = {**st, "category": kept.get((st["type"], st["label"]),
                                                 "")}
            s.add(WorkflowStep(workflow_id=wf.id, pos=pos, **st))
        s.commit()
        return _wf_dict(s, wf)


def set_active(wid: int) -> None:
    """Activa `wid` y desactiva el resto — el invariante es UN activo por
    org (el walkaround no puede recibir dos pre-trips)."""
    with SessionLocal() as s:
        wf = s.scalars(select(Workflow).where(Workflow.id == wid)).first()
        if wf is None:
            raise ValueError("Workflow not found.")
        for other in s.scalars(select(Workflow)).all():
            other.active = (other.id == wid)
        s.commit()


def delete_workflow(wid: int) -> None:
    """Borra el workflow y sus pasos. Prohibido borrar el ÚNICO (la flota
    quedaría sin pre-trip que darle al driver). Si el borrado era el activo,
    se activa otro: el invariante 'un activo' se sostiene solo."""
    with SessionLocal() as s:
        wfs = s.scalars(select(Workflow).order_by(Workflow.id)).all()
        target = next((w for w in wfs if w.id == wid), None)
        if target is None:
            raise ValueError("Workflow not found.")
        if len(wfs) == 1:
            raise ValueError("Can't delete the only workflow. "
                             "Create another one first.")
        was_active = target.active
        s.execute(delete(WorkflowStep)
                  .where(WorkflowStep.workflow_id == wid))
        s.delete(target)
        if was_active:
            fallback = next(w for w in wfs if w.id != wid)
            fallback.active = True
        s.commit()


def active_workflow() -> dict | None:
    """El workflow ACTIVO con sus pasos ordenados (lo consume el walkaround,
    en la web y en la app del chofer).

    Si la org no tiene NINGUNO, siembra el "Pre-trip" genérico antes de
    contestar: un taller nuevo arranca su primera inspección sin pasar por
    Form. ensure_default no toca a quien ya tiene alguno. Sin tenant en el
    contexto no siembra (la fila quedaría sin org) y devuelve None si no hay
    activo, como antes."""
    with SessionLocal() as s:
        wf = s.scalars(select(Workflow).where(Workflow.active)
                       .order_by(Workflow.id)).first()
        if wf is not None:
            return _wf_dict(s, wf)
    if tenant.get_current_org() is None:
        return None
    ensure_default()
    with SessionLocal() as s:
        wf = s.scalars(select(Workflow).where(Workflow.active)
                       .order_by(Workflow.id)).first()
        return None if wf is None else _wf_dict(s, wf)
