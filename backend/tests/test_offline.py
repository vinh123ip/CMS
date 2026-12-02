from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import text

from backend.tests.test_sale import API, totals


def test_two_registers_and_reconciliation(app, client, tokens):
    def stock_count(expected, counted):
        return {
            "request_id": str(uuid4()),
            "ingredient_id": "coffee",
            "expected_qty": expected,
            "counted_qty": counted,
            "reason": "Kiểm kê thử nghiệm",
        }

    def adjust(data, role="manager"):
        return client.post(
            API + "/inventory/adjustments", headers=tokens[role], json=data
        )

    def sync(data):
        return client.post(API + "/sync/orders", headers=tokens["staff"], json=data)

    def alerts():
        return client.get(
            API + "/inventory/reconciliations", headers=tokens["manager"]
        ).json["items"]

    current = totals(client, tokens)[2]
    setup = stock_count(current, 20)
    assert adjust(setup, "staff").status_code == 403
    assert adjust(setup).status_code == 200
    before = totals(client, tokens)
    menu = client.get(API + "/menu/offline", headers=tokens["staff"]).json
    data = {
        "order_id": str(uuid4()),
        "method": "cash",
        "received_vnd": 35000,
        "catalog_token": menu["catalog_token"],
        "sold_at": datetime.now(UTC).isoformat(),
        "items": [{"variant_id": "ca-phe-sua-l", "qty": 1, "extra_milk": False}],
    }
    assert sync(dict(data, method="qr")).status_code == 422
    assert sync(dict(data, catalog_token="invalid")).status_code == 422
    assert sync(dict(data, sold_at="2000-01-01T10:00:00Z")).status_code == 422
    assert sync(data).status_code == 201
    assert sync(dict(data, order_id=str(uuid4()))).status_code == 201
    assert sync(data).status_code == 200
    assert sync(dict(data, received_vnd=40000)).status_code == 409
    after = totals(client, tokens)
    assert tuple(y - x for x, y in zip(before, after)) == (70000, 2, -40, -60)
    assert next(a for a in alerts() if a["ingredient_id"] == "coffee")["on_hand"] == -20
    assert adjust(stock_count(0, 5)).status_code == 409
    count = stock_count(-20, 5)
    assert adjust(count).status_code == 200 and adjust(count).status_code == 200
    assert all(a["ingredient_id"] != "coffee" for a in alerts())
    with app.extensions["database"].connect() as conn:
        assert conn.scalar(
            text("SELECT paid_at FROM orders WHERE id=:id"), {"id": data["order_id"]}
        ) == datetime.fromisoformat(data["sold_at"]).replace(tzinfo=None)


def test_delayed_import_keeps_cached_price(app, client, tokens):
    token = client.get(API + "/menu/offline", headers=tokens["staff"]).json[
        "catalog_token"
    ]
    engine = app.extensions["database"]
    with engine.begin() as conn:
        conn.exec_driver_sql(
            "UPDATE variants SET unit_price=unit_price+2000 WHERE id='ca-phe-sua-l'"
        )
    try:
        data = {
            "catalog_token": token,
            "sold_at": datetime.now(UTC).isoformat(),
            "method": "cash",
            "received_vnd": 35000,
            "order_id": str(uuid4()),
            "items": [{"variant_id": "ca-phe-sua-l", "qty": 1, "extra_milk": True}],
        }
        response = client.post(API + "/sync/orders", json=data, headers=tokens["staff"])
        assert response.status_code == 201 and response.json["total_vnd"] == 35000
    finally:
        with engine.begin() as conn:
            conn.exec_driver_sql(
                "UPDATE variants SET unit_price=unit_price-2000 WHERE id='ca-phe-sua-l'"
            )
