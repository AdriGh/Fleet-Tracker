"""org plan: organization.plan (basic | fleet | premium)

Revision ID: c9d0e1f2a3b4
Revises: a9b8c7d6e5f4
Create Date: 2026-12-01 12:00:00.000000

v2.20: el sitio vende tres planes y la app tiene que respetarlos (ver
app/core/plans.py). Cada organización lleva su plan; las existentes quedan en
'fleet' (server_default), que es lo que la app traía hasta hoy: nadie pierde
nada al desplegar. El valor por defecto es una decisión PENDIENTE del dueño;
cambiar el plan de una org después es `python scripts/set_plan.py <slug> <plan>`.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c9d0e1f2a3b4'
down_revision: Union[str, Sequence[str], None] = 'a9b8c7d6e5f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Agrega organization.plan NOT NULL con server_default 'fleet' (rellena
    las filas existentes). batch por portabilidad: en SQLite recrea la tabla,
    en Postgres es un ADD COLUMN directo (sin reescribir la tabla en PG 11+)."""
    with op.batch_alter_table("organization") as batch:
        batch.add_column(sa.Column(
            "plan", sa.String(length=16), nullable=False,
            server_default="fleet"))


def downgrade() -> None:
    with op.batch_alter_table("organization") as batch:
        batch.drop_column("plan")
