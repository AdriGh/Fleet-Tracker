# -*- coding: utf-8 -*-
"""Evidencia fotográfica de defectos y Work Orders (v2.14 — elemento 01).

Hoy un defecto es una línea de texto: con foto, el mecánico sabe qué va a
encontrar antes de abrir el capó, y la WO cierra con prueba visual
(antes/después) que sirve para warranty y disputas con el shop externo.

Mismo patrón que unit_photos/unitdocs — archivo en
`backend/uploads/evidence/` (gitignored) y metadata en `evidence_photo` —
con DOS diferencias deliberadas:
  - VARIAS fotos por padre conviven (subir NO reemplaza): el driver saca
    2-3 tomas del mismo defecto y todas suman contexto;
  - el dueño es polimórfico (`parent` 'defect'|'wo' + `parent_id`), porque
    la misma galería vive en la fila de defecto y en el drawer de la WO.

Fase 2b de la fusión DVIR + walkaround: las fotos de una corrida enviada
(firma y pasos OK incluidos, y las que pasaron a sus defectos) quedan
`locked`: son parte de un DVIR firmado y borrarlas da 409. Solo un admin
puede quitar una subida por error ("Redact"): se borra el archivo y la
fila queda como lápida con quién, cuándo y por qué, que tampoco se borra.
Las que el taller sube después (antes y después de la OT) se borran como
siempre; las de una corrida abierta, solo quien la arrancó.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import delete, func, or_, select, update

from .. import config
from ..db import (
    Defect, EvidencePhoto, SessionLocal, User, Walkaround, WalkaroundStep,
    WorkOrder, utc_iso,
)

UPLOADS_DIR = config.BACKEND_DIR / "uploads" / "evidence"

# v2.16 suma 'walkstep': la foto que el driver saca DURANTE el walkaround
# cuelga del paso de la corrida; si el paso termina en defecto, el submit la
# re-parenta al defect creado (reparent), y si fue OK queda en el paso como
# prueba de que la inspección ocurrió de verdad.
PARENTS = ("defect", "wo", "walkstep")
# 'report' = la foto del driver al reportar; 'before'/'after' = el par con
# el que la WO documenta el trabajo (alimenta el comparador del drawer).
PHASES = ("report", "before", "after")

ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".webp"}
_MIME = {".jpg": "image/jpeg", ".jpeg": "image/jpeg",
         ".png": "image/png", ".webp": "image/webp"}
MAX_BYTES = 12 * 1024 * 1024          # 12 MB: foto de teléfono moderna entra
MAX_REASON = 200                      # motivo de un "Redact"


class PhotoLocked(Exception):
    """La foto es parte de un DVIR firmado: no se borra (la ruta da 409)."""


class PhotoRedacted(PhotoLocked):
    """La lápida de un "Redact": el registro de quién, cuándo y por qué se
    quitó la foto no se borra (409, como una foto bloqueada)."""


class PhotoForbidden(Exception):
    """La foto es de una corrida abierta de otro usuario (la ruta da 403)."""


class RunClosed(ValueError):
    """La corrida del paso ya no está abierta: no admite fotos (409)."""


class RedactError(ValueError):
    """Un "Redact" que no se puede hacer, con su status HTTP."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def _safe_name(name: str) -> str:
    base = Path(name).name
    return re.sub(r"[^\w.\- ]", "_", base)[:120] or "photo.jpg"


def _photo_dict(p: EvidencePhoto, names: dict | None = None) -> dict:
    """La foto para la API. Una quitada con "Redact" vuelve como lápida
    (`redacted`, quién, cuándo y por qué) para que el DVIR muestre "Photo
    removed by <admin> on <fecha>: <motivo>"; su archivo ya no existe."""
    return {
        "id": p.id, "parent": p.parent, "parent_id": p.parent_id,
        "phase": p.phase, "unit": p.unit, "filename": p.filename,
        "size": p.size, "note": p.note,
        "uploaded_at": p.uploaded_at.isoformat(),
        "locked": bool(p.locked),
        "redacted": p.redacted_at is not None,
        "redacted_at": utc_iso(p.redacted_at),
        "redacted_by": p.redacted_by,
        "redacted_by_name": (names or {}).get(p.redacted_by, ""),
        "redact_reason": p.redact_reason or "",
    }


def _redactor_names(session, rows) -> dict[int, str]:
    ids = {p.redacted_by for p in rows if p.redacted_by}
    if not ids:
        return {}
    return dict(session.execute(
        select(User.id, User.name).where(User.id.in_(ids))).all())


