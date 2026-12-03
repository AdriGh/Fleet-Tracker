# -*- coding: utf-8 -*-
"""Cambia el plan (Basic / Fleet / Premium) de una organización.

El plan decide qué funciones trae la org (ver app/core/plans.py) y NO se
cambia desde la app: el admin del cliente solo lo ve en Settings → Plan. No
hay pagos ni facturación todavía, así que esto lo corre el operador.

Uso (desde la carpeta backend/):
    py scripts/set_plan.py                    # lista las organizaciones y su plan
    py scripts/set_plan.py <slug> <plan>      # p.ej.: py scripts/set_plan.py default basic

En el contenedor (Dokploy):
    docker compose exec app python scripts/set_plan.py default basic

El cambio rige en la siguiente request (el plan no se cachea); el frontend lo
toma al recargar la página.

En los dos modos, la primera línea dice sobre qué base trabaja ("Base: ...",
sin la contraseña; una SQLite con ruta relativa suma la ruta completa del
archivo). Sin DATABASE_URL (ni POSTGRES_*) es la SQLite de desarrollo,
backend/dvir.db: fuera del contenedor NO es producción. Si esa SQLite no
existe, el script avisa antes de crearla (una base nueva, solo con la org
'default').

Una URL con una '@' sin codificar en el usuario o la contraseña (va como
%40) no se muestra: ya no se sabe dónde termina la contraseña. Y si con la
URL no hay forma de conectar (esa '@' dejó un host imposible, o no se lee
como URL de base), el script corta ahí con un error, sin tocar nada.
"""

import os
import sys

# Permite ejecutarlo como 'py scripts/set_plan.py' desde backend/.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy.engine import make_url  # noqa: E402

from app import config  # noqa: E402
from app.core import plans  # noqa: E402


def _sqlite_file(url: str) -> str:
    """Ruta del archivo si la base es una SQLite de archivo; '' si es
    Postgres, una SQLite en memoria o una URL que no se entiende."""
    try:
        u = make_url(url)
    except Exception:
        return ""
    name = u.database or ""
    if (u.get_backend_name() != "sqlite" or not name or name == ":memory:"
            or name.startswith("file:")):
        return ""
    return name


# Lo que sale en lugar de la URL cuando mostrarla podría mostrar parte de la
# contraseña.
_NOT_SHOWN = ("(no se muestra: la URL trae una '@' sin codificar; en el "
              "usuario o la contraseña va como %40)")


def _stray_at(u) -> str:
    """Dónde quedó una '@' que no separa las credenciales del host: "host",
    "resto" (el nombre de la base o el query) o "" si no hay ninguna.

    Una '@' sin codificar en el usuario o la contraseña parte la URL en otro
    lugar, y lo que sigue de la contraseña queda como host, como nombre de
    base o en el query. En el host nunca es válida (esa URL no conecta); en
    el resto podría ser legítima. En una SQLite es parte de la ruta."""
    if u.get_backend_name() == "sqlite":
        return ""
    if "@" in (u.host or ""):
        return "host"
    rest = [u.database or ""]
    for key, value in u.query.items():
        rest.append(key)
        rest.extend(value if isinstance(value, tuple) else (value,))
    return "resto" if any("@" in part for part in rest) else ""


def _db_label(url: str) -> str:
    """La URL de la base para mostrar, sin la contraseña: ni la de
    usuario:contraseña ni la que viene en el query (?password=,
    ?sslpassword=). Si trae una '@' fuera de lugar no se muestra nada de la
    URL: no se sabe dónde termina la contraseña. Una SQLite con ruta relativa
    suma la ruta completa: el archivo depende de la carpeta desde donde se
    corre el script."""
    try:
        u = make_url(url)
        if _stray_at(u):
            return _NOT_SHOWN
        secret = [k for k in u.query if "pass" in k.lower()]
        if secret:
            u = u.difference_update_query(secret)
        label = u.render_as_string(hide_password=True)
    except Exception:
        # Nunca se imprime la URL cruda: puede traer la contraseña.
        return "(URL de base no reconocida)"
    path = _sqlite_file(url)
    if path and not os.path.isabs(path):
        label += f"  ({os.path.abspath(path)})"
    return label


def _is_missing_sqlite(url: str) -> bool:
    """True si la base es un archivo SQLite local que todavía NO existe (no
    aplica a Postgres ni a una SQLite en memoria)."""
    path = _sqlite_file(url)
    return bool(path) and not os.path.exists(path)


def _cannot_connect(url: str) -> bool:
    """True si con esa URL no hay forma de conectar: no se lee como URL de
    base, o una '@' sin codificar dejó un host imposible. El script corta
    ahí: el error de la conexión nombraría ese host (o el puerto), que es lo
    que sigue de la contraseña."""
    try:
        return _stray_at(make_url(url)) == "host"
    except Exception:
        return True


def _safe_output() -> None:
    """Con la salida redirigida en Windows (cp1252), un carácter que esa
    página no tiene (la flecha de la ayuda, el nombre de una organización)
    cortaba el script con UnicodeEncodeError: ahora sale como '?'. Solo
    stdout: stderr nunca cortaba (escribe el código del carácter), y así un
    traceback conserva su detalle."""
    try:
        sys.stdout.reconfigure(errors="replace")
    except Exception:
        pass


def _print_db() -> None:
    """Dice sobre qué base trabaja el script. Va ANTES de usar plans: su primer
    acceso importa app.db, que abre la base y, si es una SQLite que no existe,
    crea el archivo (y ya no se podría saber que era nuevo). Con flush: si
    la conexión se cuelga y la salida va a un pipe, la línea igual se ve."""
    print(f"Base: {_db_label(config.DATABASE_URL)}", flush=True)
    if _is_missing_sqlite(config.DATABASE_URL):
        print("AVISO: ese archivo SQLite no existe. Si el script sigue, lo "
              "crea: una base nueva, solo con la org 'default' y sin datos. "
              "Probablemente NO es la base que querías tocar (en producción "
              "el script se corre dentro del contenedor, o con DATABASE_URL "
              "apuntando a la base real).", flush=True)


def _print_orgs() -> None:
    orgs = plans.list_orgs()
    if not orgs:
        print("No hay organizaciones en la base.")
        return
    print("Organizaciones:")
    for o in orgs:
        print(f"  - {o['slug']:<20} {plans.PLAN_LABELS[o['plan']]:<8} "
              f"{o['name']}")


def main() -> int:
    _safe_output()
    args = sys.argv[1:]
    if len(args) not in (0, 2):
        print(__doc__)
        return 2
    _print_db()
    if _cannot_connect(config.DATABASE_URL):
        print("Error: con esa DATABASE_URL no se puede conectar: no se lee "
              "como URL de base, o trae una '@' sin codificar en el usuario "
              "o la contraseña (va como %40). No se cambió nada.")
        return 1
    if not args:
        _print_orgs()
        print(f"\nPara cambiar: py scripts/set_plan.py <slug> "
              f"<{'|'.join(plans.PLANS)}>")
        return 0
    try:
        out = plans.set_plan(args[0], args[1])
    except ValueError as exc:
        print(f"Error: {exc}")
        return 1
    print(f"Listo: '{out['slug']}' quedó en {plans.PLAN_LABELS[out['plan']]}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
