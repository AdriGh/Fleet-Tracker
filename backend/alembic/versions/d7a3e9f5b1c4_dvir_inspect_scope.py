"""role_scope: dvir.inspect para los roles que ya editan unidades o mantenimiento

Revision ID: d7a3e9f5b1c4
Revises: c6f2d8e4a0b3
Create Date: 2026-12-15 12:20:00.000000

D8 de la fusión DVIR + walkaround: hacer un DVIR por un chofer desde la web
o el teléfono del taller pide el permiso nuevo dvir.inspect. Los permisos
por defecto ya lo traen (dispatcher, safety y mechanic; el admin tiene
todo), pero una org que personalizó su matriz (role_scope autoritativa) no
lo tendría y, al desplegar, solo su admin podría hacer un DVIR. Esta
migración se lo da, en esas orgs, a los roles que hoy tienen maint.edit o
fleet.edit, sin repetir filas.

Espejo para el SQLite de desarrollo en db._migrate_dvir. La bajada quita el
permiso de todas las filas (el código de antes no lo conoce).
"""
import logging
from typing import Sequence, Union

from alembic import op

from app.core import dvir_backfill


revision: str = 'd7a3e9f5b1c4'
down_revision: Union[str, Sequence[str], None] = 'c6f2d8e4a0b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

log = logging.getLogger("alembic.runtime.migration")


def upgrade() -> None:
    if op.get_context().as_sql:
        op.execute(dvir_backfill.grant_stmt())
        return
    granted = dvir_backfill.grant_dvir_inspect(op.get_bind())
    log.info("D8: dvir.inspect para %s roles de orgs con matriz propia",
             granted)


def downgrade() -> None:
    op.execute(dvir_backfill.revoke_stmt())
