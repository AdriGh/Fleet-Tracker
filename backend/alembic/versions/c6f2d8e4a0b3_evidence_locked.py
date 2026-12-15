"""evidence_photo: fotos bloqueadas de un DVIR y lápida del Redact

Revision ID: c6f2d8e4a0b3
Revises: b5e1c7d3f9a2
Create Date: 2026-12-15 12:10:00.000000

Fase 2b de la fusión DVIR + walkaround: las fotos de una corrida enviada
(firma y pasos OK incluidos) son parte de un DVIR firmado y no se borran
(`locked`). Solo un admin puede quitar una ("Redact"): se borra el archivo
y la fila queda como lápida con quién, cuándo y por qué (redacted_by,
redacted_at, redact_reason).

Relleno (core/dvir_backfill.backfill_2b, también con --sql): las fotos de
las corridas ya enviadas quedan bloqueadas (las que el taller sumó a un
defecto después del envío no) y las corridas abiertas hace más de 24 h pasan
a 'abandoned' (V3), una sola vez; después lo hace la app al listar o al
arrancar otra.

Espejo para el SQLite de desarrollo en db._migrate_dvir. La bajada borra las
columnas: las fotos vuelven a poder borrarse y las corridas abandonadas
quedan 'abandoned' (la app de antes las lista como no enviadas).
"""
import logging
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.core import dvir_backfill


revision: str = 'c6f2d8e4a0b3'
down_revision: Union[str, Sequence[str], None] = 'b5e1c7d3f9a2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

log = logging.getLogger("alembic.runtime.migration")


def upgrade() -> None:
    with op.batch_alter_table("evidence_photo") as batch:
        batch.add_column(sa.Column("locked", sa.Boolean(), nullable=False,
                                   server_default=sa.false()))
        batch.add_column(sa.Column("redacted_at", sa.DateTime(),
                                   nullable=True))
        batch.add_column(sa.Column("redacted_by", sa.Integer(),
                                   nullable=True))
        batch.add_column(sa.Column("redact_reason", sa.String(length=200),
                                   nullable=False, server_default=""))
    if op.get_context().as_sql:
        for stmt in dvir_backfill.lock_stmts():
            op.execute(stmt)
        op.get_context().impl.static_output(
            "-- fase 2b: el corte de 24 h es la hora en que se generó este "
            "SQL; las corridas que venzan después las marca la app al "
            "listar.")
        op.execute(dvir_backfill.abandon_stmt())
        return
    done = dvir_backfill.backfill_2b(op.get_bind())
    log.info("fase 2b: %s fotos bloqueadas, %s corridas abandonadas",
             done["locked"], done["abandoned"])


def downgrade() -> None:
    with op.batch_alter_table("evidence_photo") as batch:
        batch.drop_column("redact_reason")
        batch.drop_column("redacted_by")
        batch.drop_column("redacted_at")
        batch.drop_column("locked")
