from sqlalchemy import text

from ...errors import Problem
from .reconciliation import flag_negative


def consume(conn, order):
    params = {"id": order["id"]}
    conn.execute(
        text("""
        INSERT INTO stock_movements (item_id,ingredient_id,delta)
        SELECT c.item_id,c.ingredient_id,-c.qty FROM item_consumption c
        JOIN order_items i ON i.id=c.item_id WHERE i.order_id=:id
    """),
        params,
    )
    # Lock balance rows in a stable order across concurrent checkouts.
    totals = (
        conn.execute(
            text("""
        SELECT c.ingredient_id, SUM(c.qty) AS qty FROM item_consumption c
        JOIN order_items i ON i.id=c.item_id WHERE i.order_id=:id
        GROUP BY c.ingredient_id ORDER BY c.ingredient_id
    """),
            params,
        )
        .mappings()
        .all()
    )
    for row in totals:
        changed = conn.execute(
            text("""UPDATE stock SET on_hand=on_hand-:qty
            WHERE branch_id=:branch AND ingredient_id=:ingredient"""),
            {
                "qty": row["qty"],
                "branch": order["branch_id"],
                "ingredient": row["ingredient_id"],
            },
        )
        if changed.rowcount != 1:
            raise Problem(
                409, "missing_stock", "Nguyên liệu chưa mở sổ kho tại chi nhánh."
            )

        flag_negative(conn, order["branch_id"], row["ingredient_id"])


def balances(conn, branch):
    rows = conn.execute(
        text("""SELECT s.ingredient_id,i.name,i.unit,s.opening_qty,s.on_hand
        FROM stock s JOIN ingredients i ON i.id=s.ingredient_id
        WHERE branch_id=:branch ORDER BY s.ingredient_id"""),
        {"branch": branch},
    ).mappings()
    return [dict(row) for row in rows]
