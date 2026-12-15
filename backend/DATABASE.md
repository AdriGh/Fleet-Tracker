# Base de datos — Fleet Tracker

Dev usa **SQLite** (sin configuración); producción usa **PostgreSQL** con
migraciones **Alembic**. El motor se elige por la env var `DATABASE_URL`
(`app/config.py`); sin ella se cae a `backend/dvir.db`.

## Dev (SQLite, por defecto)

No hay que hacer nada: la app crea/actualiza el esquema sola al arrancar
(`db.init_schema()` → `create_all` + migraciones aditivas de `_migrate()`).
Alembic no hace falta en dev.

## Producción (PostgreSQL)

1. Seteá la URL del motor:

       export DATABASE_URL="postgresql+psycopg://user:pass@host:5432/fleet"

2. Creá/actualizá el esquema con Alembic **antes** de arrancar la app:

       cd backend && alembic upgrade head

3. Arrancá la app. En Postgres **no** se hace `create_all`: el esquema lo
   maneja Alembic; la app solo asegura la organización `default`.

## Crear una migración nueva (tras cambiar los modelos en `db.py`)

    cd backend
    alembic revision --autogenerate -m "describe el cambio"
    # revisá el archivo generado en alembic/versions/ y luego:
    alembic upgrade head

## Notas

- La URL del motor la lee `alembic/env.py` de `app.config.DATABASE_URL`
  (misma selección que la app), así dev/prod usan el mismo flujo.
- En SQLite, Alembic corre en **modo batch** (recrea la tabla para los
  `ALTER` que SQLite no soporta).
- Importar `app.db` con `FLEET_SKIP_DB_INIT=1` carga solo la metadata sin
  tocar la base (lo usa Alembic al autogenerar/migrar).
- **Pendiente de H6**: migrar los `*.local.json/csv` de config/PII restantes
  a tablas/`OrgSetting`, `org_id` NOT NULL + Row-Level Security en Postgres,
  y un script de migración de datos SQLite→Postgres.

## Migraciones con relleno de datos: DVIR (fases 2a y 2b)

`b5e1c7d3f9a2`, `c6f2d8e4a0b3` y `d7a3e9f5b1c4` no solo cambian el esquema:
rellenan datos con `app/core/dvir_backfill.py` (un DVIR por cada walkaround
enviado, el enlace de los defectos viejos de la app, opened_at, fotos
bloqueadas, corridas abandonadas y el permiso `dvir.inspect` en las orgs con
roles propios). Antes de correrlas en producción:

- **Zona del server.** Las corridas viejas guardaron sus horas en la hora
  local del proceso que las escribió, sin zona. El relleno las pasa a UTC
  con la zona del proceso que migra; si no es la misma (por ejemplo, el
  contenedor corre en UTC pero los datos los escribió un server con otra
  zona), fijala con `FLEET_SERVER_TZ=<Area/City>` al correr la migración.
- **Log.** La migración 2a escribe en el log cuántos DVIR creó, cuántos
  defectos enlazó, los empates que repartió por orden (cada grupo entero:
  unidad, chofer, día, las corridas y a cuál fue cada defecto), los
  defectos de la app que no encontraron corrida y los DVIR a los que les
  falta un defecto (quedan 'unsafe'). Conviene guardarlo.
- **`--sql`.** En modo offline sale el SQL de lo que no necesita leer datos
  (categorías, fotos bloqueadas, abandono, permiso). Los DVIR, el enlace de
  los defectos, opened_at y el bloqueo de las fotos de esos defectos se
  completan después de aplicar ese SQL, una vez, con el mismo
  `DATABASE_URL` (y `FLEET_SERVER_TZ` si hace falta):

      cd backend && python -m app.core.dvir_backfill

  Se puede repetir sin efecto. El corte de 24 h del abandono queda fijo a
  la hora en que se generó el SQL: las corridas que venzan después las
  marca la app al listar.
- **Fijo.** El relleno no importa módulos de la app: los layouts y la zona
  por defecto (la hora Central) están copiados en `dvir_backfill.py`, así
  una migración vieja hace lo mismo aunque la app cambie.
- En el SQLite de desarrollo lo mismo lo hace `db._migrate_dvir` al
  arrancar, una sola vez.
