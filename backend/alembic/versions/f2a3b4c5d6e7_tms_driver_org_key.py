"""tms_driver: clave (org_id, name), el roster es de cada taller

Revision ID: f2a3b4c5d6e7
Revises: e1f2a3b4c5d6
Create Date: 2026-12-02 12:00:00.000000

v2.23.1: hasta acá la clave del roster de choferes era solo `name`, única
en TODA la base: dos talleres no podían tener un chofer del roster con el
mismo nombre (el segundo guardado fallaba con IntegrityError), y con la app
de choferes el mismo chofer está en el roster de varios talleres. Ahora la
clave es (org_id, name) y org_id deja de admitir NULL en esta tabla.

- Postgres: se suelta la PK vieja (por su nombre real), org_id pasa a NOT
  NULL y se crea la PK nueva `tms_driver_pkey`, sin recrear la tabla.
- SQLite: el modo batch recrea la tabla. La PK del baseline no tiene nombre
  en SQLite, así que una convención le pone el que Postgres le da por
  defecto para poder soltarla.

Las filas sin org_id (no debería haber: la fase 3b las completó) pasan a la
org 'default', como en _migrate. La bajada vuelve a la clave `name` y se
niega si dos talleres ya comparten un nombre: la tabla vieja no puede
guardar las dos filas sin perder una.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f2a3b4c5d6e7'
down_revision: Union[str, Sequence[str], None] = 'e1f2a3b4c5d6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TABLE = "tms_driver"
_PK = "tms_driver_pkey"
_NAMING = {"pk": "%(table_name)s_pkey"}


def _sqlite() -> bool:
    return op.get_context().dialect.name == "sqlite"


def _pk_name() -> str:
    """Nombre real de la PK en Postgres (por defecto tms_driver_pkey). En
    modo offline (--sql) no hay base que mirar: se asume ese."""
    if op.get_context().as_sql:
        return _PK
    pk = sa.inspect(op.get_bind()).get_pk_constraint(_TABLE)
    return pk.get("name") or _PK


def upgrade() -> None:
    op.execute(
        "UPDATE tms_driver SET org_id = (SELECT id FROM organization "
        "WHERE slug = 'default') WHERE org_id IS NULL")
    if _sqlite():
        with op.batch_alter_table(_TABLE, recreate="always",
                                  naming_convention=_NAMING) as batch_op:
            batch_op.drop_constraint(_PK, type_="primary")
            batch_op.alter_column("org_id", existing_type=sa.Integer(),
                                  nullable=False)
            batch_op.create_primary_key(_PK, ["org_id", "name"])
    else:
        op.drop_constraint(_pk_name(), _TABLE, type_="primary")
        op.alter_column(_TABLE, "org_id", existing_type=sa.Integer(),
                        nullable=False)
        op.create_primary_key(_PK, _TABLE, ["org_id", "name"])


def downgrade() -> None:
    if not op.get_context().as_sql:
        dup = op.get_bind().execute(sa.text(
            "SELECT name FROM tms_driver GROUP BY name "
            "HAVING COUNT(*) > 1")).first()
        if dup is not None:
            raise RuntimeError(
                "tms_driver: hay talleres que comparten un nombre del roster "
                "y la clave vieja (solo name) no puede guardar las dos filas. "
                "Hay que renombrar o borrar una antes de bajar esta "
                "migración.")
    if _sqlite():
        with op.batch_alter_table(_TABLE, recreate="always") as batch_op:
            batch_op.drop_constraint(_PK, type_="primary")
            batch_op.create_primary_key(_PK, ["name"])
            batch_op.alter_column("org_id", existing_type=sa.Integer(),
                                  nullable=True)
    else:
        op.drop_constraint(_PK, _TABLE, type_="primary")
        op.create_primary_key(_PK, _TABLE, ["name"])
        op.alter_column(_TABLE, "org_id", existing_type=sa.Integer(),
                        nullable=True)
