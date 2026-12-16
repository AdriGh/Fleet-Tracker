# -*- coding: utf-8 -*-
"""Relleno de datos de la fusión DVIR + walkaround (fases 2a y 2b, y D8).

Lo usan las migraciones de Alembic (b5e1c7d3f9a2, c6f2d8e4a0b3 y
d7a3e9f5b1c4) y su espejo para el SQLite de desarrollo (db._migrate).
Trabaja sobre una conexión abierta, con SQL Core y tablas declaradas acá:
nada de los modelos del ORM ni de la sesión de la app (una segunda conexión
bloquea el SQLite contra la transacción de la migración). Las constantes y
las cuentas de horas quedan fijas en este archivo, sin importar módulos de
la app: si la app cambia después, una migración vieja sigue haciendo lo
mismo. Todo se puede correr más de una vez sin efecto.

Fase 2a (`backfill_2a`):
  - un `dvir` por cada walkaround enviado que no tiene uno (7.1 de la
    propuesta): las horas del server pasan a UTC con su zona (R6:
    FLEET_SERVER_TZ, o la del proceso) y el día de la flota sale de la zona
    de cada org (o la de por defecto, la hora Central);
  - el enlace de los defectos viejos de la app con su DVIR, exacto por paso
    (etiqueta + nota) y por llanta (posición), con la corrida que se envió
    el día del defecto (o, si el envío cruzó la medianoche, la que se
    arrancó antes y se envió al día siguiente). Solo si dos corridas siguen
    empatadas se reparte en orden (corridas por submitted_at, defectos por
    id), y el reporte lista cada grupo entero con su reparto (R12), igual
    que los defectos que no encontraron corrida y los DVIR a los que les
    faltan defectos (quedan 'unsafe');
  - las categorías de los pasos del formulario por defecto y de los de
    llantas;
  - `opened_at` de los defectos que no lo tienen: el 00:00 del día de su
    bloque en la zona de la flota.
Fase 2b (`backfill_2b`): las fotos de las corridas enviadas quedan
`locked`, y las corridas abiertas hace más de 24 h pasan a 'abandoned'.
D8 (`grant_dvir_inspect`): en las orgs que personalizaron sus roles, el
scope dvir.inspect para los roles que tienen maint.edit o fleet.edit.

Con `alembic upgrade --sql` sale solo el SQL que no necesita leer datos; lo
que falta de la 2a se completa después con `python -m app.core.dvir_backfill`
(desde backend/, con el DATABASE_URL de esa base): ver `main`.
"""

from __future__ import annotations

import io
import json
import logging
import os
import re
import struct
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import sqlalchemy as sa

log = logging.getLogger("alembic.dvir_backfill")

# Fijas a la fecha de la fase 2a (copias de core/workflows.py).
TIRES = "Tires"
DEFAULT_CATEGORIES = {
    "lights & reflectors": "Lights",
    "tires & wheels": "Tires",
    "coupling & air lines": "Air Lines",
}
# El tipo de unidad de cada layout de ejes (copia de core/unit_layouts.py):
# el paso de llantas guarda el id del layout en su `value`.
LAYOUT_KINDS = {
    "tractor_6x4": "truck",
    "tractor_6x4_wide": "truck",
    "tractor_4x2": "truck",
    "straight_truck": "truck",
    "trailer_tandem": "trailer",
    "reefer_tandem": "trailer",
    "flatbed_tandem": "trailer",
    "chassis_tandem": "trailer",
}
GRANT_ROLES = ("dispatcher", "safety", "mechanic", "viewer")
SCOPE = "dvir.inspect"
ABANDON_AFTER = timedelta(hours=24)
_MAX_READING = 2_147_483_647
_CHUNK = 500
# El detalle de un defecto de llanta: "Tires - 2LI: bad, …".
_TIRE_DETAIL = re.compile(r"^Tires - ([0-9A-Z]{1,6}): bad")
# Forma de un nombre de zona IANA (copia de core/fleet_time.py).
_ZONE_NAME = re.compile(r"[A-Za-z][A-Za-z0-9_+\-]*(?:/[A-Za-z0-9_+\-]+)*")


# ----- Horas (copias de core/fleet_time.py, fijas) ---------------------------

def _rule_zone(rule: str, std_offset: int, abbr: str, key: str) -> ZoneInfo:
    """Una zona armada con su regla POSIX, sin la base de zonas del sistema
    (la imagen del server puede no traer los alias viejos): un TZif v2 sin
    transiciones, con la regla al pie. Vale para las fechas en que esa
    regla rige."""
    counts = struct.pack(">6l", 0, 0, 0, 0, 1, len(abbr) + 1)
    head = b"TZif2" + b"\x00" * 15 + counts
    data = struct.pack(">lBB", std_offset, 0, 0) + abbr.encode() + b"\x00"
    blob = head + data + head + data + b"\n" + rule.encode() + b"\n"
    return ZoneInfo.from_file(io.BytesIO(blob), key=key)


