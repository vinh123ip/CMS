from datetime import UTC, datetime, time, timedelta

from sqlalchemy import text

from ...shop_time import SHOP_TIME

DAILY_SALES_SQL = """SELECT COUNT(*) AS paid_orders, COALESCE(SUM(total_vnd),0) AS revenue_vnd
    FROM orders WHERE branch_id=:branch AND status='paid' AND paid_at>=:start AND paid_at<:end"""

WEEKLY_DAILY_BREAKDOWN_SQL = """SELECT
    DATE(CONVERT_TZ(paid_at, '+00:00', '+07:00')) AS shop_day,
    COUNT(*) AS paid_orders,
    COALESCE(SUM(total_vnd),0) AS revenue_vnd
    FROM orders
    WHERE branch_id=:branch AND status='paid' AND paid_at>=:start AND paid_at<:end
    GROUP BY shop_day
    ORDER BY shop_day"""


def daily_sales(conn, branch, day):
    start = (
        datetime.combine(day, time.min, SHOP_TIME).astimezone(UTC).replace(tzinfo=None)
    )
    summary = (
        conn.execute(
            text(DAILY_SALES_SQL),
            {"branch": branch, "start": start, "end": start + timedelta(days=1)},
        )
        .mappings()
        .one()
    )
    return {
        "date": day.isoformat(),
        "branch_id": branch,
        "currency": "VND",
        "paid_orders": summary["paid_orders"],
        "revenue_vnd": int(summary["revenue_vnd"]),
    }


def weekly_sales(conn, branch, end_day, num_days=7):
    start_day = end_day - timedelta(days=num_days - 1)
    start_utc = (
        datetime.combine(start_day, time.min, SHOP_TIME)
        .astimezone(UTC)
        .replace(tzinfo=None)
    )
    end_utc = (
        datetime.combine(end_day + timedelta(days=1), time.min, SHOP_TIME)
        .astimezone(UTC)
        .replace(tzinfo=None)
    )
    rows = conn.execute(
        text(WEEKLY_DAILY_BREAKDOWN_SQL),
        {"branch": branch, "start": start_utc, "end": end_utc},
    ).mappings()
    by_day = {}
    for r in rows:
        day_val = r["shop_day"]
        day_str = day_val.isoformat() if hasattr(day_val, "isoformat") else str(day_val)
        by_day[day_str] = {
            "paid_orders": int(r["paid_orders"]),
            "revenue_vnd": int(r["revenue_vnd"]),
        }
    days = []
    total_orders = 0
    total_revenue = 0
    for offset in range(num_days):
        d = (start_day + timedelta(days=offset)).isoformat()
        info = by_day.get(d, {"paid_orders": 0, "revenue_vnd": 0})
        total_orders += info["paid_orders"]
        total_revenue += info["revenue_vnd"]
        days.append(
            {
                "date": d,
                "paid_orders": info["paid_orders"],
                "revenue_vnd": info["revenue_vnd"],
            }
        )
    return {
        "start_date": start_day.isoformat(),
        "end_date": end_day.isoformat(),
        "branch_id": branch,
        "currency": "VND",
        "paid_orders": total_orders,
        "revenue_vnd": total_revenue,
        "days": days,
    }
