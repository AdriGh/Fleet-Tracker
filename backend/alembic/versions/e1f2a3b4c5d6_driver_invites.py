"""driver invites: user.phone + user.driver_key, tabla driver_invite

Revision ID: e1f2a3b4c5d6
Revises: d0e1f2a3b4c5
Create Date: 2026-12-01 21:00:00.000000

v2.23: choferes en la app móvil por invitación (docs/APP-MOVIL.md §3, A + B).
El usuario chofer guarda su teléfono verificado y el chofer del roster al que
representa (de ahí salen sus unidades); driver_invite guarda las invitaciones
del taller, los pedidos con el código del taller y los códigos SMS (HMAC).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e1f2a3b4c5d6'
down_revision: Union[str, Sequence[str], None] = 'd0e1f2a3b4c5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("user") as batch:
        batch.add_column(sa.Column("phone", sa.String(length=20),
                                   nullable=False, server_default=""))
        batch.add_column(sa.Column("driver_key", sa.String(length=128),
                                   nullable=False, server_default=""))

    op.create_table(
        "driver_invite",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("org_id", sa.Integer(),
                  sa.ForeignKey("organization.id"), nullable=True),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False),
        sa.Column("roster_name", sa.String(length=128), nullable=False,
                  server_default=""),
        sa.Column("phone", sa.String(length=20), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False,
                  server_default=""),
        sa.Column("token_hash", sa.String(length=64), nullable=False,
                  server_default=""),
        sa.Column("otp_hash", sa.String(length=64), nullable=False,
                  server_default=""),
        sa.Column("otp_expires_at", sa.DateTime(), nullable=True),
        sa.Column("otp_attempts", sa.Integer(), nullable=False,
                  server_default="0"),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=True),
        sa.Column("user_id", sa.Integer(), nullable=True),
    )
    op.create_index("ix_driver_invite_org_id", "driver_invite", ["org_id"])
    op.create_index("ix_driver_invite_status", "driver_invite", ["status"])
    op.create_index("ix_driver_invite_phone", "driver_invite", ["phone"])
    op.create_index("ix_driver_invite_token_hash", "driver_invite",
                    ["token_hash"])

    # Quién arrancó cada walkaround: el chofer solo ve y envía los suyos.
    with op.batch_alter_table("walkaround") as batch:
        batch.add_column(sa.Column("user_id", sa.Integer(), nullable=True))
        batch.create_index("ix_walkaround_user_id", ["user_id"])


def downgrade() -> None:
    with op.batch_alter_table("walkaround") as batch:
        batch.drop_index("ix_walkaround_user_id")
        batch.drop_column("user_id")
    for ix in ("token_hash", "phone", "status", "org_id"):
        op.drop_index(f"ix_driver_invite_{ix}", table_name="driver_invite")
    op.drop_table("driver_invite")
    with op.batch_alter_table("user") as batch:
        batch.drop_column("driver_key")
        batch.drop_column("phone")
