from datetime import date, datetime

from flask import Blueprint, current_app, g, request
from sqlalchemy.exc import OperationalError

from ..errors import Problem
from ..modules.inventory.ledger import balances
from ..modules.menu.catalog import menu
from ..modules.order.checkout import checkout, receipt
from ..modules.payment.settlement import confirm_qr, verify_signature
from ..modules.reporting.sales import daily_sales, weekly_sales
from ..modules.user_role.auth import login, require_role
from ..shop_time import SHOP_TIME
from .validation import body

api = Blueprint("v1", __name__, url_prefix="/api/v1")


def engine():
    return current_app.extensions["database"]


def transact(operation, *args):
    # InnoDB rolls the victim back on deadlock. Replay the complete unit of work.
    for attempt in range(3):
        try:
            with engine().begin() as conn:
                return operation(conn, *args)
        except OperationalError as exc:
            if exc.orig.args[0] not in (1205, 1213):
                raise
            if attempt == 2:
                raise Problem(
                    503, "database_busy", "Hãy gửi lại yêu cầu với cùng UUID."
                ) from exc


@api.post("/auth/login")
def sign_in():
    credentials = body("Credentials")
    with engine().connect() as conn:
        return login(conn, **credentials)


@api.get("/menu")
@require_role()
def get_menu():
    with engine().connect() as conn:
        return {"items": menu(conn)}


@api.post("/orders")
@require_role("staff")
def create_order():
    data = body("Checkout")
    # JSON Schema accepts integral JSON numbers such as 1.0. Canonicalize before hashing.
    for item in data["items"]:
        item["qty"] = int(item["qty"])
    if "received_vnd" in data:
        data["received_vnd"] = int(data["received_vnd"])
    return transact(checkout, data, g.user)


@api.get("/orders/<uuid:order_id>")
@require_role()
def get_order(order_id):
    with engine().connect() as conn:
        return receipt(conn, str(order_id), g.user["branch_id"])


@api.post("/payments/qr/callback")
def callback():
    verify_signature(
        request.get_data(),
        request.headers.get("X-QR-Signature", ""),
        current_app.config["QR_CALLBACK_SECRET"],
    )
    return transact(confirm_qr_receipt, body("Callback"))


def confirm_qr_receipt(conn, data):
    order_id, branch_id = confirm_qr(conn, data)
    return receipt(conn, order_id, branch_id)


@api.get("/reports/sales")
@require_role("manager")
def sales():
    day = request.args.get("date", datetime.now(SHOP_TIME).date().isoformat())
    try:
        parsed = date.fromisoformat(day)
        if parsed.isoformat() != day or parsed.year < 1001:
            raise ValueError
    except ValueError:
        raise Problem(
            422, "invalid_date", "Dùng ngày YYYY-MM-DD từ năm 1001."
        ) from None
    with engine().connect() as conn:
        return daily_sales(conn, g.user["branch_id"], parsed)


@api.get("/reports/sales/weekly")
@require_role("manager")
def sales_weekly():
    day = request.args.get("end_date", datetime.now(SHOP_TIME).date().isoformat())
    days_raw = request.args.get("days", "7")
    try:
        parsed = date.fromisoformat(day)
        if parsed.isoformat() != day or parsed.year < 1001:
            raise ValueError
        num_days = int(days_raw)
        if not 1 <= num_days <= 31:
            raise ValueError
    except ValueError:
        raise Problem(
            422, "invalid_date", "Dùng end_date YYYY-MM-DD và days từ 1 đến 31."
        ) from None
    with engine().connect() as conn:
        return weekly_sales(conn, g.user["branch_id"], parsed, num_days=num_days)


@api.get("/inventory/stock")
@require_role("manager")
def stock():
    with engine().connect() as conn:
        return {"items": balances(conn, g.user["branch_id"])}