# La zona de las orgs que no configuraron la suya: la hora Central del
# import del ELD a la fecha de la fase 2a (V2 A), con la regla de horario de
# verano que rige desde 2007 (las corridas son de mucho después).
DEFAULT_ZONE = _rule_zone("CST6CDT,M3.2.0,M11.1.0", -6 * 3600, "CST",
                          "Central")


def _zone(name) -> ZoneInfo | None:
    """La zona de ese nombre, o None si no es una que exista (una
    configuración vieja o rota usa la de por defecto: nunca tumba la
    migración)."""
    text = str(name or "").strip()
    if (not text or len(text) > 64 or not _ZONE_NAME.fullmatch(text)
            or text in ("localtime", "posixrules")):
        return None
    try:
        return ZoneInfo(text)
    except (ZoneInfoNotFoundError, ValueError, OSError):
        return None


def server_zone() -> ZoneInfo | None:
    """La zona del server para las horas viejas de las corridas (R6):
    FLEET_SERVER_TZ si está, si no None (la zona local del proceso)."""
    name = os.environ.get("FLEET_SERVER_TZ", "").strip()
    return ZoneInfo(name) if name else None


def _local_to_utc(value: datetime | None,
                  tz: ZoneInfo | None) -> datetime | None:
    """Una hora del server sin zona -> UTC sin zona (`tz` None = la zona
    local del proceso)."""
    if value is None:
        return None
    aware = value.astimezone() if tz is None else value.replace(tzinfo=tz)
    return aware.astimezone(timezone.utc).replace(tzinfo=None,
                                                  microsecond=0)


def _fleet_day(utc_value: datetime, tz: ZoneInfo) -> date:
    return utc_value.replace(tzinfo=timezone.utc).astimezone(tz).date()


def _day_start_utc(day: date, tz: ZoneInfo) -> datetime:
    start = datetime.combine(day, time.min).replace(tzinfo=tz)
    return start.astimezone(timezone.utc).replace(tzinfo=None)

_md = sa.MetaData()
walkaround = sa.Table(
    "walkaround", _md,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("org_id", sa.Integer),
    sa.Column("unit", sa.String(64)),
    sa.Column("driver", sa.String(128)),
    sa.Column("company", sa.String(64)),
    sa.Column("status", sa.String(12)),
    sa.Column("started_at", sa.DateTime),
    sa.Column("submitted_at", sa.DateTime),
    sa.Column("defects_created", sa.Integer),
    sa.Column("user_id", sa.Integer),
)
walkaround_step = sa.Table(
    "walkaround_step", _md,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("walkaround_id", sa.Integer),
    sa.Column("pos", sa.Integer),
    sa.Column("type", sa.String(8)),
    sa.Column("label", sa.String(120)),
    sa.Column("required", sa.Boolean),
    sa.Column("verdict", sa.String(8)),
    sa.Column("value", sa.String(40)),
    sa.Column("note", sa.String(300)),
    sa.Column("category", sa.String(40)),
)
walkaround_tire = sa.Table(
    "walkaround_tire", _md,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("walkaround_id", sa.Integer),
    sa.Column("step_id", sa.Integer),
    sa.Column("position", sa.String(6)),
    sa.Column("rating", sa.String(8)),
)
workflow_step = sa.Table(
    "workflow_step", _md,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("type", sa.String(8)),
    sa.Column("label", sa.String(120)),
    sa.Column("category", sa.String(40)),
)
defect = sa.Table(
    "defect", _md,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("org_id", sa.Integer),
    sa.Column("source", sa.String(12)),
    sa.Column("unit", sa.String(64)),
    sa.Column("driver", sa.String(128)),
    sa.Column("block_date", sa.Date),
    sa.Column("status", sa.String(32)),
    sa.Column("detail", sa.Text),
    sa.Column("dvir_id", sa.Integer),
    sa.Column("walkaround_step_id", sa.Integer),
    sa.Column("category", sa.String(40)),
    sa.Column("tire_pos", sa.String(6)),
    sa.Column("opened_at", sa.DateTime),
)
dvir = sa.Table(
    "dvir", _md,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("org_id", sa.Integer),
    sa.Column("source", sa.String(8)),
    sa.Column("external_id", sa.String(128)),
    sa.Column("walkaround_id", sa.Integer),
    sa.Column("company", sa.String(64)),
    sa.Column("driver", sa.String(128)),
    sa.Column("driver_user_id", sa.Integer),
    sa.Column("entered_by_user_id", sa.Integer),
    sa.Column("unit", sa.String(64)),
    sa.Column("unit_kind", sa.String(16)),
    sa.Column("trailer", sa.String(64)),
    sa.Column("inspection_type", sa.String(8)),
    sa.Column("signed", sa.Boolean),
    sa.Column("result", sa.String(8)),
    sa.Column("status", sa.String(12)),
    sa.Column("driver_declared", sa.String(12)),
    sa.Column("defects_count", sa.Integer),
    sa.Column("signed_at", sa.DateTime),
    sa.Column("fleet_day", sa.Date),
    sa.Column("started_at", sa.DateTime),
    sa.Column("odometer", sa.Integer),
    sa.Column("prev_dvir_id", sa.Integer),
    sa.Column("prev_reviewed", sa.Boolean),
    sa.Column("merged_into", sa.Integer),
    sa.Column("raw_status", sa.String(32)),
    sa.Column("withdrawn", sa.Boolean),
    sa.Column("created_at", sa.DateTime),
)
evidence_photo = sa.Table(
    "evidence_photo", _md,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("parent", sa.String(12)),
    sa.Column("parent_id", sa.Integer),
    sa.Column("uploaded_at", sa.DateTime),
    sa.Column("locked", sa.Boolean),
)
user = sa.Table(
    "user", _md,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("role", sa.String(20)),
)
org_setting = sa.Table(
    "org_setting", _md,
    sa.Column("org_id", sa.Integer, primary_key=True),
    sa.Column("key", sa.String(40), primary_key=True),
    sa.Column("value_json", sa.Text),
)
role_scope = sa.Table(
    "role_scope", _md,
    sa.Column("id", sa.Integer, primary_key=True),
    sa.Column("org_id", sa.Integer),
    sa.Column("role", sa.String(30)),
    sa.Column("scope", sa.String(30)),
)