def parent_unit(parent: str, parent_id: int) -> str | None:
    """Unidad del padre ('defect'|'wo'), o None si no existe.

    Las rutas la usan como gate de 404 ANTES de guardar (un id inválido no
    debe dejar archivos huérfanos en disco) y para denormalizar la unidad
    en la foto (filtrar evidencia por unidad sin join)."""
    with SessionLocal() as session:
        if parent == "defect":
            row = session.get(Defect, parent_id)
            return None if row is None else row.unit
        if parent == "wo":
            wo = session.get(WorkOrder, parent_id)
            return None if wo is None else wo.unit
        if parent == "walkstep":
            st = session.get(WalkaroundStep, parent_id)
            if st is None:
                return None
            run = session.get(Walkaround, st.walkaround_id)
            return None if run is None else run.unit
    return None


def reparent(parent_from: str, id_from: int,
             parent_to: str, id_to: int, session=None) -> int:
    """Mueve TODAS las fotos de un padre a otro (solo metadata, el archivo
    no se toca). Lo usa el submit del walkaround: las fotos del paso con
    defecto pasan al defect creado — la evidencia sigue al objeto accionable
    (WO, warranty), no a la corrida. Devuelve cuántas movió.

    `session`: si el caller ya tiene una transacción abierta (el submit del
    walkaround) DEBE pasarla — abrir una segunda sesión de escritura acá
    deadlockea SQLite ("database is locked") porque la primera retiene el
    write-lock hasta su commit. Con session ajena NO se commitea: la
    transacción es del caller."""
    def _move(s) -> int:
        rows = s.scalars(
            select(EvidencePhoto)
            .where(EvidencePhoto.parent == parent_from,
                   EvidencePhoto.parent_id == id_from)).all()
        for p in rows:
            p.parent = parent_to
            p.parent_id = id_to
        return len(rows)

    if session is not None:
        return _move(session)
    with SessionLocal() as own:
        n = _move(own)
        own.commit()
        return n


def save_photo(parent: str, parent_id: int, filename: str, data: bytes,
               phase: str = "report", note: str = "",
               unit: str = "") -> dict:
    """Guarda UNA foto más del padre (las anteriores conviven, no reemplaza)."""
    if parent not in PARENTS:
        raise ValueError("parent must be one of: " + ", ".join(PARENTS))
    if phase not in PHASES:
        # Tolerante a propósito: una fase desconocida no tira la subida a la
        # basura (la foto vale más que el metadato); cae a 'report'.
        phase = "report"
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXT:
        raise ValueError("Unsupported type. Use JPG, PNG or WEBP.")
    if len(data) > MAX_BYTES:
        raise ValueError("Photo is too large (max 12 MB).")
    if not data:
        raise ValueError("Empty file.")
    safe = _safe_name(filename)
    rel = f"{uuid.uuid4().hex[:10]}_{safe}"
    target = UPLOADS_DIR / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    try:
        with SessionLocal() as session:
            if parent == "walkstep":
                _require_open_run(session, parent_id)
            photo = EvidencePhoto(
                parent=parent, parent_id=parent_id, phase=phase,
                unit=unit.strip()[:64], filename=safe, stored=rel,
                size=len(data), note=note.strip()[:200],
                uploaded_at=datetime.now())
            session.add(photo)
            if parent == "walkstep":
                # SQLite no bloquea con FOR UPDATE: un envío pudo terminar
                # entre la revisión de arriba y el INSERT. Ya con el INSERT
                # hecho, nadie más escribe hasta este commit: se mira de
                # nuevo y, si la corrida se cerró, la foto no queda.
                session.flush()
                _require_open_run(session, parent_id)
            session.commit()
            return _photo_dict(photo)
    except Exception:
        # Sin fila no queda archivo suelto en disco.
        target.unlink(missing_ok=True)
        raise


def _lock_run_of_step(session, step_id: int):
    """La corrida del paso, con su fila bloqueada (en Postgres), o None.
    Subir, borrar y enviar bloquean en el mismo orden: primero la corrida,
    después sus fotos. Se lee de nuevo aunque ya esté en la sesión (el
    estado puede haber cambiado desde la primera lectura)."""
    st = session.get(WalkaroundStep, step_id)
    return None if st is None else session.scalars(
        select(Walkaround).where(Walkaround.id == st.walkaround_id)
        .with_for_update()
        .execution_options(populate_existing=True)).first()


def _require_open_run(session, step_id: int) -> None:
    """Fase 2b: una foto de un paso entra solo si su corrida sigue abierta,
    y se revisa en la misma transacción que la guarda, con la fila de la
    corrida bloqueada (en Postgres): un envío o una cancelación que se
    cruza con la subida espera o hace esperar, y la foto nunca queda suelta
    en un DVIR ya firmado. Las rutas ya revisaron dueño y estado antes; esto
    cubre la carrera."""
    run = _lock_run_of_step(session, step_id)
    if run is None:
        raise RunClosed("Walkaround step not found.")
    if run.status != "in_progress":
        raise RunClosed("This walkaround is closed: it doesn't take photos "
                        "anymore.")


