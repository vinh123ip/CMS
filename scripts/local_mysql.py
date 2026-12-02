"""Start or resume the project's private MySQL 8 instance on Windows."""

import secrets
import shutil
import socket
import subprocess
import time
from pathlib import Path

import pymysql

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / ".runtime" / "mysql"
DATA = STATE / "data"
ENV = ROOT / ".env"
INIT = STATE / "first-start.sql"
PORT = 3307


def credentials():
    private = STATE / "password"
    if private.exists():
        return private.read_text().strip()
    if ENV.exists() or DATA.exists():
        raise SystemExit(
            "Existing configuration detected. Use its MYSQL_DSN or a fresh checkout."
        )
    STATE.mkdir(parents=True, exist_ok=True)
    password = secrets.token_hex(24)
    private.write_text(password)
    INIT.write_text(
        f"ALTER USER 'root'@'localhost' IDENTIFIED BY '{secrets.token_hex(32)}';\n"
        f"CREATE USER IF NOT EXISTS 'cms'@'127.0.0.1' IDENTIFIED BY '{password}';\n"
        + "".join(
            f"CREATE DATABASE IF NOT EXISTS {db} CHARACTER SET utf8mb4;\n"
            f"GRANT ALL ON {db}.* TO 'cms'@'127.0.0.1';\n"
            for db in ("cms_demo", "cms_test")
        ),
        encoding="ascii",
    )
    return password


def ready(password):
    try:
        with pymysql.connect(
            host="127.0.0.1",
            port=PORT,
            user="cms",
            password=password,
            database="cms_demo",
            connect_timeout=2,
        ):
            return True
    except pymysql.MySQLError:
        return False


def main():
    binary = shutil.which("mysqld")
    if not binary:
        raise SystemExit("Install MySQL Server 8 and add its bin directory to PATH.")
    password = credentials()
    if not ready(password):
        with socket.socket() as probe:
            if probe.connect_ex(("127.0.0.1", PORT)) == 0:
                raise SystemExit(f"Another server is listening on port {PORT}.")
        common = [
            binary,
            "--no-defaults",
            f"--datadir={DATA}",
            "--log-error=" + str(STATE / "mysql.log"),
        ]
        if not (DATA / "mysql").is_dir():
            subprocess.run([*common, "--initialize-insecure"], check=True)
        args = [
            *common,
            f"--port={PORT}",
            "--bind-address=127.0.0.1",
            "--mysqlx=OFF",
            "--skip-name-resolve",
            "--default-time-zone=+00:00",
        ]
        if INIT.exists():
            args.append(f"--init-file={INIT}")
        proc = subprocess.Popen(
            args,
            cwd=STATE,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        for _ in range(90):
            if ready(password):
                break
            if proc.poll() is not None:
                raise SystemExit(f"MySQL exited. See {STATE / 'mysql.log'}")
            time.sleep(1)
        else:
            raise SystemExit("Timed out waiting for MySQL.")
    INIT.unlink(missing_ok=True)
    if not ENV.exists():
        dsn = f"mysql+pymysql://cms:{password}@127.0.0.1:{PORT}"
        with ENV.open("x", encoding="utf-8") as out:
            out.write(
                f"MYSQL_DSN={dsn}/cms_demo?charset=utf8mb4\n"
                f"TEST_MYSQL_DSN={dsn}/cms_test?charset=utf8mb4\n"
            )
            for key in (
                "SECRET_KEY",
                "QR_CALLBACK_SECRET",
                "STAFF_DEMO_PASSWORD",
                "MANAGER_DEMO_PASSWORD",
            ):
                out.write(f"{key}={secrets.token_urlsafe(24)}\n")
            out.write("GEMINI_API_KEY=\nGEMINI_MODEL=gemini-3.1-flash-lite\n")
    print(f"Private MySQL ready on 127.0.0.1:{PORT}")


if __name__ == "__main__":
    main()