def _n(count: int, one: str, many: str) -> str:
    return f"{count} {one if count == 1 else many}"


@dataclass
class Report:
    """Lo que hizo el relleno de la fase 2a (la migración lo muestra)."""
    server_tz: str = ""
    dvirs: int = 0
    linked: int = 0
    # Los grupos que se repartieron por orden porque dos o más corridas
    # coincidían igual (R12): {unit, driver, day, runs, defects}, con todos
    # los defectos de ese texto (o esa llanta) en esas corridas y la corrida
    # que le tocó a cada uno: si el orden se equivocó en uno, se ve con cuál
    # quedó cambiado.
    ties: list[dict] = field(default_factory=list)
    # Defectos de la app que no coinciden con ninguna corrida enviada.
    unlinked: list[int] = field(default_factory=list)
    # DVIR con menos defectos enlazados que los que reportó la corrida:
    # quedan 'unsafe' (no se sabe si el que falta se cerró).
    short: list[int] = field(default_factory=list)
    steps_categorized: int = 0
    opened_at_filled: int = 0

    def lines(self) -> list[str]:
        tied = sum(len(t["defects"]) for t in self.ties)
        out = [
            f"zona del server para las horas viejas: {self.server_tz}",
            f"DVIR creados: {self.dvirs}; defectos enlazados: {self.linked}",
            f"pasos con categoría: {self.steps_categorized}; opened_at "
            f"completado: {self.opened_at_filled}",
            f"repartidos por orden (empates, R12): "
            f"{_n(tied, 'defecto', 'defectos')} en "
            f"{_n(len(self.ties), 'grupo', 'grupos')}",
        ]
        for t in self.ties:
            pairs = ", ".join(f"defecto {d} -> {r}" for d, r in t["defects"])
            out.append(f"  {t['unit']}, {t['driver']}, {t['day']}: "
                       f"corridas {t['runs']}; {pairs}")
        out.append(f"defectos de la app sin corrida: {len(self.unlinked)}"
                   + (f" {self.unlinked}" if self.unlinked else ""))
        out.append(f"DVIR con defectos sin enlazar (quedan 'unsafe'): "
                   f"{len(self.short)}"
                   + (f" {self.short}" if self.short else ""))
        return out


def _chunks(items: list, size: int = _CHUNK):
    for i in range(0, len(items), size):
        yield items[i:i + size]


def _settings(conn, key: str) -> dict[int, object]:
    out: dict[int, object] = {}
    rows = conn.execute(
        sa.select(org_setting.c.org_id, org_setting.c.value_json)
        .where(org_setting.c.key == key)).all()
    for org_id, blob in rows:
        try:
            out[org_id] = json.loads(blob)
        except (TypeError, ValueError):
            continue
    return out


