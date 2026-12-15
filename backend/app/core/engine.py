"""Motor de cruce: DVIR + actividad + roster -> bloque del informe diario.

Reglas de negocio (validadas contra el informe original):
- Duracion por unidad = suma de todos los DVIR de ese conductor en el dia.
- Estado mostrado = el del DVIR mas reciente (por hora de firma).
- NO DVIR = camion en el CSV de actividad por encima del umbral de millas
  y sin DVIR de camion ese dia. El conductor se toma del roster.
- Distance (mi) = millas recorridas por el camion ese dia segun el CSV
  de actividad (0.0 si la unidad no aparece).
"""

import csv
import io
import re
import time
from datetime import datetime

import pandas as pd

from .contacts import name_key
from .duration import format_duration

# Columnas del informe, en orden.
COLUMNS = [
    "Company", "Driver", "Trk#", "DVIR trk", "Trl#", "DVIR trl",
    "Pre-trip", "Distance (mi)",
]

# Columnas del lado del camion (se fusionan cuando hay un unico camion).
TRUCK_SIDE = ("Trk#", "DVIR trk", "Distance (mi)")
TRAILER_SIDE = ("Trl#", "DVIR trl")
# Columnas por conductor (Pre-trip viene de los logs de HoS, no por unidad):
# se fusiona junto con el nombre a lo largo de todas sus filas.
DRIVER_SIDE = ("Pre-trip",)

NO_DVIR_TEXT = "⚠ NO DVIR"
# El conductor no registró el Pre-trip en sus logs de HoS.
NO_PRETRIP_TEXT = "⚠ NO PRE-TRIP"

# Umbral de millas para considerar que un camion circulo (NO DVIR).
MIN_MILES = 30.0

# Umbral de duracion del Pre-trip: por debajo se considera "corto",
# se marca en rojo en el Excel y dispara aviso por correo. Protocolo: 15 min.
MIN_DURATION_SECONDS = 900


def min_duration_seconds() -> int:
    """Umbral del pre-trip corto, configurable por empresa (fase G7).

    Lee org.local.json con fallback al protocolo de 15 min. Llamar en
    tiempo de uso (los defaults de parámetro se congelan al importar).
    """
    from . import org_config
    return org_config.threshold("dvir_min_minutes") * 60

DVIR_REQUIRED = {"Vehicle Name", "Trailer", "Author", "Signed At", "Status"}


class ReportError(ValueError):
    """Error de validacion de entradas legible para el usuario."""


# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------
def norm(text) -> str:
    """Normaliza un identificador de unidad para comparar."""
    return re.sub(r"\s+", "", str(text or "").strip()).upper()


# La zona de cada taller se recuerda unos segundos: parse_signed_at la pide
# por cada firma del archivo.
_TZ_TTL = 30.0
_tz_cache: dict = {}


def _fleet_tz():
    """La zona de la flota del taller actual (fase 2a: `fleet_tz` en la
    configuración del taller; sin configurar, la hora Central del import
    del ELD). Imports diferidos: el motor no depende de la base al
    cargar."""
    from . import org_config, tenant
    org = tenant.get_current_org()
    now = time.monotonic()
    hit = _tz_cache.get(org)
    if hit is not None and now - hit[0] < _TZ_TTL:
        return hit[1]
    tz = org_config.fleet_tz()
    _tz_cache[org] = (now, tz)
    return tz


def forget_tz() -> None:
    """Olvida las zonas recordadas: la llama org_config.save al guardar la
    configuración de un taller, así el próximo import ya usa la nueva (las
    de los demás talleres se vuelven a leer, nada más). Es por proceso:
    otro worker la ve cuando vence la suya (_TZ_TTL)."""
    _tz_cache.clear()


