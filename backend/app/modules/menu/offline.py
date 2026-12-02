from datetime import UTC, datetime, timedelta

from itsdangerous import BadData, URLSafeSerializer
from sqlalchemy import text

from ...errors import Problem


def offline_menu(conn, branch, key):
    rows = conn.execute(
        text("""SELECT v.*,r.ingredient_id,r.base_qty,r.extra_milk_qty
        FROM variants v JOIN recipes r ON v.id=r.variant_id ORDER BY v.id,r.ingredient_id""")
    ).mappings()
    variants = {}
    for row in rows:
        v = variants.setdefault(
            row["id"],
            {
                "name": row["name"],
                "size": row["size"],
                "unit_price": row["unit_price"],
                "recipe": {},
            },
        )
        v["recipe"][row["ingredient_id"]] = [row["base_qty"], row["extra_milk_qty"]]
    issued = datetime.now(UTC).isoformat()
    token = URLSafeSerializer(key, salt="offline-menu-v1").dumps(
        {"branch": branch, "issued": issued, "variants": variants}
    )
    return {
        "catalog_token": token,
        "issued_at": issued,
        "items": [
            {
                "variant_id": ident,
                "name": v["name"],
                "size": v["size"],
                "unit_price_vnd": v["unit_price"],
                "allows_extra_milk": any(extra for _, extra in v["recipe"].values()),
            }
            for ident, v in variants.items()
        ],
    }


def verify_catalog(data, branch, key):
    try:
        catalog = URLSafeSerializer(key, salt="offline-menu-v1").loads(
            data["catalog_token"]
        )
    except BadData:
        raise Problem(
            422, "invalid_catalog", "Menu offline không có chữ ký hợp lệ."
        ) from None
    if catalog["branch"] != branch:
        raise Problem(
            403, "invalid_catalog_scope", "Menu offline thuộc chi nhánh khác."
        )
    sold = datetime.fromisoformat(data["sold_at"]).astimezone(UTC)
    skew = timedelta(minutes=5)
    if (
        sold > datetime.now(UTC) + skew
        or sold < datetime.fromisoformat(catalog["issued"]) - skew
    ):
        raise Problem(422, "invalid_sale_time", "Giờ bán không khớp phiên bản menu.")
    return catalog["variants"], sold.replace(tzinfo=None)


def offline_line(variants, item):
    v = variants.get(item["variant_id"])
    if not v or (
        item["extra_milk"] and not any(extra for _, extra in v["recipe"].values())
    ):
        raise Problem(
            422, "invalid_offline_item", "Món hoặc tùy chọn không có trong menu đã lưu."
        )
    return v, {
        k: item["qty"] * (base + (extra if item["extra_milk"] else 0))
        for k, (base, extra) in v["recipe"].items()
    }
