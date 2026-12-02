from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import text

API = "/api/v1"


@pytest.fixture
def shift(app):
    start = datetime.now(UTC).replace(tzinfo=None) - timedelta(minutes=15)
    with app.extensions["database"].begin() as conn:
        # shifts has second precision. Use an unused interval even on repeated runs.
        while conn.scalar(
            text("SELECT id FROM shifts WHERE user_id=1 AND starts_at=:s"),
            {"s": start.replace(microsecond=0)},
        ):
            start -= timedelta(seconds=1)
        return conn.execute(
            text("INSERT INTO shifts (user_id,starts_at,ends_at) VALUES (1,:s,:e)"),
            {"s": start.replace(microsecond=0), "e": start + timedelta(hours=2)},
        ).lastrowid


def test_wifi_checkin_checkout_audit(app, client, tokens, shift):
    data = {
        "shift_id": shift,
        "ssid": "CMS-Demo",
        "bssid": "02:00:00:00:00:01",
        "request_id": str(uuid4()),
    }

    def post(action, payload):
        return client.post(
            API + "/attendance/" + action, json=payload, headers=tokens["staff"]
        )

    assert post("check-out", data).status_code == 409
    for invalid in (
        {"ssid": "Wrong"},
        {"ssid": "cms-demo"},
        {"bssid": "02:00:00:00:00:00"},
    ):
        assert post("check-in", dict(data, **invalid)).status_code == 403
    first = post("check-in", data)
    assert first.status_code == 200
    assert (
        first.json["source"] == "wifi"
        and first.json["actual_time"] == first.json["recorded_at"]
    )
    assert post("check-in", data).json == first.json
    assert post("check-out", data).status_code == 409
    assert post("check-out", dict(data, request_id=str(uuid4()))).status_code == 200
    shifts = client.get(API + "/shifts/today", headers=tokens["staff"]).json["items"]
    seen = next(s for s in shifts if s["shift_id"] == shift)
    assert seen["check_in"] and seen["check_out"] and len(seen["events"]) == 2
    with app.extensions["database"].connect() as conn:
        assert (
            conn.scalar(
                text(
                    "SELECT COUNT(*) FROM attendance_denials WHERE requested_shift_id=:s AND code='wifi_denied'"
                ),
                {"s": shift},
            )
            == 3
        )


def test_manual_paper_times_and_rights(client, tokens, shift):
    actual = (datetime.now(UTC) - timedelta(minutes=5)).isoformat()
    data = {
        "shift_id": shift,
        "action": "check_in",
        "reason": "Quên điện thoại",
        "actual_time": actual,
    }

    def manual(role, payload):
        return client.post(
            API + "/attendance/manual", json=payload, headers=tokens[role]
        )

    assert manual("staff", data).status_code == 403
    assert manual("manager", dict(data, reason=" ")).status_code == 422
    assert (
        manual("manager", dict(data, actual_time="2099-01-01T01:00:00Z")).status_code
        == 422
    )
    event = manual("manager", data)
    assert event.status_code == 200 and event.json["actual_time"] == actual
    assert event.json["reason"] == data["reason"] and event.json["recorded_by"] == 2
    assert event.json["recorded_at"] > actual and event.json["source"] == "manual"
    assert manual("manager", data).json == event.json
    assert manual("manager", dict(data, reason="Khác")).status_code == 409
    row = next(
        s
        for s in client.get(API + "/shifts", headers=tokens["manager"]).json["items"]
        if s["shift_id"] == shift
    )
    assert row["events"] == [event.json]
    assert client.get(API + "/shifts", headers=tokens["staff"]).status_code == 403