def org_zones(conn) -> dict[int, ZoneInfo]:
    """La zona de la flota de cada org que la configuró (fleet_tz en
    org_config). Las que no están, o tienen una que no existe, usan la de
    por defecto."""
    out: dict[int, ZoneInfo] = {}
    for org_id, data in _settings(conn, "org_config").items():
        zone = _zone(data.get("fleet_tz") if isinstance(data, dict) else "")
        if zone is not None:
            out[org_id] = zone
    return out


def _single_companies(conn) -> dict[int, str]:
    """La empresa de las orgs que tienen una sola en Settings → Companies
    (la de un DVIR cuya corrida no la trae)."""
    out: dict[int, str] = {}
    for org_id, data in _settings(conn, "companies").items():
        items = data.get("items") if isinstance(data, dict) else None
        keys = {str(c.get("key", "")).strip().upper()[:64]
                for c in (items if isinstance(items, list) else [])
                if isinstance(c, dict) and str(c.get("key", "")).strip()}
        if len(keys) == 1:
            out[org_id] = keys.pop()
    return out


def _reading(value) -> int | None:
    try:
        miles = float(str(value).strip())
    except (TypeError, ValueError):
        return None
    if miles != miles or miles in (float("inf"), float("-inf")):
        return None
    miles = int(miles)
    return miles if 0 < miles <= _MAX_READING else None


def _step_category(category: str, label: str) -> str:
    return category or DEFAULT_CATEGORIES.get((label or "").strip().lower(),
                                              "")


def status_for(result: str, linked: int, still_open: int,
               count: int) -> str:
    """Igual que dvirs.status_for, fija acá."""
    if result != "defects":
        return "safe"
    return "resolved" if still_open == 0 and linked >= count else "unsafe"


# ----- Fase 2a ----------------------------------------------------------------

def category_stmts() -> list:
    """Categorías de los pasos que la tienen sin dudas: las llantas y las
    etiquetas del formulario por defecto (en el formulario y en las
    corridas). SQL puro: sirve también para generar el SQL (--sql)."""
    out = []
    for table in (workflow_step, walkaround_step):
        empty = sa.or_(table.c.category.is_(None), table.c.category == "")
        out.append(table.update().where(table.c.type == "tires", empty)
                   .values(category=TIRES))
        for label, cat in DEFAULT_CATEGORIES.items():
            out.append(table.update().where(
                sa.func.lower(sa.func.trim(table.c.label)) == label,
                table.c.type.in_(("check", "photo")), empty)
                .values(category=cat))
    return out


def _load_runs(conn) -> list[dict]:
    rows = conn.execute(
        sa.select(walkaround).where(walkaround.c.status == "submitted")
        .order_by(walkaround.c.submitted_at, walkaround.c.id)).mappings()
    return [dict(r) for r in rows]


def _load_steps(conn, run_ids: list[int]) -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = {i: [] for i in run_ids}
    for part in _chunks(run_ids):
        for r in conn.execute(
                sa.select(walkaround_step)
                .where(walkaround_step.c.walkaround_id.in_(part))
                .order_by(walkaround_step.c.walkaround_id,
                          walkaround_step.c.pos,
                          walkaround_step.c.id)).mappings():
            out[r["walkaround_id"]].append(dict(r))
    return out


def _load_bad_tires(conn, run_ids: list[int]) -> dict[int, list[dict]]:
    """step_id -> llantas 'bad' en el orden en que se guardaron (el mismo
    en que nacieron sus defectos)."""
    out: dict[int, list[dict]] = {}
    for part in _chunks(run_ids):
        for r in conn.execute(
                sa.select(walkaround_tire)
                .where(walkaround_tire.c.walkaround_id.in_(part),
                       walkaround_tire.c.rating == "bad")
                .order_by(walkaround_tire.c.id)).mappings():
            out.setdefault(r["step_id"], []).append(dict(r))
    return out


def _photo_counts(conn, step_ids: list[int]) -> dict[int, int]:
    out: dict[int, int] = {}
    for part in _chunks(step_ids):
        for pid, n in conn.execute(
                sa.select(evidence_photo.c.parent_id,
                          sa.func.count(evidence_photo.c.id))
                .where(evidence_photo.c.parent == "walkstep",
                       evidence_photo.c.parent_id.in_(part))
                .group_by(evidence_photo.c.parent_id)).all():
            out[int(pid)] = int(n)
    return out


