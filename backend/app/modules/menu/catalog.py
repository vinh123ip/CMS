from sqlalchemy import text

from ...errors import Problem


def menu(conn):
    rows = conn.execute(
        text("""
        SELECT v.id AS variant_id, v.name, v.size, v.unit_price AS unit_price_vnd,
               EXISTS(SELECT 1 FROM recipes r WHERE r.variant_id=v.id AND r.extra_milk_qty>0)
                 AS allows_extra_milk
        FROM variants v ORDER BY v.name,v.size
    """)
    ).mappings()
    return [dict(row, allows_extra_milk=bool(row["allows_extra_milk"])) for row in rows]


def price_line(conn, item):
    params = {"variant": item["variant_id"]}
    variant = (
        conn.execute(text("SELECT * FROM variants WHERE id=:variant"), params)
        .mappings()
        .first()
    )
    if variant is None:
        raise Problem(422, "unknown_variant", "Size hoặc món không tồn tại.")
    recipe = (
        conn.execute(text("SELECT * FROM recipes WHERE variant_id=:variant"), params)
        .mappings()
        .all()
    )
    if not recipe:
        raise Problem(409, "missing_recipe", "Món chưa có công thức.")
    if item["extra_milk"] and not any(row["extra_milk_qty"] for row in recipe):
        raise Problem(422, "invalid_option", "Món này không hỗ trợ nhiều sữa.")
    amounts = {
        row["ingredient_id"]: item["qty"]
        * (row["base_qty"] + (row["extra_milk_qty"] if item["extra_milk"] else 0))
        for row in recipe
    }
    return variant, amounts
