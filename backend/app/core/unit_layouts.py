# -*- coding: utf-8 -*-
"""Layouts de unidad (v2.21): de qué ejes y llantas está hecha cada unidad.

Alimenta el diagrama por unidad (vista superior) y el paso "tires" del
walkaround: el driver califica CADA llanta (good / fair / bad + profundidad
de banda en 32avos) en vez de una foto genérica de "gomas".

Posiciones con la convención de la industria (la misma que usan los talleres
y los DVIR): el eje 1 de un tractor es el de dirección con LF / RF; los
demás ejes se numeran de adelante hacia atrás con lado (L/R) y, si son
duales, exterior/interior (O/I): 2LO, 2LI, 2RI, 2RO. Los tráileres numeran
sus propios ejes desde 1 (1LO … 2RO). Las llantas anchas ("super single")
van sin O/I: 2L, 2R.

`walk` es el orden en que el driver recorre la unidad: baja por el lado
izquierdo de adelante hacia atrás y vuelve por el derecho hacia adelante.
Es el orden de las pantallas del paso "tires".

El catálogo vive SOLO acá: el frontend (y la app móvil) lo piden a la API y
dibujan desde los ejes, así ninguna posición se define en dos lugares.
"""

from __future__ import annotations

# (tipo de eje, duales)
_STEER = ("steer", False)
_DRIVE = ("drive", True)
_DRIVE_WIDE = ("drive", False)
_TRAILER = ("trailer", True)

# Orden = orden del selector en la UI. `kind` es el de truckZones
# (truck | trailer); el chasis portacontenedor es un tráiler.
LAYOUTS: dict[str, dict] = {
    "tractor_6x4": {
        "label": "Tractor · 3 axles · 10 tires", "kind": "truck",
        "body": "tractor", "axles": (_STEER, _DRIVE, _DRIVE)},
    "tractor_6x4_wide": {
        "label": "Tractor · 3 axles · wide-base drives", "kind": "truck",
        "body": "tractor", "axles": (_STEER, _DRIVE_WIDE, _DRIVE_WIDE)},
    "tractor_4x2": {
        "label": "Tractor · 2 axles · 6 tires", "kind": "truck",
        "body": "tractor", "axles": (_STEER, _DRIVE)},
    "straight_truck": {
        "label": "Straight truck · 2 axles · 6 tires", "kind": "truck",
        "body": "box_truck", "axles": (_STEER, _DRIVE)},
    "trailer_tandem": {
        "label": "Dry van · tandem · 8 tires", "kind": "trailer",
        "body": "van", "axles": (_TRAILER, _TRAILER)},
    "reefer_tandem": {
        "label": "Reefer · tandem · 8 tires", "kind": "trailer",
        "body": "reefer", "axles": (_TRAILER, _TRAILER)},
    "flatbed_tandem": {
        "label": "Flatbed · tandem · 8 tires", "kind": "trailer",
        "body": "flatbed", "axles": (_TRAILER, _TRAILER)},
    "chassis_tandem": {
        "label": "Container chassis · tandem · 8 tires", "kind": "trailer",
        "body": "chassis", "axles": (_TRAILER, _TRAILER)},
}

DEFAULT_TRUCK = "tractor_6x4"
DEFAULT_TRAILER = "trailer_tandem"


def _axle_positions(n: int, akind: str, dual: bool) -> list[str]:
    """Posiciones del eje `n` en orden izquierda → derecha (vista superior,
    frente arriba): LO, LI, RI, RO para duales. Con el eje de dirección
    como 1, los motrices de un tractor quedan 2 y 3; un tráiler (sin eje de
    dirección) numera los suyos 1 y 2."""
    if akind == "steer":
        return ["LF", "RF"]
    if dual:
        return [f"{n}LO", f"{n}LI", f"{n}RI", f"{n}RO"]
    return [f"{n}L", f"{n}R"]


def _walk(axles: list[dict]) -> list[str]:
    """Orden de recorrido: lado izquierdo de adelante hacia atrás (exterior
    antes que interior), después el derecho de atrás hacia adelante."""
    left: list[str] = []
    right: list[str] = []
    for a in axles:
        ps = a["positions"]
        half = len(ps) // 2
        left += ps[:half]                    # LO, LI  (o LF / nL)
        right.append(list(reversed(ps[half:])))  # RO, RI (o RF / nR)
    out = list(left)
    for grp in reversed(right):
        out += grp
    return out


def spec(layout_id: str) -> dict:
    """Layout completo para dibujar e inspeccionar. KeyError si no existe."""
    lay = LAYOUTS[layout_id]
    axles = []
    for i, (akind, dual) in enumerate(lay["axles"], start=1):
        axles.append({
            "n": i, "kind": akind, "dual": dual,
            "positions": _axle_positions(i, akind, dual),
        })
    return {
        "id": layout_id, "label": lay["label"], "kind": lay["kind"],
        "body": lay["body"], "axles": axles, "walk": _walk(axles),
    }


def positions(layout_id: str) -> list[str]:
    return spec(layout_id)["walk"]


def is_steer(position: str) -> bool:
    return position in ("LF", "RF")


def catalog() -> list[dict]:
    return [spec(k) for k in LAYOUTS]


def default_layout(kind: str = "", unit_type: str = "",
                   subtype: str = "") -> str:
    """Layout por defecto según lo que se sabe de la unidad. Las pistas
    vienen del fleet (Samsara / alta manual / demo): chasis, tráiler (reefer
    o flatbed por subtipo) o, si no, tractor de 3 ejes, el más común en
    flotas Clase 8. El taller lo corrige por unidad si no coincide."""
    t = (unit_type or "").strip().lower()
    k = (kind or "").strip().lower()
    s = (subtype or "").strip().lower()
    # El subtipo es texto libre (alta manual): "chassis" en el de un CAMIÓN
    # ("cab chassis") no lo vuelve un chasis portacontenedor.
    if t == "chassis" or (t != "truck" and k != "truck" and "chassis" in s):
        return "chassis_tandem"
    if k == "trailer" or t == "trailer":
        if "reefer" in s:
            return "reefer_tandem"
        if "flat" in s:
            return "flatbed_tandem"
        return DEFAULT_TRAILER
    if "straight" in s or "box" in s:
        return "straight_truck"
    return DEFAULT_TRUCK


def layout_for(unit: str, kind: str = "", unit_type: str = "",
               subtype: str = "") -> dict:
    """Layout de UNA unidad: el que el taller fijó a mano (unit_settings) o,
    si no hay, el default por tipo. `override` dice cuál de los dos es."""
    from . import unit_settings  # import diferido (orden de carga)
    chosen = unit_settings.get_unit(unit).get("layout", "") if unit else ""
    lid = chosen if chosen in LAYOUTS else default_layout(
        kind, unit_type, subtype)
    out = spec(lid)
    out["override"] = chosen in LAYOUTS
    return out