def _roles(conn, user_ids: set[int]) -> dict[int, str]:
    out: dict[int, str] = {}
    for part in _chunks(sorted(user_ids)):
        out.update(dict(conn.execute(
            sa.select(user.c.id, user.c.role)
            .where(user.c.id.in_(part))).all()))
    return out


def _slots(steps: list[dict], bad_tires: dict[int, list[dict]]) -> list[dict]:
    """Los defectos que produjo una corrida, en el orden en que nacieron:
    uno por paso con defecto y uno por llanta 'bad'."""
    out = []
    for st in steps:
        if st["type"] == "tires":
            for t in bad_tires.get(st["id"], []):
                out.append({"kind": "tire", "key": t["position"],
                            "step_id": st["id"], "category": TIRES,
                            "tire_pos": t["position"]})
            continue
        if st["verdict"] != "defect":
            continue
        label, note = st["label"] or "", st["note"] or ""
        out.append({"kind": "step",
                    "key": f"{label} — {note}" if note else label,
                    "step_id": st["id"],
                    "category": _step_category(st["category"] or "", label),
                    "tire_pos": ""})
    return out


def _defect_key(detail: str) -> tuple[str, str]:
    m = _TIRE_DETAIL.match(detail or "")
    return ("tire", m.group(1)) if m else ("step", detail or "")


def _new_dvir(run: dict, steps: list[dict], photos: dict[int, int],
              roles: dict[int, str], zone: ZoneInfo,
              server_tz: ZoneInfo | None, company: str) -> dict:
    signed_local = run["submitted_at"] or run["started_at"]
    signed_at = _local_to_utc(signed_local, server_tz)
    kind = "truck"
    for st in steps:
        lay_kind = LAYOUT_KINDS.get(st["value"] or "")
        if st["type"] == "tires" and lay_kind:
            kind = "trailer" if lay_kind == "trailer" else "truck"
            break
    signs = [st for st in steps if st["type"] == "sign"]
    has = [photos.get(st["id"], 0) > 0 for st in signs]
    signed = any(has) and all(h for st, h in zip(signs, has)
                              if st["required"])
    odometer = next((v for v in (_reading(st["value"]) for st in steps
                                 if st["type"] == "read") if v), None)
    uid = run["user_id"]
    role = roles.get(uid) if uid else None
    count = int(run["defects_created"] or 0)
    return {
        "org_id": run["org_id"], "source": "app", "external_id": None,
        "walkaround_id": run["id"],
        "company": (run["company"] or company or "")[:64],
        "driver": run["driver"] or "",
        "driver_user_id": uid if role == "driver" else None,
        "entered_by_user_id": uid if role and role != "driver" else None,
        "unit": run["unit"], "unit_kind": kind, "trailer": "",
        "inspection_type": "", "signed": signed,
        "result": "defects" if count else "safe",
        "status": "unsafe" if count else "safe",
        "driver_declared": "", "defects_count": count,
        "signed_at": signed_at,
        "fleet_day": _fleet_day(signed_at, zone),
        "started_at": _local_to_utc(run["started_at"], server_tz),
        "odometer": odometer, "prev_dvir_id": None, "prev_reviewed": None,
        "merged_into": None, "raw_status": "", "withdrawn": False,
        "created_at": signed_at,
    }


def _local_day(value: datetime | None) -> date | None:
    return value.date() if value is not None else None


def _pool(cands: list[dict], day: date | None, kind: str,
          key: str) -> list[tuple[dict, dict]]:
    """Las corridas que pueden ser la del defecto de ese día, cada una con
    su lugar libre para ese texto (o esa llanta). El submit viejo fechaba el
    defecto al empezar a guardar y la corrida al terminar: primero las que
    se enviaron ese día; si ninguna, las que se arrancaron antes y se
    enviaron al día siguiente (un envío que cruzó la medianoche)."""
    if day is None:
        return []

    def free(cand: dict) -> dict | None:
        return next((s for s in cand["slots"]
                     if s["kind"] == kind and s["key"] == key), None)

    same = [(c, s) for c in cands if c["day"] == day
            for s in [free(c)] if s is not None]
    if same:
        return same
    after = day + timedelta(days=1)
    return [(c, s) for c in cands
            if c["day"] == after
            and (c["started"] is None or c["started"] <= day)
            for s in [free(c)] if s is not None]