def parse_signed_at(text):
    """'May 15, 2026 3:27 AM' -> datetime (None si no se reconoce).

    También entiende ISO 8601, que es como firma el ELD
    ('2026-05-15T08:27:00Z'): una hora con zona se pasa a la hora de la
    flota y se devuelve sin zona, igual que los formatos de texto (así se
    comparan entre sí al elegir el DVIR más reciente). En la hora que se
    repite al atrasar el reloj, la segunda vuelta queda con fold=1 (lo usa
    _consolidate para no invertir dos firmas de esa hora)."""
    if text is None:
        return None
    s = str(text).strip()
    for fmt in ("%b %d, %Y %I:%M %p", "%B %d, %Y %I:%M %p",
                "%m/%d/%Y %I:%M %p", "%m/%d/%Y %H:%M"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    try:
        parsed = datetime.fromisoformat(
            s[:-1] + "+00:00" if s[-1:] in ("Z", "z") else s)
    except ValueError:
        return None
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(_fleet_tz()).replace(tzinfo=None)
    return parsed


def data_year(dvir_df) -> int:
    """Anio dominante de las fechas de firma del CSV de DVIR."""
    for value in dvir_df["Signed At"]:
        parsed = parse_signed_at(value)
        if parsed:
            return parsed.year
    return datetime.now().year


# ---------------------------------------------------------------------------
# Carga de archivos (acepta ruta o file-like)
# ---------------------------------------------------------------------------
def load_dvir(source) -> pd.DataFrame:
    try:
        df = pd.read_csv(source, dtype=str, keep_default_na=False)
    except Exception as exc:  # noqa: BLE001
        raise ReportError(f"Could not read the DVIR CSV: {exc}") from exc
    df.columns = [c.strip() for c in df.columns]
    missing = DVIR_REQUIRED - set(df.columns)
    if missing:
        raise ReportError(
            "The DVIR CSV is missing expected columns: "
            + ", ".join(sorted(missing))
        )
    return df


# Columnas canonicas del dvir_df (las 5 obligatorias + las opcionales que usa
# extract_defects). Sirve para construir el df desde el ELD sin un CSV.
_DVIR_COLS = [
    "Vehicle Name", "Trailer", "Author", "Signed At", "Status",
    "Type", "Vehicle Defect Details", "Trailer Defect Details",
    "Mechanic Notes",
]


def dvir_df_from_rows(rows: list[dict]) -> pd.DataFrame:
    """Construye el dvir_df desde filas ya parseadas (p.ej. del import del
    ELD), con las columnas garantizadas aunque `rows` venga vacio."""
    df = pd.DataFrame(rows, columns=_DVIR_COLS)
    return df.fillna("").astype(str)


def load_activity(source) -> dict:
    """Devuelve {nombre_unidad: distancia_millas}."""
    try:
        df = pd.read_csv(source, dtype=str, keep_default_na=False)
    except Exception as exc:  # noqa: BLE001
        raise ReportError(
            f"Could not read the activity CSV: {exc}") from exc
    df.columns = [c.strip() for c in df.columns]
    name_col = next(
        (c for c in df.columns if c.lower().startswith("vehicle")), None)
    dist_col = next(
        (c for c in df.columns if c.lower().startswith("distance")), None)
    if not name_col or not dist_col:
        raise ReportError(
            "The activity CSV has no 'Vehicle Name' / "
            "'Distance' columns.")
    activity = {}
    for _, r in df.iterrows():
        unit = str(r[name_col]).strip()
        if not unit:
            continue
        try:
            dist = float(str(r[dist_col]).replace(",", "") or 0)
        except ValueError:
            dist = 0.0
        activity[unit] = dist
    return activity


def load_roster(source) -> dict:
    """Devuelve {unidad_normalizada: conductor}. source: ruta o texto CSV."""
    roster = {}
    if source is None:
        return roster
    if hasattr(source, "read"):
        text = source.read()
        if isinstance(text, bytes):
            text = text.decode("utf-8-sig")
        handle = io.StringIO(text)
    else:
        handle = open(source, "r", encoding="utf-8-sig", newline="")
    try:
        for row in csv.DictReader(handle):
            keys = {k.lower().strip(): k for k in row}
            tk = keys.get("truck") or keys.get("unit") or keys.get("camion")
            dk = keys.get("driver") or keys.get("conductor")
            if not tk:
                continue
            unit = str(row[tk]).strip()
            driver = str(row[dk]).strip() if dk else ""
            if unit:
                roster[norm(unit)] = driver
    finally:
        handle.close()
    return roster


# ---------------------------------------------------------------------------
# Construccion del informe
# ---------------------------------------------------------------------------
def _consolidate(entries):
    """entries: lista de (signed_at, status).
    Devuelve el estado del DVIR mas reciente (por hora de firma).

    Las horas son de la flota y sin zona. En la hora que se repite al
    atrasar el reloj, dos firmas ISO distintas pueden dar la misma hora o
    invertirse (06:45Z queda en 01:45 y 07:10Z en 01:10): si alguna es de
    la segunda vuelta (fold=1, ver parse_signed_at), se compara el instante
    real. Si no, la hora tal cual, como siempre."""
    if any(e[0] is not None and e[0].fold for e in entries):
        tz = _fleet_tz()

        def when(e):
            return e[0].replace(tzinfo=tz).timestamp() if e[0] \
                else float("-inf")
    else:
        def when(e):
            return e[0] or datetime.min
    latest = max(entries, key=when)
    return latest[1] or "Safe"


def _blank_row(company):
    row = {c: "" for c in COLUMNS}
    row["Company"] = company
    row["is_nodvir"] = False
    return row


def _trip_cell(pretrip: dict, driver: str, field: str = "pre") -> str:
    """Texto de la celda Pre-trip de un conductor: la duración total de sus
    segmentos On Duty con esa remark, o '⚠ NO PRE-TRIP' si no la hizo."""
    rec = pretrip.get(name_key(driver)) if pretrip else None
    secs = rec.get(field) if rec else None
    return format_duration(secs) if secs is not None else NO_PRETRIP_TEXT


def _no_trip_group(group: dict) -> bool:
    """True si el conductor del grupo NO registró el pre-trip (celda
    '⚠ NO PRE-TRIP'). Esos grupos van al fondo del reporte, junto con los
    NO DVIR."""
    return group["rows"][0].get("Pre-trip") == NO_PRETRIP_TEXT


def build_report(dvir_df, activity, roster, min_miles, company, pretrip=None,
                 include_pretrip: bool = True):
    """Devuelve una lista de grupos. Cada grupo:
        {"truck_merge": bool, "rows": [row_dict, ...]}

    `pretrip`: {clave_de_nombre: {"pre", "post"}} de `core.pretrip` (logs de
    HoS); solo se usa el pre-trip. Si es None, todos quedan como NO PRE-TRIP.

    `include_pretrip`: plantilla Standard (True) vs Legacy (False). En Legacy
    se quita la columna Pre-trip del reporte (el viejo de DVIR + Activity).
    """
    pretrip = pretrip or {}
    # Lookup normalizado para resolver la distancia por camion sin que
    # un espacio o un cambio de mayusculas la pierdan.
    activity_by_norm = {norm(k): v for k, v in activity.items()}

    def _dist(unit) -> str:
        return f"{activity_by_norm.get(norm(unit), 0.0):.1f}"

    drivers = {}
    truck_has_dvir = set()

    for _, r in dvir_df.iterrows():
        author = str(r["Author"]).strip()
        if not author:
            continue
        signed = parse_signed_at(r["Signed At"])
        status = str(r["Status"]).strip() or "Safe"
        d = drivers.setdefault(author, {"trucks": {}, "trailers": {}})
        veh = str(r["Vehicle Name"]).strip()
        trl = str(r["Trailer"]).strip()
        if veh:
            d["trucks"].setdefault(veh, []).append((signed, status))
            truck_has_dvir.add(norm(veh))
        if trl:
            d["trailers"].setdefault(trl, []).append((signed, status))

    groups = []
    for driver in drivers:
        data = drivers[driver]
        trucks = [(u, _consolidate(e))
                  for u, e in sorted(data["trucks"].items())]
        trailers = [(u, _consolidate(e))
                    for u, e in sorted(data["trailers"].items())]
        n = max(len(trucks), len(trailers), 1)
        rows = []
        for i in range(n):
            row = _blank_row(company)
            row["Driver"] = driver if i == 0 else ""
            # Pre-trip es por conductor: va solo en la primera fila y se
            # fusiona hacia abajo (como el nombre).
            if i == 0:
                row["Pre-trip"] = _trip_cell(pretrip, driver)
            if i < len(trucks):
                unit, status = trucks[i]
                row["Trk#"] = unit
                row["DVIR trk"] = status
                row["Distance (mi)"] = _dist(unit)
            elif i == 0 and not trucks:
                for c in TRUCK_SIDE:
                    row[c] = "-"
            if i < len(trailers):
                unit, status = trailers[i]
                row["Trl#"] = unit
                row["DVIR trl"] = status
            elif i == 0 and not trailers:
                for c in TRAILER_SIDE:
                    row[c] = "-"
            rows.append(row)
        truck_merge = len(rows) > 1 and all(r["Trk#"] == "" for r in rows[1:])
        groups.append({"truck_merge": truck_merge, "rows": rows})

    # Ordenar los grupos por unidad (Trk#) alfabeticamente.
    def _unit_key(group):
        first = group["rows"][0]
        unit = first["Trk#"] if first["Trk#"] not in ("", "-") \
            else first["Trl#"]
        return norm(unit)

    groups.sort(key=_unit_key)

    # NO DVIR: camiones activos sin DVIR de camion (ordenados por unidad).
    nodvir = []
    for unit, dist in sorted(activity.items()):
        if dist < min_miles or norm(unit) in truck_has_dvir:
            continue
        driver = roster.get(norm(unit), "")
        row = _blank_row(company)
        row["Driver"] = driver
        row["Trk#"] = unit
        row["DVIR trk"] = NO_DVIR_TEXT
        row["Pre-trip"] = _trip_cell(pretrip, driver) if driver \
            else NO_PRETRIP_TEXT
        row["Distance (mi)"] = _dist(unit)
        row["is_nodvir"] = True
        nodvir.append((norm(unit), {"truck_merge": False, "rows": [row]}))
    nodvir.sort(key=lambda x: x[0])

    # Orden final: arriba los conductores con DVIR que registraron al menos una
    # inspección (pre o post); al fondo, los que no registraron ninguna, y por
    # último los NO DVIR. Cada bloque conserva el orden por unidad.
    top = [g for g in groups if not _no_trip_group(g)]
    bottom = [g for g in groups if _no_trip_group(g)]
    result = top + bottom + [g for _, g in nodvir]
    if not include_pretrip:                       # plantilla Legacy
        for g in result:
            for r in g["rows"]:
                r.pop("Pre-trip", None)
    return result


# ----- Plantillas de reporte (que columnas / que inputs) -------------------
REPORT_TEMPLATES = [
    {"id": "standard", "name": "Standard (DVIR + Activity + Pre-trip)",
     "pretrip": True},
    {"id": "legacy", "name": "Legacy (DVIR + Activity)", "pretrip": False},
]


def template_pretrip(template_id: str) -> bool:
    """True si la plantilla incluye la columna Pre-trip (default: si)."""
    for t in REPORT_TEMPLATES:
        if t["id"] == template_id:
            return t["pretrip"]
    return True


def columns_for_groups(groups) -> list[str]:
    """Columnas del reporte segun lo que traen las filas (Legacy = sin
    Pre-trip). Se deriva de los datos, no hace falta guardar la plantilla."""
    has_pt = any("Pre-trip" in r for g in groups for r in g["rows"])
    return [c for c in COLUMNS if c != "Pre-trip" or has_pt]


def report_stats(groups):
    rows = sum(len(g["rows"]) for g in groups)
    nodvir = sum(1 for g in groups for r in g["rows"] if r["is_nodvir"])
    return {
        "drivers": len(groups),
        "rows": rows,
        "no_dvir": nodvir,
    }


def block_metrics(dvir_df, groups) -> dict:
    """Metricas del bloque para el panel:
      n_reports      - conductores distintos que hicieron DVIR
      n_no_dvir      - filas NO DVIR
      n_unsafe       - inspecciones en estado Unsafe
      fleet_safe_pct - % de inspecciones del dia en estado Safe
    """
    authors = {str(a).strip() for a in dvir_df["Author"]}
    authors.discard("")
    status = dvir_df["Status"].astype(str).str.strip()
    total = len(dvir_df)
    n_safe = int((status == "Safe").sum())
    n_unsafe = int((status == "Unsafe").sum())
    n_no_dvir = sum(1 for g in groups for r in g["rows"]
                    if r["is_nodvir"])
    return {
        "n_reports": len(authors),
        "n_no_dvir": n_no_dvir,
        "n_unsafe": n_unsafe,
        "fleet_safe_pct": round(n_safe / total * 100, 1) if total else 0.0,
    }


def _clean(value) -> str:
    s = str(value or "").strip()
    return "" if s in ("-", "nan") else s


def extract_defects(dvir_df) -> list[dict]:
    """Defectos reportados en los DVIR del dia (camion y trailer).

    Devuelve un registro por inspeccion con detalle de defecto o estado
    distinto de Safe."""
    defects = []
    for _, r in dvir_df.iterrows():
        author = _clean(r["Author"])
        status = _clean(r["Status"]) or "Safe"
        signed = _clean(r["Signed At"])
        dtype = _clean(r.get("Type"))
        mechanic = _clean(r.get("Mechanic/Agent"))
        notes = _clean(r.get("Mechanic Notes"))
        sides = [
            (_clean(r["Vehicle Name"]), "truck",
             _clean(r.get("Vehicle Defect Details"))),
            (_clean(r["Trailer"]), "trailer",
             _clean(r.get("Trailer Defect Details"))),
        ]
        for unit, kind, detail in sides:
            if not unit:
                continue
            if not detail and status not in ("Unsafe", "Resolved"):
                continue
            defects.append({
                "driver": author,
                "unit": unit,
                "unit_kind": kind,
                "dvir_type": dtype,
                "status": status,
                "detail": detail,
                "mechanic": mechanic,
                "mechanic_notes": notes,
                "signed_at": signed,
            })
    return defects


def dvir_looks_incomplete(groups) -> bool:
    """Heuristica: el bloque tiene >=3 filas NO DVIR y mas NO DVIR que
    conductores con DVIR. Suele indicar un CSV de DVIR incompleto."""
    nodvir = sum(1 for g in groups for r in g["rows"] if r["is_nodvir"])
    with_dvir = len(groups) - nodvir
    return nodvir >= 3 and nodvir > with_dvir
