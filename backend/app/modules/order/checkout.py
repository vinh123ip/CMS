import hashlib
import json

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from ...errors import Problem
from ..menu.catalog import price_line
from ..menu.offline import offline_line
from ..payment.settlement import settle


def receipt(conn, order_id, branch_id):
    params = {"id": order_id, "branch": branch_id}
    head = (
        conn.execute(
            text("""SELECT id AS order_id,method,status,total_vnd,received_vnd,
        CAST(received_vnd AS SIGNED)-CAST(total_vnd AS SIGNED) AS change_vnd
        FROM orders WHERE id=:id AND branch_id=:branch"""),
            params,
        )
        .mappings()
        .first()
    )
    if head is None:
        raise Problem(404, "order_not_found", "Không tìm thấy đơn.")
    lines = conn.execute(
        text("""SELECT variant_id,item_name AS name,size,extra_milk,qty,unit_price AS unit_price_vnd
        FROM order_items WHERE order_id=:id ORDER BY id"""),
        params,
    ).mappings()
    return dict(
        head, items=[dict(row, extra_milk=bool(row["extra_milk"])) for row in lines]
    )


def snapshot_line(conn, order_id, item, catalog):
    variant, amounts = (
        price_line(conn, item) if catalog is None else offline_line(catalog, item)
    )
    item_id = conn.execute(
        text("""INSERT INTO order_items
        (order_id,variant_id,item_name,size,extra_milk,qty,unit_price)
        VALUES (:order_id,:variant_id,:name,:size,:extra_milk,:qty,:unit_price)"""),
        {
            **item,
            "order_id": order_id,
            "name": variant["name"],
            "size": variant["size"],
            "unit_price": variant["unit_price"],
        },
    ).lastrowid
    conn.execute(
        text("""INSERT INTO item_consumption (item_id,ingredient_id,qty)
        VALUES (:item,:ingredient,:qty)"""),
        [
            {"item": item_id, "ingredient": key, "qty": qty}
            for key, qty in amounts.items()
            if qty
        ],
    )
    return variant["unit_price"] * item["qty"]


def checkout(conn, body, user, catalog=None, sold_at=None):
    order_id = body["order_id"]
    branch = user["branch_id"]
    digest = hashlib.sha256(
        json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    order = {
        "id": order_id,
        "branch_id": branch,
        "cashier": user["id"],
        "digest": digest,
        "method": body["method"],
        "received": body.get("received_vnd"),
    }
    try:
        conn.execute(
            text("""INSERT INTO orders
            (id,branch_id,cashier_id,request_hash,method,status,received_vnd,created_at)
            VALUES (:id,:branch_id,:cashier,:digest,:method,'pending',:received,UTC_TIMESTAMP(6))"""),
            order,
        )
    except IntegrityError as exc:
        if exc.orig.args[0] != 1062:
            raise
        previous = (
            conn.execute(
                text("""SELECT cashier_id,request_hash FROM orders
            WHERE id=:id AND branch_id=:branch_id"""),
                order,
            )
            .mappings()
            .first()
        )
        if (
            not previous
            or previous["cashier_id"] != user["id"]
            or previous["request_hash"] != digest
        ):
            raise Problem(
                409, "order_conflict", "UUID này đã dành cho yêu cầu khác."
            ) from exc
        return receipt(conn, order_id, branch), 200

    total = sum(snapshot_line(conn, order_id, item, catalog) for item in body["items"])
    order["total_vnd"] = total
    conn.execute(text("UPDATE orders SET total_vnd=:total_vnd WHERE id=:id"), order)
    if body["method"] == "cash":
        if order["received"] < total:
            raise Problem(422, "insufficient_cash", "Tiền khách đưa chưa đủ.")
        settle(conn, order, paid_at=sold_at)
        if sold_at is not None:
            conn.execute(
                text("INSERT INTO offline_imports VALUES (:id,UTC_TIMESTAMP(6))"), order
            )
    return receipt(conn, order_id, branch), 201
