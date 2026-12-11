"""Tiny auto-migration: adds columns that were introduced after a database file was first created.
(create_all() only creates missing *tables*, so an older data/athar.db would crash on the new columns.)"""
from sqlalchemy import inspect, text


def add_missing_columns(engine, base) -> list[str]:
    added = []
    insp = inspect(engine)
    with engine.begin() as conn:
        for table in base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            existing = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in existing:
                    continue
                ddl = f"ALTER TABLE {table.name} ADD COLUMN {col.name} {col.type.compile(engine.dialect)}"
                if col.server_default is not None:
                    ddl += f" DEFAULT '{col.server_default.arg}'"
                conn.execute(text(ddl))
                added.append(f"{table.name}.{col.name}")
    return added
