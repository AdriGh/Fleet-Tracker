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
"""

import os
import sys

# Permite ejecutarlo como 'py scripts/set_plan.py' desde backend/.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core import plans  # noqa: E402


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
    args = sys.argv[1:]
    if not args:
        _print_orgs()
        print(f"\nPara cambiar: py scripts/set_plan.py <slug> "
              f"<{'|'.join(plans.PLANS)}>")
        return 0
    if len(args) != 2:
        print(__doc__)
        return 2
    try:
        out = plans.set_plan(args[0], args[1])
    except ValueError as exc:
        print(f"Error: {exc}")
        return 1
    print(f"Listo: '{out['slug']}' quedó en {plans.PLAN_LABELS[out['plan']]}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
