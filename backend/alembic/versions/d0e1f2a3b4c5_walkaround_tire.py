"""walkaround_tire: calificación por llanta del walkaround

Revision ID: d0e1f2a3b4c5
Revises: c9d0e1f2a3b4
Create Date: 2026-12-01 18:00:00.000000

v2.21: el paso "tires" del walkaround califica cada llanta de la unidad
(good / fair / bad + profundidad de banda en 32avos). Una fila por posición;
el diagrama de la unidad pinta la última de cada una. Tabla nueva, no toca
las existentes.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd0e1f2a3b4c5'
down_revision: Union[str, Sequence[str], None] = 'c9d0e1f2a3b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "walkaround_tire",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("org_id", sa.Integer(),
                  sa.ForeignKey("organization.id"), nullable=True),
        sa.Column("walkaround_id", sa.Integer(), nullable=False),
        sa.Column("step_id", sa.Integer(), nullable=False),
        sa.Column("unit", sa.String(length=64), nullable=False),
        sa.Column("position", sa.String(length=6), nullable=False),
        sa.Column("rating", sa.String(length=8), nullable=False),
        sa.Column("tread_32nds", sa.Integer(), nullable=True),
        sa.Column("note", sa.String(length=200), nullable=False,
                  server_default=""),
        sa.Column("recorded_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_walkaround_tire_org_id", "walkaround_tire",
                    ["org_id"])
    op.create_index("ix_walkaround_tire_walkaround_id", "walkaround_tire",
                    ["walkaround_id"])
    op.create_index("ix_walkaround_tire_unit", "walkaround_tire", ["unit"])


def downgrade() -> None:
    op.drop_index("ix_walkaround_tire_unit", table_name="walkaround_tire")
    op.drop_index("ix_walkaround_tire_walkaround_id",
                  table_name="walkaround_tire")
    op.drop_index("ix_walkaround_tire_org_id", table_name="walkaround_tire")
    op.drop_table("walkaround_tire")
