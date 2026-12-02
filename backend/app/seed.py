import json
from datetime import UTC, datetime, time, timedelta

from sqlalchemy import text
from werkzeug.security import check_password_hash, generate_password_hash

from .db import ROOT
from .shop_time import SHOP_TIME


def seed(engine, staff_password, manager_password, staff2_password=None):
    catalog = json.loads((ROOT / "data/seed/catalog.json").read_text(encoding="utf-8"))
    staff2_pw = staff2_password or staff_password
    # Re-running seed preserves stock balances, historical sales, and matches existing password hashes.
    with engine.begin() as conn:

        def insert(sql, **values):
            conn.execute(text(sql), values)

        insert(
            "INSERT INTO branches VALUES (1, 'Quán cà phê demo') ON DUPLICATE KEY UPDATE id=id"
        )
        for uid, username, role, password in [
            (1, "staff", "staff", staff_password),
            (2, "manager", "manager", manager_password),
            (3, "staff2", "staff", staff2_pw),
        ]:
            existing = (
                conn.execute(
                    text("SELECT id, password_hash FROM users WHERE id=:uid"),
                    {"uid": uid},
                )
                .mappings()
                .first()
            )
            if existing is None:
                insert(
                    """INSERT INTO users (id,branch_id,username,password_hash,role)
                          VALUES (:uid,1,:username,:pw,:role)""",
                    uid=uid,
                    username=username,
                    pw=generate_password_hash(password),
                    role=role,
                )
            elif not check_password_hash(existing["password_hash"], password):
                insert(
                    "UPDATE users SET username=:username, password_hash=:pw, role=:role WHERE id=:uid",
                    uid=uid,
                    username=username,
                    pw=generate_password_hash(password),
                    role=role,
                )

        insert(
            """INSERT INTO access_points VALUES (1,1,'CMS-Demo',:bssid)
                  ON DUPLICATE KEY UPDATE id=id""",
            bssid="02:00:00:00:00:01",
        )
        today = datetime.now(SHOP_TIME).date()
        for uid in (1, 3):
            for day in (today, today - timedelta(days=1)):
                start = (
                    datetime.combine(day, time(8), SHOP_TIME)
                    .astimezone(UTC)
                    .replace(tzinfo=None)
                )
                insert(
                    """INSERT INTO shifts (user_id,starts_at,ends_at) VALUES (:uid,:start,:end)
                          ON DUPLICATE KEY UPDATE id=id""",
                    uid=uid,
                    start=start,
                    end=start + timedelta(hours=8),
                )
        for ingredient in catalog["ingredients"]:
            insert(
                """INSERT INTO ingredients VALUES (:id,:name,:unit)
                      ON DUPLICATE KEY UPDATE name=:name, unit=:unit""",
                **ingredient,
            )
            insert(
                """INSERT INTO stock VALUES (1,:id,:opening,:opening)
                      ON DUPLICATE KEY UPDATE on_hand=on_hand""",
                **ingredient,
            )
        for variant in catalog["variants"]:
            insert(
                """INSERT INTO variants VALUES (:id,:name,:size,:price)
                      ON DUPLICATE KEY UPDATE name=:name, size=:size, unit_price=:price""",
                id=variant["id"],
                name=variant["name"],
                size=variant["size"],
                price=variant["price"],
            )
            recipe = variant.get("recipe")
            if recipe is None:
                recipe = {
                    ing: variant[ing]
                    for ing in ("coffee", "milk")
                    if variant.get(ing, 0) > 0
                }
            allows_extra = bool(variant.get("allows_extra_milk", "milk" in recipe))
            for ingredient, qty in recipe.items():
                extra = (
                    catalog["extra_milk_ml"]
                    if ingredient == "milk" and allows_extra
                    else 0
                )
                insert(
                    """INSERT INTO recipes VALUES (:variant,:ingredient,:qty,:extra)
                          ON DUPLICATE KEY UPDATE base_qty=:qty, extra_milk_qty=:extra""",
                    variant=variant["id"],
                    ingredient=ingredient,
                    qty=qty,
                    extra=extra,
                )
