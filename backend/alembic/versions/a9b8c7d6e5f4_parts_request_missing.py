"""parts_request y el índice de backorders, que faltaban en las migraciones

Revision ID: a9b8c7d6e5f4
Revises: b8c9d0e1f2a3
Create Date: 2026-12-02 15:00:00.000000

v2.19.1: la tabla `parts_request` (cola de pedidos de partes de Purchasing,
v1.46.0) y el índice `ix_purchase_order_backorder_of_po_id` (recepción con
backorders, v2.3.0) están en los modelos pero ninguna migración los creaba.
En dev no se notaba porque `init_schema()` corre create_all. Desde OPS-2
(v1.31.0), en cambio, el contenedor arma el esquema SOLO con Alembic
(`FLEET_SKIP_DB_INIT=1` + `scripts/db_migrate.py`): en una base así la tabla
no existe y las rutas `/api/parts-requests` fallan.

Defensiva: una base creada con create_all y adoptada con `alembic stamp`
puede tener ya la tabla o los índices, y lo que ya existe no se vuelve a
crear. En modo offline (--sql) no hay base que mirar y se emite todo.

La bajada borra los índices y la tabla con sus filas, porque el esquema de la
revisión anterior no la tiene.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a9b8c7d6e5f4'
down_revision: Union[str, Sequence[str], None] = 'b8c9d0e1f2a3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_REQUEST_INDEXES = (
    ("ix_parts_request_org_id", ["org_id"]),
    ("ix_parts_request_part_number", ["part_number"]),
    ("ix_parts_request_status", ["status"]),
    ("ix_parts_request_vendor", ["vendor"]),
)
_PO_INDEX = "ix_purchase_order_backorder_of_po_id"


def _existing() -> tuple[set[str], dict[str, set[str]]]:
    """(tablas, {tabla: nombres de índices}) de la base. Vacío en modo
    offline: ahí se emite todo."""
    if op.get_context().as_sql:
        return set(), {}
    insp = sa.inspect(op.get_bind())
    tables = set(insp.get_table_names())
    indexes = {t: {i["name"] for i in insp.get_indexes(t)}
               for t in ("parts_request", "purchase_order") if t in tables}
    return tables, indexes


def upgrade() -> None:
    tables, indexes = _existing()
    if "parts_request" not in tables:
        op.create_table(
            "parts_request",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("part_number", sa.String(length=60), nullable=False),
            sa.Column("description", sa.String(length=160), nullable=False),
            sa.Column("qty", sa.Float(), nullable=False),
            sa.Column("unit_cost", sa.Float(), nullable=False),
            sa.Column("vendor", sa.String(length=120), nullable=False),
            sa.Column("source", sa.String(length=20), nullable=False),
            sa.Column("source_ref", sa.String(length=60), nullable=False),
            sa.Column("requested_by", sa.String(length=60), nullable=False),
            sa.Column("status", sa.String(length=12), nullable=False),
            sa.Column("po_id", sa.Integer(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("org_id", sa.Integer(), nullable=True),
            sa.ForeignKeyConstraint(["org_id"], ["organization.id"]),
            sa.ForeignKeyConstraint(["po_id"], ["purchase_order.id"]),
            sa.PrimaryKeyConstraint("id"),
        )
    have = indexes.get("parts_request", set())
    for name, cols in _REQUEST_INDEXES:
        if name not in have:
            op.create_index(name, "parts_request", cols, unique=False)
    if _PO_INDEX not in indexes.get("purchase_order", set()):
        op.create_index(_PO_INDEX, "purchase_order", ["backorder_of_po_id"],
                        unique=False)


def downgrade() -> None:
    op.drop_index(_PO_INDEX, table_name="purchase_order")
    for name, _cols in reversed(_REQUEST_INDEXES):
        op.drop_index(name, table_name="parts_request")
    op.drop_table("parts_request")