def list_photos(parent: str, parent_id: int,
                include_redacted: bool = False) -> list[dict]:
    """Fotos del padre en orden cronológico (la historia se lee de vieja a
    nueva: reporte -> before -> after). Las quitadas con "Redact" no vienen,
    como no cuentan en `counts`: la galería de antes no sabe mostrar una
    lápida (sin archivo y sin borrar). Con `include_redacted`, vienen como
    lápida (el detalle de un DVIR las trae siempre: photos_by_parent)."""
    conds = [EvidencePhoto.parent == parent,
             EvidencePhoto.parent_id == parent_id]
    if not include_redacted:
        conds.append(EvidencePhoto.redacted_at.is_(None))
    with SessionLocal() as session:
        rows = session.scalars(
            select(EvidencePhoto).where(*conds)
            .order_by(EvidencePhoto.uploaded_at, EvidencePhoto.id)).all()
        names = _redactor_names(session, rows)
        return [_photo_dict(p, names) for p in rows]


def photos_by_parent(parent: str, ids, session=None) -> dict[int, list[dict]]:
    """Las fotos de varios padres de una vez (el detalle de un DVIR):
    id -> [fotos en orden cronológico]. Ids sin fotos vuelven con []."""
    out: dict[int, list[dict]] = {int(i): [] for i in ids}
    if not out:
        return out

    def _read(s) -> None:
        rows = s.scalars(
            select(EvidencePhoto)
            .where(EvidencePhoto.parent == parent,
                   EvidencePhoto.parent_id.in_(list(out)))
            .order_by(EvidencePhoto.uploaded_at, EvidencePhoto.id)).all()
        names = _redactor_names(s, rows)
        for p in rows:
            out[int(p.parent_id)].append(_photo_dict(p, names))

    if session is not None:
        _read(session)
    else:
        with SessionLocal() as own:
            _read(own)
    return out


def photo_path(photo_id: int) -> tuple[Path, str] | None:
    """(ruta absoluta, mime) de la foto, o None si no existe (fila o archivo)
    o si se quitó con "Redact"."""
    with SessionLocal() as session:
        p = session.get(EvidencePhoto, photo_id)
        if p is None or p.redacted_at is not None:
            return None
        path = UPLOADS_DIR / p.stored
        if not path.is_file():
            return None
        return path, _MIME.get(path.suffix.lower(), "image/jpeg")


def _check_deletable(p: EvidencePhoto) -> None:
    if p.redacted_at is not None:
        raise PhotoRedacted(
            "This photo was removed with Redact: its record of who, when "
            "and why stays.")
    if p.locked:
        raise PhotoLocked(
            "This photo is part of a signed DVIR and can't be deleted. "
            "An admin can redact it.")


def delete_photo(photo_id: int, actor_id: int | None = None) -> bool:
    """Borra la foto (fila y archivo). False si no existe; PhotoLocked si
    es parte de un DVIR firmado (fase 2b: solo "Redact" la quita) y
    PhotoRedacted si es la lápida de un "Redact".

    La foto de un paso de una corrida abierta es de quien la arrancó, como
    subirla, enviar o cancelar: otro usuario (`actor_id`) recibe
    PhotoForbidden. `actor_id` None = sin chequeo; las corridas web de antes
    (sin dueño) siguen abiertas a cualquiera, y las cerradas sin DVIR
    (canceladas o abandonadas) las limpia mantenimiento como siempre.

    La foto de un paso bloquea antes la fila de su corrida (en Postgres),
    en el mismo orden que el envío: si se cruzan, o el envío termina antes
    y el borrado ve la foto ya bloqueada (409), o el envío espera al
    borrado y valida sin esa foto. Nunca queda un DVIR firmado al que le
    falta una foto que contó al validar. La foto se vuelve a leer, ya
    bloqueada, después de tomar la corrida, y el DELETE solo borra una que
    sigue sin bloquear (en SQLite, que no bloquea con FOR UPDATE, el envío
    pudo terminar en el medio)."""
    with SessionLocal() as session:
        p = session.get(EvidencePhoto, photo_id)
        if p is None:
            return False
        run = (_lock_run_of_step(session, p.parent_id)
               if p.parent == "walkstep" else None)
        p = session.scalars(
            select(EvidencePhoto).where(EvidencePhoto.id == photo_id)
            .with_for_update()
            .execution_options(populate_existing=True)).first()
        if p is None:
            return False
        if (run is not None and run.status == "in_progress"
                and actor_id is not None
                and run.user_id not in (None, actor_id)):
            raise PhotoForbidden(
                "Only the person who started this inspection can remove "
                "its photos.")
        _check_deletable(p)
        path = UPLOADS_DIR / p.stored
        gone = session.execute(
            delete(EvidencePhoto)
            .where(EvidencePhoto.id == photo_id,
                   EvidencePhoto.locked == False,          # noqa: E712
                   EvidencePhoto.redacted_at.is_(None))
            .execution_options(synchronize_session=False)).rowcount
        if gone != 1:
            # Un envío o un "Redact" la tomó entre la lectura y el DELETE.
            session.rollback()
            p = session.get(EvidencePhoto, photo_id,
                            populate_existing=True)
            if p is None:
                return False
            _check_deletable(p)
            raise PhotoLocked("This photo changed while deleting it. "
                              "Try again.")
        session.commit()
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass                            # metadata fuera; archivo huérfano ok
    return True


