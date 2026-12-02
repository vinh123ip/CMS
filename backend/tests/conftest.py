import os

import pytest
from dotenv import load_dotenv
from sqlalchemy.engine import make_url

from backend.app import create_app
from backend.app.db import ROOT, migrate
from backend.app.seed import seed


@pytest.fixture(scope="session")
def app():
    load_dotenv(ROOT / ".env")
    dsn = os.environ["TEST_MYSQL_DSN"]
    if make_url(dsn).database != "cms_test" or make_url(dsn) == make_url(
        os.environ["MYSQL_DSN"]
    ):
        pytest.fail("The integration suite requires a separate cms_test database.")
    app = create_app({"TESTING": True, "MYSQL_DSN": dsn})
    engine = app.extensions["database"]
    migrate(engine)
    seed(engine, app.config["STAFF_DEMO_PASSWORD"], app.config["MANAGER_DEMO_PASSWORD"])
    yield app
    engine.dispose()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture(scope="session")
def tokens(app):
    client = app.test_client()
    result = {}
    for role in ("staff", "manager"):
        response = client.post(
            "/api/v1/auth/login",
            json={
                "username": role,
                "password": app.config[f"{role.upper()}_DEMO_PASSWORD"],
            },
        )
        assert response.status_code == 200 and response.json["role"] == role
        result[role] = {"Authorization": "Bearer " + response.json["access_token"]}
    return result
