from datetime import UTC, datetime, time, timedelta

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from ...errors import Problem
from ...shop_time import SHOP_TIME


def iso(value):
    return value.replace(tzinfo=UTC).isoformat() if value else None


def event_view(row):
    return {
        k: iso(row[k]) if k in ("actual_time", "recorded_at") else row[k]
        for k in (
            "shift_id",
            "action",
            "actual_time",
            "recorded_at",
            "recorded_by",
            "source",
            "reason",
        )
    }


def list_shifts(conn, user, today_only=False):
    query = """SELECT s.id AS shift_id,s.user_id,s.starts_at,s.ends_at,
        e.action,e.actual_time,e.recorded_at,e.recorded_by,e.source,e.reason
        FROM shifts s JOIN users u ON u.id=s.user_id
        LEFT JOIN attendance_events e ON e.shift_id=s.id WHERE u.branch_id=:branch"""
    params = {"branch": user["branch_id"]}
    if today_only:
        day = datetime.now(SHOP_TIME).date()
        start = (
            datetime.combine(day, time.min, SHOP_TIME)
            .astimezone(UTC)
            .replace(tzinfo=None)
        )
        query += " AND s.user_id=:uid AND s.starts_at<:end AND s.ends_at>:start"
        params.update(uid=user["id"], start=start, end=start + timedelta(days=1))
    rows = conn.execute(
        text(query + " ORDER BY s.starts_at DESC,s.id,e.actual_time,e.action"), params
    ).mappings()
    shifts = {}
    for row in rows:
        shift = shifts.setdefault(
            row["shift_id"],
            {
                "shift_id": row["shift_id"],
                "user_id": row["user_id"],
                "starts_at": iso(row["starts_at"]),
                "ends_at": iso(row["ends_at"]),
                "check_in": None,
                "check_out": None,
                "source": None,
                "events": [],
            },
        )
        if row["action"]:
            shift[row["action"]] = iso(row["actual_time"])
            shift["source"] = row["source"]
            shift["events"].append(event_view(row))
    return {"items": list(shifts.values())}


def record(conn, user, data, action, source):
    # A failed attempt keeps its audit record while the event itself rolls back.
    try:
        with conn.begin_nested():
            return _record(conn, user, data, action, source)
    except Problem as error:
        conn.execute(
            text("""INSERT INTO attendance_denials (recorded_by,requested_shift_id,code,recorded_at)
            VALUES (:uid,:shift,:code,UTC_TIMESTAMP(6))"""),
            {"uid": user["id"], "shift": data["shift_id"], "code": error.code},
        )
        return error


def _record(conn, user, data, action, source):
    params = {
        "shift": int(data["shift_id"]),
        "branch": user["branch_id"],
        "uid": user["id"],
        "action": action,
        "source": source,
        "reason": None,
        "ap": None,
        "req": data.get("request_id"),
    }
    shift = (
        conn.execute(
            text("""SELECT s.* FROM shifts s JOIN users u ON u.id=s.user_id
        WHERE s.id=:shift AND u.branch_id=:branch FOR UPDATE"""),
            params,
        )
        .mappings()
        .first()
    )
    if not shift or (source == "wifi" and shift["user_id"] != user["id"]):
        raise Problem(404, "shift_missing", "Không tìm thấy ca được phân công.")
    now = conn.scalar(text("SELECT UTC_TIMESTAMP(6)"))
    if source == "wifi":
        bssid = data["bssid"].lower()
        if bssid not in {"00:00:00:00:00:00", "02:00:00:00:00:00", "ff:ff:ff:ff:ff:ff"}:
            params["ap"] = conn.scalar(
                text("""SELECT id FROM access_points
                WHERE branch_id=:branch AND BINARY ssid=:ssid AND bssid=:bssid"""),
                dict(params, ssid=data["ssid"], bssid=bssid),
            )
        if not params["ap"]:
            raise Problem(
                403, "wifi_denied", "Điểm phát Wi-Fi chưa được đăng ký cho quán."
            )
        actual = now
    else:
        actual = (
            datetime.fromisoformat(data["actual_time"])
            .astimezone(UTC)
            .replace(tzinfo=None)
        )
        params["reason"] = data["reason"].strip()
        if not params["reason"]:
            raise Problem(422, "missing_reason", "Cần lý do nhập bù.")
    existing = conn.execute(
        text("SELECT * FROM attendance_events WHERE shift_id=:shift"), params
    ).mappings()
    events = {e["action"]: e for e in existing}
    if action in events:
        old = events[action]
        same = (
            old["recorded_by"] == user["id"]
            and old["source"] == source
            and old["request_id"] == params["req"]
            and old["access_point_id"] == params["ap"]
            and old["reason"] == params["reason"]
            and (source == "wifi" or old["actual_time"] == actual)
        )
        if same:
            return event_view(old)
        raise Problem(409, "already_recorded", "Ca đã có bản ghi cho thao tác này.")
    if not shift["starts_at"] <= actual <= shift["ends_at"] or actual > now:
        raise Problem(
            422,
            "outside_shift",
            "Thời điểm chấm công nằm ngoài ca hoặc trong tương lai.",
        )
    if action == "check_out" and (
        "check_in" not in events or actual < events["check_in"]["actual_time"]
    ):
        raise Problem(409, "invalid_sequence", "Cần giờ vào ca trước giờ kết ca.")
    try:
        conn.execute(
            text("""INSERT INTO attendance_events
            (shift_id,action,actual_time,recorded_at,recorded_by,source,reason,request_id,access_point_id)
            VALUES (:shift,:action,:actual,:now,:uid,:source,:reason,:req,:ap)"""),
            dict(params, actual=actual, now=now),
        )
    except IntegrityError as exc:
        if exc.orig.args[0] == 1062:
            raise Problem(
                409, "attendance_conflict", "UUID chấm công đã dùng."
            ) from exc
        raise
    return event_view(
        {
            "shift_id": params["shift"],
            "action": action,
            "actual_time": actual,
            "recorded_at": now,
            "recorded_by": user["id"],
            "source": source,
            "reason": params["reason"],
        }
    )