def redact_photo(photo_id: int, user_id: int | None, reason: str) -> dict:
    """"Redact" (solo admin, fase 2b): borra el archivo y deja la fila como
    lápida con quién, cuándo y por qué. Sirve para una foto subida por error
    (una cara, un documento personal), también si es parte de un DVIR
    firmado. RedactError con status: 400 sin motivo, 404 si no existe, 409
    si ya se quitó, 503 si el archivo no se pudo borrar (no se marca: se
    puede reintentar)."""
    text = " ".join((reason or "").replace("\x00", "").split())
    if not text:
        raise RedactError("Add a reason: why is this photo being removed?")
    if len(text) > MAX_REASON:
        raise RedactError(
            f"The reason is too long (max {MAX_REASON} characters).")
    with SessionLocal() as session:
        p = session.scalars(
            select(EvidencePhoto).where(EvidencePhoto.id == photo_id)
            .with_for_update()).first()
        if p is None:
            raise RedactError("Photo not found", 404)
        if p.redacted_at is not None:
            raise RedactError("This photo was already removed.", 409)
        # Primero el archivo: si no se puede borrar, la fila no dice que se
        # borró (la foto sigue ahí y el admin reintenta).
        try:
            (UPLOADS_DIR / p.stored).unlink(missing_ok=True)
        except OSError:
            raise RedactError("Couldn't remove the photo file. Try again.",
                              503)
        p.redacted_at = datetime.now(timezone.utc).replace(
            tzinfo=None, microsecond=0)
        p.redacted_by = user_id
        p.redact_reason = text
        session.commit()
        return _photo_dict(p, _redactor_names(session, [p]))


def lock_run_photos(session, step_ids, defect_ids) -> int:
    """Fase 2b: marca como parte del DVIR firmado las fotos de una corrida
    que se envía: las que siguen en sus pasos (firma y pasos OK) y las que
    el submit pasó a sus defectos. Dentro de la transacción del submit."""
    conds = []
    if step_ids:
        conds.append((EvidencePhoto.parent == "walkstep")
                     & EvidencePhoto.parent_id.in_(list(step_ids)))
    if defect_ids:
        conds.append((EvidencePhoto.parent == "defect")
                     & EvidencePhoto.parent_id.in_(list(defect_ids)))
    if not conds:
        return 0
    return session.execute(
        update(EvidencePhoto).where(or_(*conds)).values(locked=True)
        .execution_options(synchronize_session=False)).rowcount


def counts(parent: str, ids: list[int], session=None) -> dict[int, int]:
    """Conteo bulk id -> nº de fotos, para los chips de la lista de defectos:
    UNA query con GROUP BY en vez de una por fila visible (N+1). Los ids sin
    fotos vuelven en 0 para que el front no distinga 'sin fotos' de
    'no consultado'. Una lápida ("Redact") no cuenta: ya no es una foto (y
    una firma quitada no vale como firma). `session`: la del caller, si
    tiene una transacción abierta (el submit)."""
    out: dict[int, int] = {int(i): 0 for i in ids}
    if not out:
        return out
    query = (select(EvidencePhoto.parent_id, func.count(EvidencePhoto.id))
             .where(EvidencePhoto.parent == parent,
                    EvidencePhoto.parent_id.in_(list(out)),
                    EvidencePhoto.redacted_at.is_(None))
             .group_by(EvidencePhoto.parent_id))
    if session is not None:
        rows = session.execute(query).all()
    else:
        with SessionLocal() as own:
            rows = own.execute(query).all()
    for pid, n in rows:
        out[int(pid)] = int(n)
    return out
