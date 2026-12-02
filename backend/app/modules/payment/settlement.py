import hashlib
import hmac

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from ...errors import Problem
from ..inventory.ledger import consume


def verify_signature(body, signature, secret):
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected.encode(), signature.encode()):
        raise Problem(401, "invalid_signature", "Chữ ký cổng QR không hợp lệ.")


def settle(conn, order, event_id=None, paid_at=None):
    try:
        conn.execute(
            text("""INSERT INTO payments (order_id,provider_event_id,amount_vnd)
            VALUES (:id,:event,:total_vnd)"""),
            dict(order, event=event_id),
        )
    except IntegrityError as exc:
        if exc.orig.args[0] == 1062:
            raise Problem(409, "payment_conflict", "Mã thanh toán đã sử dụng.") from exc
        raise
    consume(conn, order)
    conn.execute(
        text(
            "UPDATE orders SET status='paid', paid_at=COALESCE(:paid_at,UTC_TIMESTAMP(6)) WHERE id=:id"
        ),
        dict(order, paid_at=paid_at),
    )


def confirm_qr(conn, body):
    order = (
        conn.execute(
            text("SELECT * FROM orders WHERE id=:id FOR UPDATE"),
            {"id": body["order_id"]},
        )
        .mappings()
        .first()
    )
    if order is None:
        raise Problem(404, "order_not_found", "Không tìm thấy đơn.")
    if order["method"] != "qr" or order["total_vnd"] != body["amount_vnd"]:
        raise Problem(409, "payment_mismatch", "Phương thức hoặc số tiền không khớp.")
    if order["status"] == "paid":
        recorded = conn.scalar(
            text("SELECT provider_event_id FROM payments WHERE order_id=:id"), order
        )
        if recorded != body["event_id"]:
            raise Problem(
                409, "payment_conflict", "Đơn đã được xác nhận bằng sự kiện khác."
            )
    else:
        settle(conn, order, body["event_id"])
    return order["id"], order["branch_id"]
