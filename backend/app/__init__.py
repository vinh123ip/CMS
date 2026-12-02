import os
from uuid import uuid4

import click
import yaml
from dotenv import load_dotenv
from flask import Flask, g, send_file
from flask_swagger_ui import get_swaggerui_blueprint
from werkzeug.exceptions import HTTPException

from .api.operations import operations
from .api.routes import api
from .api.validation import validators
from .db import ROOT, database, migrate
from .errors import Problem
from .modules.system_management.demo import register_demo_commands
from .seed import seed

CONTRACT = ROOT / "contracts/openapi.yaml"


def create_app(config=None):
    load_dotenv(ROOT / ".env")
    app = Flask(__name__)
    keys = (
        "MYSQL_DSN",
        "SECRET_KEY",
        "QR_CALLBACK_SECRET",
        "STAFF_DEMO_PASSWORD",
        "STAFF2_DEMO_PASSWORD",
        "MANAGER_DEMO_PASSWORD",
    )
    app.config.update(
        {key: os.getenv(key) for key in keys}, MAX_CONTENT_LENGTH=128 * 1024
    )
    app.config["AI_SERVICE_URL"] = os.getenv("AI_SERVICE_URL", "http://127.0.0.1:5101")
    app.config.update(config or {})
    for key in ("MYSQL_DSN", "SECRET_KEY", "QR_CALLBACK_SECRET"):
        if not app.config[key]:
            raise RuntimeError(f"Missing configuration: {key}")
    engine = database(app.config["MYSQL_DSN"])
    app.extensions["database"] = engine
    app.extensions["validators"] = validators(
        yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))
    )
    app.register_blueprint(api)
    app.register_blueprint(operations)
    register_demo_commands(app, engine)
    swagger = get_swaggerui_blueprint(
        "/docs",
        "/openapi.yaml",
        config={
            "app_name": "CMS API",
            "validatorUrl": None,
            "defaultModelsExpandDepth": -1,
        },
    )
    app.register_blueprint(swagger, url_prefix="/docs")

    @app.get("/openapi.yaml")
    def openapi():
        return send_file(CONTRACT, mimetype="application/yaml")

    @app.before_request
    def request_id():
        g.request_id = str(uuid4())

    @app.after_request
    def response_headers(response):
        response.headers["X-Request-ID"] = g.request_id
        return response

    @app.errorhandler(Problem)
    def domain_error(exc):
        return {
            "request_id": g.request_id,
            "status": "error",
            "error": {"code": exc.code, "message": str(exc)},
        }, exc.status

    @app.errorhandler(HTTPException)
    def http_error(exc):
        response = exc.get_response()
        response.data = app.json.dumps(
            {
                "request_id": g.request_id,
                "status": "error",
                "error": {
                    "code": exc.name.lower().replace(" ", "_"),
                    "message": exc.name,
                },
            }
        )
        response.content_type = "application/json"
        return response

    @app.cli.command("migrate")
    def migrate_command():
        migrate(engine)
        click.echo("MySQL migrations applied.")

    @app.cli.command("seed")
    def seed_command():
        staff, manager = (
            app.config["STAFF_DEMO_PASSWORD"],
            app.config["MANAGER_DEMO_PASSWORD"],
        )
        staff2 = app.config.get("STAFF2_DEMO_PASSWORD") or staff
        if not staff or not manager:
            raise click.ClickException(
                "Set STAFF_DEMO_PASSWORD and MANAGER_DEMO_PASSWORD."
            )
        seed(engine, staff, manager, staff2)
        click.echo("Demo branch, accounts, shifts, menu and opening stock ready.")

    return app
