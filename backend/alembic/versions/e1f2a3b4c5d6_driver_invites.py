"""driver app: cuentas de chofer, membresías, invitaciones y códigos SMS

Revision ID: e1f2a3b4c5d6
Revises: d0e1f2a3b4c5
Create Date: 2026-12-01 21:00:00.000000

v2.23: choferes en la app móvil por invitación (docs/APP-MOVIL.md §3).
- driver_account: la persona (una por teléfono), con su propia sesión;
- user.driver_account_id + user.driver_key: la membresía de esa cuenta en
  un taller (una por cuenta y taller) y el chofer del roster que representa;
- driver_invite: códigos de invitación del taller (HMAC) y pedidos con el
  código del taller;
- driver_otp: códigos SMS pendientes (solo con Twilio configurado);
- walkaround.user_id: quién arrancó cada walkaround (el chofer solo ve los
  suyos).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e1f2a3b4c5d6'
down_revision: Union[str, Sequence[str], None] = 'd0e1f2a3b4c5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "driver_account",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("phone", sa.String(length=20), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False,
                  server_default=""),
        sa.Column("phone_verified_at", sa.DateTime(), nullable=True),
        sa.Column("token_version", sa.Integer(), nullable=False,
                  server_default="0"),
        sa.Column("active", sa.Boolean(), nullable=False,
                  server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(), nullable=True),
        sqlite_autoincrement=True,
    )
    op.create_index("ix_driver_account_phone", "driver_account", ["phone"],
                    unique=True)

    with op.batch_alter_table("user") as batch:
        batch.add_column(sa.Column("driver_key", sa.String(length=128),
                                   nullable=False, server_default=""))
        batch.add_column(sa.Column("driver_account_id", sa.Integer(),
                                   nullable=True))
        batch.create_index("ux_user_driver_account_org",
                           ["driver_account_id", "org_id"], unique=True)

    op.create_table(
        "driver_invite",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("org_id", sa.Integer(),
                  sa.ForeignKey("organization.id"), nullable=True),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False),
        sa.Column("roster_name", sa.String(length=128), nullable=False,
                  server_default=""),
        sa.Column("phone", sa.String(length=20), nullable=False,
                  server_default=""),
        sa.Column("name", sa.String(length=120), nullable=False,
                  server_default=""),
        sa.Column("token_hash", sa.String(length=64), nullable=False,
                  server_default=""),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=True),
        sa.Column("user_id", sa.Integer(), nullable=True),
    )
    op.create_index("ix_driver_invite_org_id", "driver_invite", ["org_id"])
    op.create_index("ix_driver_invite_status", "driver_invite", ["status"])
    op.create_index("ix_driver_invite_token_hash", "driver_invite",
                    ["token_hash"])

    op.create_table(
        "driver_otp",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("phone", sa.String(length=20), nullable=False),
        sa.Column("purpose", sa.String(length=8), nullable=False),
        sa.Column("invite_id", sa.Integer(), nullable=True),
        sa.Column("org_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.String(length=120), nullable=False,
                  server_default=""),
        sa.Column("otp_hash", sa.String(length=64), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False,
                  server_default="0"),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_driver_otp_phone", "driver_otp", ["phone"])

    # Quién arrancó cada walkaround: el chofer solo ve y envía los suyos.
    with op.batch_alter_table("walkaround") as batch:
        batch.add_column(sa.Column("user_id", sa.Integer(), nullable=True))
        batch.create_index("ix_walkaround_user_id", ["user_id"])


def downgrade() -> None:
    with op.batch_alter_table("walkaround") as batch:
        batch.drop_index("ix_walkaround_user_id")
        batch.drop_column("user_id")
    op.drop_index("ix_driver_otp_phone", table_name="driver_otp")
    op.drop_table("driver_otp")
    for ix in ("token_hash", "status", "org_id"):
        op.drop_index(f"ix_driver_invite_{ix}", table_name="driver_invite")
    op.drop_table("driver_invite")
    with op.batch_alter_table("user") as batch:
        batch.drop_index("ux_user_driver_account_org")
        batch.drop_column("driver_account_id")
        batch.drop_column("driver_key")
    op.drop_index("ix_driver_account_phone", table_name="driver_account")
    op.drop_table("driver_account")
