from datetime import UTC

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from ...errors import Problem


def flag_negative(conn, branch, ingredient):
    conn.execute(
        text("""INSERT INTO stock_alerts (branch_id,ingredient_id,detected_at)
        SELECT branch_id,ingredient_id,UTC_TIMESTAMP(6) FROM stock
        WHERE branch_id=:branch AND ingredient_id=:ingredient AND on_hand<0
        ON DUPLICATE KEY UPDATE detected_at=detected_at"""),
        {"branch": branch, "ingredient": ingredient},
    )


def alerts(conn, branch):
    rows = conn.execute(
        text("""SELECT a.ingredient_id,s.on_hand,i.unit,a.detected_at FROM stock_alerts a
        JOIN stock s USING (branch_id,ingredient_id) JOIN ingredients i ON i.id=a.ingredient_id
        WHERE a.branch_id=:branch ORDER BY a.detected_at,a.ingredient_id"""),
        {"branch": branch},
    ).mappings()
    return {
        "items": [
            {
                "ingredient_id": r["ingredient_id"],
                "on_hand": r["on_hand"],
                "unit": r["unit"],
                "first_detected_at": r["detected_at"].replace(tzinfo=UTC).isoformat(),
            }
            for r in rows
        ]
    }


def adjust(conn, data, user):
    params = dict(
        data, branch=user["branch_id"], uid=user["id"], reason=data["reason"].strip()
    )
    if not params["reason"]:
        raise Problem(422, "missing_reason", "Cần lý do điều chỉnh.")
    current = conn.scalar(
        text("""SELECT on_hand FROM stock WHERE branch_id=:branch AND ingredient_id=:ingredient_id
        FOR UPDATE"""),
        params,
    )
    if current is None:
        raise Problem(404, "stock_missing", "Không tìm thấy nguyên liệu.")
    previous = (
        conn.execute(
            text("SELECT * FROM stock_adjustments WHERE request_id=:request_id"), params
        )
        .mappings()
        .first()
    )
    result = {
        "request_id": data["request_id"],
        "ingredient_id": data["ingredient_id"],
        "before_qty": int(data["expected_qty"]),
        "after_qty": int(data["counted_qty"]),
    }
    if previous:
        if (
            all(previous[k] == v for k, v in result.items())
            and previous["branch_id"] == user["branch_id"]
            and previous["recorded_by"] == user["id"]
            and previous["reason"] == params["reason"]
        ):
            return result
        raise Problem(409, "adjustment_conflict", "UUID đã dùng cho phiếu khác.")
    if current != result["before_qty"]:
        raise Problem(409, "stock_changed", "Tồn kho đã thay đổi. Vui lòng kiểm lại.")
    try:
        conn.execute(
            text("""INSERT INTO stock_adjustments VALUES
            (:request_id,:branch,:ingredient_id,:expected_qty,:counted_qty,:reason,:uid,UTC_TIMESTAMP(6))"""),
            params,
        )
    except IntegrityError as exc:
        if exc.orig.args[0] == 1062:
            raise Problem(
                409, "adjustment_conflict", "UUID đã dùng cho phiếu khác."
            ) from exc
        raise
    conn.execute(
        text(
            "UPDATE stock SET on_hand=:counted_qty WHERE branch_id=:branch AND ingredient_id=:ingredient_id"
        ),
        params,
    )
    conn.execute(
        text(
            "DELETE FROM stock_alerts WHERE branch_id=:branch AND ingredient_id=:ingredient_id"
        ),
        params,
    )
    return result
