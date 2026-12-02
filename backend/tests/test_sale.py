import hashlib
import hmac
import json
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest
from sqlalchemy import text

from backend.app.errors import Problem
from backend.app.modules.payment import settlement

API = "/api/v1"


def cart(method="cash"):
    data = {
        "order_id": str(uuid4()),
        "method": method,
        "items": [
            {"variant_id": "ca-phe-sua-l", "extra_milk": extra, "qty": 1}
            for extra in (False, True)
        ],
    }
    if method == "cash":
        data["received_vnd"] = 100000
    return data


def post_order(client, data, tokens):
    return client.post(API + "/orders", json=data, headers=tokens["staff"])


def confirm(client, event, secret):
    body = json.dumps(event).encode()
    signature = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return client.post(
        API + "/payments/qr/callback",
        data=body,
        content_type="application/json",
        headers={"X-QR-Signature": signature},
    )


def totals(client, tokens):
    stock = client.get(API + "/inventory/stock", headers=tokens["manager"])
    sales = client.get(API + "/reports/sales", headers=tokens["manager"])
    assert stock.status_code == sales.status_code == 200
    balances = {r["ingredient_id"]: r["on_hand"] for r in stock.json["items"]}
    return (
        sales.json["revenue_vnd"],
        sales.json["paid_orders"],
        balances["coffee"],
        balances["milk"],
    )


def assert_one_sale(before, after):
    assert tuple(y - x for x, y in zip(before, after)) == (70000, 1, -40, -70)


def test_cash_and_replay(client, tokens):
    before = totals(client, tokens)
    data = cart()
    response = post_order(client, data, tokens)
    assert response.status_code == 201
    sale = response.json
    assert (
        sale["status"] == "paid"
        and sale["change_vnd"] == 30000
        and sale["total_vnd"] == 70000
    )
    assert [line["extra_milk"] for line in sale["items"]] == [False, True]
    assert post_order(client, data, tokens).json == sale
    assert (
        client.get(API + "/orders/" + data["order_id"], headers=tokens["staff"]).json
        == sale
    )
    data["received_vnd"] = 80000
    assert post_order(client, data, tokens).status_code == 409
    assert_one_sale(before, totals(client, tokens))


def parallel_pair(operation):
    gate = Barrier(2)

    def call():
        gate.wait(timeout=10)
        return operation()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(call) for _ in range(2)]
        return [f.result(timeout=30) for f in futures]


def test_concurrent_checkout(app, client, tokens):
    data = cart()
    before = totals(client, tokens)
    codes = parallel_pair(
        lambda: post_order(app.test_client(), data, tokens).status_code
    )
    assert sorted(codes) == [200, 201]
    assert_one_sale(before, totals(client, tokens))


def test_qr_confirmed_once(app, client, tokens):
    data = cart("qr")
    before = totals(client, tokens)
    response = post_order(client, data, tokens)
    assert response.status_code == 201 and response.json["status"] == "pending"
    assert response.json["received_vnd"] is None and response.json["change_vnd"] is None
    event = {
        "order_id": data["order_id"],
        "event_id": str(uuid4()),
        "amount_vnd": 70000,
    }
    key = app.config["QR_CALLBACK_SECRET"]
    assert confirm(client, event, "wrong-key").status_code == 401
    assert confirm(client, dict(event, order_id=str(uuid4())), key).status_code == 404
    assert confirm(client, dict(event, amount_vnd=30000), key).status_code == 409
    assert totals(client, tokens) == before
    results = parallel_pair(lambda: confirm(app.test_client(), event, key))
    assert all(r.status_code == 200 and r.json["status"] == "paid" for r in results)
    assert confirm(client, dict(event, event_id=str(uuid4())), key).status_code == 409
    second = cart("qr")
    assert post_order(client, second, tokens).status_code == 201
    assert (
        confirm(client, dict(event, order_id=second["order_id"]), key).status_code
        == 409
    )
    assert_one_sale(before, totals(client, tokens))
    with app.extensions["database"].connect() as conn:
        params = {"id": data["order_id"]}
        assert (
            conn.scalar(
                text("SELECT COUNT(*) FROM payments WHERE order_id=:id"), params
            )
            == 1
        )
        assert (
            conn.scalar(
                text("""SELECT COUNT(*) FROM stock_movements m JOIN order_items i
            ON i.id=m.item_id WHERE i.order_id=:id"""),
                params,
            )
            == 4
        )


def test_rollback_after_stock_write(app, client, tokens, monkeypatch):
    original = settlement.consume

    def interrupted(conn, order):
        original(conn, order)
        raise Problem(503, "test_failure", "Interrupted before commit")

    before = totals(client, tokens)
    data = cart()
    with monkeypatch.context() as patch:
        patch.setattr(settlement, "consume", interrupted)
        assert post_order(client, data, tokens).status_code == 503
    assert (
        client.get(
            API + "/orders/" + data["order_id"], headers=tokens["staff"]
        ).status_code
        == 404
    )
    assert totals(client, tokens) == before
    assert post_order(client, data, tokens).status_code == 201
    assert_one_sale(before, totals(client, tokens))


@pytest.mark.parametrize(
    "change",
    [
        {"received_vnd": 500},
        {"items": []},
        {"branch_id": 1},
        {"items": [{"variant_id": "missing", "extra_milk": False, "qty": 1}]},
        {"order_id": "abc"},
        {"method": "qr"},
    ],
)
def test_rejected_order_leaves_no_sale(client, tokens, change):
    data = dict(cart(), **change)
    assert post_order(client, data, tokens).status_code == 422
    assert (
        client.get(
            API + "/orders/" + data["order_id"], headers=tokens["staff"]
        ).status_code
        == 404
    )


def test_qr_uses_order_time_price_and_recipe(app, client, tokens):
    before = totals(client, tokens)
    data = cart("qr")
    assert post_order(client, data, tokens).status_code == 201
    engine = app.extensions["database"]
    with engine.begin() as conn:
        conn.exec_driver_sql(
            "UPDATE variants SET unit_price=unit_price+5000 WHERE id='ca-phe-sua-l'"
        )
        conn.exec_driver_sql("""UPDATE recipes SET extra_milk_qty=extra_milk_qty+10
            WHERE variant_id='ca-phe-sua-l' AND ingredient_id='milk'""")
    try:
        event = {
            "order_id": data["order_id"],
            "event_id": str(uuid4()),
            "amount_vnd": 70000,
        }
        response = confirm(client, event, app.config["QR_CALLBACK_SECRET"])
        assert response.status_code == 200
        assert [i["unit_price_vnd"] for i in response.json["items"]] == [35000, 35000]
        assert_one_sale(before, totals(client, tokens))
    finally:
        with engine.begin() as conn:
            conn.exec_driver_sql(
                "UPDATE variants SET unit_price=unit_price-5000 WHERE id='ca-phe-sua-l'"
            )
            conn.exec_driver_sql("""UPDATE recipes SET extra_milk_qty=extra_milk_qty-10
                WHERE variant_id='ca-phe-sua-l' AND ingredient_id='milk'""")