def _tie_groups(tied: list[tuple[int, list[int], tuple]],
                assigned: dict[tuple, list[int]], order: dict[int, int],
                info: dict[int, tuple]) -> list[dict]:
    """Los empates (R12) como grupos enteros: las corridas que empataron
    para un mismo texto (o llanta) y TODOS los defectos de ese texto que
    quedaron en ellas, cada uno con su corrida. Dos empates que comparten
    una corrida y un texto son el mismo grupo."""
    parent: dict[tuple, tuple] = {}

    def find(node: tuple) -> tuple:
        while parent.setdefault(node, node) != node:
            node = parent[node]
        return node

    for _d, runs, slot in tied:
        root = find((runs[0], slot))
        for r in runs[1:]:
            other = find((r, slot))
            if other != root:
                parent[other] = root
    groups: dict[tuple, dict] = {}
    for d_id, runs, slot in tied:
        g = groups.setdefault(find((runs[0], slot)),
                              {"slot": slot, "runs": set(), "first": d_id})
        g["runs"].update(runs)
        g["first"] = min(g["first"], d_id)
    out = []
    for g in groups.values():
        runs = sorted(g["runs"], key=order.__getitem__)
        pairs = sorted((d, r) for r in runs
                       for d in assigned.get((r, g["slot"]), []))
        unit, driver, day = info[g["first"]]
        out.append({"unit": unit, "driver": driver,
                    "day": day.isoformat() if day else "",
                    "runs": runs, "defects": pairs})
    return sorted(out, key=lambda g: g["defects"][0][0])


def backfill_2a(conn, default_tz: ZoneInfo | str | None = None,
                server_tz: ZoneInfo | None = None) -> Report:
    """El relleno de la fase 2a sobre `conn` (dentro de su transacción).
    `default_tz`: la zona de las orgs que no configuraron la suya (None =
    DEFAULT_ZONE, la de la fecha de la fase 2a). `server_tz`: la zona en
    que el server guardó las horas de las corridas (None = la del
    proceso)."""
    rep = Report(server_tz=(server_tz.key if server_tz is not None
                            else "local del proceso"))
    rep.steps_categorized = sum(conn.execute(stmt).rowcount or 0
                                for stmt in category_stmts())

    zones = org_zones(conn)
    fallback = (DEFAULT_ZONE if default_tz is None
                else default_tz if isinstance(default_tz, ZoneInfo)
                else ZoneInfo(default_tz))
    companies = _single_companies(conn)
    runs = _load_runs(conn)
    run_ids = [r["id"] for r in runs]
    steps = _load_steps(conn, run_ids)
    bad_tires = _load_bad_tires(conn, run_ids)
    photos = _photo_counts(
        conn, [st["id"] for sts in steps.values() for st in sts
               if st["type"] == "sign"])
    roles = _roles(conn, {r["user_id"] for r in runs if r["user_id"]})

    # 1) Un DVIR por corrida enviada que no lo tiene.
    have = dict(conn.execute(
        sa.select(dvir.c.walkaround_id, dvir.c.id)
        .where(dvir.c.walkaround_id.is_not(None))).all())
    new_rows = [
        _new_dvir(r, steps[r["id"]], photos, roles,
                  zones.get(r["org_id"], fallback), server_tz,
                  companies.get(r["org_id"], ""))
        for r in runs if r["id"] not in have]
    if new_rows:
        conn.execute(dvir.insert(), new_rows)
        rep.dvirs = len(new_rows)
        have = dict(conn.execute(
            sa.select(dvir.c.walkaround_id, dvir.c.id)
            .where(dvir.c.walkaround_id.is_not(None))).all())
    signed_at_of = dict(conn.execute(
        sa.select(dvir.c.id, dvir.c.signed_at)
        .where(dvir.c.walkaround_id.is_not(None))).all())

    # 2) Enlace de los defectos viejos con su corrida.
    taken = {(sid, pos or "") for sid, pos in conn.execute(
        sa.select(defect.c.walkaround_step_id, defect.c.tire_pos)
        .where(defect.c.walkaround_step_id.is_not(None))).all()}
    by_key: dict[tuple, list[dict]] = {}
    order: dict[int, int] = {}
    for r in runs:
        order[r["id"]] = len(order)
        by_key.setdefault((r["org_id"], r["unit"], r["driver"]), []).append({
            "run": r, "day": _local_day(r["submitted_at"]),
            "started": _local_day(r["started_at"]),
            "slots": [s for s in _slots(steps[r["id"]], bad_tires)
                      if (s["step_id"], s["tire_pos"]) not in taken],
        })
    pending = conn.execute(
        sa.select(defect.c.id, defect.c.org_id, defect.c.unit,
                  defect.c.driver, defect.c.block_date, defect.c.detail)
        .where(defect.c.source == "walkaround", defect.c.dvir_id.is_(None))
        .order_by(defect.c.id)).all()
    updates = []
    tied: list[tuple[int, list[int], tuple]] = []
    assigned: dict[tuple, list[int]] = {}
    info: dict[int, tuple] = {}
    for d_id, org_id, unit, driver, day, detail in pending:
        kind, key = _defect_key(detail)
        matches = _pool(by_key.get((org_id, unit, driver), []), day, kind,
                        key)
        if not matches:
            rep.unlinked.append(d_id)
            continue
        cand, slot = matches[0]
        run_id = cand["run"]["id"]
        info[d_id] = (unit, driver, day)
        assigned.setdefault((run_id, (kind, key)), []).append(d_id)
        if len(matches) > 1:
            tied.append((d_id, [c["run"]["id"] for c, _s in matches],
                         (kind, key)))
        cand["slots"].remove(slot)
        dvir_id = have[run_id]
        updates.append({
            "b_id": d_id, "b_dvir": dvir_id, "b_step": slot["step_id"],
            "b_cat": slot["category"], "b_pos": slot["tire_pos"],
            "b_opened": signed_at_of.get(dvir_id)})
    rep.ties = _tie_groups(tied, assigned, order, info)
    if updates:
        conn.execute(
            defect.update().where(defect.c.id == sa.bindparam("b_id"))
            .values(dvir_id=sa.bindparam("b_dvir"),
                    walkaround_step_id=sa.bindparam("b_step"),
                    category=sa.bindparam("b_cat"),
                    tire_pos=sa.bindparam("b_pos"),
                    opened_at=sa.bindparam("b_opened")),
            updates)
    rep.linked = len(updates)

    # 3) Estado de los DVIR con defectos: 'resolved' si se enlazaron todos
    #    y ninguno sigue abierto (cierres de la fase 1).
    rep.short = _refresh_status(conn, [have[r["id"]] for r in runs])

    # 4) opened_at de los defectos que no lo tienen (importados y de la app
    #    sin corrida): el comienzo del día de su bloque en la zona de la
    #    flota.
    pairs = conn.execute(
        sa.select(defect.c.org_id, defect.c.block_date).distinct()
        .where(defect.c.opened_at.is_(None),
               defect.c.block_date.is_not(None))).all()
    for org_id, day in pairs:
        start = _day_start_utc(day, zones.get(org_id, fallback))
        org_cond = (defect.c.org_id.is_(None) if org_id is None
                    else defect.c.org_id == org_id)
        rep.opened_at_filled += conn.execute(
            defect.update().where(org_cond, defect.c.block_date == day,
                                  defect.c.opened_at.is_(None))
            .values(opened_at=start)).rowcount or 0
    return rep


