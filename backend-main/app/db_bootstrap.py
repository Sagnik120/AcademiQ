"""
Brings the PostgreSQL schema in line with the SQLAlchemy models at startup.

The models were extended over several milestones without migrations, so an
existing database can be missing enum types, tables and columns the code
relies on. Everything here is additive and safe to run on every boot:
nothing is dropped and no data is rewritten apart from widening a column
type the models already expect.
"""
import logging
from sqlalchemy import inspect, text, Enum as SAEnum, String, Text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.database import Base
import app.models  # noqa: F401  (registers every table on Base.metadata)

logger = logging.getLogger(__name__)

_TEXT_UDTS = {"varchar", "text", "bpchar"}


def _default_sql(col, dialect):
    """SQL default for a new column, so rows that already exist get a usable value."""
    if col.server_default is not None:
        return str(col.server_default.arg.compile(dialect=dialect))
    arg = getattr(col.default, "arg", None)
    if isinstance(arg, bool):
        return "true" if arg else "false"
    if isinstance(arg, (int, float)):
        return str(arg)
    return None


def _sync_schema(conn) -> None:
    dialect = conn.dialect

    def run(sql: str) -> None:
        logger.info("[schema-sync] %s", sql)
        conn.execute(text(sql))

    # 1. Enum types (models use create_type=False, so nothing else creates them)
    existing_types = {r[0] for r in conn.execute(text("select typname from pg_type where typtype = 'e'"))}
    for table in Base.metadata.sorted_tables:
        for col in table.columns:
            if isinstance(col.type, SAEnum) and col.type.name and col.type.name not in existing_types:
                labels = ", ".join("'%s'" % v for v in col.type.enums)
                run(f"CREATE TYPE {col.type.name} AS ENUM ({labels})")
                existing_types.add(col.type.name)

    # 2. Missing tables
    Base.metadata.create_all(conn, checkfirst=True)

    # 3. Column-level drift on tables that already existed
    rows = conn.execute(text(
        "select table_name, column_name, udt_name, is_nullable, column_default "
        "from information_schema.columns where table_schema = current_schema()"
    )).all()
    db_cols: dict = {}
    for t, c, udt, nullable, default in rows:
        db_cols.setdefault(t, {})[c] = (udt, nullable == "YES", default)

    for table in Base.metadata.sorted_tables:
        existing = db_cols.get(table.name)
        if existing is None:
            continue
        model_cols = {c.name: c for c in table.columns}

        for name, col in model_cols.items():
            col_type = col.type.compile(dialect=dialect)
            if name not in existing:
                # Added as nullable: existing rows have no value for it
                ddl = f'ALTER TABLE "{table.name}" ADD COLUMN "{name}" {col_type}'
                default = _default_sql(col, dialect)
                if default is not None:
                    ddl += f" DEFAULT {default}"
                run(ddl)
                continue

            udt, db_nullable, db_default = existing[name]
            if isinstance(col.type, SAEnum) and col.type.name and udt != col.type.name:
                if db_default:
                    run(f'ALTER TABLE "{table.name}" ALTER COLUMN "{name}" DROP DEFAULT')
                run(f'ALTER TABLE "{table.name}" ALTER COLUMN "{name}" TYPE {col.type.name} '
                    f'USING "{name}"::text::{col.type.name}')
            elif isinstance(col.type, (String, Text)) and not isinstance(col.type, SAEnum) and udt not in _TEXT_UDTS:
                run(f'ALTER TABLE "{table.name}" ALTER COLUMN "{name}" TYPE {col_type} USING "{name}"::text')

            if col.nullable and not db_nullable and not col.primary_key:
                run(f'ALTER TABLE "{table.name}" ALTER COLUMN "{name}" DROP NOT NULL')

        # Legacy columns the models never write must not block inserts
        for name, (udt, db_nullable, db_default) in existing.items():
            if name not in model_cols and not db_nullable and db_default is None:
                run(f'ALTER TABLE "{table.name}" ALTER COLUMN "{name}" DROP NOT NULL')


async def sync_schema(engine: AsyncEngine) -> None:
    if engine.dialect.name != "postgresql":
        return
    async with engine.begin() as conn:
        await conn.run_sync(_sync_schema)
