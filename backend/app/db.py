import hashlib
from pathlib import Path

from sqlalchemy import create_engine, text

ROOT = Path(__file__).resolve().parents[2]


def database(dsn):
    engine = create_engine(
        dsn, hide_parameters=True, pool_pre_ping=True, isolation_level="READ COMMITTED"
    )
    if engine.dialect.name != "mysql":
        raise ValueError("MYSQL_DSN must select MySQL.")
    return engine


def migrate(engine):
    """Serialize DDL and resume an interrupted initial migration using idempotent statements."""
    with engine.connect() as conn:
        lock = conn.scalar(text("SELECT GET_LOCK(CONCAT(DATABASE(), '-migrate'), 30)"))
        if lock != 1:
            raise RuntimeError("Migration lock unavailable")
        try:
            conn.exec_driver_sql("""CREATE TABLE IF NOT EXISTS schema_migrations (
                version VARCHAR(100) PRIMARY KEY, sha256 CHAR(64) NOT NULL
            ) ENGINE=InnoDB""")
            for path in sorted((ROOT / "backend/migrations").glob("*.sql")):
                sql = path.read_text(encoding="utf-8").strip()
                digest = hashlib.sha256(sql.encode()).hexdigest()
                params = {"version": path.stem, "sha": digest}
                old = conn.scalar(
                    text("SELECT sha256 FROM schema_migrations WHERE version=:version"),
                    params,
                )
                if old == digest:
                    continue
                if old is not None:
                    raise RuntimeError(f"Applied migration changed: {path.stem}")
                for statement in sql.split(";"):
                    if statement.strip():
                        conn.exec_driver_sql(statement)
                conn.execute(
                    text("INSERT INTO schema_migrations VALUES (:version,:sha)"), params
                )
                conn.commit()
        finally:
            conn.execute(text("SELECT RELEASE_LOCK(CONCAT(DATABASE(), '-migrate'))"))