def _refresh_status(conn, dvir_ids: list[int]) -> list[int]:
    """Recalcula el estado de esos DVIR. Devuelve los que tienen menos
    defectos enlazados que los que reportó su corrida."""
    ids = sorted(set(dvir_ids))
    short: list[int] = []
    for part in _chunks(ids):
        counts = {i: (int(n), int(o)) for i, n, o in conn.execute(
            sa.select(defect.c.dvir_id, sa.func.count(defect.c.id),
                      sa.func.coalesce(sa.func.sum(sa.case(
                          (defect.c.status == "open", 1), else_=0)), 0))
            .where(defect.c.dvir_id.in_(part))
            .group_by(defect.c.dvir_id)).all()}
        for d_id, result, status, count in conn.execute(
                sa.select(dvir.c.id, dvir.c.result, dvir.c.status,
                          dvir.c.defects_count)
                .where(dvir.c.id.in_(part))).all():
            linked, still_open = counts.get(d_id, (0, 0))
            if result == "defects" and linked < (count or 0):
                short.append(d_id)
            new = status_for(result, linked, still_open, count or 0)
            if new != status:
                conn.execute(dvir.update().where(dvir.c.id == d_id)
                             .values(status=new))
    return sorted(short)


# ----- Fase 2b ----------------------------------------------------------------

def lock_stmts() -> list:
    """Las fotos de las corridas enviadas quedan `locked`: las que siguen en
    sus pasos (firma y pasos OK) y las que el envío pasó a sus defectos (se
    subieron antes del envío; las que el taller sumó después no). SQL puro:
    sirve también para generar el SQL (--sql)."""
    submitted_steps = (
        sa.select(walkaround_step.c.id)
        .join(walkaround, walkaround.c.id == walkaround_step.c.walkaround_id)
        .where(walkaround.c.status == "submitted"))
    d = defect.alias("d")
    v = dvir.alias("v")
    w = walkaround.alias("w")
    from_run = (
        sa.select(d.c.id)
        .join(v, v.c.id == d.c.dvir_id)
        .join(w, w.c.id == v.c.walkaround_id)
        .where(d.c.id == evidence_photo.c.parent_id,
               evidence_photo.c.uploaded_at <= w.c.submitted_at)
        .exists())
    return [
        evidence_photo.update().where(
            evidence_photo.c.parent == "walkstep",
            evidence_photo.c.parent_id.in_(submitted_steps),
            evidence_photo.c.locked == sa.false())
        .values(locked=True),
        evidence_photo.update().where(
            evidence_photo.c.parent == "defect",
            evidence_photo.c.locked == sa.false(), from_run)
        .values(locked=True),
    ]


