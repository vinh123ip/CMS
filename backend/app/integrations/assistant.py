import json
import re
import unicodedata
from datetime import UTC, date, datetime, timedelta
from urllib.error import URLError
from urllib.request import Request, urlopen

from flask import current_app
from itsdangerous import URLSafeTimedSerializer
from sqlalchemy import text

from ai.sources import accessible, approved_sources, citation

from ..errors import Problem
from ..modules.reporting.sales import daily_sales, weekly_sales
from ..shop_time import SHOP_TIME


def call_ai(kind, payload, user, request_id):
    token = URLSafeTimedSerializer(
        current_app.config["SECRET_KEY"], salt="cms-ai-internal-v1"
    ).dumps(
        {
            "request_id": request_id,
            "branch": user["branch_id"],
            "role": user["role"],
            "kind": kind,
        }
    )
    req = Request(
        current_app.config["AI_SERVICE_URL"].rstrip("/") + "/internal/" + kind,
        data=json.dumps(dict(payload, request_id=request_id)).encode(),
        headers={"Content-Type": "application/json", "X-AI-Scope": token},
    )
    try:
        with urlopen(req, timeout=20) as response:
            result = json.load(response)
        return result if isinstance(result, dict) else None
    except (OSError, URLError, ValueError):
        return None


def open_source(chunk_id, user):
    chunk = approved_sources().get(chunk_id)
    if not accessible(chunk, user["branch_id"], user["role"]):
        raise Problem(404, "source_missing", "Không tìm thấy đoạn SOP được phép đọc.")
    return citation(chunk)


def _fold_vi(text_value):
    return (
        "".join(
            c
            for c in unicodedata.normalize("NFD", text_value.lower())
            if not unicodedata.combining(c)
        )
        .replace("đ", "d")
        .strip()
    )


def report_period(question):
    folded = _fold_vi(question)
    today = datetime.now(SHOP_TIME).date()

    weekly_match = re.fullmatch(
        r"(?:cho (?:toi|minh) (?:biet|xem) )?(?:thong ke )?(?:tong )?doanh thu(?: cua (?:quan|minh))?\s*"
        r"(?:trong\s+)?(7 ngay qua|bay ngay qua|1 tuan qua|mot tuan qua|tuan qua)"
        r"(?:(?:\s+|,)+(?:la|duoc|bao|nhieu|tien|dong|the|nao|co|may|don|va))*[?.!\s]*",
        folded,
    )
    if weekly_match:
        return ("weekly", today)

    daily_match = re.fullmatch(
        r"(?:cho (?:toi|minh) (?:biet|xem) )?(?:tong )?doanh thu(?: cua (?:quan|minh))?\s*"
        r"(?:ngay\s+)?(hom nay|hom qua|\d{4}-\d{2}-\d{2})"
        r"(?:(?:\s+|,)+(?:la|duoc|bao|nhieu|tien|dong|the|nao|co|may|don|va))*[?.!\s]*",
        folded,
    )
    if not daily_match:
        return None
    period = daily_match[1]
    if period in ("hom nay", "hom qua"):
        return ("daily", today - timedelta(days=period == "hom qua"))
    try:
        day = date.fromisoformat(period)
        return ("daily", day) if day.year >= 1001 else None
    except ValueError:
        return None


def report_day(question):
    resolved = report_period(question)
    if resolved and resolved[0] == "daily":
        return resolved[1]
    return None


def _fmt_vnd(amount):
    return format(amount, ",").replace(",", ".")


def ask(engine, user, data, request_id):
    feature = data["feature"]
    result = {
        "request_id": request_id,
        "feature": feature,
        "status": "unavailable",
        "answer": "Dịch vụ tra cứu SOP tạm thời chưa khả dụng.",
        "citations": [],
        "data_as_of": None,
        "model_version": None,
        "prompt_version": None,
    }
    if feature == "management_assistant":
        if user["role"] != "manager":
            audit(engine, user, dict(result, status="forbidden"))
            raise Problem(403, "forbidden_report", "Chỉ quản lý được hỏi doanh thu.")
        resolved = report_period(data["question"])
        if resolved is None:
            result.update(
                status="clarification_required",
                answer="Bạn muốn xem doanh thu hôm nay, hôm qua, 7 ngày qua hay ngày YYYY-MM-DD?",
            )
        else:
            kind, day = resolved
            expected_tool = "weekly_sales" if kind == "weekly" else "daily_sales"
            intent = call_ai(
                "report-intent",
                {
                    "question": data["question"],
                    "date": day.isoformat(),
                    "tool": expected_tool,
                },
                user,
                request_id,
            )
            with engine.connect() as conn:
                if kind == "weekly":
                    weekly = weekly_sales(conn, user["branch_id"], day, num_days=7)
                    sales = {
                        "date": weekly["end_date"],
                        "branch_id": weekly["branch_id"],
                        "currency": weekly["currency"],
                        "paid_orders": weekly["paid_orders"],
                        "revenue_vnd": weekly["revenue_vnd"],
                    }
                    peak = max(
                        weekly["days"],
                        key=lambda d: (d["revenue_vnd"], d["date"]),
                    )
                    answer_text = (
                        f"Doanh thu 7 ngày qua ({weekly['start_date']} đến {weekly['end_date']}) "
                        f"là {_fmt_vnd(weekly['revenue_vnd'])} đồng từ {weekly['paid_orders']} đơn đã thanh toán. "
                        f"Ngày cao nhất: {peak['date']} ({_fmt_vnd(peak['revenue_vnd'])} đồng, {peak['paid_orders']} đơn)."
                    )
                else:
                    sales = daily_sales(conn, user["branch_id"], day)
                    answer_text = (
                        f"Doanh thu ngày {sales['date']} là {_fmt_vnd(sales['revenue_vnd'])} đồng "
                        f"từ {sales['paid_orders']} đơn đã thanh toán."
                    )
            result.update(
                status="source_only",
                report=sales,
                data_as_of=datetime.now(UTC).isoformat(),
                answer=answer_text,
            )
            if (
                intent
                and intent.get("tool") == expected_tool
                and intent.get("date") == day.isoformat()
            ):
                result.update(
                    status="answered",
                    model_version=intent["model_version"],
                    prompt_version="sales-tool-v1",
                )
    else:
        remote = call_ai("sop", {"question": data["question"]}, user, request_id)
        if remote:
            # Revalidate role, version and current source before returning passages.
            citations = [
                open_source(c["chunk_id"], user) for c in remote.get("citations", [])
            ]
            if citations == remote.get("citations", []) and (
                citations or remote.get("status") == "no_evidence"
            ):
                result.update(
                    {
                        k: remote[k]
                        for k in ("answer", "status", "model_version", "prompt_version")
                        if k in remote
                    },
                    citations=citations,
                )
    audit(engine, user, result)
    return result


def audit(engine, user, result):
    with engine.begin() as conn:
        conn.execute(
            text("""INSERT INTO ai_requests (request_id,user_id,branch_id,feature,status,model_version,recorded_at)
            VALUES (:rid,:uid,:bid,:feature,:status,:model,UTC_TIMESTAMP(6))"""),
            {
                "rid": result["request_id"],
                "uid": user["id"],
                "bid": user["branch_id"],
                "feature": result["feature"],
                "status": result["status"],
                "model": result["model_version"],
            },
        )
