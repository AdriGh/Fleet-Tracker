# -*- coding: utf-8 -*-
"""La hora de la flota (fase 2a de la fusión DVIR + walkaround, V2).

Un DVIR guarda su firma en UTC y el día de la flota (`fleet_day`), que sale
de la zona de la org (`org_config.fleet_tz`). Si nadie la configura, la hora
Central: la misma que ya usa el import del ELD, así ningún día de los
reportes de hoy se mueve.

Las corridas del walkaround guardan sus horas en la hora del server, sin
zona (`datetime.now()`): `local_to_utc` las pasa a UTC con la zona del
server (R6). En el relleno de la migración, la variable FLEET_SERVER_TZ
permite fijar esa zona a mano (para revisarlo desde otra máquina, o si el
server cambió de zona desde que se guardaron).
"""

from __future__ import annotations

import functools
import os
import re
import zoneinfo
from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

# Forma de un nombre IANA ("Area/City", "Etc/GMT+6", "UTC"): sin rutas ni
# espacios. La lista de zonas que existen la da el sistema (o el paquete
# tzdata).
_NAME = re.compile(r"[A-Za-z][A-Za-z0-9_+\-]*(?:/[A-Za-z0-9_+\-]+)*")
MAX_NAME = 64


@functools.lru_cache(maxsize=1)
def _available() -> frozenset[str]:
    names = set(zoneinfo.available_timezones())
    # Alias que dependen de cómo está configurado el server, no de la flota.
    names.discard("localtime")
    names.discard("posixrules")
    return frozenset(names)


def default_name() -> str:
    """La zona de una flota que no la configuró: la hora Central del
    import del ELD (V2 A). Import diferido, como engine._fleet_tz."""
    from .samsara import _FLEET_TZ
    return _FLEET_TZ.key


def clean_name(name) -> str:
    """El nombre validado ('' = sin configurar). ValueError, con el texto
    para la UI, si no es una zona que exista."""
    text = str(name or "").strip()
    if not text:
        return ""
    if (len(text) > MAX_NAME or not _NAME.fullmatch(text)
            or text not in _available()):
        raise ValueError(
            f"Unknown time zone '{text[:MAX_NAME]}'. Use an IANA time zone "
            "name, like Area/City.")
    return text


def zone(name: str = "") -> ZoneInfo:
    """La zona de ese nombre; la de por defecto si está vacío o no sirve
    (una configuración vieja o rota nunca tumba un envío)."""
    try:
        text = clean_name(name)
    except ValueError:
        text = ""
    return ZoneInfo(text or default_name())


def utc_now() -> datetime:
    """Ahora en UTC sin zona y sin microsegundos (como resolved_at)."""
    return datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)


def server_zone() -> ZoneInfo | None:
    """La zona del server para el relleno: FLEET_SERVER_TZ si está, si no
    None (la zona local del proceso)."""
    name = os.environ.get("FLEET_SERVER_TZ", "").strip()
    return ZoneInfo(name) if name else None


def local_to_utc(value: datetime | None,
                 tz: ZoneInfo | None = None) -> datetime | None:
    """Una hora del server sin zona -> UTC sin zona. `tz` None = la zona
    local del proceso (la misma con la que se guardó)."""
    if value is None:
        return None
    aware = value.astimezone() if tz is None else value.replace(tzinfo=tz)
    return aware.astimezone(timezone.utc).replace(tzinfo=None,
                                                  microsecond=0)


def fleet_day(utc_value: datetime, tz: ZoneInfo) -> date:
    """El día de la flota de una hora UTC sin zona."""
    return utc_value.replace(tzinfo=timezone.utc).astimezone(tz).date()


def day_start_utc(day: date, tz: ZoneInfo) -> datetime:
    """El comienzo (00:00) de un día de la flota, en UTC sin zona. Es el
    `opened_at` de un defecto importado: el archivo trae el día, no la hora,
    y así el defecto cae en su día al mostrarlo en la hora de la flota."""
    start = datetime.combine(day, time.min).replace(tzinfo=tz)
    return start.astimezone(timezone.utc).replace(tzinfo=None)
