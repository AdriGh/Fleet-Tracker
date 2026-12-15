"""dvir: el registro de los DVIR de la app y el enlace de sus defectos

Revision ID: b5e1c7d3f9a2
Revises: a4f8c2e6b9d1
Create Date: 2026-12-15 12:00:00.000000

Fase 2a de la fusión DVIR + walkaround:
- tabla `dvir`: una fila por inspección firmada. Nace al enviar un
  walkaround (source 'app'); las columnas de las extensiones (ELD, archivos,
  remolque, tipo de inspección, revisión del anterior, retiro) existen desde
  ya y quedan vacías hasta su decisión;
- `defect` gana dvir_id, walkaround_step_id, category, tire_pos y
  opened_at; `workflow_step` y `walkaround_step` ganan category.

Relleno (core/dvir_backfill.backfill_2a, solo en línea): un DVIR por cada
walkaround enviado, el enlace exacto de los defectos viejos de la app con su
paso o su llanta (si dos corridas empatan se reparte en orden y el caso se
lista en el log), las categorías del formulario por defecto y opened_at de
todos los defectos. Las horas viejas de las corridas están en la hora del
server: FLEET_SERVER_TZ fija esa zona si el proceso que migra no la tiene.
Con --sql solo sale el SQL de las categorías: el resto necesita leer los
datos.

Espejo para el SQLite de desarrollo en db._migrate_dvir. La bajada borra la
tabla y las columnas: los walkarounds y los defectos quedan como estaban
antes de la subida.
"""
import logging
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.core import dvir_backfill, fleet_time


revision: str = 'b5e1c7d3f9a2'
down_revision: Union[str, Sequence[str], None] = 'a4f8c2e6b9d1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

log = logging.getLogger("alembic.runtime.migration")


def upgrade() -> None:
    op.create_table(
        "dvir",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("org_id", sa.Integer(),
                  sa.ForeignKey("organization.id"), nullable=True),
        sa.Column("source", sa.String(length=8), nullable=False,
                  server_default="app"),
        sa.Column("external_id", sa.String(length=128), nullable=True),
        sa.Column("walkaround_id", sa.Integer(), nullable=True),
        sa.Column("company", sa.String(length=64), nullable=False,
                  server_default=""),
        sa.Column("driver", sa.String(length=128), nullable=False,
                  server_default=""),
        sa.Column("driver_user_id", sa.Integer(), nullable=True),
        sa.Column("entered_by_user_id", sa.Integer(), nullable=True),
        sa.Column("unit", sa.String(length=64), nullable=False),
        sa.Column("unit_kind", sa.String(length=16), nullable=False,
                  server_default="truck"),
        sa.Column("trailer", sa.String(length=64), nullable=False,
                  server_default=""),
        sa.Column("inspection_type", sa.String(length=8), nullable=False,
                  server_default=""),
        sa.Column("signed", sa.Boolean(), nullable=False,
                  server_default=sa.false()),
        sa.Column("result", sa.String(length=8), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False),
        sa.Column("driver_declared", sa.String(length=12), nullable=False,
                  server_default=""),
        sa.Column("defects_count", sa.Integer(), nullable=False,
                  server_default="0"),
        sa.Column("signed_at", sa.DateTime(), nullable=False),
        sa.Column("fleet_day", sa.Date(), nullable=False),
        sa.Column("started_at", sa.DateTime(), nullable=True),
        sa.Column("odometer", sa.Integer(), nullable=True),
        sa.Column("prev_dvir_id", sa.Integer(), nullable=True),
        sa.Column("prev_reviewed", sa.Boolean(), nullable=True),
        sa.Column("merged_into", sa.Integer(), nullable=True),
        sa.Column("raw_status", sa.String(length=32), nullable=False,
                  server_default=""),
        sa.Column("withdrawn", sa.Boolean(), nullable=False,
                  server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_dvir_org_id", "dvir", ["org_id"])
    op.create_index("ix_dvir_org_fleet_day", "dvir", ["org_id", "fleet_day"])
    op.create_index("ix_dvir_org_unit_signed", "dvir",
                    ["org_id", "unit", "signed_at"])
    op.create_index("ux_dvir_walkaround_id", "dvir", ["walkaround_id"],
                    unique=True)

    with op.batch_alter_table("defect") as batch:
        batch.add_column(sa.Column("dvir_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("walkaround_step_id", sa.Integer(),
                                   nullable=True))
        batch.add_column(sa.Column("category", sa.String(length=40),
                                   nullable=False, server_default=""))
        batch.add_column(sa.Column("tire_pos", sa.String(length=6),
                                   nullable=False, server_default=""))
        batch.add_column(sa.Column("opened_at", sa.DateTime(),
                                   nullable=True))
    op.create_index("ix_defect_dvir_id", "defect", ["dvir_id"])
    for table in ("workflow_step", "walkaround_step"):
        with op.batch_alter_table(table) as batch:
            batch.add_column(sa.Column("category", sa.String(length=40),
                                       nullable=False, server_default=""))

    if op.get_context().as_sql:
        op.get_context().impl.static_output(
            "-- fase 2a: el relleno de los DVIR, del enlace de los defectos "
            "y de opened_at corre solo en línea (alembic upgrade sin --sql); "
            "acá van solo las categorías de los pasos.")
        for stmt in dvir_backfill.category_stmts():
            op.execute(stmt)
        return
    rep = dvir_backfill.backfill_2a(op.get_bind(), fleet_time.default_name(),
                                    fleet_time.server_zone())
    for line in rep.lines():
        log.info("fase 2a: %s", line)


def downgrade() -> None:
    for table in ("walkaround_step", "workflow_step"):
        with op.batch_alter_table(table) as batch:
            batch.drop_column("category")
    op.drop_index("ix_defect_dvir_id", table_name="defect")
    with op.batch_alter_table("defect") as batch:
        batch.drop_column("opened_at")
        batch.drop_column("tire_pos")
        batch.drop_column("category")
        batch.drop_column("walkaround_step_id")
        batch.drop_column("dvir_id")
    op.drop_index("ux_dvir_walkaround_id", table_name="dvir")
    op.drop_index("ix_dvir_org_unit_signed", table_name="dvir")
    op.drop_index("ix_dvir_org_fleet_day", table_name="dvir")
    op.drop_index("ix_dvir_org_id", table_name="dvir")
    op.drop_table("dvir")
