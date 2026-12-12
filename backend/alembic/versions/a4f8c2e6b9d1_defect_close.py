"""defect_close: cierre de los defectos de la app (resolution, resolved_at, defect_event)

Revision ID: a4f8c2e6b9d1
Revises: f2a3b4c5d6e7
Create Date: 2026-12-12 12:00:00.000000

Fase 1 de la fusión DVIR + walkaround: los defectos que nacen en la app
(source 'walkaround') se cierran a mano con una resolución (repaired,
not_needed, duplicate) y una nota obligatoria. `defect` guarda el estado
actual (resolution + resolved_at) y `defect_event` la historia: una fila por
cierre o reapertura, que solo se agrega.

Sin relleno: los defectos de la app siguen 'open' hasta que alguien los
cierre. Espejo para el SQLite de desarrollo en db._migrate. La bajada borra
la historia y la resolución; el status de cada defecto queda como está.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a4f8c2e6b9d1'
down_revision: Union[str, Sequence[str], None] = 'f2a3b4c5d6e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("defect") as batch:
        batch.add_column(sa.Column("resolution", sa.String(length=16),
                                   nullable=False, server_default=""))
        batch.add_column(sa.Column("resolved_at", sa.DateTime(),
                                   nullable=True))

    op.create_table(
        "defect_event",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("org_id", sa.Integer(),
                  sa.ForeignKey("organization.id"), nullable=True),
        sa.Column("defect_id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=12), nullable=False),
        sa.Column("resolution", sa.String(length=16), nullable=False,
                  server_default=""),
        sa.Column("note", sa.Text(), nullable=False, server_default=""),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("mechanic", sa.String(length=128), nullable=False,
                  server_default=""),
        sa.Column("wo_id", sa.Integer(), nullable=True),
        sa.Column("at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_defect_event_org_id", "defect_event", ["org_id"])
    op.create_index("ix_defect_event_defect_id", "defect_event",
                    ["defect_id"])


def downgrade() -> None:
    op.drop_index("ix_defect_event_defect_id", table_name="defect_event")
    op.drop_index("ix_defect_event_org_id", table_name="defect_event")
    op.drop_table("defect_event")
    with op.batch_alter_table("defect") as batch:
        batch.drop_column("resolved_at")
        batch.drop_column("resolution")
