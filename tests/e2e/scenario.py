"""Run a complete demo against the public API of an isolated rehearsal database."""

import hashlib
import hmac
import json
from datetime import UTC, datetime
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import uuid4


def run(base, config, online):
    def call(path, body=None, token=None, sign=False):
        headers = {"Content-Type": "application/json"}
        data = json.dumps(body).encode() if body is not None else None
        if token:
            headers["Authorization"] = "Bearer " + token
        if sign:
            headers["X-QR-Signature"] = hmac.new(
                config["QR_CALLBACK_SECRET"].encode(), data, hashlib.sha256
            ).hexdigest()
        with urlopen(
            Request(base + "/api/v1" + path, data=data, headers=headers), timeout=40
        ) as r:
            return json.load(r)

    def login(role):
        return call(
            "/auth/login",
            {"username": role, "password": config[role.upper() + "_DEMO_PASSWORD"]},
        )["access_token"]

    staff, manager = login("staff"), login("manager")
    before = call("/reports/sales", token=manager)
    assert before["paid_orders"] == 0
    now = datetime.now(UTC)
    shifts = call("/shifts/today", token=staff)["items"]
    active = next(
        s
        for s in shifts
        if datetime.fromisoformat(s["starts_at"])
        <= now
        < datetime.fromisoformat(s["ends_at"])
    )
    shifts = call("/shifts", token=manager)["items"]
    prior = next(
        s
        for s in reversed(shifts)
        if s["ends_at"] < active["starts_at"] or s["ends_at"] == active["starts_at"]
    )
    item = {"variant_id": "ca-phe-sua-l", "qty": 1, "extra_milk": False}
    qr = call(
        "/orders",
        {
            "order_id": str(uuid4()),
            "method": "qr",
            "items": [item, dict(item, extra_milk=True)],
        },
        staff,
    )
    assert qr["status"] == "pending" and call("/reports/sales", token=manager) == before
    callback = {
        "order_id": qr["order_id"],
        "event_id": str(uuid4()),
        "amount_vnd": 70000,
    }
    for _ in range(2):
        assert call("/payments/qr/callback", callback, sign=True)["status"] == "paid"
    stock = {
        i["ingredient_id"]: i["on_hand"]
        for i in call("/inventory/stock", token=manager)["items"]
    }
    assert stock["milk"] == 2930 and stock["coffee"] == 1960
    wifi = {
        "shift_id": active["shift_id"],
        "ssid": "CMS-Demo",
        "bssid": "02:00:00:00:00:01",
        "request_id": str(uuid4()),
    }
    assert call("/attendance/check-in", wifi, staff)["source"] == "wifi"
    assert (
        call("/attendance/check-out", dict(wifi, request_id=str(uuid4())), staff)[
            "action"
        ]
        == "check_out"
    )
    manual = call(
        "/attendance/manual",
        {
            "shift_id": prior["shift_id"],
            "action": "check_in",
            "reason": "Quên điện thoại",
            "actual_time": prior["starts_at"],
        },
        manager,
    )
    assert manual["source"] == "manual" and manual["recorded_by"] == 2
    count = {
        "request_id": str(uuid4()),
        "ingredient_id": "coffee",
        "counted_qty": 20,
        "expected_qty": stock["coffee"],
        "reason": "Kiểm đếm trước khi thử hai POS offline",
    }
    assert call("/inventory/adjustments", count, manager)["after_qty"] == 20
    first = {
        "order_id": str(uuid4()),
        "sold_at": datetime.now(UTC).isoformat(),
        "method": "cash",
        "received_vnd": 50000,
        "items": [item],
        "catalog_token": call("/menu/offline", token=staff)["catalog_token"],
    }
    second = dict(first, order_id=str(uuid4()))
    for payload in (first, second, first):
        assert call("/sync/orders", payload, staff)["change_vnd"] == 15000
    assert (
        call("/inventory/reconciliations", token=manager)["items"][0]["on_hand"] == -20
    )
    sales = call("/reports/sales", token=manager)
    assert (sales["paid_orders"], sales["revenue_vnd"]) == (3, 140000)
    sop = call(
        "/ai/query",
        {"feature": "knowledge_assistant", "question": "Mất mạng lúc bán thì làm gì?"},
        staff,
    )
    report = call(
        "/ai/query",
        {"feature": "management_assistant", "question": "Doanh thu hôm nay bao nhiêu?"},
        manager,
    )
    expected = "answered" if online else "source_only"
    assert sop["status"] == report["status"] == expected, (
        sop["status"],
        report["status"],
    )
    assert report["report"] == sales
    c = sop["citations"][0]
    assert (
        c["document_id"] == "pos-offline"
        and call("/ai/sources?" + urlencode({"chunk_id": c["chunk_id"]}), token=staff)
        == c
    )
    print(
        f"{expected}: 3 sales / 140000 VND / coffee -20 g / SOP {c['chunk_id']} / model {sop['model_version']}",
        flush=True,
    )