def abandon_stmt(now: datetime | None = None):
    """Las corridas abiertas hace más de 24 h pasan a 'abandoned' (V3).
    `started_at` es la hora del server sin zona, como `now`. En el SQL de
    --sql el corte queda fijo a la hora en que se generó: nunca abandona una
    corrida de menos de 24 h al aplicarlo, y las que venzan después las
    marca la app al listar."""
    cutoff = (now or datetime.now()) - ABANDON_AFTER
    return (walkaround.update()
            .where(walkaround.c.status == "in_progress",
                   walkaround.c.started_at < cutoff)
            .values(status="abandoned"))


def backfill_2b(conn, now: datetime | None = None) -> dict:
    """El relleno de la fase 2b sobre `conn`."""
    locked = sum(conn.execute(stmt).rowcount or 0 for stmt in lock_stmts())
    abandoned = conn.execute(abandon_stmt(now)).rowcount or 0
    return {"locked": locked, "abandoned": abandoned}


# ----- D8 -------------------------------------------------------------------

def grant_stmt():
    """En las orgs con matriz propia (role_scope autoritativa), dvir.inspect
    para los roles que hoy tienen maint.edit o fleet.edit. Sin esto, al
    desplegar solo el admin podría hacer un DVIR en esas orgs (4.7). Las
    orgs sin filas usan los permisos por defecto, que ya lo traen."""
    rs = role_scope.alias("rs")
    x = role_scope.alias("x")
    same_org = sa.or_(x.c.org_id == rs.c.org_id,
                      sa.and_(x.c.org_id.is_(None), rs.c.org_id.is_(None)))
    src = (
        sa.select(rs.c.org_id, rs.c.role,
                  sa.literal(SCOPE, sa.String(30)).label("scope"))
        .where(rs.c.scope.in_(("maint.edit", "fleet.edit")),
               rs.c.role.in_(GRANT_ROLES),
               ~sa.select(x.c.id).where(same_org, x.c.role == rs.c.role,
                                        x.c.scope == SCOPE).exists())
        .distinct())
    return role_scope.insert().from_select(["org_id", "role", "scope"], src)


def revoke_stmt():
    return role_scope.delete().where(role_scope.c.scope == SCOPE)


def grant_dvir_inspect(conn) -> int:
    return conn.execute(grant_stmt()).rowcount or 0


# ----- Después de un `alembic upgrade --sql` ---------------------------------

OFFLINE_NOTE = (
    "-- fase 2a: el relleno de los DVIR, del enlace de los defectos y de "
    "opened_at necesita leer los datos y no sale en este SQL. Después de "
    "aplicarlo, correr una vez, desde backend/ y con el DATABASE_URL de "
    "esta base: python -m app.core.dvir_backfill (se puede repetir sin "
    "efecto; FLEET_SERVER_TZ fija la zona de las horas viejas si hace "
    "falta).")


def fill_after_offline_sql(conn) -> tuple[Report, int]:
    """Lo que el SQL de --sql no trae: el relleno de la 2a y, con los
    defectos ya enlazados, las fotos de esos defectos que quedan bloqueadas
    (el SQL las bloqueó antes del enlace). Todo se puede repetir."""
    rep = backfill_2a(conn, server_tz=server_zone())
    locked = sum(conn.execute(stmt).rowcount or 0 for stmt in lock_stmts())
    return rep, locked


def main() -> int:
    """`python -m app.core.dvir_backfill`, desde backend/: completa la base
    a la que se le aplicó a mano el SQL de `alembic upgrade --sql` (ya en
    d7a3e9f5b1c4 o después). Usa el mismo DATABASE_URL que la app y
    Alembic, en una sola transacción."""
    from .. import config

    engine = sa.create_engine(config.DATABASE_URL,
                              poolclass=sa.pool.NullPool)
    try:
        with engine.begin() as conn:
            rep, locked = fill_after_offline_sql(conn)
    finally:
        engine.dispose()
    for line in rep.lines():
        print(f"fase 2a: {line}")
    print(f"fase 2b: {locked} fotos bloqueadas")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
