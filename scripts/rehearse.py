"""Two clean-room runs. Requires the local AI service for the live Gemini round."""

import os
import secrets
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from contextlib import contextmanager
from pathlib import Path

import pymysql
from dotenv import load_dotenv
from sqlalchemy.engine import URL
from werkzeug.serving import make_server

from ai.service.app import create_app as ai_app
from ai.service.retrieval import Index
from backend.app import create_app
from backend.app.db import ROOT, migrate
from backend.app.seed import seed
from tests.e2e.scenario import run


@contextmanager
def serve(app):
    server = make_server("127.0.0.1", 0, app, threaded=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        thread.join()
        server.server_close()


@contextmanager
def fresh_mysql(folder):
    binary = shutil.which("mysqld")
    if not binary:
        raise SystemExit("mysqld is required.")
    with socket.socket() as port_picker:
        port_picker.bind(("127.0.0.1", 0))
        port = port_picker.getsockname()[1]
    password = secrets.token_hex(24)
    init = folder / "bootstrap.sql"
    init.write_text(
        f"ALTER USER 'root'@'localhost' IDENTIFIED BY '{secrets.token_hex(24)}';\n"
        f"CREATE USER 'runner'@'127.0.0.1' IDENTIFIED BY '{password}';\n"
        "CREATE DATABASE live_round CHARACTER SET utf8mb4;\nCREATE DATABASE fallback_round CHARACTER SET utf8mb4;\n"
        "GRANT ALL ON live_round.* TO 'runner'@'127.0.0.1';\nGRANT ALL ON fallback_round.* TO 'runner'@'127.0.0.1';\n"
        "GRANT SHUTDOWN ON *.* TO 'runner'@'127.0.0.1';\n",
        encoding="ascii",
    )
    common = [
        binary,
        "--no-defaults",
        f"--datadir={folder / 'mysql'}",
        f"--log-error={folder / 'mysql.log'}",
    ]
    subprocess.run([*common, "--initialize-insecure"], check=True)
    proc = subprocess.Popen(
        [
            *common,
            "--bind-address=127.0.0.1",
            f"--port={port}",
            "--mysqlx=OFF",
            "--skip-name-resolve",
            "--default-time-zone=+00:00",
            f"--init-file={init}",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    admin = None
    try:
        for _ in range(90):
            if proc.poll() is not None:
                raise RuntimeError("Rehearsal mysqld exited")
            try:
                admin = pymysql.connect(
                    host="127.0.0.1",
                    port=port,
                    user="runner",
                    password=password,
                    connect_timeout=2,
                )
                break
            except pymysql.MySQLError:
                time.sleep(1)
        if not admin:
            raise RuntimeError("Rehearsal DB startup timed out")
        yield URL.create(
            "mysql+pymysql",
            username="runner",
            password=password,
            host="127.0.0.1",
            port=port,
            query={"charset": "utf8mb4"},
        )
    finally:
        try:
            if admin:
                with admin.cursor() as cursor:
                    cursor.execute("SHUTDOWN")
                admin.close()
            proc.wait(timeout=20)
        finally:
            if proc.poll() is None:
                proc.terminate()
                proc.wait(timeout=20)


def round_trip(dsn, ai_url, online):
    config = {"MYSQL_DSN": dsn, "AI_SERVICE_URL": ai_url}
    app = create_app(config)
    engine = app.extensions["database"]
    try:
        migrate(engine)
        seed(
            engine,
            app.config["STAFF_DEMO_PASSWORD"],
            app.config["MANAGER_DEMO_PASSWORD"],
        )
        prepared = app.test_cli_runner().invoke(args=["demo-shift"])
        assert prepared.exit_code == 0, prepared.output
        with serve(app) as url:
            run(url, app.config, online)
    finally:
        engine.dispose()
    # A fresh app/connection pool must see the same committed payments.
    restarted = create_app(config)
    engine = restarted.extensions["database"]
    try:
        migrate(engine)
        with engine.connect() as conn:
            assert (
                conn.exec_driver_sql("SELECT COUNT(*) FROM payments").scalar_one() == 3
            )
    finally:
        engine.dispose()


def main():
    load_dotenv(ROOT / ".env")
    runtime = (ROOT / ".runtime").resolve()
    with tempfile.TemporaryDirectory(prefix="rehearsal-", dir=runtime) as temp:
        folder = Path(temp).resolve()
        assert folder.parent == runtime
        with fresh_mysql(folder) as dsn:
            round_trip(
                dsn.set(database="live_round"),
                os.getenv("AI_SERVICE_URL", "http://127.0.0.1:5101"),
                True,
            )
            index = Index(folder / "qdrant")
            try:
                index.ingest()
                with serve(ai_app(index=index, provider=lambda *_: None)) as url:
                    round_trip(dsn.set(database="fallback_round"), url, False)
            finally:
                index.client.close()


if __name__ == "__main__":
    main()
