import hashlib
import json
import re
from datetime import UTC, datetime, time, timedelta
from uuid import NAMESPACE_DNS, uuid5

import click
from sqlalchemy import text

from ...shop_time import SHOP_TIME
from ..order.checkout import snapshot_line
from ..payment.settlement import settle

SAMPLE_DAY_PLANS = [
    # 7 ngày trước -> hôm qua (đa dạng món, giữ hôm nay = 0 đơn / 0 đ)
    [
        ("cash", 100000, [("ca-phe-sua-l", False, 1), ("ca-phe-den-m", False, 1)]),
        ("qr", None, [("matcha-latte-l", False, 1), ("ca-phe-muoi-m", True, 1)]),
    ],
    [
        ("cash", 100000, [("tra-sua-l", False, 2)]),
        ("qr", None, [("cappuccino-m", False, 1), ("espresso-m", False, 1)]),
    ],
    [
        ("cash", 150000, [("ca-phe-muoi-l", False, 2), ("ca-phe-den-l", False, 1)]),
        ("qr", None, [("matcha-latte-m", True, 1)]),
    ],
    [
        ("cash", 100000, [("cappuccino-l", False, 1), ("tra-sua-m", False, 1)]),
        ("qr", None, [("ca-phe-sua-m", True, 2)]),
    ],
    [
        ("cash", 200000, [("matcha-latte-l", False, 2), ("ca-phe-muoi-l", False, 1)]),
        ("qr", None, [("espresso-l", False, 1), ("ca-phe-sua-l", False, 1)]),
    ],
    [
        ("cash", 100000, [("tra-sua-l", True, 1), ("ca-phe-den-m", False, 2)]),
        ("qr", None, [("cappuccino-l", False, 1), ("ca-phe-muoi-m", False, 1)]),
    ],
    [
        ("cash", 100000, [("ca-phe-muoi-l", False, 1), ("matcha-latte-m", False, 1)]),
        ("qr", None, [("cappuccino-m", True, 1), ("tra-sua-m", False, 1)]),
        ("cash", 100000, [("ca-phe-sua-l", False, 1), ("espresso-m", False, 1)]),
    ],
]


def register_demo_commands(app, engine):
    @app.cli.command("demo-shift")
    def demo_shift():
        """Ensure both demo cashiers have a scheduled shift for a rehearsal right now."""
        local = datetime.now(SHOP_TIME)
        start = (
            local.replace(hour=(local.hour // 8) * 8, minute=0, second=0, microsecond=0)
            .astimezone(UTC)
            .replace(tzinfo=None)
        )
        with engine.begin() as conn:
            conn.execute(
                text("""INSERT INTO shifts (user_id,starts_at,ends_at)
                SELECT id,:start,:end FROM users WHERE username IN ('staff','staff2') AND role='staff'
                ON DUPLICATE KEY UPDATE ends_at=shifts.ends_at"""),
                {"start": start, "end": start + timedelta(hours=8)},
            )
        click.echo("Current 8-hour demo shifts ready for staff and staff2.")

    @app.cli.command("demo-sample")
    def demo_sample():
        """Populate 7 days of historical sample orders (today stays 0/0 for live defense)."""
        today = datetime.now(SHOP_TIME).date()
        created = 0
        with engine.begin() as conn:
            for days_ago, orders_for_day in zip(range(7, 0, -1), SAMPLE_DAY_PLANS):
                target_day = today - timedelta(days=days_ago)
                for idx, (method, received_vnd, items) in enumerate(orders_for_day):
                    order_id = str(
                        uuid5(
                            NAMESPACE_DNS,
                            f"cms-demo-sample-{target_day.isoformat()}-{idx}",
                        )
                    )
                    exists = conn.scalar(
                        text("SELECT 1 FROM orders WHERE id=:id"),
                        {"id": order_id},
                    )
                    if exists:
                        continue
                    cashier_id = 1 if idx % 2 == 0 else 3
                    local_dt = datetime.combine(
                        target_day, time(9 + idx * 3, 15), SHOP_TIME
                    )
                    paid_utc = local_dt.astimezone(UTC).replace(tzinfo=None)
                    payload = {
                        "order_id": order_id,
                        "method": method,
                        "items": [
                            {"variant_id": vid, "extra_milk": extra, "qty": qty}
                            for vid, extra, qty in items
                        ],
                    }
                    if method == "cash":
                        payload["received_vnd"] = received_vnd
                    digest = hashlib.sha256(
                        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
                    ).hexdigest()
                    conn.execute(
                        text("""INSERT INTO orders
                        (id,branch_id,cashier_id,request_hash,method,status,received_vnd,created_at)
                        VALUES (:id,1,:cashier,:digest,:method,'pending',:received,:created)"""),
                        {
                            "id": order_id,
                            "cashier": cashier_id,
                            "digest": digest,
                            "method": method,
                            "received": received_vnd,
                            "created": paid_utc,
                        },
                    )
                    total = sum(
                        snapshot_line(conn, order_id, item, None)
                        for item in payload["items"]
                    )
                    conn.execute(
                        text("UPDATE orders SET total_vnd=:total WHERE id=:id"),
                        {"total": total, "id": order_id},
                    )
                    event_id = (
                        str(uuid5(NAMESPACE_DNS, f"cms-demo-qr-{order_id}"))
                        if method == "qr"
                        else None
                    )
                    settle(
                        conn,
                        {"id": order_id, "branch_id": 1, "total_vnd": total},
                        event_id=event_id,
                        paid_at=paid_utc,
                    )
                    created += 1
        click.echo(f"Demo sample data ready ({created} new historical orders added; today stays 0/0).")

    @app.cli.command("register-wifi")
    @click.option("--ssid", required=True)
    @click.option("--bssid", required=True)
    def register_wifi(ssid, bssid):
        """Register the demo branch hotspot after checking the device's actual BSSID."""
        bssid = bssid.lower()
        if (
            not 1 <= len(ssid.encode()) <= 32
            or not re.fullmatch(r"(?:[0-9a-f]{2}:){5}[0-9a-f]{2}", bssid)
            or bssid in {"00:00:00:00:00:00", "ff:ff:ff:ff:ff:ff", "02:00:00:00:00:00"}
        ):
            raise click.ClickException("Invalid SSID or placeholder BSSID.")
        with engine.begin() as conn:
            conn.execute(
                text("""INSERT INTO access_points (id,branch_id,ssid,bssid)
                VALUES (2,1,:ssid,:bssid) ON DUPLICATE KEY UPDATE ssid=:ssid,bssid=:bssid"""),
                {"ssid": ssid, "bssid": bssid},
            )
        click.echo("Hotspot registered for demo branch 1.")
