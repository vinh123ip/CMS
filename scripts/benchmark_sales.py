"""Benchmark the report SQL in a connection-local temporary table on cms_test."""

import os
from statistics import median
from time import perf_counter_ns

from dotenv import load_dotenv
from sqlalchemy import text
from sqlalchemy.engine import make_url

from backend.app.db import ROOT, database
from backend.app.modules.reporting.sales import DAILY_SALES_SQL

PARAMS = {"branch": 1, "start": "2026-03-01 17:00:00", "end": "2026-03-02 17:00:00"}


def measure(conn):
    plan = conn.execute(text("EXPLAIN " + DAILY_SALES_SQL), PARAMS).mappings().one()
    statement = text(DAILY_SALES_SQL)
    result = conn.execute(statement, PARAMS).one()
    samples = []
    for _ in range(15):
        start = perf_counter_ns()
        assert conn.execute(statement, PARAMS).one() == result
        samples.append((perf_counter_ns() - start) / 1e6)
    return plan, median(samples), result


def main():
    load_dotenv(ROOT / ".env")
    dsn = os.environ["TEST_MYSQL_DSN"]
    if make_url(dsn).database != "cms_test":
        raise SystemExit("Set TEST_MYSQL_DSN to cms_test.")
    engine = database(dsn)
    with engine.begin() as conn:
        version = conn.scalar(text("SELECT VERSION()"))
        conn.exec_driver_sql("""CREATE TEMPORARY TABLE orders (
            id INT PRIMARY KEY,branch_id INT NOT NULL,status CHAR(7) NOT NULL,
            paid_at DATETIME NOT NULL,total_vnd INT NOT NULL) ENGINE=InnoDB""")
        digits = (
            "(SELECT 0 AS d UNION ALL "
            + " UNION ALL ".join(f"SELECT {n}" for n in range(1, 10))
            + ")"
        )
        series = (
            "SELECT a.d+10*b.d+100*c.d+1000*d.d+10000*e.d n FROM "
            + " CROSS JOIN ".join(f"{digits} {k}" for k in "abcde")
        )
        conn.exec_driver_sql(f"""INSERT INTO orders SELECT n,1+MOD(n,3),IF(MOD(n,7)=0,'pending','paid'),
            DATE_ADD('2026-01-01',INTERVAL n*120 SECOND),30000+5000*MOD(n,2)
            FROM ({series}) numbers""")
        before = measure(conn)
        conn.exec_driver_sql(
            "ALTER TABLE orders ADD INDEX ix_order_report(branch_id,status,paid_at)"
        )
        after = measure(conn)
        assert before[2] == after[2]
    engine.dispose()
    lines = [
        "# Phép đo báo cáo doanh thu",
        "",
        f"MySQL {version}. Bảng tạm InnoDB gồm 100.000 đơn tổng hợp, ba chi nhánh, một bản ghi mỗi hai phút. Dùng cùng câu SQL của daily_sales và cùng khoảng UTC [2026-03-01 17:00, 2026-03-02 17:00) cho chi nhánh 1. Mỗi lượt làm nóng một lần, sau đó lấy trung vị 15 lần qua SQLAlchemy trên loopback.",
        "",
        "| Cấu hình | EXPLAIN type | key | rows ước tính | Extra | Trung vị |",
        "|---|---|---|---:|---|---:|",
    ]
    for label, (plan, ms, result) in zip(
        ("Trước khi thêm chỉ mục", "Sau khi thêm chỉ mục"), (before, after)
    ):
        lines.append(
            f"| {label} | {plan['type']} | {plan['key'] or 'NULL'} | {plan['rows']} | {plan['Extra']} | {ms:.3f} ms |"
        )
    lines += [
        "",
        f"Cả hai lượt trả {result[0]} đơn đã thanh toán và {int(result[1]):,} VND. Thời gian gồm chi phí client và phụ thuộc máy. Bảng benchmark tự giải phóng khi đóng kết nối.",
        "",
        "Chạy lại từ thư mục gốc bằng `python -m scripts.benchmark_sales` trong venv.",
    ]
    (ROOT / "docs/benchmark.md").write_text("\n".join(lines) + "\n", encoding="utf8")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
