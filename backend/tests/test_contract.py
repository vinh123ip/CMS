from uuid import UUID

import yaml
from openapi_spec_validator import validate

from backend.app.db import migrate
from backend.app.seed import seed


def test_swagger_and_contract(app, client):
    spec = yaml.safe_load(client.get("/openapi.yaml").data)
    validate(spec)
    for name, schema in spec["components"]["schemas"].items():
        for example in schema.get("examples", []):
            app.extensions["validators"][name].validate(example)
    live = {
        ("/api/v1" + path.replace("{order_id}", "<uuid:order_id>"), verb.upper())
        for path, ops in spec["paths"].items()
        for verb, op in ops.items()
        if op["x-implemented"]
    }
    actual = {
        (r.rule, method)
        for r in app.url_map.iter_rules()
        if r.rule.startswith("/api/v1/")
        for method in r.methods - {"OPTIONS", "HEAD"}
    }
    assert actual == live
    assert b"SwaggerUIBundle" in client.get("/docs/").data
    assert client.get("/docs/swagger-ui-bundle.js").status_code == 200


def test_roles_and_responses(app, client, tokens):
    checks = [
        ("/menu", "Menu", "staff"),
        ("/reports/sales", "Sales", "manager"),
        ("/inventory/stock", "Stock", "manager"),
    ]
    for path, schema, role in checks:
        response = client.get("/api/v1" + path, headers=tokens[role])
        assert response.status_code == 200
        UUID(response.headers["X-Request-ID"])
        app.extensions["validators"][schema].validate(response.json)
    for path in ("/reports/sales", "/inventory/stock"):
        assert client.get("/api/v1" + path, headers=tokens["staff"]).status_code == 403
    assert (
        client.post("/api/v1/orders", json={}, headers=tokens["manager"]).status_code
        == 403
    )
    error = client.get("/api/v1/menu")
    assert (
        error.status_code == 401
        and error.headers["X-Request-ID"] == error.json["request_id"]
    )
    app.extensions["validators"]["Error"].validate(error.json)
    assert (
        client.get(
            "/api/v1/reports/sales?date=bad", headers=tokens["manager"]
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/auth/login", json={"username": "staff", "password": "wrong"}
        ).status_code
        == 401
    )


def test_migrate_and_seed_are_repeatable(app):
    engine = app.extensions["database"]

    def snapshot():
        with engine.connect() as conn:
            return [
                conn.exec_driver_sql(f"SELECT * FROM {table} ORDER BY 1,2").all()
                for table in ("schema_migrations", "stock", "users", "shifts")
            ]

    before = snapshot()
    migrate(engine)
    seed(engine, app.config["STAFF_DEMO_PASSWORD"], app.config["MANAGER_DEMO_PASSWORD"])
    assert snapshot() == before
