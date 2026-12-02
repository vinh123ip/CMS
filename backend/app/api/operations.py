from flask import Blueprint, current_app, g, request

from ..errors import Problem
from ..integrations.assistant import ask, open_source
from ..modules.inventory.reconciliation import adjust, alerts
from ..modules.menu.offline import offline_menu, verify_catalog
from ..modules.order.checkout import checkout
from ..modules.user_role.attendance import list_shifts, record
from ..modules.user_role.auth import require_role
from .routes import engine, transact
from .validation import body

operations = Blueprint("operations", __name__, url_prefix="/api/v1")


@operations.get("/shifts/today")
@require_role("staff")
def today():
    with engine().connect() as conn:
        return list_shifts(conn, g.user, today_only=True)


@operations.get("/shifts")
@require_role("manager")
def shifts():
    with engine().connect() as conn:
        return list_shifts(conn, g.user)


def punch(data, action, source):
    result = transact(record, g.user, data, action, source)
    if isinstance(result, Problem):
        raise result
    return result


@operations.post("/attendance/check-in")
@require_role("staff")
def check_in():
    return punch(body("WifiPunch"), "check_in", "wifi")


@operations.post("/attendance/check-out")
@require_role("staff")
def check_out():
    return punch(body("WifiPunch"), "check_out", "wifi")


@operations.post("/attendance/manual")
@require_role("manager")
def manual():
    data = body("ManualEntry")
    return punch(data, data["action"], "manual")


@operations.get("/menu/offline")
@require_role("staff")
def cached_menu():
    with engine().connect() as conn:
        return offline_menu(conn, g.user["branch_id"], current_app.config["SECRET_KEY"])


@operations.post("/sync/orders")
@require_role("staff")
def sync_sale():
    data = body("OfflineSale")
    for item in data["items"]:
        item["qty"] = int(item["qty"])
    data["received_vnd"] = int(data["received_vnd"])
    catalog, sold = verify_catalog(
        data, g.user["branch_id"], current_app.config["SECRET_KEY"]
    )
    return transact(checkout, data, g.user, catalog, sold)


@operations.get("/inventory/reconciliations")
@require_role("manager")
def reconciliation_list():
    with engine().connect() as conn:
        return alerts(conn, g.user["branch_id"])


@operations.post("/inventory/adjustments")
@require_role("manager")
def reconcile():
    return transact(adjust, body("StockAdjustment"), g.user)


@operations.post("/ai/query")
@require_role()
def query():
    return ask(engine(), g.user, body("Question"), g.request_id)


@operations.get("/ai/sources")
@require_role()
def source():
    return open_source(request.args.get("chunk_id"), g.user)
