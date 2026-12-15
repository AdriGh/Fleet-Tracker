# -*- coding: utf-8 -*-
"""Cuenta, por taller, los defectos de la app abiertos y sus grupos.

Para correr ANTES de desplegar la fase 1 de la fusión DVIR + walkaround:
desde esa versión, los defectos que nacieron en la app y nadie cerró
aparecen de golpe en Defects, Fleet y el Dashboard. Con este número se sabe
el tamaño del salto en cada taller (y si conviene avisarle que use "Close
all for this unit").

Solo lee: no corre create_all ni migraciones y funciona sobre la base de
antes o de después de la migración.

Uso (desde la carpeta backend/):
    py scripts/count_app_defects.py

En el servidor (Dokploy), ANTES de desplegar, el contenedor que corre es el
de la versión anterior y no trae este script. Dos caminos:

- Con la imagen nueva, contra la misma base (no toca el esquema):
    docker compose build app
    docker compose run --rm --no-deps app python scripts/count_app_defects.py

- Sin la imagen nueva, la misma cuenta en SQL, con el usuario y la base del
  .env (fleet / fleet si no se cambiaron). "filas" da lo mismo que el
  script; "unidades" y "textos" son topes de "unidades" y "grupos", porque
  el script junta los nombres que solo cambian en espacios o mayúsculas, los
  re-reportes de una llanta aunque cambie la profundidad y los textos que
  solo cambian en mayúsculas, espacios o puntuación final:
    docker compose exec db psql -U fleet -d fleet -c "
      SELECT o.slug, count(*) AS filas, count(DISTINCT d.unit) AS unidades,
             count(DISTINCT d.unit || '|' || d.detail) AS textos
      FROM defect d LEFT JOIN organization o ON o.id = d.org_id
      WHERE d.source = 'walkaround' AND d.status = 'open'
      GROUP BY o.slug ORDER BY filas DESC"

Después de desplegar, el script dice cuántos siguen abiertos:
    docker compose exec app python scripts/count_app_defects.py
"""

import os
import sys

# Permite ejecutarlo como 'py scripts/count_app_defects.py' desde backend/.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# Sin el create_all de arranque: no debe tocar el esquema (antes de la
# migración crearía defect_event y la migración fallaría después).
os.environ["FLEET_SKIP_DB_INIT"] = "1"

from app.core import app_defects  # noqa: E402


def main() -> int:
    rows = app_defects.open_counts_by_org()
    if not rows:
        print("No hay defectos de la app abiertos.")
        return 0
    print(f"{'taller':<24} {'grupos':>7} {'filas':>7} {'unidades':>9}")
    for o in rows:
        slug = o["slug"] or f"(org {o['org_id']})"
        print(f"{slug:<24} {o['open_groups']:>7} {o['open_rows']:>7} "
              f"{o['units']:>9}")
    total = sum(o["open_groups"] for o in rows)
    print(f"\nTotal: {total} grupos abiertos en {len(rows)} taller(es).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
